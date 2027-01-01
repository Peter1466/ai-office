// What the workflows must hold so that no test stops running unnoticed: node --test scripts/ci.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pickPart } from './walls-part.mjs'

const SELF = 'scripts/ci.test.mjs'
// Jobs that report without blocking a pull request
const REPORTS = [
  'macs', // main only; a failed Mac test stops a release
  'mac-missed', // main only: reads how macs went
  'mac-again', // main only: tries again what got no machine
  'load-newest', // a new Paseo must not block
  'release', // runs after ok
  'ok', // is the check itself
]

const WORKFLOWS = new URL('../.github/workflows/', import.meta.url)

const readLines = name => fs.readFileSync(new URL(name, WORKFLOWS), 'utf8').split(/\r?\n/).filter(line => !/^\s*#/.test(line))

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

const listSteps = job => readJob(job).split(/^ {6}- /m).slice(1)
const listTested = job => [...listSteps(job).join('\n').matchAll(/node --test (.+)$/gm)].flatMap(found => found[1].split(/\s+/))

test('every test file is run on Linux, Windows and Macs', () => {
  const files = fs.readdirSync(new URL('.', import.meta.url)).filter(file => file.endsWith('.test.mjs')).map(file => `scripts/${file}`)
  assert.ok(files.includes(SELF), 'no test file was found')
  for (const job of ['tests', 'macs']) {
    const run = listTested(job)
    for (const file of files.filter(file => file !== SELF)) assert.ok(run.includes(file), `${file} is never run by "${job}": add it to a "node --test" line of that job in ci.yml, by its full name, on the same line as node --test`)
  }
  assert.ok(listTested('check').includes(SELF), `add "node --test ${SELF}" to the "check" job`)
})

const splitList = text => text.split(',').map(item => item.trim().replace(/^['"]|['"]$/g, ''))
function readParts(job) {
  const body = readJob(job), systems = new Map()
  if (job !== 'macs') {
    assert.doesNotMatch(body, /^ +(include|exclude):/m, `the "${job}" matrix has include or exclude, which ${SELF} does not read yet`)
    const parts = splitList(readMatch(body, /^ {8}part: \[(.+)\]$/m, `the parts of "${job}", on one line as [1/3, 2/3, 3/3],`))
    const listed = job === 'tests' ? readMatch(body, /^ {8}os: \[(.+)\]$/m, 'the systems of "tests", on one line as [a, b],') : readMatch(body, /^ {4}runs-on: (.+)$/m, `the system of "${job}"`)
    for (const system of splitList(listed)) systems.set(system, parts)
  } else {
    for (const [line] of body.matchAll(/^ {10}- .*$/gm)) {
      const entry = line.match(/^ +- \{ os: ([\w.-]+), part: (\d+\/\d+) \}$/)
      assert.ok(entry, `${SELF} can't read this line of the "${job}" matrix: ${line.trim()}`)
      systems.set(entry[1], [...systems.get(entry[1]) ?? [], entry[2]])
    }
  }
  assert.ok(systems.size, `${SELF} found no system in the "${job}" matrix`)
  return systems
}

test('every system is there and lists all its test parts', () => {
  for (const job of ['walls', 'tests', 'macs']) {
    for (const [system, parts] of readParts(job)) {
      const count = Number(parts[0]?.split('/')[1])
      assert.ok(count > 0, `"${job}" on ${system}: no parts were read`)
      const whole = Array.from({ length: count }, (_, i) => `${i + 1}/${count}`)
      assert.deepEqual([...parts].sort((a, b) => parseInt(a) - parseInt(b)), whole, `"${job}" on ${system} must list each of ${whole.join(', ')} once, or checks are skipped or run twice`)
    }
  }
  const tested = [...readParts('tests').keys()], macs = [...readParts('macs').keys()]
  for (const prefix of ['ubuntu-', 'windows-']) assert.ok(tested.some(system => system.startsWith(prefix)), `the "os" list of "tests" has no ${prefix} system`)
  for (const system of ['macos-15', 'macos-15-intel']) assert.ok(macs.includes(system), `"macs" no longer runs on ${system}. If it moved to a newer macOS, change the name in ${SELF}`)
})

test('walls is handed its part, with no condition', () => {
  const step = listSteps('walls').find(step => step.includes('scripts/walls.mjs'))
  assert.equal(step?.trim(), 'run: node scripts/walls.mjs\n        env:\n          WALLS_PART: ${{ matrix.part }}',
    '"walls" must run walls.mjs with WALLS_PART from its matrix and no "if:", or plans are skipped or checked twice')
})

test('the parts of walls hold each plan exactly once', () => {
  const plans = Array.from({ length: 23 }, (_, i) => i)
  for (const parts of [1, 2, 3]) {
    const held = Array.from({ length: parts }, (_, i) => pickPart(plans, `${i + 1}/${parts}`))
    assert.deepEqual(held.flat().sort((a, b) => a - b), plans, `${parts} parts`)
  }
  for (const value of ['', 'x', '0/2', '3/2', '1/2/3']) assert.throws(() => pickPart(plans, value), /must look like/, value)
  assert.throws(() => pickPart([0], '2/2'), /holds none/)
})

test('no condition keeps a test step from running', () => {
  for (const job of ['check', 'tests', 'macs']) {
    const smallest = job === 'check' ? 0 : Math.min(...[...readParts(job).values()].map(parts => parts.length))
    for (const step of listSteps(job).filter(step => /(?:^|^ {8})run:/m.test(step))) {
      const condition = step.match(/(?:^|^ {8})if: (.+)$/m)?.[1]
      if (condition === undefined) continue
      let bare = condition.replace(/^\$\{\{\s*(.*?)\s*\}\}$/, '$1')
      // On Linux the check job builds the page
      if (job === 'tests' && step.includes('run: node scripts/page.mjs')) bare = bare.replace(" && runner.os != 'Linux'", '')
      const part = Number(bare.match(/^startsWith\(matrix\.part, '(\d+)\/'\)$/)?.[1])
      assert.ok(!step.includes('server.test.mjs') && part >= 1 && part <= smallest,
        `"${job}": a step has "if: ${condition}", so it may never run. Only startsWith(matrix.part, 'K/') is allowed, with K a part every system has, and none on server.test.mjs`)
    }
  }
})

test('every pull request checks the Paseo side', () => {
  const step = listSteps('check').find(step => /(?:^|^ {8})run: TABS=1 ONLY=client,icon node scripts\/bench\.mjs panel$/m.test(step))
  assert.ok(step, 'no step of "check" has "run: TABS=1 ONLY=client,icon node scripts/bench.mjs panel", so the Paseo side or the icon is no longer checked')
  assert.doesNotMatch(step, /(?:^|^ {8})(if|continue-on-error):/m, 'the step that checks the Paseo side has "if:" or "continue-on-error:", so it may be skipped or passed over: remove it')
})

test('Macs run on every push to main', () => {
  const condition = readMatch(readJob('macs'), /^ {4}if: (.+)$/m, 'the "if:" of "macs"')
  assert.ok(condition.includes("github.event_name == 'push'") && !condition.includes('false'), `"macs" has "if: ${condition}": it must hold github.event_name == 'push' and no false`)
})

const listNeeded = () => splitList(readMatch(readJob('ok'), /^ {4}needs: \[(.+)\]$/m, 'the needs of "ok" (write it on one line as [a, b])'))

test('ok needs one success for each job, and cannot be skipped or passed over', () => {
  const results = readMatch(readJob('ok'), /join\(needs\.\*\.result, ' '\) == '([a-z ]+)'/, 'the results "ok" compares').split(' ')
  assert.deepEqual(results, listNeeded().map(() => 'success'), `"ok" needs ${listNeeded().length} jobs, so its string must say "success" that many times`)
  assert.match(readJob('ok'), /^ {4}if: \$\{\{ always\(\) \}\}( +#.*)?$/m, '"ok" needs "if: ${{ always() }}": skipped, GitHub takes the required check as passed')
  for (const job of listNeeded()) assert.doesNotMatch(readJob(job), /^ {4}continue-on-error:/m, `"${job}" has continue-on-error, so "ok" passes when it fails: remove it`)
})

test('every job is either required by ok or listed as only reporting', () => {
  const needed = listNeeded()
  for (const job of readJobs('ci.yml').keys()) {
    assert.ok(needed.includes(job) || REPORTS.includes(job),
      `job "${job}" is not in the needs of "ok": add it there (and one "success" to its string), or, if it must not block, to REPORTS in ${SELF} with the reason`)
  }
})

test('every action is pinned to a commit and no checkout keeps its token', () => {
  let pinned = 0
  for (const name of fs.readdirSync(WORKFLOWS).filter(file => /\.ya?ml$/.test(file))) {
    for (const line of readLines(name).filter(line => /\buses:/.test(line) && !/\buses: \.\//.test(line))) {
      assert.match(line, /uses: [\w./-]+@[0-9a-f]{40}( +#.*)?$/, `${name}: pin this action to a full commit SHA: ${line.trim()}`)
      pinned++
    }
    for (const [job, body] of readJobs(name)) {
      const text = body.join('\n'), checkouts = text.match(/uses: actions\/checkout@/g)?.length ?? 0
      const dropped = text.match(/^ +persist-credentials: false( +#.*)?$/gm)?.length ?? 0
      assert.ok(dropped >= checkouts, `${name}, job "${job}": add "persist-credentials: false" under "with:" of every checkout step`)
    }
  }
  assert.ok(pinned, 'no "uses:" was found')
})
