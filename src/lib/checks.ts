/**
 * Buildlog's checks: pure functions from repo history and an event window to a score and verdict.
 * No UI and no network, so they can be run on real repos from a script.
 */
import type { CommitInfo, RepoData } from '../../api/check.ts'
import { dayKey, fmtDuration, fmtLong, num } from './time.ts'

export type Status = 'passed' | 'warning' | 'flagged'
export type Weight = 'high' | 'medium' | 'low'
export type Verdict = 'built' | 'review' | 'before'
export type Position = 'before' | 'inside' | 'grace' | 'after'

export interface EventWindow {
  start: number
  end: number
  graceMin: number
  tz: string
}

export interface CheckResult {
  id: string
  name: string
  weight: Weight
  status: Status
  evidence: string
  /** Set when the check relies on line counts that are known only for some commits. */
  partial?: string
}

export interface AnnotatedCommit extends CommitInfo {
  at: number
  position: Position
}

export interface Analysis {
  checks: CheckResult[]
  score: number
  verdict: Verdict
  commits: AnnotatedCommit[]
  facts: {
    commits: number
    inside: number
    before: number
    after: number
    activeDays: number
    contributors: number
    firstCommit: number
    lastCommit: number
    createdAt: number
  }
  unknownLines: number
}

export const PENALTY: Record<Weight, number> = { high: 30, medium: 15, low: 5 }

export const VERDICT_TEXT: Record<Verdict, string> = {
  built: 'Built during the hackathon',
  review: 'Needs review',
  before: 'Likely built before',
}

export function verdictFor(score: number): Verdict {
  return score >= 80 ? 'built' : score >= 50 ? 'review' : 'before'
}

const pct = (a: number, b: number) => Math.round((a / b) * 100)
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`

export function analyse(data: RepoData, w: EventWindow): Analysis {
  const { start, end, tz } = w
  const graceEnd = end + w.graceMin * 60000
  const year = (t: number) => dayKey(t, tz).slice(0, 4)
  const fmt = (t: number) => fmtLong(t, tz, year(t) !== year(start))

  const commits: AnnotatedCommit[] = data.commits.map((c) => {
    const a = Date.parse(c.authorDate)
    const k = Date.parse(c.committerDate)
    const earliest = Math.min(a, k)
    const latest = Math.max(a, k)
    const position: Position = earliest < start ? 'before' : latest > graceEnd ? 'after' : latest > end ? 'grace' : 'inside'
    return { ...c, at: a, position }
  })

  const created = Date.parse(data.createdAt)
  const before = commits.filter((c) => c.position === 'before')
  const after = commits.filter((c) => c.position === 'after')
  const grace = commits.filter((c) => c.position === 'grace')
  const times = commits.map((c) => c.at)
  const checks: CheckResult[] = []

  // 1. Repo created in the window
  checks.push(
    created >= start
      ? { id: 'created', name: 'Repo created in the window', weight: 'high', status: 'passed', evidence: `The repo was created ${fmt(created)}, after the start.` }
      : { id: 'created', name: 'Repo created in the window', weight: 'high', status: 'flagged', evidence: `The repo was created ${fmt(created)}, ${fmtDuration(start - created)} before the start.` },
  )

  // 2. Nothing before the start
  if (!before.length) {
    checks.push({ id: 'before', name: 'Nothing before the start', weight: 'high', status: 'passed', evidence: `All ${plural(commits.length, 'commit')} are dated at or after the start.` })
  } else {
    const earliest = Math.min(...before.map((c) => Math.min(Date.parse(c.authorDate), Date.parse(c.committerDate))))
    checks.push({
      id: 'before',
      name: 'Nothing before the start',
      weight: 'high',
      status: 'flagged',
      evidence: `${plural(before.length, 'commit is', 'commits are')} dated before the start. The earliest is ${fmt(earliest)}.`,
    })
  }

  // 3. Nothing after the end
  if (!after.length) {
    checks.push({
      id: 'after',
      name: 'Nothing after the end',
      weight: 'low',
      status: 'passed',
      evidence: grace.length
        ? `${plural(grace.length, 'commit lands', 'commits land')} after the end but within the ${w.graceMin}-minute grace period.`
        : 'No commits are dated after the end.',
    })
  } else {
    const latest = Math.max(...after.map((c) => Math.max(Date.parse(c.authorDate), Date.parse(c.committerDate))))
    checks.push({
      id: 'after',
      name: 'Nothing after the end',
      weight: 'low',
      status: 'warning',
      evidence: `${plural(after.length, 'commit is', 'commits are')} dated after the end${w.graceMin ? ' and its grace period' : ''}. The latest is ${fmt(latest)}. Late fixes may be allowed.`,
    })
  }

  // Line counts: merge commits are left out because their stats repeat work from other commits.
  const counted = commits.filter((c) => !c.isMerge && c.additions !== null)
  const unknownLines = commits.filter((c) => !c.isMerge && c.additions === null).length
  const totalAdded = counted.reduce((n, c) => n + (c.additions ?? 0), 0)
  const partial = unknownLines ? `Line counts are known for ${num(counted.length)} of ${plural(commits.filter((c) => !c.isMerge).length, 'commit')}.` : undefined
  const firstCommit = commits.find((c) => !c.isMerge) ?? commits[0]

  // 4. No giant first commit
  if (firstCommit.additions === null || totalAdded === 0 || data.truncated) {
    const why = data.truncated
      ? `The repo has ${num(data.totalCommits)} commits; Buildlog read the newest and oldest ${num(commits.length)}.`
      : 'No lines were added in the commits read.'
    const firstShare = firstCommit.additions !== null && totalAdded ? pct(firstCommit.additions, totalAdded) : 0
    checks.push({
      id: 'first',
      name: 'No giant first commit',
      weight: 'high',
      status: firstShare > 60 ? 'flagged' : 'passed',
      evidence: firstShare > 60 ? `The first commit added ${num(firstCommit.additions ?? 0)} of ${num(totalAdded)} counted lines (${firstShare}%).` : why,
      partial: data.truncated ? why : partial,
    })
  } else {
    const share = pct(firstCommit.additions, totalAdded)
    checks.push({
      id: 'first',
      name: 'No giant first commit',
      weight: 'high',
      status: share > 60 ? 'flagged' : 'passed',
      evidence: `The first commit added ${num(firstCommit.additions)} of ${num(totalAdded)} lines (${share}%).`,
      partial,
    })
  }

  // 5. No single code dump (later commits; the first commit has its own check)
  const later = counted.filter((c) => c.sha !== firstCommit.sha)
  if (!later.length || totalAdded === 0) {
    checks.push({ id: 'dump', name: 'No single code dump', weight: 'medium', status: 'passed', evidence: 'There are no later commits with line counts to compare.', partial })
  } else {
    const big = later.reduce((m, c) => ((c.additions ?? 0) > (m.additions ?? 0) ? c : m))
    const share = pct(big.additions ?? 0, totalAdded)
    checks.push({
      id: 'dump',
      name: 'No single code dump',
      weight: 'medium',
      status: share > 70 ? 'flagged' : 'passed',
      evidence:
        share > 70
          ? `One commit (${fmt(big.at)}) added ${num(big.additions ?? 0)} of ${num(totalAdded)} lines (${share}%).`
          : `The largest later commit added ${num(big.additions ?? 0)} of ${num(totalAdded)} lines (${share}%).`,
      partial,
    })
  }

  // 6. Honest dates
  const DAY = 24 * 3600 * 1000
  const gaps = commits.map((c) => ({ c, gap: Math.abs(Date.parse(c.committerDate) - Date.parse(c.authorDate)) }))
  const off = gaps.filter((g) => g.gap > DAY)
  if (!off.length) {
    checks.push({ id: 'dates', name: 'Honest dates', weight: 'medium', status: 'passed', evidence: 'Author and committer dates are within 24 hours on every commit.' })
  } else {
    const worst = off.reduce((m, g) => (g.gap > m.gap ? g : m))
    checks.push({
      id: 'dates',
      name: 'Honest dates',
      weight: 'medium',
      status: 'flagged',
      evidence: `${plural(off.length, 'commit has', 'commits have')} author and committer dates more than 24 hours apart, up to ${fmtDuration(worst.gap)}. This happens with rebasing or back-dating.`,
    })
  }

  // 7. Steady progress
  const inWindow = commits.filter((c) => c.position === 'inside' || c.position === 'grace')
  const spanMs = inWindow.length ? Math.max(...inWindow.map((c) => c.at)) - Math.min(...inWindow.map((c) => c.at)) : 0
  const windowDays = new Set(inWindow.map((c) => dayKey(c.at, tz))).size
  const steady = windowDays >= 2 || spanMs >= 6 * 3600 * 1000
  checks.push({
    id: 'steady',
    name: 'Steady progress',
    weight: 'low',
    status: steady ? 'passed' : 'warning',
    evidence: inWindow.length
      ? `Commits inside the window span ${fmtDuration(spanMs)} across ${plural(windowDays, 'day')}.`
      : 'No commits fall inside the window.',
  })

  const score = Math.max(0, 100 - checks.filter((c) => c.status !== 'passed').reduce((n, c) => n + PENALTY[c.weight], 0))

  return {
    checks,
    score,
    verdict: verdictFor(score),
    commits,
    facts: {
      commits: data.totalCommits,
      inside: inWindow.length,
      before: before.length,
      after: after.length,
      activeDays: new Set(times.map((t) => dayKey(t, tz))).size,
      contributors: data.contributors,
      firstCommit: Math.min(...times),
      lastCommit: Math.max(...times),
      createdAt: created,
    },
    unknownLines,
  }
}
