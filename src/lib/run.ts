import { fetchRepo, RepoError, type ErrorCode, type RepoData } from '../../api/check.ts'

/**
 * Reads a repo through the server function (which uses a GitHub token).
 * When the server has no token, or isn't there, calls GitHub straight from the browser.
 */
export async function loadRepo(repo: string): Promise<RepoData> {
  let res: Response | null = null
  try {
    res = await fetch(`/api/check?repo=${encodeURIComponent(repo)}`)
  } catch {
    res = null
  }
  if (res && res.ok && res.headers.get('content-type')?.includes('json')) return (await res.json()) as RepoData
  if (res && res.headers.get('content-type')?.includes('json')) {
    const body = (await res.json().catch(() => ({}))) as { error?: ErrorCode }
    if (body.error && body.error !== 'no_token') throw new RepoError(body.error)
  }
  return fetchRepo(repo)
}

export const ERROR_TEXT: Record<ErrorCode, string> = {
  invalid: "That doesn't look like a GitHub link. Try github.com/owner/repo.",
  not_found: "We can't see this repo. It may be private or misspelled. Buildlog only checks public repos.",
  empty: 'This repo has no commits yet.',
  rate_limited: "GitHub's limit for checks has been reached. Try again in a few minutes, or try the example.",
  network: "Couldn't reach GitHub. Check your connection and try again.",
  no_token: "Couldn't reach GitHub. Check your connection and try again.",
  unknown: 'Something went wrong while reading this repo. Try again in a moment.',
}
