/**
 * Reads a public repo's history from the GitHub REST API.
 * Runs as a Vercel function in production (with GITHUB_TOKEN from the environment),
 * as Vite middleware in development, and in the browser as a fallback when no token is set.
 * The token stays on the server: it is never sent to the browser.
 */

export interface CommitInfo {
  sha: string
  message: string
  author: string
  authorLogin: string | null
  authorDate: string
  committerDate: string
  isMerge: boolean
  /** Lines added, lock files left out. null when details weren't fetched. */
  additions: number | null
  deletions: number | null
  url: string
}

export interface RepoData {
  fullName: string
  htmlUrl: string
  createdAt: string
  defaultBranch: string
  /** Oldest first. */
  commits: CommitInfo[]
  /** Total commits on the default branch, when known. */
  totalCommits: number
  /** True when the repo has more commits than were read. */
  truncated: boolean
  contributors: number
  fetchedAt: string
}

export type ErrorCode = 'invalid' | 'not_found' | 'empty' | 'rate_limited' | 'network' | 'no_token' | 'unknown'

const API = 'https://api.github.com'
const MAX_DETAILS = 40
const LOCK_FILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|composer\.lock|Gemfile\.lock|go\.sum|uv\.lock)$/

/** Turns a GitHub link or owner/repo into "owner/repo", or null when it isn't one. */
export function parseRepo(input: string): string | null {
  let s = input.trim()
  if (!s) return null
  s = s.replace(/^git@github\.com:/i, '')
  s = s.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
  s = s.split(/[?#]/)[0]
  const parts = s.split('/').filter(Boolean)
  if (parts.length < 2) return null
  const owner = parts[0]
  const repo = parts[1].replace(/\.git$/i, '')
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) return null
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === '.' || repo === '..') return null
  return `${owner}/${repo}`
}

export class RepoError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode) {
    super(code)
    this.code = code
  }
}

type Fetch = typeof fetch

async function gh(path: string, token: string | undefined, f: Fetch): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  if (token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await f(`${API}${path}`, { headers })
  } catch {
    throw new RepoError('network')
  }
  if (res.ok) return res
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new RepoError('rate_limited')
  if (res.status === 404 || res.status === 451) throw new RepoError('not_found')
  if (res.status === 409) throw new RepoError('empty')
  if (res.status === 403) throw new RepoError('rate_limited')
  throw new RepoError('unknown')
}

function lastPage(link: string | null): number {
  const m = link?.match(/[?&]page=(\d+)>;\s*rel="last"/)
  return m ? Number(m[1]) : 1
}

/** Picks which commits get line counts: the first 10, the last 10, and the rest spread evenly. */
export function pickDetailIndices(n: number, max = MAX_DETAILS): number[] {
  if (n <= max) return Array.from({ length: n }, (_, i) => i)
  const set = new Set<number>()
  for (let i = 0; i < 10; i++) set.add(i)
  for (let i = n - 10; i < n; i++) set.add(i)
  const rest = max - 20
  for (let k = 1; k <= rest; k++) set.add(Math.round(10 + (k * (n - 21)) / (rest + 1)))
  return [...set].sort((a, b) => a - b)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function fetchRepo(repo: string, token?: string, f: Fetch = fetch): Promise<RepoData> {
  const meta: any = await (await gh(`/repos/${repo}`, token, f)).json()
  if (meta.private) throw new RepoError('not_found')

  const first = await gh(`/repos/${repo}/commits?per_page=100&page=1`, token, f)
  const pages: any[][] = [(await first.json()) as any[]]
  const last = lastPage(first.headers.get('link'))
  // Up to 300 commits. For longer histories read the newest page and the two oldest, so the first commit is always seen.
  const extra = last <= 3 ? [2, 3].filter((p) => p <= last) : [last - 1, last]
  const more: any[][] = await Promise.all(extra.map((p) => gh(`/repos/${repo}/commits?per_page=100&page=${p}`, token, f).then((r) => r.json() as Promise<any[]>)))
  pages.push(...more)
  const raw: any[] = pages.flat()
  if (!raw.length) throw new RepoError('empty')

  let totalCommits = raw.length
  if (last > 3) {
    const lastLen = (more[more.length - 1] as any[]).length
    totalCommits = (last - 1) * 100 + lastLen
  }

  const commits: CommitInfo[] = raw
    .map((c) => ({
      sha: c.sha,
      message: String(c.commit?.message ?? '').split('\n')[0].slice(0, 200),
      author: c.commit?.author?.name ?? c.author?.login ?? 'Unknown',
      authorLogin: c.author?.login ?? null,
      authorDate: c.commit?.author?.date,
      committerDate: c.commit?.committer?.date,
      isMerge: (c.parents?.length ?? 0) > 1,
      additions: null as number | null,
      deletions: null as number | null,
      url: c.html_url,
    }))
    .reverse() // GitHub lists newest first; we keep oldest first.

  const picks = pickDetailIndices(commits.length)
  let i = 0
  async function worker() {
    while (i < picks.length) {
      const c = commits[picks[i++]]
      const d: any = await (await gh(`/repos/${repo}/commits/${c.sha}`, token, f)).json()
      const files: any[] = d.files ?? []
      if (files.length && files.length < 300) {
        const kept = files.filter((x) => !LOCK_FILES.test(String(x.filename)))
        c.additions = kept.reduce((n, x) => n + (x.additions ?? 0), 0)
        c.deletions = kept.reduce((n, x) => n + (x.deletions ?? 0), 0)
      } else {
        c.additions = d.stats?.additions ?? 0
        c.deletions = d.stats?.deletions ?? 0
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))

  let contributors = 0
  try {
    const r = await gh(`/repos/${repo}/contributors?per_page=100&anon=1`, token, f)
    if (r.status === 204) contributors = 0
    else contributors = ((await r.json()) as any[]).length
  } catch (e) {
    if (e instanceof RepoError && e.code === 'rate_limited') throw e
    contributors = new Set(commits.map((c) => c.authorLogin ?? c.author)).size
  }

  return {
    fullName: meta.full_name,
    htmlUrl: meta.html_url,
    createdAt: meta.created_at,
    defaultBranch: meta.default_branch,
    commits,
    totalCommits,
    truncated: totalCommits > commits.length,
    contributors,
    fetchedAt: new Date().toISOString(),
  }
}

const cache = new Map<string, { at: number; data: RepoData }>()
const TTL = 10 * 60 * 1000

/** Validates the input, then reads the repo, from a 10-minute cache when possible. */
export async function checkRepo(input: string, token?: string): Promise<{ status: number; json: unknown }> {
  if (!token) return { status: 501, json: { error: 'no_token' } }
  const repo = parseRepo(input)
  if (!repo) return { status: 400, json: { error: 'invalid' } }
  const key = repo.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return { status: 200, json: hit.data }
  try {
    const data = await fetchRepo(repo, token)
    cache.set(key, { at: Date.now(), data })
    return { status: 200, json: data }
  } catch (e) {
    const code: ErrorCode = e instanceof RepoError ? e.code : 'unknown'
    const status = { invalid: 400, not_found: 404, empty: 422, rate_limited: 429, network: 502, no_token: 501, unknown: 500 }[code]
    return { status, json: { error: code } }
  }
}

/** Vercel entry point. */
export default async function handler(
  req: { query?: Record<string, string | string[]> },
  res: { setHeader: (k: string, v: string) => void; status: (n: number) => { json: (v: unknown) => void } },
) {
  const q = req.query?.repo
  const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env
  const r = await checkRepo(Array.isArray(q) ? q[0] : q ?? '', env.GITHUB_TOKEN)
  if (r.status === 200) res.setHeader('Cache-Control', 's-maxage=600')
  return res.status(r.status).json(r.json)
}
