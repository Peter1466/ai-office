// Installs this checkout from git into a throwaway Paseo daemon, as a user would, and expects it to run and to answer, also after an update from the newest release. node scripts/load.mjs [project root]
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
const chat = '00000000-0000-0000-0000-000000000001', task = 'Tidy the demo shop', nickname = 'Shop keeper'
const author = ['-c', 'user.name=ci', '-c', 'user.email=ci@localhost', '-c', 'commit.gpgsign=false']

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
async function askPlugin(use) {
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
    return await use((name, input) => limit(client.invokePluginRpc('ai-office', name, input), name), client)
  } finally { await limit(client.close(), 'closing').catch(e => console.log(`note  ${e.message}`)) }
}

// The made-up chat must be the one person and be listed; gives the name it is listed by
async function readChat(ask) {
  // The chat by name: the view "all" sends an idle lead home after a while
  const { people, sessions } = await ask('office.state', { session: chat, isPanel: false })
  const [lead] = people, listed = sessions.find(s => s.id === chat)
  const isShown = people.length === 1 && lead.lead && lead.session === chat && lead.recall?.asked.some(a => a.text === task) && !!listed
  const seen = { people: people.length, lead: lead?.lead, session: lead?.session, asked: lead?.recall?.asked.map(a => a.text), sessions: sessions.map(s => s.id) }
  console.log(isShown ? 'ok    the office answers with the made-up chat as a person' : `FAIL  the office answered without the made-up chat: ${JSON.stringify(seen)}`)
  return { isShown, name: listed?.name }
}

async function checkAnswers(ask, client) {
  const { isShown } = await readChat(ask)
  const { needs } = await ask('office.count', {})
  const isCounted = Number.isInteger(needs)
  if (!isCounted) console.log(`FAIL  office.count answered with needs ${JSON.stringify(needs)}`)
  const bundle = (await limit(client.getPluginCatalog(), 'the plugin list')).find(p => p.id === 'ai-office')?.clientBundle
  console.log(bundle ? `ok    the page bundle is served (${Math.round(bundle.length / 1024)} KB)` : 'FAIL  no page bundle is served')
  return isShown && isCounted && !!bundle
}

function isPluginRunning() {
  const plugin = JSON.parse(cli('plugin', 'ls', '--json')).find(p => p.id === 'ai-office')
  const isRunning = plugin?.status === 'running'
  console.log(isRunning ? 'ok    ai-office is running' : `FAIL  ai-office is ${plugin ? plugin.status + ': ' + (plugin.error || '') : 'not installed, see the error above'}`)
  if (!isRunning && plugin) console.log(cli('plugin', 'logs', 'ai-office'))
  return isRunning
}

function installPlugin() {
  try {
    cli('plugin', 'install', 'file://' + repo)
  } catch (e) { console.log(e.stdout, e.stderr) }
  return isPluginRunning()
}

// The tree of the highest v<x.y.z> tag of the public repository, however this checkout was cloned
function fetchRelease(url) {
  const git = (...args) => run('git', args, repo, { ...env, GIT_TERMINAL_PROMPT: '0' })
  try {
    const tags = git('ls-remote', '--tags', '--refs', url).match(/v\d+\.\d+\.\d+$/gm)
    const tag = tags?.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
    if (!tag) throw new Error('it has no release tag')
    git('fetch', '-q', '--depth', '1', url, `refs/tags/${tag}`)
    return { tag, tree: git('rev-parse', 'FETCH_HEAD^{tree}').trim() }
  } catch (e) { throw new Error(`the newest release could not be fetched from ${url}: ${(e.stderr || e.message).trim().split('\n')[0]}`) }
}

// Installs the newest release with settings of its own, then updates it to this checkout, as a user would
async function checkUpdate() {
  const git = (...args) => run('git', [...author, ...args], repo, env).trim()
  const { version: current, repository } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const { tag, tree } = fetchRelease(repository.url.replace('git+', '')), mark = `${current}+update`
  const commit = (of, ...parents) => git('commit-tree', of, ...parents, '-m', 'load')
  const release = commit(tree)
  git('update-ref', 'refs/heads/release', release); git('symbolic-ref', 'HEAD', 'refs/heads/release')
  cli('plugin', 'remove', 'ai-office')
  fs.rmSync(path.join(user, '.cache'), { recursive: true, force: true })
  fs.mkdirSync(path.join(user, '.config', 'agent-office'), { recursive: true })
  fs.writeFileSync(path.join(user, '.config', 'agent-office', 'settings.json'), JSON.stringify({ nicknames: { 'Demo shop': nickname }, checkUpdates: false }))
  console.log(`note  now the release ${tag}, to be updated to this checkout`)
  if (!installPlugin() || !await askPlugin(async ask => (await readChat(ask)).name === nickname)) {
    console.log(`FAIL  ${tag} does not show the chat by its nickname, so the update can't be judged`)
    return false
  }
  // A mark in the throwaway copy only: a pull request that raises no version would otherwise report the release's
  const file = path.join(repo, 'server', 'version.ts')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/".+"/, `"${mark}"`)); git('add', 'server/version.ts')
  git('update-ref', 'refs/heads/release', commit(git('write-tree'), '-p', release))
  cli('plugin', 'update', 'ai-office', '--yes')
  if (!isPluginRunning()) return false
  return askPlugin(async ask => {
    const { rows } = await ask('office.setup', {})
    const found = rows.find(r => r.id === 'office')?.found ?? ''
    const isNew = found.startsWith(`Version ${mark}.`)
    console.log(isNew ? `ok    the update runs this checkout (version ${mark})` : `FAIL  the update does not run this checkout: ${found.split(' ').slice(0, 2).join(' ')}`)
    const { isShown, name } = await readChat(ask)
    const isKept = name === nickname
    console.log(isKept ? `ok    the settings of ${tag} still count: the chat is called ${name}` : `FAIL  the settings of ${tag} are lost: the chat is called ${name}, not ${nickname}`)
    return isNew && isShown && isKept
  })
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
for (const args of [['init', '-q'], ['add', '-A'], [...author, 'commit', '-qm', 'checkout']]) run('git', args, repo, env)

let isGood = false
try {
  fs.mkdirSync(home)
  fs.mkdirSync(noGh); fs.writeFileSync(path.join(noGh, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  writeChat()
  for (const [key, value] of [['pluginsEnabled', 'true'], ['daemon.listen', '127.0.0.1:0']]) run(paseo, ['daemon', 'config', 'set', key, value, '--home', home])
  cli('daemon', 'start', '--timeout', '60')
  isGood = installPlugin() && await askPlugin(checkAnswers) && await checkUpdate()
} catch (e) {
  console.log(`FAIL  ${e.message}`, e.stdout || '', e.stderr || '')
} finally {
  try { cli('daemon', 'stop', '--force') } catch (e) { console.log(`note  the daemon did not stop: ${e.message}`) }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(isGood ? 0 : 1)
