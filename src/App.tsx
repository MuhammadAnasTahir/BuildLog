import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { GithubLogo } from '@phosphor-icons/react'
import { parseRepo, RepoError, type RepoData } from '../api/check.ts'
import { analyse, type EventWindow } from './lib/checks.ts'
import { loadRepo, ERROR_TEXT } from './lib/run.ts'
import { ZONES, fmtLong, zonedToUtc, utcToZoned } from './lib/time.ts'
import { Logo } from './components/Logo.tsx'
import Result from './components/Result.tsx'
import example from './data/example.json'

const REPO_URL = 'https://github.com/MuhammadAnasTahir/BuildLog'
const LENGTHS = [24, 36, 48, 72] as const
type Length = (typeof LENGTHS)[number] | 'custom'

const DEFAULTS = { start: '2026-12-17T22:00', hours: 72 as Length, tz: 'Asia/Karachi' }

function readUrl() {
  const p = new URLSearchParams(location.search)
  const hours = Number(p.get('hours'))
  const end = p.get('end')
  return {
    repo: p.get('repo') ?? '',
    start: p.get('start') ?? DEFAULTS.start,
    tz: ZONES.some((z) => z.id === p.get('tz')) ? p.get('tz')! : DEFAULTS.tz,
    length: (end ? 'custom' : (LENGTHS as readonly number[]).includes(hours) ? hours : DEFAULTS.hours) as Length,
    end: end ?? '',
    grace: Math.max(0, Number(p.get('grace')) || 0),
    example: p.get('example') === '1',
  }
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; step: string }
  | { kind: 'error'; message: string; field?: boolean }
  | { kind: 'done'; data: RepoData; win: EventWindow; isExample: boolean }

export default function App() {
  const initial = useMemo(() => readUrl(), [])
  const [repo, setRepo] = useState(initial.repo)
  const [start, setStart] = useState(initial.start)
  const [tz, setTz] = useState(initial.tz)
  const [length, setLength] = useState<Length>(initial.length)
  const [endLocal, setEndLocal] = useState(initial.end)
  const [grace, setGrace] = useState(String(initial.grace))
  const [state, setState] = useState<State>({ kind: 'idle' })
  const resultRef = useRef<HTMLDivElement>(null)

  const startUtc = zonedToUtc(start, tz)
  const endUtc = length === 'custom' ? zonedToUtc(endLocal, tz) : startUtc + length * 3600 * 1000
  const windowValid = Number.isFinite(startUtc) && Number.isFinite(endUtc) && endUtc > startUtc
  const graceMin = Math.max(0, Math.min(1440, Math.round(Number(grace) || 0)))

  function pickLength(l: Length) {
    if (l === 'custom' && !endLocal && Number.isFinite(endUtc)) setEndLocal(utcToZoned(endUtc, tz))
    setLength(l)
  }

  function writeUrl(r: string) {
    const p = new URLSearchParams()
    p.set('repo', r)
    p.set('start', start)
    if (length === 'custom') p.set('end', endLocal)
    else p.set('hours', String(length))
    p.set('tz', tz)
    if (graceMin) p.set('grace', String(graceMin))
    history.replaceState(null, '', `?${p}`)
  }

  function scrollToResult() {
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }))
  }

  async function run(input: string) {
    const r = parseRepo(input)
    if (!r) return setState({ kind: 'error', message: ERROR_TEXT.invalid, field: true })
    if (!windowValid) return setState({ kind: 'error', message: 'The end must be after the start. Check the dates above.' })
    const win: EventWindow = { start: startUtc, end: endUtc, graceMin, tz }
    writeUrl(r)
    setState({ kind: 'loading', step: `Reading ${r}...` })
    scrollToResult()
    const steps = ['Reading every commit...', 'Counting lines added in each commit...', 'Comparing dates with the event window...']
    let n = 0
    const timer = setInterval(() => setState((s) => (s.kind === 'loading' && n < steps.length ? { kind: 'loading', step: steps[n++] } : s)), 1200)
    try {
      const data = await loadRepo(r)
      setState({ kind: 'done', data, win, isExample: false })
    } catch (e) {
      const code = e instanceof RepoError ? e.code : 'unknown'
      setState({ kind: 'error', message: ERROR_TEXT[code] })
    } finally {
      clearInterval(timer)
    }
  }

  function runExample() {
    const ex = example as unknown as { window: { start: string; hours: number; tz: string }; data: RepoData }
    const s = zonedToUtc(ex.window.start, ex.window.tz)
    setRepo(ex.data.fullName)
    setStart(ex.window.start)
    setTz(ex.window.tz)
    setLength(ex.window.hours as Length)
    setGrace('0')
    const p = new URLSearchParams({ example: '1', start: ex.window.start, hours: String(ex.window.hours), tz: ex.window.tz })
    history.replaceState(null, '', `?${p}`)
    setState({ kind: 'done', data: ex.data, win: { start: s, end: s + ex.window.hours * 3600 * 1000, graceMin: 0, tz: ex.window.tz }, isExample: true })
    scrollToResult()
  }

  function reset() {
    setRepo('')
    setState({ kind: 'idle' })
    history.replaceState(null, '', location.pathname)
    window.scrollTo({ top: 0 })
    requestAnimationFrame(() => document.getElementById('repo')?.focus())
  }

  useEffect(() => {
    if (initial.example) runExample()
    else if (initial.repo) run(initial.repo)
    // Runs once, from the link that opened the page.
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    run(repo)
  }

  const loading = state.kind === 'loading'
  const analysis = useMemo(() => (state.kind === 'done' ? analyse(state.data, state.win) : null), [state])
  const repoError = state.kind === 'error' && state.field

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <a href="/" aria-label="Buildlog home"><Logo /></a>
          <nav className="flex items-center gap-1 sm:gap-4">
            <a href="#how" className="inline-flex min-h-11 items-center px-2 font-medium text-body hover:text-ink">How it works</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 px-2 font-medium text-body hover:text-ink">
              <GithubLogo size={20} aria-hidden="true" />
              <span className="hidden sm:inline">GitHub</span>
              <span className="sr-only sm:hidden">Buildlog on GitHub</span>
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        <section className="pt-10 pb-12 sm:pt-12">
          <h1 className="max-w-4xl text-[32px] leading-tight font-semibold tracking-tight sm:text-5xl sm:leading-[1.1]">Was it really built during the hackathon?</h1>
          <p className="mt-4 max-w-2xl text-lg text-body">Paste a GitHub repo and the event window. Buildlog reads every commit and shows you the evidence.</p>

          <form onSubmit={submit} noValidate className="mt-8 rounded-xl border border-line bg-surface p-4 sm:p-6">
            <div>
              <label htmlFor="repo" className="label">GitHub repo</label>
              <input
                id="repo"
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                aria-describedby={repoError ? 'repo-help repo-error' : 'repo-help'}
                aria-invalid={repoError || undefined}
                className={`field ${repoError ? 'border-flag' : ''}`}
                placeholder="github.com/owner/repo"
              />
              <p id="repo-help" className="help">A public repo link, or just owner/repo.</p>
              {repoError && <p id="repo-error" className="mt-1 text-sm font-medium text-flag">{state.message}</p>}
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="start" className="label">Hackathon start</label>
                <input id="start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="field tnum" aria-describedby="start-help" />
                <p id="start-help" className="help">Read in the time zone you pick.</p>
              </div>
              <div>
                <label htmlFor="tz" className="label">Time zone</label>
                <select id="tz" value={tz} onChange={(e) => setTz(e.target.value)} className="field">
                  {ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                </select>
              </div>
            </div>

            <fieldset className="mt-5">
              <legend className="label">Length</legend>
              <div className="flex flex-wrap gap-2">
                {[...LENGTHS, 'custom' as const].map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={length === l}
                    onClick={() => pickLength(l)}
                    className={`min-h-11 min-w-[calc(33%-0.5rem)] rounded-lg border px-4 font-medium transition-colors duration-150 sm:min-w-0 ${length === l ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-ink hover:border-body'}`}
                  >
                    {l === 'custom' ? 'Custom end' : `${l} hours`}
                  </button>
                ))}
              </div>
              {length === 'custom' && (
                <div className="mt-4 max-w-sm">
                  <label htmlFor="end" className="label">Hackathon end</label>
                  <input id="end" type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} className="field tnum" />
                </div>
              )}
              <p className="tnum mt-3 text-body" aria-live="polite">
                {windowValid ? `Ends ${fmtLong(endUtc, tz)}` : 'Pick an end after the start.'}
              </p>
            </fieldset>

            <div className="mt-5 max-w-xs">
              <label htmlFor="grace" className="label">Grace period (minutes)</label>
              <input id="grace" type="number" min={0} max={1440} inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} className="field tnum" aria-describedby="grace-help" />
              <p id="grace-help" className="help">Commits up to this long after the end still pass.</p>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              <button type="submit" disabled={loading} className="btn-primary">{loading ? 'Checking...' : 'Check repo'}</button>
              <button type="button" onClick={runExample} disabled={loading} className="min-h-11 self-start font-medium text-accent underline-offset-4 hover:underline disabled:opacity-50 sm:self-auto">Try an example</button>
            </div>
            {state.kind === 'error' && !state.field && <p role="alert" className="mt-4 rounded-lg bg-flag-bg px-4 py-3 font-medium text-flag">{state.message}</p>}
          </form>
        </section>

        <div ref={resultRef} className="scroll-mt-4">
          {state.kind === 'loading' && <Skeleton step={state.step} />}
          {state.kind === 'done' && analysis && (
            <div className="pb-12">
              <Result data={state.data} analysis={analysis} win={state.win} isExample={state.isExample} onReset={reset} />
            </div>
          )}
        </div>

        <HowItWorks />
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-8 text-body sm:flex-row sm:justify-between sm:px-6">
          <p>Built for Banao Express 2026 by Muhammad Anas Tahir</p>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-medium text-accent underline-offset-4 hover:underline">Source on GitHub</a>
        </div>
      </footer>
    </div>
  )
}

function Skeleton({ step }: { step: string }) {
  return (
    <div className="pb-12" aria-busy="true">
      <p className="mb-4 text-body" aria-live="polite">{step}</p>
      <div className="flex animate-pulse flex-col gap-6" aria-hidden="true">
        <div className="h-36 rounded-xl border border-line bg-surface" />
        <div className="h-56 rounded-xl border border-line bg-surface" />
        <div className="h-72 rounded-xl border border-line bg-surface" />
      </div>
    </div>
  )
}

const HOW = [
  ['Repo created in the window', 'The repo was created at or after the start.'],
  ['Nothing before the start', 'Every commit is dated at or after the start.'],
  ['Nothing after the end', 'No commit lands after the end and its grace period. This is a warning only, since late fixes may be allowed.'],
  ['No giant first commit', 'The first commit adds 60% or less of all lines added.'],
  ['No single code dump', 'No later commit adds more than 70% of all lines added.'],
  ['Honest dates', 'Each commit’s author and committer dates are within 24 hours. A bigger gap happens with rebasing or back-dating.'],
  ['Steady progress', 'Commits inside the window span at least 2 days or 6 hours.'],
]

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-4 border-t border-line py-12">
      <h2 className="text-2xl font-semibold">How it works</h2>
      <p className="mt-3 max-w-3xl text-body">
        Buildlog reads the repo’s history from GitHub: when it was created and the author and committer dates of up to 300 commits. It counts lines added for up to 40 of them: the first 10, the last 10 and the rest spread evenly. Lock files and merge commits aren’t counted.
      </p>
      <ol className="mt-6 grid gap-4 sm:grid-cols-2">
        {HOW.map(([name, text], i) => (
          <li key={name} className="flex gap-3 rounded-xl border border-line bg-surface p-4 sm:p-6">
            <span className="tnum font-semibold text-accent">{i + 1}</span>
            <div>
              <h3 className="font-semibold">{name}</h3>
              <p className="mt-1 text-body">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-6 max-w-3xl">
        <h3 className="font-semibold">The score</h3>
        <p className="mt-1 text-body">Every repo starts at 100. Each flag takes off 30 (high), 15 (medium) or 5 (low) points. 80 or more reads “Built during the hackathon”, 50 to 79 “Needs review”, and below 50 “Likely built before”.</p>
        <h3 className="mt-6 font-semibold">What it can’t see</h3>
        <p className="mt-1 text-body">History that was force-pushed away, and code copied in from elsewhere through normal-looking commits. Buildlog shows the evidence; the judge decides.</p>
      </div>
    </section>
  )
}
