// Installs this checkout from git into a throwaway Paseo daemon, as a user would, and expects it to run and to answer. node scripts/load.mjs [project root]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(process.argv[2] || fileURLToPath(new URL('..', import.meta.url)))
const paseo = process.env.PASEO_BIN ? path.resolve(process.env.PASEO_BIN) : 'paseo'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-load-'))
const home = path.join(tmp, 'home'), repo = path.join(tmp, 'repo')
// Nothing may point the CLI at a daemon that is already running, or the office at its real files
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(PASEO|AGENT_OFFICE)_/.test(name)))
// The daemon gets folders of its own, so the office can only see the made-up chat
const user = path.join(tmp, 'user'), claude = path.join(user, 'claude')
// No GitHub login reaches the plugin: no token, and a gh that answers nothing
const noGh = path.join(tmp, 'no-gh')
const daemonEnv = { ...Object.fromEntries(Object.entries(env).filter(([name]) => !/^(GH_|GITHUB_TOKEN$)/.test(name))),
  PATH: `${noGh}${path.delimiter}${env.PATH}`, HOME: user, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: path.join(user, 'codex') }
const run = (file, args, cwd = tmp, vars = daemonEnv) => execFileSync(file, args, { cwd, env: vars, encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] })
const cli = (...args) => run(paseo, [...args, '--home', home])
const chat = '00000000-0000-0000-0000-000000000001', task = 'Tidy the demo shop'

// A live chat as Claude Code writes it; this script's own process id keeps it live
function writeChat() {
  const write = (file, row) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(row) + '\n') }
  write(path.join(claude, 'sessions', chat + '.json'), { pid: process.pid, sessionId: chat, cwd: '/tmp/demo-shop', name: 'Demo shop', startedAt: Date.now(), status: 'idle' })
  write(path.join(claude, 'projects', '-tmp-demo-shop', chat + '.jsonl'), { type: 'user', timestamp: new Date().toISOString(), origin: { kind: 'human' }, promptSource: 'typed', message: { role: 'user', content: task } })
}
// Long enough for a throttled runner
const WAIT = 60_000
function limit(promise, what) {
  let timer
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`${what} took over ${WAIT / 1000} s`)), WAIT) })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

// Asks the running plugin as the app would, through the client library that comes with this very CLI
async function askOffice() {
  const bin = process.env.PASEO_BIN ? paseo : process.env.PATH.split(path.delimiter).map(dir => path.join(dir, paseo)).find(file => fs.existsSync(file))
  let DaemonClient
  try {
    const entry = createRequire(fs.realpathSync(bin)).resolve('@getpaseo/client/internal/daemon-client')
    ;({ DaemonClient } = await import(pathToFileURL(entry).href))
    if (!DaemonClient) throw new Error('it has no DaemonClient')
  } catch (e) { throw new Error(`the Paseo client library was not found next to the CLI, which must be installed with npm, not the app's: ${e.message.split('\n')[0]}`) }
  const { listen } = JSON.parse(cli('daemon', 'status', '--json'))
  if (!listen) throw new Error('the daemon did not say where it listens')
  const client = new DaemonClient({ url: `ws://${listen}/ws`, clientId: 'ci-load', clientType: 'cli' })
  try {
    await limit(client.connect(), 'connecting')
    const ask = (name, input) => limit(client.invokePluginRpc('ai-office', name, input), name)
    // The chat by name: the view "all" sends an idle lead home after a while
    const { people, sessions } = await ask('office.state', { session: chat, isPanel: false })
    const { needs } = await ask('office.count', {})
    const [lead] = people
    const isShown = people.length === 1 && lead.lead && lead.session === chat && lead.recall?.asked.some(a => a.text === task) && sessions.some(s => s.id === chat)
    const seen = { people: people.length, lead: lead?.lead, session: lead?.session, asked: lead?.recall?.asked.map(a => a.text), sessions: sessions.map(s => s.id) }
    console.log(isShown ? 'ok    the office answers with the made-up chat as a person' : `FAIL  the office answered without the made-up chat: ${JSON.stringify(seen)}`)
    const isCounted = Number.isInteger(needs)
    if (!isCounted) console.log(`FAIL  office.count answered with needs ${JSON.stringify(needs)}`)
    const bundle = (await limit(client.getPluginCatalog(), 'the plugin list')).find(p => p.id === 'ai-office')?.clientBundle
    console.log(bundle ? `ok    the page bundle is served (${Math.round(bundle.length / 1024)} KB)` : 'FAIL  no page bundle is served')
    return isShown && isCounted && !!bundle
  } finally { await limit(client.close(), 'closing').catch(e => console.log(`note  ${e.message}`)) }
}

// The files a commit of this checkout would hold, in a repository of their own
for (const name of run('git', ['ls-files', '-z', '-co', '--exclude-standard'], root, env).split('\0').filter(Boolean)) {
  if (!fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile()) continue
  fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true }); fs.copyFileSync(path.join(root, name), path.join(repo, name))
}
const version = run(paseo, ['--version']).trim()
const oldest = JSON.parse(fs.readFileSync(path.join(root, 'paseo-plugin.json'), 'utf8')).requirements.paseo.replace('>=', '')
console.log(`note  Paseo ${version}, the plugin asks for ${oldest} or newer`)
// The locked version in .github/paseo must move with the requirement
if (process.env.IS_OLDEST && version !== oldest) {
  console.log(`FAIL  this run must use Paseo ${oldest}`)
  process.exit(1)
}
for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=ci', '-c', 'user.email=ci@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'checkout']]) run('git', args, repo, env)

let isAnswering = false
try {
  fs.mkdirSync(home)
  fs.mkdirSync(noGh); fs.writeFileSync(path.join(noGh, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  writeChat()
  for (const [key, value] of [['pluginsEnabled', 'true'], ['daemon.listen', '127.0.0.1:0']]) run(paseo, ['daemon', 'config', 'set', key, value, '--home', home])
  cli('daemon', 'start', '--timeout', '60')
  try {
    cli('plugin', 'install', 'file://' + repo)
  } catch (e) { console.log(e.stdout, e.stderr) }
  const plugin = JSON.parse(cli('plugin', 'ls', '--json')).find(p => p.id === 'ai-office')
  const isRunning = plugin?.status === 'running'
  console.log(isRunning ? 'ok    ai-office is running' : `FAIL  ai-office is ${plugin ? plugin.status + ': ' + (plugin.error || '') : 'not installed, see the error above'}`)
  if (isRunning) isAnswering = await askOffice()
  else if (plugin) console.log(cli('plugin', 'logs', 'ai-office'))
} catch (e) {
  console.log(`FAIL  ${e.message}`, e.stdout || '', e.stderr || '')
} finally {
  try { cli('daemon', 'stop', '--force') } catch (e) { console.log(`note  the daemon did not stop: ${e.message}`) }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(isAnswering ? 0 : 1)
