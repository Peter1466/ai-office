// Shows that a changed log is caught: takes the logs a tool has just written, changes their shape in a copy, and looks again.
// node scripts/logs/prove.mjs <folder with node_modules>
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { drive, lookAt, officeEnv, TOOLS } from './drive.mjs'

const rename = (from, to) => row => JSON.parse(JSON.stringify(row).replaceAll(`"${from}":`, `"${to}":`))
const CHANGES = {
  claude: [
    ['nothing changed', row => row, []],
    ['a renamed field: is_error is now isError', rename('is_error', 'isError'), ['steps']],
    ['a new row type around the answers', row => row.type === 'assistant' ? { type: 'envelope', row } : row, ['answer', 'files', 'check', 'steps', 'tokens']],
    ['no token counts', ({ message: { usage, ...message } = {}, ...row }) => ({ ...row, ...(row.type === 'user' || row.type === 'assistant' ? { message } : {}) }), ['tokens']],
  ],
  codex: [
    ['nothing changed', row => row, []],
    ['a renamed field: exit_code is now exitCode', rename('exit_code', 'exitCode'), ['check', 'steps']],
    ['a new row type around the events', row => row.type === 'event_msg' ? { type: 'envelope', payload: row } : row, ['readable', 'answer', 'files']],
    ['no token counts', row => row.payload?.type === 'token_count' ? null : row, ['tokens']],
  ],
}

function changeLogs(folder, change) {
  for (const f of fs.readdirSync(folder, { recursive: true }).filter(f => f.endsWith('.jsonl'))) {
    const file = path.join(folder, f), rows = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => change(JSON.parse(line)))
    fs.writeFileSync(file, rows.filter(Boolean).map(row => JSON.stringify(row) + '\n').join(''))
  }
}

const tools = path.resolve(process.argv[2])
let isProven = true
for (const name of Object.keys(TOOLS)) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'log-watch-prove-'))), home = path.join(root, 'home')
  let done = 0
  const played = await drive(name, { tools, home, onLook: async (moment, want) => {
    if (moment !== 'answered') return
    for (const [words, change, expected] of CHANGES[name]) {
      const copy = path.join(root, `copy${done++}`)
      fs.cpSync(home, copy, { recursive: true, filter: from => !/\.sock$|\/work$/.test(from) })
      changeLogs(path.join(copy, name, name === 'codex' ? 'sessions' : 'projects'), change)
      const broken = (await lookAt(moment, want, { ...officeEnv(copy), IS_COPY: '1' })).map(b => b.part), isRight = expected.length ? expected.every(p => broken.includes(p)) : !broken.length
      isProven &&= isRight
      console.log(`${isRight ? 'ok  ' : 'NOT '} ${name}, ${words}: ${broken.join(', ') || 'nothing broken'}`)
    }
  } }).catch(error => ({ error: error.message }))
  if (done !== CHANGES[name].length) { isProven = false; console.log(`NOT  ${name}: ${played.error || 'the answer was never reached'}`) }
  fs.rmSync(root, { recursive: true, force: true })
}
process.exitCode = isProven ? 0 : 1
