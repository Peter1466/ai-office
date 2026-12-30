// Measures the server on made-up chats. node scripts/measure-server.mjs [chats=8] [seconds=120] [project root] [helpers per chat] [MB per chat]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import child from 'node:child_process'
import { Session } from 'node:inspector/promises'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'
import { printProfile } from './bench/profile.mjs'

const [chats = '8', seconds = '120', project = fileURLToPath(new URL('..', import.meta.url)), helpers = '30', megabytes = '20'] = process.argv.slice(2), root = path.resolve(project)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-measure-')), at = (...parts) => path.join(home, ...parts)
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))
Object.assign(process.env, { CLAUDE_CONFIG_DIR: at('claude'), CODEX_HOME: at('codex'), PASEO_HOME: at('paseo'), AGENT_OFFICE_CACHE: at('cache', 'pulls.json'), AGENT_OFFICE_SETTINGS: at('settings.json') })

const DAY = 24 * 3600_000, started = Date.now() - DAY
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const filler = 'const total = items.reduce((sum, item) => sum + item.price, 0)\n'
let count = 0
// One step of work as Claude logs it: a call with its usage, and the result
function makeStep(time, cwd) {
  const n = ++count, id = `toolu_${n}`, stamp = new Date(time).toISOString(), kind = n % 5
  const [name, input] = kind === 0 ? ['Edit', { file_path: `${cwd}/src/file${n % 40}.ts`, old_string: filler, new_string: filler + filler }]
    : kind === 1 ? ['Bash', { command: n % 25 === 1 ? 'npm test' : `sed -n 1,80p src/file${n % 40}.ts`, description: 'Look at a file' }] : ['Read', { file_path: `${cwd}/src/file${n % 40}.ts` }]
  const message = { id: `msg_${n}`, model: 'claude-opus-5-6', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 4, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 900, output_tokens: 240 } }
  return [{ type: 'assistant', timestamp: stamp, cwd, message }, { type: 'user', timestamp: stamp, cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: filler.repeat(20 + n % 120) }] } }].map(row => JSON.stringify(row) + '\n').join('')
}
function writeLog(file, bytes, from, cwd) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const out = fs.openSync(file, 'w'), first = { type: 'user', timestamp: new Date(from).toISOString(), cwd, origin: { kind: 'human' }, message: { role: 'user', content: 'Please make the total in the basket right, tests included' } }
  let size = fs.writeSync(out, JSON.stringify(first) + '\n')
  while (size < bytes) size += fs.writeSync(out, makeStep(from += 20_000, cwd))
  fs.closeSync(out)
}
const logs = []
for (let i = 0; i < Number(chats); i++) {
  const id = `chat-${i}`, cwd = at('work', `project-${i}`), log = at('claude', 'projects', `project-${i}`, id + '.jsonl')
  write(path.join(cwd, '.git', 'HEAD'), 'ref: refs/heads/main\n')
  writeLog(log, Number(megabytes) * 1024 * 1024, started, cwd); logs.push([log, cwd])
  write(at('claude', 'sessions', id + '.json'), JSON.stringify({ pid: process.pid, sessionId: id, cwd, name: `Chat ${i}`, startedAt: started, status: i % 4 === 3 ? 'idle' : 'busy' }))
  write(at('paseo', 'agents', 'made-up', id + '.json'), JSON.stringify({ id: `agent-${i}`, provider: 'claude', title: `Chat ${i}`, createdAt: new Date(started).toISOString(), updatedAt: new Date().toISOString(), persistence: { sessionId: id } }))
  for (let k = 0; k < Number(helpers); k++) {
    const file = log.slice(0, -6) + `/subagents/agent-${i}-${k}`, isAtWork = k < 2
    writeLog(file + '.jsonl', 300 * 1024, started, cwd)
    write(file + '.meta.json', JSON.stringify({ agentType: 'executor', description: `Part ${k}`, finished: !isAtWork }))
    if (isAtWork) logs.push([file + '.jsonl', cwd])
    else fs.utimesSync(file + '.jsonl', new Date(started + 3600_000), new Date(started + 3600_000))
  }
}

// What is started, read and written, counted at Node's own doors
const seen = { programs: {}, stats: 0, folders: 0, wrote: 0, saves: 0 }
const wrap = (on, name, note) => { const was = on[name]; on[name] = function (...args) { note(args); return was.apply(this, args) } }
wrap(child, 'execFile', ([file]) => { seen.programs[file] = (seen.programs[file] || 0) + 1 })
wrap(fs, 'statSync', () => seen.stats++); wrap(fs, 'readdirSync', () => seen.folders++)
wrap(fs.promises, 'stat', () => seen.stats++); wrap(fs.promises, 'readdir', () => seen.folders++)
for (const [on, name] of [[fs, 'writeFileSync'], [fs.promises, 'writeFile']]) wrap(on, name, ([file, data]) => { if (String(file).startsWith(at('cache'))) { seen.saves++; seen.wrote += Buffer.byteLength(data) } })
syncBuiltinESMExports()

const sleep = ms => new Promise(done => setTimeout(done, ms)), readCpu = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000 }
const until = async isTrue => { while (!isTrue()) await sleep(20) }
const { officeState } = await import(path.join(root, 'server/office.ts')), { opened, tallies } = await import(path.join(root, 'server/scan.ts'))
let cpu = readCpu(), from = performance.now()
const reading = officeState('all')
const first = performance.now() - from
await until(() => opened.size && [...opened.values()].every(o => o.isRead))
console.log(`${chats} chats, ${tallies.size} logs, ${reading.people.length} people, reply ${Math.round(JSON.stringify(reading).length / 1024)} KB`)
console.log(`first reading ${first.toFixed(0)} ms; all logs read after ${((performance.now() - from) / 1000).toFixed(1)} s with ${(readCpu() - cpu).toFixed(0)} ms of CPU`)
await sleep(2500)

// Reads once a second, as the open panel does, with every busy chat writing now and then, or nobody at all
async function watch(label, isWorking) {
  Object.assign(seen, { programs: {}, stats: 0, folders: 0, wrote: 0, saves: 0 })
  const took = [], profiler = process.env.PROFILE ? new Session() : null
  if (profiler) { profiler.connect(); await profiler.post('Profiler.enable'); await profiler.post('Profiler.start') }
  cpu = readCpu()
  for (let s = 0; s < Number(seconds); s++) {
    if (isWorking) for (const [i, [log, cwd]] of logs.entries()) if ((s + i) % 4 === 0) fs.appendFileSync(log, makeStep(Date.now(), cwd))
    from = performance.now(); officeState('all'); took.push(performance.now() - from)
    await sleep(1000)
  }
  const spent = readCpu() - cpu
  took.sort((a, b) => a - b)
  console.log(`${label}: ${(spent / Number(seconds)).toFixed(1)} ms CPU a second; a reading ${took[took.length >> 1].toFixed(1)} ms, slowest ${took.at(-1).toFixed(1)} ms; a second: ${Math.round(seen.stats / Number(seconds))} files looked at, ${Math.round(seen.folders / Number(seconds))} folders; cache written ${seen.saves} times, ${(seen.wrote / 1e6).toFixed(1)} MB; programs ${JSON.stringify(seen.programs)}`)
  if (profiler) printProfile((await profiler.post('Profiler.stop')).profile, Number(seconds))
}
await watch('at work', true)
await sleep(6000)
await watch('all quiet', false)
global.gc?.()
console.log(`memory ${Math.round(process.memoryUsage().rss / 1e6)} MB, heap ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`)
process.exit(0)
