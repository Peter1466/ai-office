// @ts-nocheck
// The only place that starts git: it reads, off the network, and runs no program a repository's settings name.
import os from 'node:os'
import { run } from './run.ts'

const READS = ['worktree list', 'for-each-ref', 'reflog show', 'config --null --name-only --get-regexp', 'rev-parse', 'status', 'ls-files', 'rev-list']
const AT_ONCE = 4, LIMIT = 5000, MOST_OUTPUT = 64 * 1024 * 1024
// The last two make git look at every sign that a file changed, whatever the repository says
const SETTINGS = [['core.fsmonitor', 'false'], ['core.hooksPath', os.devNull], ['core.checkStat', 'default'], ['core.trustctime', 'true']]
const BLANK = { clean: '', smudge: '', process: '', required: 'false' }

const isRead = args => READS.some(read => `${args.join(' ')} `.startsWith(read + ' '))
const fail = doubt => Object.assign(new Error('git gave no answer to trust'), { doubt })

// Nothing inherited may point git at another repository
function makeEnv(filters) {
  const settings = [...SETTINGS, ...filters.flatMap(name => Object.entries(BLANK).map(([key, value]) => [`filter.${name}.${key}`, value]))]
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))),
    GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_ALLOW_PROTOCOL: 'none', LC_ALL: 'C',
    GIT_CONFIG_COUNT: String(settings.length), ...Object.fromEntries(settings.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])),
  }
}

let running = 0
const queue = []
function startNext() {
  while (running < AT_ONCE && queue.length) { running++; queue.shift()() }
}

// What git printed, or an error whose "doubt" says why there is no answer. "until" is on the clock of performance.now()
export function askGit(folder, args, { until = Infinity, filters = [], isUrgent = false, isNoneFine = false } = {}) {
  if (!isRead(args)) throw new Error(`AI Office does not run git ${args[0]}`)
  return new Promise((resolve, reject) => {
    const start = () => {
      const end = (error, out = '', err = '') => {
        running--; startNext()
        // git config exits 1 when nothing matched
        if (isNoneFine && error?.code === 1 && !out && !err) return resolve('')
        if (error?.killed && !error.code) return reject(fail('slow'))
        if (error || err) return reject(fail('git'))
        resolve(out)
      }
      const left = Math.min(LIMIT, Math.floor(until - performance.now()))
      if (left <= 0) return end({ killed: true })
      // Started at home, never in the repository, where Windows would look for programs first
      const options = { cwd: os.homedir(), env: makeEnv(filters), timeout: left, killSignal: 'SIGKILL', maxBuffer: MOST_OUTPUT, windowsHide: true }
      try { run('git', ['--no-pager', '-C', folder, ...args], options, end) } catch (error) { end(error) }
    }
    if (isUrgent) queue.unshift(start); else queue.push(start)
    startNext()
  })
}
