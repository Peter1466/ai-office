// Has the newest Claude Code and Codex play a fixed task against a fake server and reads their logs with the office's own code:
// node scripts/logs/run.mjs <folder with node_modules> [--out result.json] [--keep] [--write]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { drive, TOOLS } from './drive.mjs'
import { PARTS } from './parts.mjs'
import { compareShapes, listUnread, readKnown, readShapes, writeKnown } from './shapes.mjs'

const [tools, ...rest] = process.argv.slice(2), isKeeping = rest.includes('--keep'), isWriting = rest.includes('--write')
const out = rest.includes('--out') && rest[rest.indexOf('--out') + 1], TRIES = 2
if (!tools) throw new Error('Name the folder the tools were installed in')
const say = line => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n') }

// "none" is no result: the tool did not start, or the task did not get to its end
function judge(name, { looks, error }) {
  const broken = [...new Set(Object.values(looks).flat().map(b => b.part))]
  return { broken, state: broken.length ? 'bad' : error || TOOLS[name].moments.some(m => !looks[m]) ? 'none' : 'good' }
}

const known = readKnown(), results = []
for (const name of Object.keys(TOOLS)) {
  let result, played
  // A slow runner can miss once, so only what is wrong twice counts
  for (let i = 0; i < TRIES && result?.state !== 'good'; i++) {
    const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `log-watch-${name}-`)))
    try {
      played = await drive(name, { tools: path.resolve(tools), home })
      result = { tool: name, version: played.version, ...judge(name, played) }
      if (result.state === 'good') { const shapes = readShapes(name, home); played.notes = [...compareShapes(known[name] || {}, shapes), ...listUnread(name, shapes)]; if (isWriting) known[name] = shapes }
    } catch (error) { played = { looks: {}, refused: [], error: error.message }; result = { tool: name, version: '', state: 'none', broken: [] } }
    if (isKeeping) console.log(`kept ${home}`); else fs.rmSync(home, { recursive: true, force: true })
  }
  results.push(result)
  say(`### ${name} ${result.version}: ${{ good: 'read in full', bad: 'not read in full', none: 'no result' }[result.state]}`)
  for (const part of result.broken) say(`- ${PARTS[part]}`)
  for (const note of played.notes || []) say(`- note, ${note}`)
  // Only for whoever reads this run: what the tools say never leaves it
  for (const [moment, broken] of Object.entries(played.looks)) for (const b of broken) console.log(`  ${moment}: ${b.part}, saw ${JSON.stringify(b.saw).slice(0, 600)}`)
  if (played.refused.length) console.log(`  tried to reach ${[...new Set(played.refused)].join(', ')}, and was refused`)
  if (played.error) console.log(`  ${played.error}`)
}
if (isWriting) writeKnown(known)
if (out) fs.writeFileSync(out, JSON.stringify(results))
process.exitCode = results.some(r => r.state === 'none') ? 1 : 0
