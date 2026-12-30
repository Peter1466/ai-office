// Turns the result of a reading into one issue: opened when a tool can't be read in full, rewritten while that lasts, closed when
// all is good again. The result comes from a job that ran the tools, so nothing of it is trusted but known names and numbers.
// node scripts/logs/report.mjs <result.json> <memory.json>
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { PARTS } from './parts.mjs'

const NAMES = { claude: 'Claude Code', codex: 'Codex' }
export const TITLE = 'AI Office can\'t read the newest logs in full'
// Runs start at odd minutes, so the third day is counted from its middle
const SILENT_AFTER = 2.5 * 24 * 60 * 60_000
const readFile = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const readVersion = text => /^\d{1,6}\.\d{1,6}\.\d{1,6}/.exec(String(text))?.[0] || ''
const readTime = at => Number.isSafeInteger(at) && at > 0 ? at : 0
const listParts = broken => Array.isArray(broken) ? Object.keys(PARTS).filter(part => broken.includes(part)) : []
const sayDay = at => new Date(at).toISOString().slice(0, 10)

function readResult(results, tool) {
  const found = Array.isArray(results) ? results.find(r => r?.tool === tool) : null, broken = listParts(found?.broken), version = readVersion(found?.version)
  const isResult = !!version && (found.state === 'good' ? !broken.length : found.state === 'bad' && broken.length > 0)
  return { state: isResult ? found.state : 'none', version, broken }
}

// What is known of each tool after this run: its last good version, when it last gave a result, and what is broken now
export function remember(results, memory, now) {
  return Object.fromEntries(Object.keys(NAMES).map(tool => {
    const was = memory?.[tool] || {}, is = readResult(results, tool)
    const kept = { good: { version: readVersion(was.good?.version), at: readTime(was.good?.at) }, at: Math.min(readTime(was.at) || now, now), bad: was.bad ? { version: readVersion(was.bad.version), broken: listParts(was.bad.broken) } : null }
    if (is.state === 'none') return [tool, { ...kept, isRead: false }]
    if (is.state === 'good') return [tool, { good: { version: is.version, at: now }, at: now, bad: null, isRead: true }]
    return [tool, { ...kept, at: now, bad: { version: is.version, broken: is.broken }, isRead: true }]
  }))
}

// "leave" is said while something is not known, so an open issue is never closed on a guess
export function decide(known, now, runs = '') {
  const sections = Object.entries(NAMES).flatMap(([tool, name]) => {
    const { good, at, bad } = known[tool], lastGood = good.version ? `Last read in full: ${good.version}, on ${sayDay(good.at)}.` : 'No version was read in full yet.'
    const isSilent = now - at >= SILENT_AFTER
    if (!bad && !isSilent) return []
    return [[`## ${name}${bad ? ` ${bad.version}` : ''}`, ...(bad ? bad.broken.map(part => `- ${PARTS[part]}`) : []), ...(isSilent ? [`- The daily check has had no result since ${sayDay(at)}. The runs say why.`] : []), '', lastGood].join('\n')]
  })
  if (sections.length) return { does: 'tell', body: ['A daily check runs the newest versions against a made-up model and reads their logs with the office\'s own code.', ...sections, `${runs && `[The daily runs](${runs}). `}This issue is kept up to date and closes by itself.`].join('\n\n') }
  const isAllGood = Object.values(known).every(k => k.isRead)
  return isAllGood ? { does: 'close', body: `Read in full again: ${Object.entries(NAMES).map(([tool, name]) => `${name} ${known[tool].good.version}`).join(', ')}.` } : { does: 'leave', body: '' }
}

export function apply({ does, body }, gh) {
  // Only an issue this workflow opened, whatever others call theirs
  const [open] = JSON.parse(gh(['issue', 'list', '--state', 'open', '--author', 'github-actions[bot]', '--limit', '100', '--json', 'number,title,body'])).filter(i => i.title === TITLE)
  if (does === 'tell' && !open) return gh(['issue', 'create', '--title', TITLE, '--body', body])
  if (does === 'tell' && open.body.trim() !== body.trim()) return gh(['issue', 'edit', String(open.number), '--body', body])
  if (does === 'close' && open) return gh(['issue', 'close', String(open.number), '--comment', body])
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [resultFile, memoryFile] = process.argv.slice(2), now = Date.now(), known = remember(readFile(resultFile), readFile(memoryFile), now)
  const decision = decide(known, now, process.env.RUNS_URL)
  console.log(decision.does, decision.body)
  if (!process.env.IS_DRY) apply(decision, args => execFileSync('gh', args, { encoding: 'utf8' }))
  // After the issue, so a failed call is tried again from the same memory
  fs.writeFileSync(memoryFile, JSON.stringify(known))
}
