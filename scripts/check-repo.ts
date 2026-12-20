/**
 * Runs Buildlog's checks on a real repo from the terminal.
 * Usage: npm run check-repo -- owner/repo [start=2026-12-17T22:00] [hours=72] [tz=Asia/Karachi] [--save path]
 * Reads GITHUB_TOKEN from the environment when set.
 */
import { writeFileSync } from 'node:fs'
import { fetchRepo, parseRepo } from '../api/check.ts'
import { analyse, VERDICT_TEXT } from '../src/lib/checks.ts'
import { zonedToUtc } from '../src/lib/time.ts'

const args = process.argv.slice(2)
const saveAt = args.indexOf('--save')
const savePath = saveAt >= 0 ? args.splice(saveAt, 2)[1] : null
const [input, startLocal = '2026-12-17T22:00', hours = '72', tz = 'Asia/Karachi'] = args
const repo = parseRepo(input ?? '')
if (!repo) throw new Error('Give a GitHub repo, like owner/repo.')

const data = await fetchRepo(repo, process.env.GITHUB_TOKEN)
const start = zonedToUtc(startLocal, tz)
const a = analyse(data, { start, end: start + Number(hours) * 3600_000, graceMin: 0, tz })
console.log(`${data.fullName}: ${VERDICT_TEXT[a.verdict]} (${a.score}/100), ${data.commits.length} commits read`)
for (const c of a.checks) console.log(`  [${c.status}] ${c.name}: ${c.evidence}${c.partial ? ` (${c.partial})` : ''}`)
if (savePath) {
  writeFileSync(savePath, JSON.stringify({ window: { start: startLocal, hours: Number(hours), tz }, data }, null, 2) + '\n')
  console.log(`Saved ${savePath}`)
}
