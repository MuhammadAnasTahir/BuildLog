import { useState } from 'react'
import type { AnnotatedCommit, EventWindow } from '../lib/checks.ts'
import { dayKey, fmtDay, fmtShort, num, zonedToUtc, zoneAbbr } from '../lib/time.ts'

const W = 1000
const H = 180
const PAD = 24
const AXIS_Y = 120

function radius(c: AnnotatedCommit) {
  if (c.additions === null) return 4
  return Math.min(14, 4 + Math.sqrt(c.additions) / 4)
}

export default function Timeline({ commits, win }: { commits: AnnotatedCommit[]; win: EventWindow }) {
  const [active, setActive] = useState<AnnotatedCommit | null>(null)
  const len = win.end - win.start
  const margin = Math.max(len * 0.1, 3 * 3600 * 1000)
  // Commits far outside are pinned to the edge, with a count.
  const lo = win.start - margin
  const hi = win.end + win.graceMin * 60000 + margin
  const x = (t: number) => PAD + ((Math.min(Math.max(t, lo), hi) - lo) / (hi - lo)) * (W - PAD * 2)
  const earlier = commits.filter((c) => c.at < lo).length
  const later = commits.filter((c) => c.at > hi).length

  // Midnight ticks in the chosen zone.
  const ticks: number[] = []
  const seen = new Set<string>()
  for (let t = lo; t <= hi; t += 3600 * 1000) {
    const k = dayKey(t, win.tz)
    if (!seen.has(k)) {
      seen.add(k)
      const midnight = zonedToUtc(`${k}T00:00`, win.tz)
      if (midnight >= lo && midnight <= hi) ticks.push(midnight)
    }
  }

  const inside = commits.filter((c) => c.position === 'inside' || c.position === 'grace').length
  const before = commits.filter((c) => c.position === 'before').length
  const after = commits.filter((c) => c.position === 'after').length
  const label = `${num(commits.length)} commits, ${num(inside)} inside the window${before ? `, ${num(before)} before the start` : ''}${after ? `, ${num(after)} after the end` : ''}.`
  const tz = zoneAbbr(win.tz, win.start)

  return (
    <div className="relative">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[900px]" role="img" aria-label={label} onMouseLeave={() => setActive(null)}>
          <rect x={x(win.start)} y={24} width={x(win.end) - x(win.start)} height={AXIS_Y - 24} fill="#E6F4EC" rx={4} />
          {win.graceMin > 0 && <rect x={x(win.end)} y={24} width={x(win.end + win.graceMin * 60000) - x(win.end)} height={AXIS_Y - 24} fill="#F0F7F2" />}
          <text x={x(win.start) + 6} y={40} fontSize={16} fill="#1E7A4C" fontWeight={600}>Start {fmtShort(win.start, win.tz)}</text>
          <text x={x(win.end) - 6} y={40} fontSize={16} fill="#1E7A4C" fontWeight={600} textAnchor="end">End {fmtShort(win.end, win.tz)}</text>
          <line x1={PAD} x2={W - PAD} y1={AXIS_Y} y2={AXIS_Y} stroke="#C9CFC7" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={AXIS_Y} y2={AXIS_Y + 6} stroke="#C9CFC7" />
              <text x={x(t) > W - 120 ? x(t) - 4 : x(t) + 4} y={AXIS_Y + 24} fontSize={16} fill="#55615A" textAnchor={x(t) > W - 120 ? "end" : "start"}>{fmtDay(t, win.tz)}</text>
            </g>
          ))}
          {earlier > 0 && <text x={PAD} y={AXIS_Y + 48} fontSize={16} fill="#B42318">{num(earlier)} earlier</text>}
          {later > 0 && <text x={W - PAD} y={AXIS_Y + 48} fontSize={16} fill="#B42318" textAnchor="end">{num(later)} later</text>}
          <text x={W / 2} y={AXIS_Y + 48} fontSize={16} fill="#55615A" textAnchor="middle">Times in {tz}</text>
          {commits.map((c, i) => {
            const out = c.position === 'before' || c.position === 'after'
            const r = radius(c)
            // Stagger nearby dots vertically so bursts stay readable.
            const cy = AXIS_Y - 20 - (i % 4) * 14
            return (
              <circle
                key={c.sha}
                cx={x(c.at)}
                cy={cy}
                r={r}
                fill={out ? '#B42318' : '#1E7A4C'}
                fillOpacity={0.75}
                stroke={active?.sha === c.sha ? '#16201B' : '#FFFFFF'}
                strokeWidth={1.5}
                className="cursor-pointer"
                onMouseEnter={() => setActive(c)}
                onClick={() => setActive(c)}
              />
            )
          })}
        </svg>
      </div>
      <div className="mt-2 min-h-[48px] text-sm text-body" aria-hidden="true">
        {active ? (
          <p>
            <span className="tnum font-semibold text-ink">{fmtShort(active.at, win.tz)} {tz}</span>
            {(active.position === 'before' || active.position === 'after') && <span className="ml-2 font-semibold text-flag">outside</span>}
            <span className="mx-2">·</span>
            {active.message}
            <span className="mx-2">·</span>
            {active.author}
            <span className="mx-2">·</span>
            <span className="tnum">{active.additions === null ? 'lines unknown' : `+${num(active.additions)} / −${num(active.deletions ?? 0)}`}</span>
          </p>
        ) : (
          <p>Hover or tap a dot to see the commit. Bigger dots added more lines.</p>
        )}
      </div>
    </div>
  )
}
