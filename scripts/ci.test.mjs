// What the workflows must hold so that no test stops running unnoticed: node --test scripts/ci.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const SELF = 'scripts/ci.test.mjs'
// Jobs that report without blocking a pull request
const REPORTS = [
  'macs', // main only
  'load-newest', // a new Paseo must not block
  'release', // runs after ok
  'ok', // is the check itself
]

const readLines = name => fs.readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8').split(/\r?\n/).filter(line => !/^\s*#/.test(line))

function readJobs(name) {
  const lines = readLines(name), from = lines.indexOf('jobs:'), jobs = new Map()
  assert.ok(from >= 0, `${name} has no "jobs:" line`)
  let body
  for (const line of lines.slice(from + 1)) {
    if (/^( {4}|$)/.test(line)) { body?.push(line); continue }
    const header = line.match(/^ {2}([\w-]+):\s*(#.*)?$/)
    assert.ok(header, `${name}: this test can't read "${line}" as the start of a job`)
    jobs.set(header[1], body = [])
  }
  assert.ok(jobs.size, `${name}: no job was found`)
  return jobs
}

function readJob(job) {
  const body = readJobs('ci.yml').get(job)
  assert.ok(body, `ci.yml has no job "${job}". If it was renamed, rename it in ${SELF} too`)
  return body.join('\n')
}

function readMatch(text, pattern, what) {
  const found = text.match(pattern)
  assert.ok(found, `${SELF} can't find ${what} in ci.yml`)
  return found[1]
}

const listTested = job => [...readJob(job).matchAll(/node --test (.+)$/gm)].flatMap(found => found[1].split(/\s+/))

test('every test file is run on Linux, Windows and Macs', () => {
  const files = fs.readdirSync(new URL('.', import.meta.url)).filter(file => file.endsWith('.test.mjs')).map(file => `scripts/${file}`)
  assert.ok(files.includes(SELF), 'no test file was found')
  for (const job of ['tests', 'macs']) {
    const run = listTested(job)
    for (const file of files.filter(file => file !== SELF)) assert.ok(run.includes(file), `${file} is never run by "${job}": add it to a "node --test" line of that job in ci.yml`)
  }
  assert.ok(listTested('check').includes(SELF), `add "node --test ${SELF}" to the "check" job`)
})

function assertWhole(parts, where) {
  const count = Number(parts[0]?.split('/')[1])
  assert.ok(count > 0, `${where}: no parts were read`)
  const whole = Array.from({ length: count }, (_, i) => `${i + 1}/${count}`)
  assert.deepEqual([...parts].sort((a, b) => parseInt(a) - parseInt(b)), whole, `${where} must list each of ${whole.join(', ')} once, or tests are skipped or run twice`)
}

test('every system lists all its test parts', () => {
  const tests = readJob('tests')
  assert.doesNotMatch(tests, /^ +(include|exclude):/m, `the "tests" matrix has include or exclude, which ${SELF} does not read yet`)
  assertWhole(readMatch(tests, /^ {8}part: \[(.+)\]$/m, 'the parts of "tests"').split(', '), 'the "part" list of "tests"')
  const systems = new Map()
  for (const [line] of readJob('macs').matchAll(/^ {10}- .*$/gm)) {
    const entry = line.match(/^ +- \{ os: ([\w.-]+), part: (\d+\/\d+) \}$/)
    assert.ok(entry, `${SELF} can't read this line of the "macs" matrix: ${line.trim()}`)
    systems.set(entry[1], [...systems.get(entry[1]) ?? [], entry[2]])
  }
  assert.ok(systems.size, `${SELF} found no system in the "macs" matrix`)
  for (const [system, parts] of systems) assertWhole(parts, `"macs" on ${system}`)
})

const listNeeded = () => readMatch(readJob('ok'), /^ {4}needs: \[(.+)\]$/m, 'the needs of "ok"').split(', ')

test('ok expects one success for each job it needs', () => {
  const results = readMatch(readJob('ok'), /join\(needs\.\*\.result, ' '\) == '([a-z ]+)'/, 'the results "ok" compares').split(' ')
  assert.deepEqual(results, listNeeded().map(() => 'success'), `"ok" needs ${listNeeded().length} jobs, so its string must say "success" that many times`)
})

test('every job is either required by ok or listed as only reporting', () => {
  const needed = listNeeded()
  for (const job of readJobs('ci.yml').keys()) {
    assert.ok(needed.includes(job) || REPORTS.includes(job),
      `job "${job}" is not required by anything: add it to the needs of "ok" (and one "success" to its string), or, if it must not block, to REPORTS in ${SELF} with the reason`)
  }
})

test('every action is pinned to a commit and no checkout keeps its token', () => {
  for (const name of ['ci.yml', 'logs.yml']) {
    const steps = [...readJobs(name).values()].flatMap(body => body.join('\n').split(/^ {6}- /m))
    const uses = readLines(name).filter(line => /\buses:/.test(line))
    assert.ok(uses.length, `${name}: no "uses:" was found`)
    for (const line of uses) assert.match(line, /uses: [\w./-]+@[0-9a-f]{40}( +#.*)?$/, `${name}: pin this action to a full commit SHA: ${line.trim()}`)
    const checkouts = steps.filter(step => step.includes('uses: actions/checkout@'))
    assert.ok(checkouts.length, `${name}: no checkout step was found`)
    for (const step of checkouts) assert.match(step, /^ +persist-credentials: false$/m, `${name}: add "persist-credentials: false" under "with:" of every checkout step`)
  }
})
