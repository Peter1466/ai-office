// The daily reading of the newest logs: what reaches the issue, and when it opens and closes: node --test scripts/logs.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PARTS } from './logs/parts.mjs'
import { TITLE, apply, decide, remember } from './logs/report.mjs'
import { compareShapes } from './logs/shapes.mjs'
import { judge } from './logs/judge.mjs'

const DAY = 24 * 60 * 60_000, START = Date.UTC(2026, 0, 10)
const good = (tool, version = '1.2.3') => ({ tool, version, state: 'good', broken: [] })
const bad = (tool, version, ...broken) => ({ tool, version, state: 'bad', broken })
const none = tool => ({ tool, version: '1.2.3', state: 'none', broken: [] })

// A repository with its issues, as gh would show them
function makeRepo() {
  const issues = [], calls = []
  const gh = args => {
    calls.push(args[1])
    const issue = issues.find(i => String(i.number) === args[2]), given = name => args[args.indexOf(name) + 1]
    if (args[1] === 'list') { assert.equal(given('--author'), 'github-actions[bot]'); return JSON.stringify(issues.filter(i => i.isOpen)) }
    if (args[1] === 'create') issues.push({ number: issues.length + 1, title: given('--title'), body: given('--body'), isOpen: true })
    if (args[1] === 'edit') issue.body = given('--body')
    if (args[1] === 'close') Object.assign(issue, { isOpen: false, comment: given('--comment') })
    return ''
  }
  let memory = null
  const run = (day, results) => { calls.length = 0; const now = START + day * DAY; memory = JSON.parse(JSON.stringify(remember(results, memory, now))); const decision = decide(memory, now, 'https://github.com/demo/runs'); apply(decision, gh); return decision.does }
  return { issues, calls, run }
}

test('one issue opens, is rewritten, and closes when both tools are read in full', () => {
  const { issues, calls, run } = makeRepo()
  assert.equal(run(0, [good('claude'), good('codex')]), 'close')
  assert.deepEqual([issues.length, calls], [0, ['list']])
  run(1, [bad('claude', '1.2.4', 'files', 'tokens'), good('codex')])
  assert.equal(issues.length, 1)
  assert.equal(issues[0].title, TITLE)
  for (const words of ['Claude Code 1.2.4', PARTS.files, PARTS.tokens, 'Last read in full: 1.2.3, on 2026-01-10']) assert.ok(issues[0].body.includes(words), words)
  assert.ok(!issues[0].body.includes('Codex'))
  run(2, [bad('claude', '1.2.4', 'files', 'tokens'), good('codex')])
  assert.deepEqual(calls, ['list'], 'the same news is not written twice')
  run(3, [bad('claude', '1.2.5', 'files'), good('codex')])
  assert.deepEqual([issues.length, calls], [1, ['list', 'edit']])
  assert.ok(issues[0].body.includes('1.2.5') && !issues[0].body.includes(PARTS.tokens))
  run(4, [good('claude', '1.2.6'), good('codex')])
  assert.deepEqual([issues[0].isOpen, issues[0].comment], [false, 'Read in full again: Claude Code 1.2.6, Codex 1.2.3.'])
})

test('a day without a result neither opens nor closes the issue, and three do open it', () => {
  const { issues, run } = makeRepo()
  run(0, [good('claude'), good('codex')])
  for (const day of [1, 2]) assert.equal(run(day, day === 1 ? null : [good('claude'), none('codex')]), 'leave')
  assert.equal(run(3, [good('claude'), none('codex')]), 'tell')
  assert.match(issues[0].body, /## Codex\n- The daily check has had no result since 2026-01-10/)
  assert.equal(run(4, [good('claude'), good('codex')]), 'close')
  run(5, [good('claude'), bad('codex', '2.0.0', 'question')])
  assert.equal(run(6, [good('claude'), none('codex')]), 'tell')
  assert.deepEqual(issues.map(i => i.isOpen), [false, true])
})

test('nothing a tool could write reaches the issue', () => {
  const { issues, run } = makeRepo()
  const evil = '@everyone [x](https://example.com)'
  run(0, [{ ...bad('claude', `9.9.9 ${evil}`, 'files', evil), more: evil }, { tool: evil, version: evil, state: 'bad', broken: [evil] }])
  assert.ok(issues[0].body.includes('Claude Code 9.9.9\n'))
  assert.ok(!/everyone|example/.test(issues[0].body))
  for (const results of [{}, 'x', [bad('claude', evil, 'files')], [bad('claude', '1.2.3', evil)], [{ ...good('claude'), broken: ['files'] }]]) assert.equal(remember(results, null, START).claude.isRead, false, JSON.stringify(results))
  const forged = remember(null, { claude: { good: { version: evil, at: evil }, at: START + DAY, bad: { version: evil, broken: [evil] } } }, START).claude
  assert.deepEqual(forged, { good: { version: '', at: 0 }, at: START, bad: { version: '', broken: [] }, isRead: false })
})

test('an issue of somebody else with other words is left alone', () => {
  const calls = []
  apply({ does: 'close', body: 'x' }, args => { calls.push(args[1]); return JSON.stringify([{ number: 7, title: 'Something else', body: '' }]) })
  assert.deepEqual(calls, ['list'])
})

test('a part counts as broken only when two tries saw it, and a task that was not played is no result', () => {
  const all = ['working', 'answered'], saw = (...parts) => ({ looks: { working: [], answered: parts.map(part => ({ part })) }, error: '' }), cut = { looks: { working: [] }, error: 'it took too long' }
  const say = (...tries) => { const { state, broken } = judge(all, tries); return [state, ...broken] }
  assert.deepEqual(say(saw()), ['good'])
  assert.deepEqual(say(saw('files'), saw()), ['good'])
  assert.deepEqual(say(saw('files')), ['none'])
  assert.deepEqual(say(saw('files', 'steps'), saw('files')), ['bad', 'files'])
  assert.deepEqual(say(saw('files'), cut, saw('files')), ['bad', 'files'])
  assert.deepEqual(say(saw('files'), saw('steps'), cut), ['none'])
  assert.deepEqual(say(cut, cut, cut), ['none'])
})

test('new and gone rows and fields are named', () => {
  assert.deepEqual(compareShapes({ user: ['a', 'b'], old: [] }, { user: ['b', 'c'], fresh: ['x'] }), ['new: fresh', 'gone: old', 'new: user.c', 'gone: user.a'])
})
