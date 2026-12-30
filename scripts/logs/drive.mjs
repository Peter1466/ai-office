// Starts one tool in a folder of its own against the fake server and plays the task, looking at the office at each moment.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { startFake } from './fake.mjs'
import { ASKS, HELP, QUESTION, SAYS } from './parts.mjs'

const LOOK = fileURLToPath(new URL('./look.mjs', import.meta.url))
// Three tries with each tool fit in the workflow's step
const MOST = 2 * 60_000
const FAILS = 'node missing.js'
const picks = QUESTION.options.map(label => ({ label, description: `Paint it ${label.toLowerCase()}` }))
const makeStories = own => [
  { name: 'paint', asks: ASKS.paint, steps: [...own.paint, { say: SAYS.paint, hold: 'working' }] },
  // Later than the request that calls it, so a helper that is given the whole chat still plays its own part
  { name: 'help', asks: HELP, steps: [...own.count, { say: 'One door.', hold: 'helper' }] },
  { name: 'helper', asks: ASKS.helper, steps: own.helper, after: SAYS.helper },
  { name: 'pick', asks: ASKS.pick, steps: [own.pick], after: 'Green it is.' },
  { name: 'later', asks: ASKS.later, steps: [own.later], after: 'I go on with the door.' },
  { name: 'stop', asks: ASKS.stop, steps: [{ fail: 400 }] },
]

const claude = {
  moments: ['working', 'answered', 'helper', 'helped', 'question', 'compacted', 'stopped'], steps: 4, entry: '@anthropic-ai/claude-code/cli-wrapper.cjs',
  args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', '--model', 'claude-sonnet-5-6'],
  env: (home, url) => ({ CLAUDE_CONFIG_DIR: path.join(home, 'claude'), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'made-up-key', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_MAX_RETRIES: '0' }),
  stories: work => makeStories({
    paint: [
      { call: 'Read', input: { file_path: path.join(work, 'paint.js') } },
      { call: 'Edit', input: { file_path: path.join(work, 'paint.js'), old_string: 'red', new_string: 'blue' } },
      { call: 'Bash', input: { command: 'npm test', description: 'Run the tests' } },
      { call: 'Bash', input: { command: FAILS, description: 'Run a file that is not there' } },
    ],
    count: [{ call: 'Bash', input: { command: 'ls', description: 'List the files' } }],
    helper: [{ call: 'Agent', input: { description: HELP, prompt: HELP, subagent_type: 'general-purpose', run_in_background: false } }],
    pick: { call: 'AskUserQuestion', input: { questions: [{ question: QUESTION.text, header: 'Colour', multiSelect: false, options: picks }] } },
  }),
  async play({ child, look, until, send }) {
    const ask = async content => { send({ type: 'user', message: { role: 'user', content } }); return until(m => m.type === 'result') }
    child.onMessage(async m => {
      if (m.type !== 'control_request' || m.request?.subtype !== 'can_use_tool') return
      const { input, tool_name } = m.request, isQuestion = tool_name === 'AskUserQuestion'
      if (isQuestion) await look('question')
      const updatedInput = isQuestion ? { ...input, answers: { [QUESTION.text]: QUESTION.options[0] } } : input
      send({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { behavior: 'allow', updatedInput } } })
    })
    await ask(ASKS.paint); await look('answered')
    await ask(ASKS.helper); await look('helped')
    await ask(ASKS.pick)
    await ask('/compact'); await look('compacted')
    await ask(ASKS.stop); await look('stopped')
  },
}

const codex = {
  moments: ['working', 'answered', 'helper', 'helped', 'asked', 'question', 'stopped'], steps: 3, entry: '@openai/codex/bin/codex.js', args: ['app-server'],
  env: (home, url) => {
    const folder = path.join(home, 'codex')
    fs.mkdirSync(folder, { recursive: true })
    // No sandbox of its own: it cannot start inside the one this runs in, and only the fake server gives it commands
    fs.writeFileSync(path.join(folder, 'config.toml'), `model_provider = "fake"
check_for_update_on_startup = false
web_search = "disabled"
approval_policy = "never"
sandbox_mode = "danger-full-access"
[analytics]
enabled = false
[features]
apps = false
plugins = false
[model_providers.fake]
name = "Fake"
base_url = "${url}/v1"
env_key = "FAKE_KEY"
request_max_retries = 0
stream_max_retries = 0
supports_websockets = false
`)
    return { CODEX_HOME: folder, FAKE_KEY: 'made-up-key' }
  },
  stories: work => {
    const run = cmd => ({ script: `const r = await tools.exec_command({ cmd: ${JSON.stringify(cmd)}, workdir: ${JSON.stringify(work)} }); text(r)` })
    return makeStories({
      paint: [{ script: `text(await tools.apply_patch(${JSON.stringify("*** Begin Patch\n*** Update File: paint.js\n@@\n-export const door = 'red'\n+export const door = 'blue'\n*** End Patch\n")}))` }, run('npm test'), run(FAILS)],
      count: [run('ls')],
      helper: [{ call: 'spawn_agent', namespace: 'collaboration', input: { task_name: 'count_the_doors', message: HELP, fork_turns: 'none' } }, { call: 'wait_agent', namespace: 'collaboration', input: { timeout_ms: 60000 } }],
      pick: { call: 'request_user_input', input: { questions: [{ id: 'colour', header: 'Colour', question: QUESTION.text, options: picks }] } },
      later: { call: 'request_user_input_async', input: { questions: [{ title: QUESTION.text, options: QUESTION.options }] } },
    })
  },
  async play({ child, look, until, send, work }) {
    let n = 0
    const call = async (method, params) => { const id = ++n; send({ id, method, params }); const m = await until(m => m.id === id && !m.method); if (m.error) throw new Error(`${method} was refused: ${m.error.message}`); return m.result }
    child.onMessage(async m => {
      if (m.method !== 'item/tool/requestUserInput') return
      await look('question')
      send({ id: m.id, result: { answers: { colour: { answers: [QUESTION.options[0]] } } } })
    })
    await call('initialize', { clientInfo: { name: 'log-watch', title: null, version: '1' }, capabilities: { experimentalApi: true } })
    send({ method: 'initialized' })
    const { thread, model } = await call('thread/start', { cwd: work })
    const ask = async (text, more = {}) => {
      const over = until(m => m.method === 'turn/completed' && m.params.threadId === thread.id)
      await call('turn/start', { threadId: thread.id, input: [{ type: 'text', text, text_elements: [] }], ...more })
      return over
    }
    await ask(ASKS.paint); await look('answered')
    await ask(ASKS.helper); await look('helped')
    await ask(ASKS.later); await look('asked')
    // Codex offers the question that waits only while it plans
    await ask(ASKS.pick, { collaborationMode: { mode: 'plan', settings: { model, reasoning_effort: null, developer_instructions: null } } })
    await ask(ASKS.stop, { collaborationMode: { mode: 'default', settings: { model, reasoning_effort: null, developer_instructions: null } } }); await look('stopped')
  },
}
export const TOOLS = { claude, codex }

// On a Mac the system itself keeps a hand run off the network and out of the home folder
export function boxIn(command, home) {
  if (process.platform !== 'darwin') return command
  const real = JSON.stringify(process.env.HOME)
  const profile = `(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))(deny file-write* (subpath ${real}))(allow file-write* (subpath ${JSON.stringify(home)}))
    ${['.claude', '.codex', 'Library/Keychains'].map(f => `(deny file-read* (subpath ${JSON.stringify(path.join(process.env.HOME, f))}))`).join('')}`
  return ['/usr/bin/sandbox-exec', '-p', profile, ...command]
}

export function lookAt(moment, want, env) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--no-warnings', LOOK, moment, JSON.stringify(want)], { env, stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', d => { out += d }).on('end', () => { try { done(JSON.parse(out.trim().split('\n').at(-1))) } catch { fail(new Error(`the look at "${moment}" gave no answer`)) } })
  })
}
export const officeEnv = home => ({ HOME: home, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), PASEO_HOME: path.join(home, 'paseo'), AGENT_OFFICE_CACHE: path.join(home, 'cache', 'pulls.json'), AGENT_OFFICE_SETTINGS: path.join(home, 'settings.json') })

// Plays the whole task with one tool. "looks" holds each moment that was reached and the parts that were wrong then
export async function drive(name, { tools, home, onLook = async () => {} }) {
  const spec = TOOLS[name], work = path.join(home, 'work'), entry = path.join(tools, 'node_modules', spec.entry), looks = {}
  const version = JSON.parse(fs.readFileSync(path.join(path.dirname(entry), name === 'codex' ? '../package.json' : 'package.json'), 'utf8')).version
  fs.mkdirSync(work, { recursive: true })
  fs.writeFileSync(path.join(work, 'package.json'), JSON.stringify({ name: 'demo', private: true, scripts: { test: 'node test.js' } }))
  fs.writeFileSync(path.join(work, 'paint.js'), "export const door = 'red'\n")
  fs.writeFileSync(path.join(work, 'test.js'), "require('node:fs').writeFileSync('tested', ''); console.log('1 test passed')\n")
  // A tool that was renamed is not a log that can't be read: a moment counts only when its part of the task really happened
  const isPlayed = {
    answered: () => fs.readFileSync(path.join(work, 'paint.js'), 'utf8').includes('blue') && fs.existsSync(path.join(work, 'tested')),
    helped: () => fake.replies.help >= 2 && !fake.notPlayed.has('help') && !fake.notPlayed.has('helper'),
    asked: () => !fake.notPlayed.has('later'),
  }
  const look = async moment => {
    if (isPlayed[moment] && !isPlayed[moment]()) throw new Error(`the task was not played up to "${moment}"`)
    const now = { tool: name, model: fake.model, steps: spec.steps, replies: { ...fake.replies } }
    looks[moment] ??= await lookAt(moment, now, officeEnv(home))
    await onLook(moment, now)
  }
  const fake = await startFake(spec.stories(work), look)
  const env = { HOME: home, PATH: process.env.PATH, TMPDIR: home, LANG: 'en_US.UTF-8', npm_config_update_notifier: 'false', HTTP_PROXY: fake.url, HTTPS_PROXY: fake.url, ALL_PROXY: fake.url, NO_PROXY: '127.0.0.1,localhost', ...spec.env(home, fake.url) }
  const [program, ...args] = boxIn([process.execPath, entry, ...spec.args], home)
  const child = spawn(program, args, { cwd: work, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
  let said = '', stop
  const over = new Promise((_, reject) => { stop = reject })
  over.catch(() => {})
  const listeners = new Set(), timer = setTimeout(() => stop(new Error('it took too long')), MOST)
  child.stderr.on('data', d => { said = (said + d).slice(-2000) })
  child.stdin.on('error', () => {})
  child.on('error', stop).on('exit', code => stop(new Error(`it ended early with code ${code}`)))
  readline.createInterface({ input: child.stdout }).on('line', line => { let m; try { m = JSON.parse(line) } catch { return } for (const hear of [...listeners]) hear(m) })
  child.onMessage = hear => listeners.add(m => hear(m).catch(stop))
  const until = isIt => Promise.race([over, new Promise(done => { const hear = m => { if (isIt(m)) { listeners.delete(hear); done(m) } }; listeners.add(hear) })])
  try {
    await Promise.race([over, spec.play({ child, look, until, work, send: m => child.stdin.write(JSON.stringify(m) + '\n') })])
    return { version, looks, refused: fake.refused, unknown: fake.unknown, error: '' }
  } catch (error) {
    return { version, looks, refused: fake.refused, unknown: fake.unknown, error: `${error.message}${said && `\n${said}`}` }
  } finally {
    clearTimeout(timer); fake.close()
    const gone = child.exitCode !== null || child.signalCode ? null : new Promise(done => child.once('exit', done))
    try { process.kill(-child.pid, 'SIGKILL'); await gone } catch { /* already gone */ }
  }
}
