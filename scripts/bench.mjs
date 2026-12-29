// Runs the real page in headless Chrome: draw calls, frame rate and CPU, or repeatable screenshots.
// node scripts/bench.mjs [perf|shots|smoke|panel|readme] [project root] [output folder]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = fileURLToPath(new URL('..', import.meta.url))
const [mode = 'perf', root = here, out = path.join(os.tmpdir(), 'agent-office-bench')] = process.argv.slice(2)
const BROWSERS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']
const CHROME = process.env.CHROME || BROWSERS.find(f => fs.existsSync(f))
if (!CHROME) throw new Error('Chrome was not found: set CHROME to its path')
fs.mkdirSync(out, { recursive: true })

const bundle = await build({ entryPoints: [path.join(root, 'game/main.js')], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })
const game = bundle.outputFiles[0].text

// Fixed randomness, draw call counting and, for screenshots, a clock that only moves when told to
const harness = `(() => {
  let seed = 5; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const n = window.__n = { draws: 0, frames: 0, uploads: 0, tris: 0 }; let inFrame = false
  const G = WebGL2RenderingContext.prototype
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = G[k]; G[k] = function (...a) { n.draws++; inFrame = true; return f.apply(this, a) } }
  for (const k of ['texImage2D', 'texSubImage2D']) { const f = G[k]; G[k] = function (...a) { n.uploads++; return f.apply(this, a) } }
  const raf = window.requestAnimationFrame.bind(window)
  if (location.hash !== '#virtual') { window.requestAnimationFrame = f => raf(t => { inFrame = false; f(t); if (inFrame) n.frames++ }); return }
  let queue = [], clock = 1000; const RealDate = Date, START = new RealDate(2026, 0, 15, 14, 8, 0).getTime()
  window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(START + clock) } static now() { return START + clock } }
  performance.now = () => clock; window.requestAnimationFrame = f => queue.push(f)
  const timers = []; window.setInterval = f => timers.push(f); window.__timers = () => timers.forEach(f => f())
  window.__step = (frames, ms = 1000 / 30) => { for (let i = 0; i < frames; i++) { clock += ms; const q = queue; queue = []; for (const f of q) f(clock) } }
})()`
const html = fs.readFileSync(path.join(root, 'office.html'), 'utf8').replace('<script>/*GAME*/', () => `<script>${harness}</script><script>/*GAME*/`).replace('/*GAME*/', () => game.replace(/<\/script/gi, '<\\/script'))
const file = path.join(out, 'bench.html'); fs.writeFileSync(file, html)

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-chrome-'))
const chrome = spawn(CHROME, ['--headless=new', ...process.platform === 'darwin' ? ['--use-angle=metal'] : [], '--enable-gpu', '--hide-scrollbars', '--window-size=1400,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
// A crash must not leave the browser running
process.on('exit', () => chrome.kill())
const sleep = ms => new Promise(r => setTimeout(r, ms))
let port; for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { /* starting */ } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const waiting = new Map(), errors = []
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id) } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text) }
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value

// A made-up office with every status and screen kind
const kinds = ['code', 'terminal', 'read', 'web', 'team', 'prod', 'staging']
const lorem = 'Keep the old value when a user saves the form again, or take the new one?'
const office = (count, isEmpty) => {
  const at = Date.parse('2026-01-15T12:00:00Z')
  const people = Array.from({ length: count }, (_, i) => {
    const status = ['working', 'working', 'thinking', 'waiting', 'idle', 'idle', 'done', 'idle', 'idle', 'working', 'idle', 'idle'][i % 12]
    const act = { id: 'a' + i, kind: kinds[i % 7], text: 'Editing file_' + i + '.js', at, state: status === 'working' ? 'running' : 'ok', peek: { title: 'file_' + i + '.js', lines: ['+const value = read(input, 42) // note', '-let old = null', ' return value'], out: ['ok  package 0.3s', 'PASS all tests'] } }
    return { id: 'p' + i, lead: i === 0, name: 'Worker ' + i, role: 'executor', task: 'A task for worker ' + i, status, now: status === 'working' || status === 'waiting' ? act : null, lastAction: act, log: [{ ...act, peek: undefined }], model: 'claude-sonnet-5-6', tools: 12 + i, startedAt: at }
  })
  const now = at + 14 * 60000, pr = (number, state, checks, review, turn, next) => ({ number, title: 'fix: keep the office tidy, part ' + (number - 101), url: 'https://github.com/demo/demo/pull/' + number, state, checks, review, turn, next, updatedAt: at })
  const prs = isEmpty ? [] : [pr(101, 'open', 'pass', 'approved', 'reviewer', 'Ready to merge: ask reviewer'), pr(102, 'draft', 'running', 'waiting', 'you', 'Mark it ready'), pr(103, 'open', 'fail', 'waiting', 'agent', 'Fix the failing checks'),
    pr(104, 'open', 'running', 'waiting', 'ci', 'Checks running'), pr(105, 'open', 'pass', 'changes', 'agent', 'Address requested changes'), pr(106, 'merged', 'pass', 'approved', 'nobody'), pr(107, 'closed', 'none', 'waiting', 'nobody')]
  const need = (i, kind, text, context, options = []) => ({ id: 'n' + i, person: 'p' + i, agentId: i === 3 ? '' : 'agent-' + i, who: 'Worker ' + i, session: 'Demo session', kind, text, context, options, at: at + i * 60000 })
  const needs = isEmpty || count < 8 ? [] : [need(3, 'question', lorem, 'The old value is what users see today.', ['Keep old', 'Take new']), need(4, 'plan', 'Plan ready: load the cart in one query', '3 files, no schema change'),
    need(5, 'permission', 'Run: npm test -- --coverage', 'Bash'), need(7, 'reply', 'Should I open the pull request as a draft?', 'The tests pass and the branch is pushed.')]
  if (count >= 8) for (const [i, hours] of [4, 9, 30, 52, 270].entries()) needs.push({ id: 'o' + i, person: 'other' + i, agentId: i === 1 ? 'agent-other' : '', who: 'Lead · Opus 5.5', session: ['Docs cleanup', 'Untitled session', 'Billing page', 'Mobile app', 'Release checklist'][i], kind: i % 2 ? 'question' : 'reply', text: lorem, context: '', options: [], at: now - hours * 3600000, isOther: true })
  const warn = (i, kind, text, who, url) => ({ id: 'w' + i, kind, text, people: who, url, at: at + i * 60000 })
  const warnings = isEmpty || count < 8 ? [] : [warn(1, 'prod-write', 'Looks like a write on PROD', ['p5']), warn(2, 'same-file', 'Both wrote src/cart/total.js', ['p1', 'p2']), warn(3, 'pr-exists', 'Task 42 already has an open pull request', ['p2'], 'https://github.com/demo/demo/pull/101'),
    warn(4, 'stuck', 'No output for 12 minutes', ['p9']), warn(5, 'failing', '4 failures in a row: npm run build', ['p1'])]
  if (!isEmpty) for (const [i, p] of people.entries()) {
    Object.assign(p, { agentId: i === 3 ? '' : 'agent-' + i, tokens: { input: 1200, cached: 840000, output: 31000 }, cost: p.lead ? '$4.18' : undefined, busyMs: 500000 })
    if (needs.some(n => n.person === p.id)) p.blocker = { kind: 'you', text: 'Waiting for your answer', since: at }
    else if (i === 0) p.blocker = { kind: 'agent', text: 'Waiting for Worker 1 and Worker 2', since: at, on: ['p1', 'p2'] }
    else if (i === 9) p.blocker = { kind: 'stuck', text: 'This step has run for 12 minutes', since: now - 12 * 60000 }
  }
  return { now, selected: 'all', left: 0, prs, needs, warnings, canOpen: true, sessions: count ? [{ id: 's', name: 'Demo', project: 'demo' }] : [], people }
}
const post = data => run(`postMessage(${JSON.stringify(data)}, '*')`), feed = (count, isEmpty) => post(office(count, isEmpty))
const open = async hash => { await send('Page.navigate', { url: 'file://' + file + '?' + Math.random() + hash }); await sleep(1500) }

await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })

if (mode === 'smoke') {
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (!ok) errors.push(label) }
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await run('__step(3)') }
  const press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(900)')
  // Just under a name tag is that person's head, which is now part of a skinned mesh
  let opened = 0; const tried = ['Worker 4', 'Worker 5', 'Worker 6', 'Worker 7', 'Worker 8', 'Worker 10']
  for (const name of tried) {
    const at = await run(`(() => { const r = [...document.querySelectorAll('.tag')].find(t => t.firstChild.textContent === '${name}').getBoundingClientRect(); return [r.x + r.width / 2, r.bottom] })()`)
    for (const down of [14, 26, 38]) { await click(at[0], at[1] + down); if (await run(`!document.querySelector('#card').hidden`)) { opened++; break } }
    await run(`document.querySelector('#card .close').click(); __step(60)`)
  }
  check(`clicking a person in the 3D view opens a card (${opened}/${tried.length})`, opened >= 4)
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(60)`)
  check('the card draws the screen', await run(`document.querySelector('#screen').getContext('2d').getImageData(20, 20, 1, 1).data[3] > 0`))
  await run(`document.querySelector('#list [data-id=p6]').click(); __step(60); document.querySelector('#screen').width = 640; __step(30)`)
  check('an unchanging screen is redrawn after its canvas is reset', await run(`document.querySelector('#screen').getContext('2d').getImageData(20, 20, 1, 1).data[3] > 0`))
  await press('Escape'); check('Escape closes the card', await run(`document.querySelector('#card').hidden`)); await run('__step(120)')
  const you = () => run(`document.querySelector('.tag.you').style.transform`), before = await you()
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a' }); await run('__step(20)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a' }); await run('__step(20)')
  check('WASD moves you', before !== await you())
  for (const [count, label] of [[24, 'the office grows'], [3, 'people go home'], [0, 'the office empties'], [12, 'people come back']]) { await feed(count); await run('__step(900)'); check(`${label}: ${count} name tags`, await run(`document.querySelectorAll('button.tag').length`) === count) }
  const hide = hidden => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`)
  await hide(true); await run('__n.draws = 0; __step(30)'); check('nothing is drawn while hidden', await run('__n.draws') === 0)
  await hide(false); await run('__step(30)'); check('drawing resumes when shown', await run('__n.draws') > 0)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__n.draws = 0; __step(90)'); check('reduced motion draws, but seldom', await run('__n.draws') > 0)
} else if (mode === 'panel') {
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (!ok) errors.push(label) }
  const press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
  const on = () => run(`document.querySelector('#tabs [aria-selected=true]')?.dataset.tab || 'closed'`)
  await open('#virtual'); await run('__step(2)')
  // In the bench the page is its own parent, so its requests can be read back
  await run(`window.__sent = []; addEventListener('message', e => { if (!e.data.people) __sent.push(JSON.stringify(e.data)) })`)
  await feed(12); await run('__step(300)')
  const sent = async () => { await sleep(100); return run(`__sent.splice(0).join(' ')`) }
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  check('Needs you is the first tab', await on() === 'needs')
  await click('#items button.item:nth-child(2)'); check('a need asks to open its chat', (await sent()) === '{"open":"agent-4"}')
  await click('#items button.item:nth-child(1)'); check('a need with no chat shows the desk instead', (await sent()) === '' && !(await run(`document.querySelector('#card').hidden`)) && await run(`document.querySelector('#card .chat').hidden`))
  await press('Escape'); check('Esc closes the card first', await run(`document.querySelector('#card').hidden`) && await on() === 'needs')
  await press('Escape'); check('Esc then closes the panel', await on() === 'closed')
  await press('p'); check('P opens pull requests', await on() === 'prs')
  await click('#items button.item'); check('a pull request asks for its GitHub page', (await sent()) === '{"url":"https://github.com/demo/demo/pull/102"}')
  await press('t'); check('T opens the team', await on() === 'team' && await run(`document.querySelectorAll('#list > button').length`) === 12)
  await press('n'); const first = await run(`document.activeElement.dataset.person`); await press('n'); check('N steps through the needs', first === 'p3' && await run(`document.activeElement.dataset.person`) === 'p4')
  await feed(12); await run('__step(5)'); check('a new reading keeps the keyboard focus', await run(`document.activeElement.dataset.person`) === 'p4')
  await click('#tabs [data-tab=today]'); check('Today asks for the summary', (await sent()).includes('"summary":true'))
  await post({ report: { text: '<img src=x onerror=alert(1)>' } }); check('summary text is shown as text', await run(`document.querySelector('#items pre').textContent.startsWith('<img') && !document.querySelector('#items img')`))
  const bad = office(12); bad.needs[0].text = '<img src=x>'; bad.prs[0].url = 'javascript:alert(1)'; bad.canOpen = false
  await post(bad); await run('__step(5)'); await click('#tabs [data-tab=needs]')
  check('session text is never markup', await run(`!document.querySelector('#items img') && document.querySelector('#items .what').textContent === '<img src=x>'`))
  check('without navigation no chat is offered', await run(`![...document.querySelectorAll('#items .go')].some(g => g.textContent === 'Open chat')`))
  await click('#tabs [data-tab=prs]'); check('only GitHub links are clickable', await run(`document.querySelectorAll('#items button.item').length`) === 6)
  // A new need brings Nabil over to where you stand
  const more = office(12); more.needs.push({ ...more.needs[0], id: 'new', person: 'p1' }); await post(more)
  let told = false; for (let i = 0; i < 80 && !told; i++) { await run('__step(10, 100)'); told = await run(`document.querySelector('.tag.nabil small').textContent === 'Someone needs you' && !document.querySelector('.tag.nabil small').hidden`) }
  check('Nabil comes to tell you about a new need', told)
  await run('__step(80, 100)'); check('and then goes back to his rounds', await run(`document.querySelector('.tag.nabil small').hidden`))
  // Other chats sit apart, never look for a desk and never bring Nabil over
  await click('#tabs [data-tab=needs]'); await post(office(12)); await run('__step(10)')
  const others = () => run(`document.querySelectorAll('#items .item.other').length`)
  check('more than three other chats start collapsed', await others() === 0 && await run(`document.querySelector('.group span').textContent`) === '5')
  check('the main count is the watched teams only', await run(`document.querySelector('#tabs [data-tab=needs] span').textContent`) === '4')
  await click('.group'); await sent()
  check('other chats open, with a button only where a chat exists', await others() === 5 && await run(`document.querySelectorAll('#items button.item.other').length`) === 1)
  await click('#items .item.other'); check('a row with no chat does nothing', (await sent()) === '' && await run(`document.querySelector('#card').hidden`))
  await click('#items button.item.other'); check('a row with a chat opens it', (await sent()) === '{"open":"agent-other"}')
  const extra = office(12); extra.needs.push({ ...extra.needs.at(-1), id: 'o9' }); await post(extra); let came = false
  for (let i = 0; i < 30 && !came; i++) { await run('__step(10, 100)'); came = await run(`!document.querySelector('.tag.nabil small').hidden`) }
  check('a new question from another chat does not bring Nabil', !came)
  await post(office(0)); await run('__step(10)')
  check('a new user is told what to do', await run(`document.querySelector('#items .empty').textContent.startsWith('No Claude Code sessions yet')`))
  const many = office(12); for (let i = 0; i < 130; i++) many.prs.push({ ...many.prs[5], number: 200 + i }); await post(many); await run('__step(10)'); await click('#tabs [data-tab=prs]')
  check('a long history of pull requests is cut short', await run(`document.querySelectorAll('#items .item').length`) === 15 && await run(`document.querySelector('#items .empty').textContent`) === '122 older not shown')
  // An older server sends none of the new fields
  const old = office(12); delete old.needs; delete old.warnings; delete old.canOpen; for (const p of old.prs) { delete p.next; delete p.turn; delete p.updatedAt }
  await post(old); await run('__step(10)'); await click('#tabs [data-tab=prs]'); check('old data still draws', await run(`document.querySelectorAll('#items .item').length`) === 7)
} else if (mode === 'readme') {
  // The picture for the README, from made-up data only
  const team = [['Lead · Opus', 'Add the checkout page'], ['Sonnet Builder', 'Build the cart API'], ['Sonnet Designer', 'Draw the empty states'], ['Opus Architect', 'Review the data model'], ['Sonnet Tester', 'Write the checkout tests'], ['Sonnet Security', 'Check the login flow'], ['Haiku Writer', 'Update the docs'], ['Sonnet Verifier', 'Run the release checks']]
  const demo = office(12); demo.sessions = [{ id: 's', name: 'Demo shop', project: 'shop' }]; demo.warnings = demo.warnings.slice(1, 3)
  demo.people.forEach((p, i) => { p.name = team[i % team.length][0] + (i < team.length ? '' : ' 2'); p.task = team[i % team.length][1] })
  for (const n of demo.needs) if (!n.isOther) { n.who = demo.people.find(p => p.id === n.person).name; n.session = 'Demo shop' }
  for (const p of demo.prs) p.title = ['Add the checkout page', 'Cart totals', 'Fix the login redirect', 'Faster search', 'New empty states', 'Update the docs', 'Old experiment'][p.number - 101]
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
  await open('#virtual'); await run('__step(2)'); await post(demo); await run('__step(900)'); await sleep(400)
  const file = path.join(here, 'docs/office.png'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB`)
} else if (mode === 'shots') {
  // Colour transitions run on the real clock, so they get a moment to finish
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(900)'); await shot('overview')
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(120)`); await shot('closeup')
  await run(`document.querySelector('#card .close').click(); __step(60)`)
  // Lower, closer views of the game room, the street and the front of the office
  const zoom = async (name, x, y, ticks) => { await run(`document.querySelector('#fit').click(); __step(90)`); for (let i = 0; i < ticks; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -120 }); await run('__step(8)') } await run('__step(90)'); await shot(name) }
  await zoom('gameroom', 420, 370, 12); await zoom('entrance', 1010, 610, 10); await zoom('street', 700, 800, 6)
  // Each tab of the panel, the card, the signs, then the narrow, still, empty and night views
  const tab = async (name, width = '') => { await run(`document.querySelector('#tabs [data-tab=${name}]').click(); __step(30)`); if (name === 'today') await post({ report: { text: 'Merged today\n- #101 keep the office tidy\n\nWaiting on you\n- Worker 3: keep the old value?\n\nStill running\n- Worker 1: npm test' } }); await run('__step(5)'); await shot('tab-' + name + width) }
  const tabs = ['prs', 'warnings', 'today', 'team', 'needs']
  await run(`document.querySelector('#fit').click(); __step(90)`); for (const name of tabs) await tab(name)
  await run(`document.querySelector('.group').click(); document.querySelector('#body').scrollTop = 9999; __step(5)`); await shot('tab-needs-others')
  await run(`document.querySelector('#list [data-id=p9]').click(); __step(120)`); await shot('card-stuck')
  await run(`document.querySelector('#card .close').click(); __step(90)`)
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(300)'); await shot('narrow'); for (const name of tabs.slice(0, 4)) await tab(name, '-narrow')
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(90)`); await shot('card-narrow')
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await feed(12, true); await run('__step(600)'); await shot('empty')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(300)'); await shot('reduced-motion')
  await send('Emulation.setEmulatedMedia', { features: [] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(600)')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(300)`); await run(`document.querySelector('#fit').click(); __step(90)`); await shot('night')
} else {
  const pids = () => execFileSync('ps', ['-axo', 'pid=,time=,command=']).toString().split('\n').filter(l => l.includes(profile))
  const cpuTime = () => pids().reduce((sum, l) => sum + l.trim().split(/\s+/)[1].split(':').reduce((a, v) => a * 60 + Number(v), 0), 0)
  const metric = async name => (await send('Performance.getMetrics')).metrics.find(m => m.name === name).value
  const measure = async (label, seconds = 12) => {
    await run('__n.draws = __n.frames = __n.uploads = 0')
    const cpu = cpuTime(), script = await metric('ScriptDuration'), task = await metric('TaskDuration'), layouts = await metric('LayoutCount')
    await sleep(seconds * 1000)
    const n = await run('({ ...__n })')
    const row = { scenario: label, fps: +(n.frames / seconds).toFixed(1), 'draws/frame': Math.round(n.draws / (n.frames || 1)), 'draws/s': Math.round(n.draws / seconds), 'uploads/s': Math.round(n.uploads / seconds), 'layouts/s': Math.round((await metric('LayoutCount') - layouts) / seconds), 'script %': +((await metric('ScriptDuration') - script) / seconds * 100).toFixed(1), 'main thread %': +((await metric('TaskDuration') - task) / seconds * 100).toFixed(1), 'chrome cpu %': +((cpuTime() - cpu) / seconds * 100).toFixed(1) }
    return row
  }
  const rows = []
  await open(''); await feed(12); const feeder = setInterval(() => feed(12).catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('12 agents'))
  await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`); await sleep(1000); rows.push(await measure('view hidden'))
  clearInterval(feeder)
  await open(''); await feed(0); await sleep(4000); rows.push(await measure('no agents'))
  console.table(rows)
  console.log(`page script: ${Math.round(game.length / 1024)} KB`)
}
console.log(errors.length ? 'PAGE ERRORS: ' + [...new Set(errors)].slice(0, 3).join('\n') : 'no page errors')
ws.close(); chrome.kill(); await sleep(500); fs.rmSync(profile, { recursive: true, force: true }); process.exit(errors.length ? 1 : 0)
