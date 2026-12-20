import { forwardRef } from 'react'
import type { Analysis, EventWindow } from '../lib/checks.ts'
import { fmtLong, fmtDuration, num } from '../lib/time.ts'
import { Logo } from './Logo.tsx'

interface Props {
  repo: string
  win: EventWindow
  analysis: Analysis
  checkedAt: number
}

/** A 1200x630 card for sharing. States what Buildlog checked, nothing more. */
const Certificate = forwardRef<HTMLDivElement, Props>(function Certificate({ repo, win, analysis, checkedAt }, ref) {
  const f = analysis.facts
  return (
    <div ref={ref} className="flex h-[630px] w-[1200px] flex-col justify-between bg-surface p-16 text-ink" style={{ border: '2px solid #E3E6E1' }}>
      <div className="flex items-center justify-between">
        <Logo size={40} />
        <p className="text-xl text-body">Checked {fmtLong(checkedAt, win.tz, true)}</p>
      </div>
      <div>
        <p className="text-2xl font-medium text-pass">Built during the hackathon</p>
        <p className="mt-3 text-6xl font-semibold tracking-tight">{repo}</p>
        <p className="mt-6 text-2xl text-body">
          {fmtLong(win.start, win.tz, true)} to {fmtLong(win.end, win.tz, true)} ({fmtDuration(win.end - win.start)})
        </p>
      </div>
      <div className="flex items-end justify-between border-t border-line pt-8">
        <div className="tnum flex gap-16">
          <Stat value={`${analysis.score} / 100`} label="score" />
          <Stat value={num(f.commits)} label="commits" />
          <Stat value={num(f.activeDays)} label={f.activeDays === 1 ? 'active day' : 'active days'} />
        </div>
        <p className="text-xl text-body">Verified with Buildlog · {location.host || 'buildlog'}</p>
      </div>
    </div>
  )
})

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="text-4xl font-semibold">{value}</p>
      <p className="mt-1 text-xl text-body">{label}</p>
    </div>
  )
}

export default Certificate
