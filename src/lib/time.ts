/** Time-zone helpers on the built-in Intl APIs. */

export interface Zone {
  id: string
  label: string
}

export const ZONES: Zone[] = [
  { id: 'Asia/Karachi', label: 'Pakistan (PKT)' },
  { id: 'UTC', label: 'UTC' },
  { id: 'Asia/Dubai', label: 'Dubai (GST)' },
  { id: 'Asia/Kolkata', label: 'India (IST)' },
  { id: 'Asia/Dhaka', label: 'Bangladesh (BST)' },
  { id: 'Asia/Riyadh', label: 'Saudi Arabia (AST)' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)' },
  { id: 'Europe/London', label: 'London' },
  { id: 'Europe/Berlin', label: 'Central Europe' },
  { id: 'America/New_York', label: 'US Eastern' },
  { id: 'America/Los_Angeles', label: 'US Pacific' },
]

const FIXED: Record<string, string> = {
  'Asia/Karachi': 'PKT',
  UTC: 'UTC',
  'Asia/Dubai': 'GST',
  'Asia/Kolkata': 'IST',
  'Asia/Dhaka': 'BST',
  'Asia/Riyadh': 'AST',
  'Asia/Singapore': 'SGT',
}

/** Short name of the zone at a moment, such as PKT, GMT or EST. */
export function zoneAbbr(tz: string, at: number): string {
  if (FIXED[tz]) return FIXED[tz]
  const locale = tz.startsWith('Europe/London') ? 'en-GB' : 'en-US'
  const part = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: 'short' }).formatToParts(at).find((p) => p.type === 'timeZoneName')
  return part?.value ?? tz
}

function parts(at: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(at)) if (p.type !== 'literal') o[p.type] = Number(p.value)
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number }
}

/** Offset of the zone from UTC at a moment, in milliseconds. */
function offset(at: number, tz: string): number {
  const p = parts(at, tz)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(at / 1000) * 1000
}

/** "2026-12-17T22:00" read in a zone, as a UTC timestamp. NaN when invalid. */
export function zonedToUtc(local: string, tz: string): number {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!m) return NaN
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  let t = guess - offset(guess, tz)
  t = guess - offset(t, tz)
  return t
}

/** A UTC timestamp as "2026-12-17T22:00" in a zone, for datetime-local inputs. */
export function utcToZoned(at: number, tz: string): string {
  const p = parts(at, tz)
  const z = (n: number) => String(n).padStart(2, '0')
  return `${p.year}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`
}

/** Calendar day key in a zone, for counting active days. */
export function dayKey(at: number, tz: string): string {
  return utcToZoned(at, tz).slice(0, 10)
}

/** "Sun 20 Dec, 10:00 PM PKT" */
export function fmtLong(at: number, tz: string, withYear = false): string {
  const d = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(at)
  return `${d.replace(/,/g, '')}, ${fmtTime(at, tz)} ${zoneAbbr(tz, at)}`
}

/** "17 Dec 10:00 PM" without the zone. */
export function fmtShort(at: number, tz: string): string {
  const d = new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(at)
  return `${d} ${fmtTime(at, tz)}`
}

export function fmtTime(at: number, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(at)
}

export function fmtDay(at: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(/,/g, '')
}

/** "3 hours", "2 days 4 hours", "45 minutes" */
export function fmtDuration(ms: number): string {
  const mins = Math.round(Math.abs(ms) / 60000)
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`
  const h = Math.round(mins / 60)
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`
  const d = Math.floor(h / 24)
  if (d >= 730) return `about ${Math.round(d / 365)} years`
  if (d >= 60) return `about ${Math.round(d / 30.4)} months`
  const rh = h % 24
  return `${d} day${d === 1 ? '' : 's'}${rh ? ` ${rh} hour${rh === 1 ? '' : 's'}` : ''}`
}

export const num = (n: number) => n.toLocaleString('en-US')
