// Data-side rules of the office, checked on invented transcripts: node --test scripts/server.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'office test-'))
process.on('exit', () => fs.rmSync(HOME, { recursive: true, force: true }))
process.env.CLAUDE_CONFIG_DIR = path.join(HOME, 'claude')
process.env.PASEO_HOME = path.join(HOME, 'paseo')
process.env.AGENT_OFFICE_CACHE = path.join(HOME, 'cache', 'pulls.json')
process.env.AGENT_OFFICE_SETTINGS = path.join(HOME, 'config', 'settings.json')
const STANDING = '11111111-2222-3333-4444-555555555555'
const BASE = { show: ['demo'], nicknames: { demo: 'Demo' }, standingTeams: [STANDING], cannotMerge: ['acme/locked'] }
// No argument removes the file; text is written as it is
function configure(value) {
  const file = process.env.AGENT_OFFICE_SETTINGS
  if (value === undefined) return fs.rmSync(file, { force: true })
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
}
configure(BASE)
const SERVER = process.env.AGENT_OFFICE_SERVER || fileURLToPath(new URL('../server', import.meta.url))
const load = name => import(pathToFileURL(path.join(SERVER, name)).href)
const { officeState, officeSummary } = await load('office.ts')
const { officeRpc } = await import(new URL('../shared/office.ts', import.meta.url).href)
const { nextStep, readPr } = await load('github.ts')
const { isAboutCard, cardWarnings } = await load('attention.ts')
const { databaseOf } = await load('describe.ts')
const { mask } = await load('text.ts')
const github = await load('github.ts')

const MINUTE = 60_000
const ago = minutes => new Date(Date.now() - minutes * MINUTE).toISOString()
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
const lines = rows => rows.map(r => JSON.stringify(r) + '\n').join('')
const sleep = ms => new Promise(r => setTimeout(r, ms))

const asked = (text, extra = {}) => ({ type: 'user', timestamp: ago(extra.ago ?? 40), origin: { kind: 'human' }, promptSource: 'typed', message: { role: 'user', content: text }, ...extra })
const said = (text, extra = {}) => ({ type: 'assistant', timestamp: ago(extra.ago ?? 39), message: { id: extra.id || 'msg-' + Math.random(), model: 'claude-opus-5-6', stop_reason: 'end_turn', usage: extra.usage, content: [{ type: 'text', text }] } })
const called = (id, name, input, minutes = 1) => ({ type: 'assistant', timestamp: ago(minutes), message: { id: 'msg-' + id, model: 'claude-sonnet-5-6', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } })
const result = (id, content = 'fine', isError = false, minutes = 1) => ({ type: 'user', timestamp: ago(minutes), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } })

let made = 0
// A live session with its own transcript and, when asked, a team of subagents
function makeSession(rows, { status = 'idle', team = {}, name, id: fixed } = {}) {
  made++
  const id = fixed || `00000000-0000-0000-0000-${String(made).padStart(12, '0')}`
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo'), file = path.join(dir, id + '.jsonl')
  write(path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions', id + '.json'), JSON.stringify({ pid: process.pid, sessionId: id, cwd: '/tmp/demo', name: name || `Demo ${made}`, startedAt: Date.now() - 3600_000, status }))
  write(file, lines(rows))
  for (const [name, member] of Object.entries(team)) {
    write(path.join(dir, id, 'subagents', `agent-${name}.meta.json`), JSON.stringify({ agentType: member.type || 'executor', description: member.task || 'Invented task' }))
    write(path.join(dir, id, 'subagents', `agent-${name}.jsonl`), lines(member.rows))
  }
  return { id, file, add: (...more) => fs.appendFileSync(file, lines(more)), read: () => { const r = officeState(id); return { ...r, needs: r.needs.filter(n => n.person === id) } } }
}
async function until(session, check) {
  for (let i = 0; i < 100; i++) { const r = session.read(); if (check(r)) return r; await sleep(20) }
  return session.read()
}

test('a prose question stays through notifications and clears when the user answers', () => {
  const s = makeSession([asked('Start'), said('I looked at both.\n\n**Should I open the pull request now?**')])
  const [need] = s.read().needs
  assert.equal(need.kind, 'reply')
  assert.equal(need.text, 'Should I open the pull request now?')
  assert.equal(need.context, 'I looked at both.')
  s.add({ type: 'user', timestamp: ago(5), origin: { kind: 'task-notification' }, promptSource: 'system', message: { role: 'user', content: '<task-notification>done</task-notification>' } })
  s.add(said('The background job finished.', { ago: 4 }))
  s.add({ type: 'user', timestamp: ago(3), isMeta: true, origin: { kind: 'peer' }, promptSource: 'system', message: { role: 'user', content: 'A teammate reports.' } })
  s.add({ type: 'attachment', timestamp: ago(3), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task-notification>again</task-notification>' } })
  s.add(called('t1', 'Read', { file_path: '/tmp/demo/a' }), result('t1'))
  assert.equal(s.read().needs.length, 1)
  s.add(asked('Yes, open it', { ago: 0 }))
  assert.equal(s.read().needs.length, 0)
})

test('a statement is not a question, and a question asked mid-step is not waiting', () => {
  assert.equal(makeSession([asked('Start'), said('Why did it fail? The index was stale.\n\nI fixed it.')]).read().needs.length, 0)
  const busy = makeSession([asked('Start'), said('Is it the index?'), called('t2', 'Read', { file_path: '/tmp/demo/a' })], { status: 'busy' })
  assert.equal(busy.read().needs.length, 0)
  const wentOn = makeSession([asked('Start'), said('Is it the index?'), called('t3', 'Read', { file_path: '/tmp/demo/a' }), result('t3')])
  assert.equal(wentOn.read().needs.length, 0)
})

test('a message queued while busy answers the question', () => {
  const s = makeSession([asked('Start'), said('Which one?')])
  assert.equal(s.read().needs.length, 1)
  s.add({ type: 'attachment', timestamp: ago(1), attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'The first' } })
  assert.equal(s.read().needs.length, 0)
})

test('AskUserQuestion, plan approval and permission waits are needs, oldest first', () => {
  const ask = makeSession([asked('Start'), called('q1', 'AskUserQuestion', { questions: [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Red' }, { label: 'Blue' }] }] }, 3)])
  const plan = makeSession([asked('Start'), called('p1', 'ExitPlanMode', { plan: 'Step one' }, 9)])
  const hold = makeSession([asked('Start'), called('b1', 'Bash', { command: 'rm -r build', description: 'Remove the build folder' }, 2)], { status: 'waiting' })
  const needs = officeState('all').needs.filter(n => [ask, plan, hold].some(s => n.person === s.id))
  assert.deepEqual(needs.map(n => n.kind), ['plan', 'question', 'permission'])
  assert.deepEqual(needs[1].options, ['Red', 'Blue'])
  assert.equal(needs[2].text, 'Allow this? Remove the build folder')
  assert.equal(ask.read().people[0].blocker.kind, 'you')
})

test('tokens are counted once per message.id, and cost comes from the Paseo record', async () => {
  const usage = { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 7 }
  const s = makeSession([asked('Start', { ago: 10 }), said('a', { id: 'm1', usage, ago: 9 }), said('b', { id: 'm1', usage, ago: 9 }), said('c', { id: 'm1', usage, ago: 8 }), said('d', { id: 'm2', usage, ago: 7 })])
  write(path.join(process.env.PASEO_HOME, 'agents', 'demo', 'agent-1.json'), JSON.stringify({ id: 'agent-1', persistence: { sessionId: s.id }, sessionMetrics: [{ label: 'Cost', value: '$1.25' }] }))
  const [lead] = (await until(s, r => r.people[0].tokens)).people
  assert.deepEqual(lead.tokens, { input: 30, cached: 200, output: 14 })
  assert.equal(Math.round(lead.busyMs / MINUTE), 3)
  assert.equal(lead.cost, '$1.25')
  assert.equal(lead.agentId, 'agent-1')
})

test('two writers of one file warn; a reader and a failed write do not', async () => {
  const touch = (id, name, file, isError = false) => ({ rows: [called(id, name, { file_path: file }), result(id, 'x', isError), called(id + 'n', 'Read', { file_path: '/tmp/demo/next' })] })
  const s = makeSession([asked('Start')], { status: 'busy', team: {
    one: touch('w1', 'Edit', '/tmp/demo/shared.go'), two: touch('w2', 'Write', '/tmp/demo/shared.go'),
    three: touch('w3', 'Write', '/tmp/demo/read.go'), four: touch('w4', 'Read', '/tmp/demo/read.go'), five: touch('w5', 'Edit', '/tmp/demo/read.go', true),
  } })
  const r = await until(s, r => r.warnings.length && r.people.every(p => p.tokens))
  const same = r.warnings.filter(w => w.kind === 'same-file')
  assert.equal(same.length, 1)
  assert.match(same[0].text, /shared\.go/)
  assert.equal(same[0].people.length, 2)
})

test('a production write warns; staging and a production read do not', async () => {
  const run = (id, command) => ({ rows: [called(id, 'Bash', { command }), result(id)] })
  const s = makeSession([asked('Start')], { team: {
    prod: run('d1', 'mysql -h main.abc.rds.amazonaws.com -e "delete from songs where id = 1"'),
    staging: run('d2', 'mysql -h staging-main.abc.rds.amazonaws.com -e "delete from songs where id = 1"'),
    read: run('d3', 'mysql -h main.abc.rds.amazonaws.com -e "select * from songs"'),
  } })
  const r = await until(s, r => r.people.every(p => p.tokens))
  assert.deepEqual(r.warnings.filter(w => w.kind === 'prod-write').map(w => w.people[0]), ['agent-prod'])
})

test('a long foreground step is stuck; a background or ordinary run is not', () => {
  const kinds = (input, minutes, name = 'Bash') => makeSession([asked('Start'), called('s' + made, name, input, minutes)], { status: 'busy' }).read()
  const stuck = kinds({ command: 'make everything' }, 20)
  assert.equal(stuck.people[0].blocker.text, 'Stuck 20m')
  assert.equal(stuck.warnings.filter(w => w.kind === 'stuck').length, 1)
  assert.equal(kinds({ command: 'go test ./...', run_in_background: true }, 90).people[0].blocker, null)
  assert.equal(kinds({ command: 'go test ./...', timeout: 600000 }, 12).people[0].blocker, null)
  assert.equal(kinds({ command: 'go test ./...', timeout: 1800000 }, 25).people[0].blocker, null)
  assert.equal(kinds({ description: 'Review it' }, 60, 'Agent').people[0].blocker, null)
})

test('an idle lead with working subagents waits for them', () => {
  const s = makeSession([asked('Start'), said('They are on it.')], { team: { busy: { rows: [called('k1', 'Read', { file_path: '/tmp/demo/a' })] } } })
  const { people } = s.read()
  assert.equal(people[0].blocker.kind, 'agent')
  assert.deepEqual(people[0].blocker.on, ['agent-busy'])
  assert.match(people[0].blocker.text, /^Waiting for .*Builder$/)
  assert.equal(people[1].blocker, null)
})

test('three failures in a row warn; refusals and a success in between do not', () => {
  const tries = (texts) => ({ rows: texts.flatMap((text, i) => [called(`f${made}-${i}-${text}`, 'Bash', { command: 'make' }), result(`f${made}-${i}-${text}`, text, text !== 'ok')]).concat(called('open' + Math.random(), 'Read', { file_path: '/tmp/demo/a' })) })
  const s = makeSession([asked('Start')], { status: 'busy', team: {
    failing: tries(['Exit code 1', 'Exit code 2', 'Exit code 1']),
    refused: tries(['This command requires approval', 'This command requires approval', 'Permission for this action was denied']),
    mended: tries(['Exit code 1', 'Exit code 1', 'ok', 'Exit code 1']),
  } })
  assert.deepEqual(s.read().warnings.filter(w => w.kind === 'failing').map(w => w.people[0]), ['agent-failing'])
})

test('each pull request gets its next step and whose move it is', () => {
  const pr = (over = {}) => ({ url: 'https://github.com/o/app/pull/1', state: 'open', checks: 'pass', review: 'waiting', ...over })
  const is = (value, turn, next) => { assert.equal(value.turn, turn); assert.match(value.next, next) }
  is(nextStep(pr({ state: 'merged', checks: 'fail' })), 'nobody', /Merged/)
  is(nextStep(pr({ state: 'closed' })), 'nobody', /Closed/)
  is(nextStep(pr({ checks: 'fail', state: 'draft' })), 'agent', /failing checks/)
  is(nextStep(pr({ review: 'changes' })), 'agent', /requested changes/)
  is(nextStep(pr({ review: 'changes' }), ['ann']), 'reviewer', /ann to review again/)
  is(nextStep(pr({ state: 'draft' })), 'you', /Mark it ready/)
  is(nextStep(pr({ checks: 'running' })), 'ci', /Waiting for CI/)
  is(nextStep(pr({ review: 'approved' })), 'you', /^Ready to merge$/)
  is(nextStep(pr({ review: 'approved', url: 'https://github.com/acme/locked/pull/1' })), 'reviewer', /ask a reviewer/)
  is(nextStep(pr(), ['ann', 'bob']), 'reviewer', /Waiting on ann, bob/)
  is(nextStep(pr(), [], ['cat']), 'reviewer', /Waiting on cat/)
  is(nextStep(pr()), 'you', /Ask someone/)
  const read = readPr('https://github.com/o/app/pull/2', { number: 2, title: 't', state: 'OPEN', reviewRequests: [{ login: 'ann' }, { login: 'copilot-pull-request-reviewer' }], updatedAt: '2026-01-02T00:00:00Z' })
  assert.deepEqual(read.reviewers, ['ann'])
  assert.equal(read.updatedAt, Date.parse('2026-01-02T00:00:00Z'))
})

test('a card is covered only by a pull request that declares it, and not by the session\'s own', () => {
  const declares = body => isAboutCard({ title: 'fix: x', body }, '3.4')
  assert.ok(declares('## Ticket\nlink\n\nCard 3.4 of the tracker.'))
  assert.ok(declares('Master bug. Card 3.4 of the tracker.'))
  assert.ok(!declares('Card 3.41 of the tracker.'))
  assert.ok(!declares('This follows card 3.4 of the tracker.'))
  assert.ok(!declares('Card 3.4 is not affected.'))
  const builder = { id: 'b', name: 'Builder', task: 'Build card 3.4 fix' }, open = { number: 9, url: 'u9', title: 'Card 3.4: x' }
  assert.equal(cardWarnings([builder], [open], new Set(), 1)[0].url, 'u9')
  assert.equal(cardWarnings([builder], [open], new Set(['u9']), 1).length, 0)
})

test('secrets are masked in needs, warnings and the summary', () => {
  const secrets = ['hunter2secret', 'ghp_abcdefghijklmnopqrstuvwx', 'Sup3rPass', 'urlpass99']
  const s = makeSession([asked('Start'), said(`The login is password=${secrets[0]} and mysql -u a -p${secrets[2]} x.\n\nShall I use ${secrets[1]} on mysql://app:${secrets[3]}@db.local?`)])
  const [need] = s.read().needs, text = JSON.stringify(need) + officeSummary(s.id).text
  assert.match(officeSummary(s.id).text, /Shall I use/)
  for (const secret of secrets) assert.ok(!text.includes(secret), secret)
})

test('a hidden chat lists its question after the watched ones, and none of its people', () => {
  const hidden = makeSession([asked('Start'), said('Shall I send it?', { ago: 90 })], { name: 'Some other chat', team: { quiet: { rows: [called('h1', 'Read', { file_path: '/tmp/demo/a' })] } } })
  const watched = makeSession([asked('Start'), said('Shall I push it?', { ago: 1 })])
  const r = officeState('all'), mine = r.needs.filter(n => [hidden.id, watched.id].includes(n.person))
  assert.deepEqual(mine.map(n => [n.session, n.isOther, n.agentId]), [['Demo', false, ''], ['Some other chat', true, '']])
  assert.equal(r.needs.findIndex(n => n.isOther), r.needs.length - 1)
  assert.ok(!r.sessions.some(x => x.id === hidden.id))
  assert.ok(!r.people.some(p => p.session === hidden.id))
  assert.equal(officeState(watched.id).needs.filter(n => n.person === hidden.id).length, 1)
})

const need = (text, extra) => makeSession([asked('Start'), said(text)], extra).read().needs[0]

test('a question anywhere in the last paragraph, or just before its options, is a need', () => {
  const found = {
    'Both pass. Should I merge it? I would wait for the second approval.': 'Should I merge it?',
    'Which colour do you want?\n\n1. Red\n2. Blue': 'Which colour do you want?',
    'Should I post it?\n\nI recommend posting it today.': 'Should I post it?',
    'Do you want the fix?\n\n- yes\n- no\n\nMy recommendation: yes.': 'Do you want the fix?',
    'Done. **Want me to push?** The branch is ready.': 'Want me to push?',
  }
  for (const [text, question] of Object.entries(found)) assert.equal(need(text)?.text, question, text)
  const around = need('Both pass. Should I merge it? I would wait.')
  assert.equal(around.context, 'Both pass. I would wait.')
  const none = [
    'Here is the draft.\n\n> Could you add a test?',
    'The log says:\n\n```\nretry? [y/N]\n```',
    'He asked "is it safe?" and I answered yes.',
    'The check is `ok ? a : b` in the code. Done.',
    'Draft comment: “Why is this nil?” It is posted.',
    '| step | ok? |\n|---|---|\n| a | yes |',
    'Why did it fail? The index was stale.\n\nI fixed it.',
    'Should I do it?\n\nI did it anyway and it passed.',
  ]
  for (const text of none) assert.equal(need(text), undefined, text)
})

test('a standing teammate with a call still pending is not resting', () => {
  const id = STANDING
  const s = makeSession([asked('Start')], { id, status: 'busy', team: { slow: { type: 'oh-my-claudecode:executor', rows: [called('z1', 'Bash', { command: 'make' }, 40)] } } })
  const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', id, 'subagents', 'agent-slow.jsonl'), old = new Date(Date.now() - 40 * MINUTE)
  fs.utimesSync(file, old, old)
  const [, member] = officeState(s.id).people
  assert.equal(member.status, 'working')
  assert.equal(member.blocker?.kind, 'stuck')
})

test('only a write that a mysql or psql call makes on its own production host counts', () => {
  const PROD = 'main.abc.rds.amazonaws.com', STAGE = 'staging-main.abc.rds.amazonaws.com'
  const writes = [
    `mysql -h ${PROD} -e "delete from songs where id = 1"`,
    `mysql -h ${PROD} db <<'SQL'\nSELECT 1;\nUPDATE songs SET a = 1;\nSQL`,
    `mysql -h ${PROD} -e "LOAD DATA LOCAL INFILE 'a.csv' INTO TABLE t"`,
    `H=${PROD}; echo "insert into t values (1)" | mysql -h "$H" db`,
    `psql -h ${PROD} -c "truncate table t"`,
    `mysql -h ${STAGE} -e "select 1" && mysql -h ${PROD} -e "drop table t"`,
    `echo "delete from t" | docker exec -i db mysql -h ${PROD} app`,
    `Q() { mysql -h ${PROD} "$@"; }; Q -e "delete from t"`,
    `cat > a.sql <<'E'\nupdate t set a = 1;\nE\nmysql -h ${PROD} db < a.sql`,
    `# ${PROD}\neval "$(cat env)"; mysql -h $C -e "delete from t"`,
  ]
  for (const command of writes) assert.ok(databaseOf(command).kind === 'prod' && databaseOf(command).isWrite, command)
  const reads = [
    `mysql -h ${PROD} -e "show create table songs"`,
    `mysql -h ${PROD} -e "explain delete from songs where id = 1"`,
    `mysql -h ${PROD} -e "describe songs"`,
    `mysql -h ${PROD} -e "select * from t for update"`,
    `mysql -h ${PROD} -e "select 1" && mysql -h ${STAGE} -e "delete from t"`,
    `mysql -h ${PROD} -e "select 1" | grep -i "delete from"`,
    `grep -rn "insert into" . && mysql -h ${PROD} -e "select 1"`,
    `mysql -h 127.0.0.1 -e "delete from t" # copy of ${PROD}`,
  ]
  for (const command of reads) assert.ok(!(databaseOf(command)?.kind === 'prod' && databaseOf(command).isWrite), command)
  assert.equal(databaseOf(`grep -rn "pymysql.connect(" . ; echo ${PROD}`), null)
})

test('a held session with no call to name says it is waiting, for other chats too', () => {
  const team = { inner: { rows: [called('y1', 'Bash', { command: 'make' })] } }
  const hidden = makeSession([asked('Start'), called('y2', 'Agent', { description: 'Do it' })], { status: 'waiting', name: 'Another chat', team })
  const mine = officeState('all').needs.filter(n => n.person === hidden.id)
  assert.deepEqual(mine.map(n => [n.kind, n.text]), [['permission', 'This session is waiting for you']])
  const two = makeSession([asked('Start'), called('y3', 'Bash', { command: 'make a' }), called('y4', 'Bash', { command: 'make b' })], { status: 'waiting' })
  assert.deepEqual(two.read().needs.map(n => n.text), ['Allow one of 2 steps?'])
})

test('other chats stay out of the summary', () => {
  makeSession([asked('Start'), said('Shall I zebra it?')], { name: 'Another chat' })
  makeSession([asked('Start'), said('Shall I giraffe it?')])
  const { text } = officeSummary('')
  assert.match(text, /giraffe/)
  assert.doesNotMatch(text, /zebra/)
})

test('secrets are hidden and ordinary text stays readable', () => {
  const hidden = [
    'Authorization: Basic dXNlcjpwYXNzd29yZA==', 'export AWS_SECRET_ACCESS_KEY=abcd1234SECRETVALUE', 'STRIPE_API_KEY="SECRETVALUE 2"', 'GH_TOKEN=SECRETVALUE',
    'mysql --password SECRETVALUE', 'login --password="SECRET VALUE"', 'password: "my SECRET VALUE"', "PASSWORD='two SECRET words'",
    '{\\"password\\":\\"SECRET VALUE\\"}', '{"client_secret": "SECRETVALUE"}', 'git clone https://SECRETVALUE99@github.com/o/r',
    '-----BEGIN RSA PRIVATE KEY-----\nSECRETVALUE\n-----END RSA PRIVATE KEY-----', 'ghs_SECRETVALUE0123456789', 'github_pat_SECRETVALUE0123456789', 'AKIASECRETVALUE01234', 'xoxb-123-SECRETVALUE-abc', 'xapp-1-SECRETVALUE-0123456789',
    'https://hooks.slack.com/services/T000/B000/SECRETVALUE', 'mysql -h x -p"SECRET VALUE" db',
  ]
  for (const text of hidden) assert.doesNotMatch(mask(text), /SECRET(?!_)|dXNlcj|VALUE(?!")/, text)
  const plain = ['A basic understanding is enough.', 'The bearer of bad news.', 'input_tokens: 5000', 'Reset the password on the login page.', 'https://git@github.com/o/r.git',
    'PRIMARY KEY (id)', 'sort_key = name', 'The task-runner is risk-based.', 'mkdir -p build', 'Run it with --password --host x', 'Authorization is checked first.']
  for (const text of plain) assert.equal(mask(text), text)
})

test('every text that leaves is masked before it is clipped', () => {
  const secret = 'ghp_abcdefghijklmnopqrstuvwxyz012345'
  const pad = n => 'word '.repeat(n / 5)
  const s = makeSession([asked('Start'), said(pad(385) + secret), called('m1', 'Bash', { command: 'true', description: pad(125) + secret }), called('m2', 'Agent', { description: pad(65) + secret })],
    { name: `Demo ${secret}`, team: { t: { task: `Use ${secret}`, rows: [called('m3', 'Read', { file_path: '/tmp/demo/a' })] } } })
  const out = JSON.stringify(officeState(s.id))
  assert.ok(!out.includes('ghp_abc'), out.slice(out.indexOf('ghp_abc') - 80, out.indexOf('ghp_abc') + 20))
})

test('conflicts, unanswered comments, cancelled checks and unset review decisions', () => {
  const view = (over = {}) => readPr('https://github.com/o/app/pull/3', { number: 3, title: 't', state: 'OPEN', author: { login: 'me' }, commits: [{ committedDate: '2026-01-05T00:00:00Z' }], ...over })
  const review = (login, state, day = 6) => ({ author: { login }, state, submittedAt: `2026-01-0${day}T00:00:00Z` })
  const is = (pr, turn, next) => { assert.equal(pr.turn, turn, pr.next); assert.match(pr.next, next) }
  is(view({ latestReviews: [review('ann', 'COMMENTED')] }), 'agent', /Answer the review comments/)
  is(view({ latestReviews: [review('ann', 'COMMENTED', 4)] }), 'reviewer', /Waiting on ann/)
  is(view({ latestReviews: [review('ann', 'COMMENTED')], reviewRequests: [{ login: 'bob' }] }), 'reviewer', /Waiting on bob/)
  is(view({ mergeable: 'CONFLICTING', isDraft: true }), 'agent', /merge conflicts/)
  is(view({ mergeable: 'CONFLICTING', reviewDecision: 'APPROVED' }), 'agent', /merge conflicts/)
  assert.equal(view({ statusCheckRollup: [{ conclusion: 'CANCELLED', status: 'COMPLETED' }, { conclusion: 'SUCCESS', status: 'COMPLETED' }] }).checks, 'pass')
  assert.equal(view({ reviewDecision: '', latestReviews: [review('ann', 'APPROVED')] }).review, 'approved')
  assert.equal(view({ reviewDecision: '', latestReviews: [review('ann', 'APPROVED'), review('bob', 'CHANGES_REQUESTED')] }).review, 'changes')
  is(view({ reviewDecision: 'CHANGES_REQUESTED', latestReviews: [review('ann', 'CHANGES_REQUESTED')], reviewRequests: [{ login: 'bob' }] }), 'agent', /requested changes/)
  is(view({ reviewDecision: 'CHANGES_REQUESTED', latestReviews: [], reviewRequests: [{ login: 'ann' }] }), 'reviewer', /review again/)
})

test('closed pull requests are asked about as seldom as merged ones', () => {
  assert.equal(github.refreshAfter({ state: 'closed' }), github.refreshAfter({ state: 'merged' }))
  assert.ok(github.refreshAfter({ state: 'open' }) < github.refreshAfter({ state: 'merged' }))
})

test('the summary says it is still reading before the first scan is done', async () => {
  const s = makeSession([asked('Start')])
  assert.match(officeSummary(s.id).text, /still reading/)
  await until(s, r => r.people[0].tokens)
  await sleep(50)
  assert.doesNotMatch(officeSummary(s.id).text, /still reading/)
})

test('a rewritten or replaced log starts over', async () => {
  const usage = { input_tokens: 10, output_tokens: 1 }
  const first = [asked('Start'), said('Which one?', { id: 'r1', usage }), called('r2', 'Bash', { command: 'make' })]
  const s = makeSession(first, { status: 'busy' })
  await until(s, r => r.people[0].tokens?.input)
  write(s.file, lines([asked('Again')]))
  const cut = s.read()
  assert.equal(cut.people[0].now, null)
  assert.equal(cut.people[0].tools, 0)
  assert.equal(cut.needs.length, 0)
  const other = makeSession(first, { status: 'busy' })
  other.read()
  write(other.file + '.new', lines([asked('x'.repeat(4000))]))
  fs.renameSync(other.file + '.new', other.file)
  assert.equal(other.read().people[0].now, null)
})

test('a user prompt sent as blocks ends the pending calls', () => {
  const s = makeSession([asked('Start'), called('u1', 'Bash', { command: 'make' }, 30)], { status: 'busy' })
  assert.equal(s.read().people[0].blocker.kind, 'stuck')
  s.add({ type: 'user', timestamp: ago(0), promptSource: 'sdk', message: { role: 'user', content: [{ type: 'text', text: 'Stop that' }] } })
  assert.equal(s.read().people[0].now, null)
})

test('a handover from an idle lead is not a file clash', async () => {
  const touch = id => [called(id, 'Edit', { file_path: '/tmp/demo/handover.go' }), result(id)]
  const s = makeSession([asked('Start'), ...touch('v1'), said('Handing over.')], { team: { next: { rows: [...touch('v2'), called('v3', 'Read', { file_path: '/tmp/demo/a' })] } } })
  const r = await until(s, r => r.people.every(p => p.tokens))
  assert.equal(r.warnings.filter(w => w.kind === 'same-file').length, 0)
})

// Three chats and a finished teammate, to see what the settings change
function scene() {
  const id = '99999999-0000-0000-0000-' + String(Date.now()).slice(-12)
  const done = { type: 'oh-my-claudecode:executor', rows: [said('Done.')] }
  const team = makeSession([asked('Start')], { id, name: 'Demo crew', team: { done } })
  const meta = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', id, 'subagents', 'agent-done.meta.json')
  write(meta, JSON.stringify({ agentType: done.type, finished: true }))
  const old = new Date(Date.now() - 20 * MINUTE)
  fs.utimesSync(meta.replace('.meta.json', '.jsonl'), old, old)
  const plain = makeSession([asked('Start'), said('Shall I a.c it?')], { name: 'abc plain chat' })
  return { team, plain, read: () => {
    const r = officeState('all')
    const need = r.needs.find(n => n.person === plain.id)
    return { isListed: r.sessions.some(x => x.id === plain.id), name: r.sessions.find(x => x.id === team.id)?.name, isOther: need.isOther, members: r.people.filter(p => p.session === team.id).length }
  } }
}
const DEFAULTED = { isListed: true, name: 'Demo crew', isOther: false, members: 1 }
const approved = () => nextStep({ url: 'https://github.com/acme/locked/pull/5', state: 'open', checks: 'pass', review: 'approved' })

test('without a settings file every chat shows under its own name, with no standing team', () => {
  const s = scene()
  configure()
  assert.deepEqual(s.read(), DEFAULTED)
  assert.equal(approved().turn, 'you')
  assert.equal(approved().next, 'Ready to merge')
  configure(BASE)
})

test('the settings file picks chats, names, standing teams and repos merged by others, without a reload', () => {
  const s = scene()
  configure({})
  assert.deepEqual(s.read(), DEFAULTED)
  configure({ show: ['DEMO'] })
  assert.deepEqual(s.read(), { ...DEFAULTED, isListed: false, isOther: true })
  configure({ show: ['a.c'] })
  assert.equal(s.read().isListed, false)
  configure({ show: [''] })
  assert.equal(s.read().isListed, true)
  configure({ nicknames: { '': 'Nobody' } })
  assert.equal(s.read().name, 'Demo crew')
  configure({ nicknames: { CREW: 'The Crew' } })
  assert.equal(s.read().name, 'The Crew')
  configure({ standingTeams: [s.team.id] })
  assert.equal(s.read().members, 2)
  configure({ cannotMerge: ['Acme/Locked'] })
  assert.equal(approved().turn, 'reviewer')
  configure({ cannotMerge: ['acme/lock'] })
  assert.equal(approved().turn, 'you')
  configure(BASE)
})

test('a broken settings file means the defaults, never an empty office', () => {
  const s = scene()
  for (const broken of ['{nope', '[]', '{"show":"demo"}', '{"nicknames":["x"]}', 'null']) {
    // A good file read just before must not linger
    configure(BASE)
    s.read()
    configure(broken)
    assert.deepEqual(s.read(), DEFAULTED, broken)
    assert.equal(approved().turn, 'you', broken)
  }
  configure(BASE)
})

test('old session files, odd rows and missing folders do not break the office', () => {
  configure()
  const sessions = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions'), id = 'bare-session'
  write(path.join(sessions, 'bare.json'), JSON.stringify({ pid: process.pid, sessionId: id }))
  write(path.join(sessions, 'junk.json'), '{half')
  write(path.join(sessions, 'null.json'), 'null')
  write(path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', id + '.jsonl'), 'null\n{"type":"assistant","message":{"content":[null]}}\n' + lines([asked('Start')]))
  const odd = makeSession([asked('Start'), called('o1', 'AskUserQuestion', { questions: [{ question: 'Which?', options: 'red' }] })])
  const read = () => officeRpc.output.parse(officeState('all'))
  assert.ok(read().people.some(p => p.id === id))
  assert.ok(!read().people.some(p => p.id === odd.id))
  const hidden = folder => {
    const full = path.join(process.env.CLAUDE_CONFIG_DIR, folder)
    fs.renameSync(full, full + '.away')
    return () => fs.renameSync(full + '.away', full)
  }
  let restore = hidden('projects')
  write(path.join(sessions, 'new.json'), JSON.stringify({ pid: process.pid, sessionId: 'never-logged' }))
  assert.ok(!read().people.some(p => p.id === 'never-logged'))
  restore()
  fs.rmSync(path.join(sessions, 'new.json'))
  restore = hidden('sessions')
  assert.deepEqual(read().people, [])
  restore()
  fs.rmSync(path.join(sessions, 'bare.json'))
  configure(BASE)
})

test('a direct ask stays a need with a status note after it', () => {
  const asks = {
    'Should I post it?\n\nCI is green and the other agent is still running.': 'Should I post it?',
    'Want me to push?\n\nThe branch is ready.\n\nThe docs are updated too.\n\nNothing else changed.': 'Want me to push?',
    'Tests pass.\n\n**Can I delete the branch?** It is merged.\n\nThe tracker is updated.': 'Can I delete the branch?',
  }
  for (const [text, question] of Object.entries(asks)) assert.equal(need(text)?.text, question, text)
  const none = [
    'Should I do it?\n\nI did it anyway and it passed.',
    'Should I do it? I already did, and it passed.\n\nThe log is clean.',
    'Should I push?\n\nOne.\n\nTwo.\n\nThree.\n\nFour.',
    'The reviewer wrote: why is this here?\n\nIt was removed.',
  ]
  for (const text of none) assert.equal(need(text), undefined, text)
})

test('a question the message answers itself is not a need', () => {
  for (const text of ['Why did it fail? The index was stale.', 'How does it work? It reads the log.', 'What changed? Only the test.']) assert.equal(need(text), undefined, text)
  for (const [text, question] of Object.entries({
    'Which one? I recommend the first.': 'Which one?',
    'What does it mean: the key, the id, or both? I cannot tell.': 'What does it mean: the key, the id, or both?',
    'How do you want to handle it? Both work.': 'How do you want to handle it?',
    'What should the name be? I would keep it.': 'What should the name be?',
    'Both work. Why not ship the first?': 'Why not ship the first?',
  })) assert.equal(need(text)?.text, question, text)
})

test('more secret shapes are hidden and their plain neighbours stay', () => {
  const hidden = ['aws_secret_access_key = SECRETVALUE', 'private_key: SECRETVALUE', 'accessKey=SECRETVALUE', 'AccessKeyId: "SECRETVALUE"', 'tool --api-key SECRETVALUE',
    'curl -u admin:SECRETVALUE https://example.com', 'curl -s --user "admin:SECRET VALUE" https://example.com', 'Authorization: ApiKey SECRETVALUE', 'https://s3.example.com/f?X-Amz-Signature=SECRETVALUE&x=1', 'secret-key: SECRETVALUE']
  for (const text of hidden) assert.doesNotMatch(mask(text), /SECRET(?!_)|VALUE/, text)
  const plain = ['The access key rotation is due.', 'private_key_path is unset', 'curl -u "$USER" https://example.com', 'git push -u origin main:main', 'curl -s https://example.com:8080/a', 'foreign_key: id']
  for (const text of plain) assert.equal(mask(text), text)
})

test('a call unanswered for hours is gone, not stuck, unless the session is held', () => {
  const scene = (id, type, status) => {
    // Earlier tests left teammates at the standing team's desks
    if (id) fs.rmSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', id, 'subagents'), { recursive: true, force: true })
    const s = makeSession([asked('Start')], { id, status, team: { lost: { type, rows: [called('g' + made, 'Bash', { command: 'make' }, 200)] } } })
    const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', s.id, 'subagents', 'agent-lost.jsonl'), old = new Date(Date.now() - 200 * MINUTE)
    const meta = file.replace('.jsonl', '.meta.json'), record = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions', s.id + '.json')
    fs.utimesSync(file, old, old)
    write(record, JSON.stringify({ ...JSON.parse(fs.readFileSync(record)), startedAt: Date.now() - 600 * MINUTE }))
    return officeState(s.id).people.filter(p => !p.lead)
  }
  assert.deepEqual(scene(undefined, 'executor', 'busy'), [])
  assert.equal(scene(undefined, 'executor', 'waiting')[0].status, 'working')
  const [resting] = scene(STANDING, 'executor', 'busy')
  assert.equal(resting.status, 'idle')
  assert.equal(resting.blocker, null)
  assert.equal(scene(STANDING, 'executor', 'waiting')[0].status, 'working')
})

test('the roles this repo ships keep their desks in a standing team', () => {
  for (const type of ['architect', 'executor', 'designer', 'test-engineer', 'code-reviewer', 'security-reviewer', 'oh-my-claudecode:critic', 'general-purpose']) {
    const s = makeSession([asked('Start')], { id: STANDING, team: { [type.replace(':', '-')]: { type, rows: [said('Done.')] } } })
    const meta = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-demo', STANDING, 'subagents', `agent-${type.replace(':', '-')}.meta.json`)
    write(meta, JSON.stringify({ agentType: type, finished: true }))
    const old = new Date(Date.now() - 20 * MINUTE)
    fs.utimesSync(meta.replace('.meta.json', '.jsonl'), old, old)
    const listed = officeState(s.id).people.some(p => !p.lead && p.role === type.split(':').at(-1))
    assert.equal(listed, type !== 'general-purpose', type)
    fs.rmSync(path.join(path.dirname(meta)), { recursive: true })
  }
})

test('the summary says when pull requests could not be read', async () => {
  const bin = path.join(HOME, 'bin'), was = process.env.PATH
  write(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n')
  fs.chmodSync(path.join(bin, 'gh'), 0o755)
  process.env.PATH = bin
  try {
    const s = makeSession([asked('Start'), called('c1', 'Bash', { command: 'gh pr create --fill' }), result('c1', 'https://github.com/octo/demo/pull/7')])
    let text = ''
    for (let i = 0; i < 300 && !text.includes('could not read'); i++) { text = officeSummary(s.id).text; await sleep(20) }
    assert.match(text, /could not read pull requests/)
    assert.doesNotMatch(text, /Open PRs \(0\)\n- none/)
  } finally { process.env.PATH = was }
})

test('joined updates and aliased deletes are writes', () => {
  const PROD = 'main.abc.rds.amazonaws.com'
  for (const sql of ['update a join b on a.id = b.id set a.x = 1', 'UPDATE t AS a LEFT JOIN u b ON a.id = b.id SET a.x = 1', 'delete a.* from a join b on a.id = b.id', 'delete a, b from a join b'])
    assert.equal(databaseOf(`mysql -h ${PROD} -e "${sql}"`).isWrite, true, sql)
  assert.equal(databaseOf(`mysql -h ${PROD} -e "select a.* from a join b on a.id = b.id"`).isWrite, false)
})

test('the workflow goes to new Claude chats only when it is turned on, and keeps their own prompt', async () => {
  const { addWorkflow } = await load('workflow.ts')
  const chat = { provider: 'claude', systemPrompt: 'Be brief.' }, own = path.join(path.dirname(process.env.AGENT_OFFICE_SETTINGS), 'WORKFLOW.md')
  try {
    for (const off of [undefined, {}, { workflow: false }]) { configure(off); assert.equal(addWorkflow(chat), chat) }
    configure({ workflow: true })
    assert.match(addWorkflow(chat).systemPrompt, /^Be brief\.\n\n[^]*Make a worktree/)
    assert.equal(addWorkflow({ provider: 'codex' }).systemPrompt, undefined)
    write(own, 'My own steps.')
    assert.equal(addWorkflow(chat).systemPrompt, 'Be brief.\n\nMy own steps.')
  } finally { fs.rmSync(own, { force: true }); configure(BASE) }
})
