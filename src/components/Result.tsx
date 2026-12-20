import { useRef, useState } from 'react'
import { CheckCircle, Warning, XCircle, ArrowSquareOut, DownloadSimple, LinkSimple, ArrowCounterClockwise } from '@phosphor-icons/react'
import { toPng } from 'html-to-image'
import type { RepoData } from '../../api/check.ts'
import { VERDICT_TEXT, type Analysis, type EventWindow, type Status, type Verdict } from '../lib/checks.ts'
import { fmtDuration, fmtShort, num, zoneAbbr } from '../lib/time.ts'
import Timeline from './Timeline.tsx'
import Certificate from './Certificate.tsx'

const STATUS: Record<Status, { word: string; Icon: typeof CheckCircle; fg: string; bg: string }> = {
  passed: { word: 'Passed', Icon: CheckCircle, fg: 'text-pass', bg: 'bg-pass-bg' },
  warning: { word: 'Warning', Icon: Warning, fg: 'text-warn', bg: 'bg-warn-bg' },
  flagged: { word: 'Flagged', Icon: XCircle, fg: 'text-flag', bg: 'bg-flag-bg' },
}
const VERDICT_STATUS: Record<Verdict, Status> = { built: 'passed', review: 'warning', before: 'flagged' }

interface Props {
  data: RepoData
  analysis: Analysis
  win: EventWindow
  isExample: boolean
  onReset: () => void
}

export default function Result({ data, analysis, win, isExample, onReset }: Props) {
  const [showAll, setShowAll] = useState(false)
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const cert = useRef<HTMLDivElement>(null)
  const v = STATUS[VERDICT_STATUS[analysis.verdict]]
  const tz = zoneAbbr(win.tz, win.start)
  const f = analysis.facts
  const shown = [...analysis.commits].reverse()

  async function download() {
    if (!cert.current) return
    setSaving(true)
    try {
      const url = await toPng(cert.current, { pixelRatio: 1, width: 1200, height: 630, backgroundColor: '#FFFFFF' })
      const a = document.createElement('a')
      a.href = url
      a.download = `buildlog-${data.fullName.replace('/', '-')}.png`
      a.click()
    } finally {
      setSaving(false)
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(location.href)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="sr-only" aria-live="polite">
        {VERDICT_TEXT[analysis.verdict]}. Score {analysis.score} out of 100 for {data.fullName}.
      </p>

      {/* Verdict */}
      <section className={`rounded-xl border border-line p-4 sm:p-6 ${v.bg}`}>
        {isExample && <p className="mb-3 text-sm text-body">Example result, loaded from saved data.</p>}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className={`flex items-center gap-3 text-3xl font-semibold sm:text-4xl ${v.fg}`}>
              <v.Icon size={36} weight="fill" aria-hidden="true" className="shrink-0" />
              {VERDICT_TEXT[analysis.verdict]}
            </h2>
            <a href={data.htmlUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-lg font-medium text-accent underline-offset-4 hover:underline">
              {data.fullName}
              <ArrowSquareOut size={18} aria-hidden="true" />
              <span className="sr-only">(opens GitHub)</span>
            </a>
            <p className="tnum mt-1 text-body">
              {fmtShort(win.start, win.tz)} to {fmtShort(win.end, win.tz)} {tz}, {fmtDuration(win.end - win.start)}
              {win.graceMin > 0 && `, plus ${win.graceMin} minutes' grace`}
            </p>
          </div>
          <p className="tnum text-ink">
            <span className="text-5xl font-semibold">{analysis.score}</span>
            <span className="text-2xl text-body"> / 100</span>
          </p>
        </div>
      </section>

      {/* Timeline */}
      <Card title="Timeline">
        <Timeline commits={analysis.commits} win={win} />
      </Card>

      {/* Checks */}
      <Card title="Checks">
        <ul className="divide-y divide-line">
          {analysis.checks.map((c) => {
            const s = STATUS[c.status]
            return (
              <li key={c.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                <s.Icon size={24} weight="fill" className={`mt-0.5 shrink-0 ${s.fg}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="font-semibold">{c.name}</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${s.fg} ${s.bg}`}>{s.word}</span>
                  </div>
                  <p className="mt-1 text-body">{c.evidence}</p>
                  {c.partial && <p className="mt-1 text-sm text-body">{c.partial}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>

      {/* Key facts */}
      <Card title="Key facts">
        <dl className="tnum grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3">
          <Fact label="Commits" value={num(f.commits)} />
          <Fact label="Active days" value={num(f.activeDays)} />
          <Fact label="Contributors" value={num(f.contributors)} />
          <Fact label={`First commit (${tz})`} value={fmtShort(f.firstCommit, win.tz)} />
          <Fact label={`Last commit (${tz})`} value={fmtShort(f.lastCommit, win.tz)} />
          <Fact label={`Repo created (${tz})`} value={fmtShort(f.createdAt, win.tz)} />
        </dl>
        {data.truncated && (
          <p className="mt-4 text-sm text-body">
            This repo has {num(data.totalCommits)} commits. Buildlog read the newest 100 and the oldest {num(data.commits.length - 100)}.
          </p>
        )}
      </Card>

      {/* Commits */}
      <Card title="Commits">
        <button type="button" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll} className="min-h-11 font-medium text-accent underline-offset-4 hover:underline">
          {showAll ? 'Hide commits' : `Show all ${num(shown.length)} commits`}
        </button>
        {showAll && (
          <ul className="mt-2 divide-y divide-line">
            {shown.map((c) => {
              const out = c.position === 'before' || c.position === 'after'
              return (
                <li key={c.sha} className="grid gap-1 py-3 sm:grid-cols-[150px_1fr_160px_120px] sm:gap-4">
                  <span className="tnum text-sm text-body sm:text-base">
                    {fmtShort(c.at, win.tz)}
                    {out && <span className="ml-2 rounded-full bg-flag-bg px-2 py-0.5 text-sm font-medium text-flag">{c.position === 'before' ? 'before start' : 'after end'}</span>}
                  </span>
                  <a href={c.url} target="_blank" rel="noreferrer" className="min-w-0 break-words text-ink hover:text-accent hover:underline">{c.message || '(no message)'}</a>
                  <span className="truncate text-sm text-body sm:text-base">{c.author}</span>
                  <span className="tnum text-sm text-body sm:text-right sm:text-base">{c.additions === null ? 'lines unknown' : <><span className="text-pass">+{num(c.additions)}</span> <span className="text-flag">−{num(c.deletions ?? 0)}</span></>}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {/* Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {analysis.verdict === 'built' && (
          <button type="button" onClick={download} disabled={saving} className="btn-primary">
            <DownloadSimple size={20} aria-hidden="true" />
            {saving ? 'Preparing...' : 'Download certificate'}
          </button>
        )}
        <button type="button" onClick={copyLink} className="btn-secondary">
          <LinkSimple size={20} aria-hidden="true" />
          {copied ? 'Link copied' : 'Copy link to this result'}
        </button>
        <button type="button" onClick={onReset} className="btn-secondary">
          <ArrowCounterClockwise size={20} aria-hidden="true" />
          Check another repo
        </button>
      </div>

      {analysis.verdict === 'built' && (
        <div className="pointer-events-none fixed top-0 -left-[2000px]" aria-hidden="true">
          <Certificate ref={cert} repo={data.fullName} win={win} analysis={analysis} checkedAt={Date.parse(data.fetchedAt)} />
        </div>
      )}
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
      <h2 className="mb-4 text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-1 text-sm text-body">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  )
}
