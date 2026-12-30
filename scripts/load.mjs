// Installs this checkout from git into a throwaway Paseo daemon, as a user would, and expects it to run. node scripts/load.mjs [project root]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(process.argv[2] || fileURLToPath(new URL('..', import.meta.url)))
const paseo = process.env.PASEO_BIN ? path.resolve(process.env.PASEO_BIN) : 'paseo'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-load-'))
const home = path.join(tmp, 'home'), repo = path.join(tmp, 'repo')
// Nothing may point the CLI at a daemon that is already running
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PASEO_')))
const run = (file, args, cwd = tmp) => execFileSync(file, args, { cwd, env, encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] })
const cli = (...args) => run(paseo, [...args, '--home', home])

// The files a commit of this checkout would hold, in a repository of their own
for (const name of run('git', ['ls-files', '-z', '-co', '--exclude-standard'], root).split('\0').filter(Boolean)) {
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
for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=ci', '-c', 'user.email=ci@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'checkout']]) run('git', args, repo)

let isRunning = false
try {
  fs.mkdirSync(home)
  for (const [key, value] of [['pluginsEnabled', 'true'], ['daemon.listen', '127.0.0.1:0']]) run(paseo, ['daemon', 'config', 'set', key, value, '--home', home])
  cli('daemon', 'start', '--timeout', '60')
  try {
    cli('plugin', 'install', 'file://' + repo)
  } catch (e) { console.log(e.stdout, e.stderr) }
  const plugin = JSON.parse(cli('plugin', 'ls', '--json')).find(p => p.id === 'ai-office')
  isRunning = plugin?.status === 'running'
  console.log(isRunning ? 'ok    ai-office is running' : `FAIL  ai-office is ${plugin ? plugin.status + ': ' + (plugin.error || '') : 'not installed, see the error above'}`)
  if (!isRunning && plugin) console.log(cli('plugin', 'logs', 'ai-office'))
} catch (e) {
  console.log(`FAIL  ${e.message}`, e.stdout || '', e.stderr || '')
} finally {
  try { cli('daemon', 'stop', '--force') } catch (e) { console.log(`note  the daemon did not stop: ${e.message}`) }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}
process.exit(isRunning ? 0 : 1)
