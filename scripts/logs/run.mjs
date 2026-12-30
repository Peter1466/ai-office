// Has the newest Claude Code and Codex play a fixed task against a fake server and reads their logs with the office's own code:
// node scripts/logs/run.mjs <folder with node_modules> [--out result.json] [--keep] [--write]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { drive, TOOLS } from './drive.mjs'
import { judge } from './judge.mjs'
import { PARTS } from './parts.mjs'
import { compareShapes, listUnread, readKnown, readShapes, writeKnown } from './shapes.mjs'

const [tools, ...rest] = process.argv.slice(2), isKeeping = rest.includes('--keep'), isWriting = rest.includes('--write')
const out = rest.includes('--out') && rest[rest.indexOf('--out') + 1], TRIES = 3
if (!tools) throw new Error('Name the folder the tools were installed in')
const say = line => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n') }

const known = readKnown(), results = []
for (const [name, { moments }] of Object.entries(TOOLS)) {
  const tries = []
  let result = { state: 'none', broken: [] }, notes = []
  while (tries.length < TRIES && result.state === 'none') {
    const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `log-watch-${name}-`)))
    let played
    try { played = await drive(name, { tools: path.resolve(tools), home }) } catch (error) { played = { version: '', looks: {}, refused: [], unknown: 0, error: error.message } }
    tries.push(played); result = judge(moments, tries)
    if (result.state === 'good') try {
      const shapes = readShapes(name, home)
      notes = [...compareShapes(known[name] || {}, shapes), ...listUnread(name, shapes)]
      if (isWriting) known[name] = shapes
    } catch (error) { console.log(`  the row types could not be compared: ${error.name}`) }
    if (isKeeping) console.log(`kept ${home}`); else try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { console.log('  a temporary folder was left behind') }
    // Only for whoever reads this run: what the tools say never leaves it. As JSON, so no line of it is a command to GitHub
    for (const [moment, broken] of Object.entries(played.looks)) for (const b of broken) console.log(`  ${moment}: ${b.part}, saw ${JSON.stringify(b.saw).slice(0, 600)}`)
    if (played.refused.length) console.log(`  tried to reach ${JSON.stringify([...new Set(played.refused)])}, and was refused`)
    if (played.unknown) console.log(`  requests that fit no part of the task: ${played.unknown}`)
    if (played.error) console.log(`  ${JSON.stringify(played.error)}`)
  }
  const version = tries.at(-1).version
  results.push({ tool: name, version, ...result })
  say(`### ${name} ${version}: ${{ good: 'read in full', bad: 'not read in full', none: 'no result' }[result.state]}`)
  for (const part of result.broken) say(`- ${PARTS[part]}`)
  for (const note of notes) say(`- note, ${note}`)
}
if (isWriting) writeKnown(known)
if (out) fs.writeFileSync(out, JSON.stringify(results))
// At once, as something a tool left behind could hold this open
process.exit(results.some(r => r.state === 'none') ? 1 : 0)
