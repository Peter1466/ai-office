// Runs the real page in headless Chrome: draw calls, frame rate and CPU, or repeatable screenshots.
// node scripts/bench.mjs [perf|shots|list|smoke|panel|readme|video] [project root] [output folder]
// Each file in scripts/panel is one part of panel; ONLY=client,decide runs only those, TABS=1 runs them one by one
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { office, showcase } from '../game/demo.mjs'
import { seatPeople } from '../game/seats.mjs'
import { mode, profile, here, root, out, game, html, hooked, send, run, errors, port, quit, sleep, sessions, projects, post, feed, visit, open, shot, size, sizedAt, clicking } from './bench/browser.mjs'
import { runInTabs } from './bench/tabs.mjs'
import { makeFilm } from './video.mjs'

await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })

if (mode === 'smoke') {
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (!ok) errors.push(label) }
  // The pointer is parked after each click: a tag that slides under it takes :hover only when Chrome gets round to it, and a hovered tag is placed first
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 899 }); await run('__step(3)') }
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
  // Idle people are taken off the reading for a while and come back with the same id
  const away = (...ids) => { const data = office(12); data.people = data.people.filter(p => !ids.includes(p.id)); data.left = ids.length; return post(data) }
  const at = i => run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}')?.style.transform || ''`), tags = () => run(`document.querySelectorAll('button.tag').length`)
  await run(`document.querySelector('#list [data-id=p4]').click(); __step(60)`); const seat = await at(4)
  await away('p4'); await run('__step(15)'); const walking = await at(4)
  check('someone leaving stays in sight and walks', !!walking && walking !== seat)
  check('their open card closes', await run(`document.querySelector('#card').hidden`))
  await feed(12); await run('__step(900)'); check('back while still walking out: one of them, still here', await tags() === 12 && !!await at(4))
  await away('p4'); await run('__step(900)'); check('and once through the door they are gone', await tags() === 11 && !await at(4))
  await feed(12); await run('__step(5)'); const arriving = await at(4); await run('__step(900)')
  check('coming back later they walk in', !!arriving && arriving !== await at(4) && await tags() === 12)
  const idle = office(12).people.filter(p => p.status === 'idle' || p.status === 'done').map(p => p.id)
  for (let i = 0; i < 12; i++) { await away(...(i % 2 ? idle : ['p0', 'p1', 'p9', idle[i % idle.length]])); await run(`__step(${7 + i * 13})`); await feed(12); await run(`__step(${5 + i * 7})`) }
  // The desk is kept while they are away, whoever arrives meanwhile
  const everyone = office(12); for (const p of everyone.people) Object.assign(p, { status: 'working', blocker: null }); everyone.needs = []
  const without = (...ids) => ({ ...everyone, people: everyone.people.filter(p => !ids.includes(p.id)), home: ids.map(id => ({ id, name: id, task: '', agentId: '', at: everyone.now, last: '' })) })
  await post(everyone); await run('__step(1500)'); const mine = await at(2)
  // p3 is gone for good, so a newcomer has one free desk, and must not be given the kept one
  const stranger = { ...everyone.people[1], id: 'new', name: 'Worker new' }, both = without('p2'); both.people = both.people.filter(p => p.id !== 'p3')
  await post(both); await run('__step(900)'); await post({ ...both, people: [...both.people, stranger] }); await run('__step(900)')
  await post({ ...everyone, people: [...everyone.people.filter(p => p.id !== 'p3'), stranger] }); await run('__step(1500)')
  // Name tags move up to clear each other, so a desk is told by the column and roughly the row
  const [x, y] = mine.match(/[\d.]+/g).map(Number), [nx, ny] = (await at(2)).match(/[\d.]+/g).map(Number)
  check('back from home to the same desk', Math.abs(nx - x) < 2 && Math.abs(ny - y) < 40)
  // p3 left for good and comes back to find the desk taken, together with somebody new
  const spots = () => run(`[...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform.match(/[\\d.]+/g).map(Number))`)
  const isApart = all => all.every(([x, y], i) => all.slice(i + 1).every(([u, v]) => Math.abs(x - u) > 2 || Math.abs(y - v) > 40))
  const rest = everyone.people.filter(p => p.id !== 'p3')
  await post(everyone); await run('__step(1500)'); await post({ ...everyone, people: rest }); await run('__step(900)')
  await post({ ...everyone, people: [...rest, stranger] }); await run('__step(900)')
  await post({ ...everyone, people: [{ ...stranger, id: 'newer', name: 'Worker newer' }, ...rest, stranger, everyone.people[3]] }); await run('__step(1500)')
  const seats = await spots()
  check('nobody shares a desk after comings and goings', seats.length === 14 && isApart(seats))
  await feed(12); await run('__step(900)')
  const busy = office(12); for (const p of busy.people) Object.assign(p, { status: 'working', blocker: null }); busy.needs = []; await post(busy); await run('__step(1500)')
  const desks = await run(`[...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform)`)
  check('after much coming and going everyone has their own desk', desks.length === 12 && new Set(desks).size === 12)
  await feed(12); await run('__step(900)')
  // Leads with and without teams: who gets a glass room, and what happens to it while its lead is away
  const spec = [['Ada', 4], ['Ben', 0], ['Cy', 2]]
  let plan = [], chairs = new Map()
  const assign = (teams, away = []) => { const data = sessions(teams, away); ({ plan, chairs } = seatPeople(plan, new Map([...chairs].filter(([id]) => data.people.some(p => p.id === id))), data.people, data.sessions.map(s => s.id))) }
  const where = id => { const c = chairs.get(id); return `${plan.indexOf(c.row)}.${c.col}` }, rooms = () => plan.filter(r => r.isRoom).map(r => r.lead).join()
  assign(spec); check('a lead with a team gets a room, a lone chat does not', rooms() === 'Ada,Cy' && where('Ada') === '0.0' && !chairs.get('Ben').row.isRoom && new Set([...chairs.keys()].map(where)).size === 9)
  const mates = () => ['Ada1', 'Ada2', 'Ada3', 'Ada4', 'Cy', 'Cy1', 'Ben'].map(where).join(), placed = mates()
  assign(spec, ['Ada']); check('a lead going home moves nobody else', rooms() === 'Ada,Cy' && mates() === placed)
  assign(spec); check('and gets the same room back', where('Ada') === '0.0' && mates() === placed)
  assign(spec, ['Ada', 'Ada1', 'Ada2', 'Ada3', 'Ada4']); check('the room stands while nobody needs it', rooms() === 'Ada,Cy')
  assign([['Ada', 4], ['Ben', 1], ['Cy', 2]], ['Ada', 'Ada1', 'Ada2', 'Ada3', 'Ada4']); check('a new team takes it before the office grows', rooms() === 'Ben,Cy' && where('Ben') === '0.0')
  plan = []; chairs = new Map(); assign([['Ada', 0]]); check('a chat alone in the office has a room', rooms() === 'Ada')
  // The same on the screen
  const names = () => run(`[...document.querySelectorAll('button.tag')].map(t => t.firstChild.textContent).sort().join()`)
  await post(sessions(spec)); await run('__step(900)')
  check('three sessions are all at their desks', (await names()).split(',').length === 9 && await run(`new Set([...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform)).size`) === 9)
  const near = (a, b) => { const [p, q] = [a, b].map(t => t.match(/[\d.]+/g)?.map(Number)); return !!p && !!q && Math.abs(p[0] - q[0]) < 2 && Math.abs(p[1] - q[1]) < 2 }
  const tag = () => run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Ada lead')?.style.transform || ''`), home = await tag()
  await run(`document.querySelector('#list [data-id=Ada]').click(); __step(60)`); check('clicking a lead opens their card', await run(`document.querySelector('#card h2').textContent === 'Ada lead'`))
  await post(sessions(spec, ['Ada'])); await run('__step(12)'); check('a lead leaving walks out', !!await tag() && await tag() !== home && await run(`document.querySelector('#card').hidden`))
  await run('__step(900)'); check('and is gone, with the team still there', !await tag() && (await names()).split(',').length === 8)
  await run(`document.querySelector('#fit').click(); __step(90)`); await post(sessions(spec)); await run('__step(900)'); await run(`document.querySelector('#fit').click(); __step(90)`)
  check('and walks back to the same desk', near(await tag(), home))
  // Into a lead's room: Nabil with the coffee, then you with a cup, both through the door and never the glass
  await visit('file://' + await hooked() + '#virtual'); await run('__step(2)')
  const onlyLead = sessions(spec); for (const p of onlyLead.people) p.status = p.id === 'Ada' ? 'working' : 'idle'
  await post(onlyLead)
  // Steps in small ticks and notes every time the walker passes from one side of a room's walls to the other
  await run(`window.__follow = (who, done) => {
    const { office } = __office, inside = (r, p) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1, crossings = []
    let last = who.pos.clone()
    for (let i = 0; i < 1500 && !done(); i++) {
      __step(1); const now = who.pos
      for (const r of office.room.rooms) if (inside(r, last) !== inside(r, now)) crossings.push(Math.abs(now.z - r.z1) < .3 && now.x > r.door[0] && now.x < r.door[1])
      last = now.clone()
    }
    return { isDone: done(), crossings }
  }`)
  const byDoor = trip => trip.isDone && trip.crossings.length > 0 && trip.crossings.every(Boolean)
  const coffee = await run(`__follow(__office.nabil.body, () => __office.nabil.cups.has('Ada'))`)
  check('Nabil brings a lead coffee through the door of their room', byDoor(coffee))
  const leadTag = `[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Ada lead')`
  await run(`(() => { const { player, workers } = __office, lead = workers.get('Ada'); player.carry('cup'); player.pos.set(lead.desk.seat.x - 1.5, 0, lead.desk.seat.z) })()`)
  await press('e'); check('nothing is handed over through the glass', await run(`__office.player.carrying === 'cup'`))
  await run(`(() => { const { player, office } = __office; player.pos.copy(office.room.home); ${leadTag}.click() })()`)
  const handed = await run(`__follow(__office.player, () => __office.player.carrying !== 'cup')`)
  check('a coffee is handed over at the lead\'s desk, going in by the door', byDoor(handed) && await run(`document.querySelector('#score').textContent === '☕ 1 delivered'`))
  await open('#virtual'); await run('__step(2)')
  await feed(12); await run('__step(900)')
  const hide = hidden => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`)
  await hide(true); await run('__n.draws = 0; __step(30)'); check('nothing is drawn while hidden', await run('__n.draws') === 0)
  await hide(false); await run('__step(30)'); check('drawing resumes when shown', await run('__n.draws') > 0)
  // Arrivals and departures must free what they put on the graphics card
  const round = async () => { await feed(12); await run('__step(900)'); await feed(0); await run('__step(900)') }
  await round(); const held = await run('__n.live')
  for (let i = 0; i < 3; i++) await round()
  const left = await run('__n.live'); check(`people leaving free their buffers (${held} then ${left})`, left <= held)
  // Ten seconds of an office where everyone stands and waits takes fewer than 30 frames a second
  const still = office(12); for (const p of still.people) Object.assign(p, { status: 'waiting', blocker: null })
  await open('#virtual'); await run('__step(2)'); await post(still); await run('__step(900)')
  const frames = await run('(() => { let n = 0; for (let i = 0; i < 600; i++) { const d = __n.draws; __step(1, 1000 / 60); n += __n.draws > d } return n })()')
  check(`a calm office draws less often (${frames} frames in 10 s)`, frames > 0 && frames < 280)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__n.draws = 0; __step(90)'); check('reduced motion draws, but seldom', await run('__n.draws') > 0)
} else if (mode === 'panel') {
  let passed = 0, failed = 0
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (ok) passed++; else { failed++; errors.push(label) } }
  const every = fs.readdirSync(path.join(here, 'scripts/panel')).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).sort()
  const names = process.env.ONLY?.split(',') || every, tabs = Number(process.env.TABS || 4)
  if (!(Number.isInteger(tabs) && tabs >= 1)) throw new Error('TABS must be 1 or more')
  if (tabs > 1 && names.length > 1) {
    const total = await runInTabs(names, { tabs, port, args: [fileURLToPath(import.meta.url), mode, root, out] })
    passed = total.ok; failed = total.failed
    errors.push(...total.broken.map(part => 'part ' + part))
  } else for (const name of names) {
    // Each part starts from the same window, whatever the one before it left
    await size(1400, 900, 2); await send('Emulation.setEmulatedMedia', { features: [] })
    await (await import(`./panel/${name}.mjs`)).default(check)
  }
  console.log(`${passed + failed} checks, ${failed} failed, in ${names.length} parts`)
} else if (mode === 'readme') {
  // The pictures for the README and Paseo's plugin list, from made-up data only
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
  await open('#virtual'); await run('__step(2)')
  // The page has its own clock here, so the made-up times are counted from it
  const clock = () => run('Date.now()'), demo = showcase(await clock() - 14 * 60000)
  await post(demo); await run('__step(900)')
  const picture = async name => {
    await sleep(400); const file = path.join(here, 'docs', name + '.png')
    fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB`)
  }
  const click = (sel, steps) => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(${steps})`)
  await picture('office')
  await click('#tabs [data-tab=prs]', 10); await picture('pull-requests')
  await click('#tabs [data-tab=team]', 10); await click('#list [data-id=p1]', 120); await post({ ...demo, now: await clock() }); await run('__step(2)'); await picture('card')
  await click('#card .close', 10); await click('#fit', 120); await click('#tabs [data-tab=needs]', 10)
  for (let i = 0; i < 9; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 690, y: 480, deltaX: 0, deltaY: -120 }); await run('__step(8)') }
  await run('__step(60)'); await picture('needs-you')
} else if (mode === 'video') {
  await makeFilm({ send, run, post, visit, html, game, root, out, here })
} else if (mode === 'list') {
  const press = async (key, code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code }) }
  const start = async (width, height, data = projects()) => { await size(width, height); await open('#virtual'); await run('__step(2)'); await post({ ...data, isList: true }); await run('__step(30)') }
  for (const [width, height, name] of [[1400, 900, 'wide'], [1000, 800, 'medium'], [800, 500, 'short'], [400, 800, 'narrow']]) {
    await start(width, height); await shot('list-' + name); await press('j'); await press(' '); await run('__step(10)'); await shot('list-' + name + '-card')
  }
  await start(1400, 900); await press('/'); await run(`const f = document.querySelector('#find'); f.value = 'cart'; f.dispatchEvent(new Event('input'))`); await shot('list-filter')
  await run(`const g = document.querySelector('#find'); g.value = 'zzz'; g.dispatchEvent(new Event('input'))`); await shot('list-nobody')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) { await start(width, height, office(0)); await shot('list-empty-' + name) }
  await start(1400, 900, { ...office(12), sessions: [{ id: 's', name: 'Demo', project: 'demo' }], isHidden: true, people: [], needs: [] }); await shot('list-hidden')
  await start(1400, 900, { ...projects(), people: [], needs: [] }); await shot('list-home')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    const tab = () => run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10)`)
    await start(width, height); await tab(); await run(`document.querySelector('#body').scrollTop = 9999; __step(3)`); await shot('ready-' + name)
    await post({ error: 'the plugin stopped' }); await run('__step(5)'); await shot('stale-' + name)
    await start(width, height); await run(`document.querySelector('#open-setup').click(); __step(10)`)
    await post({ setup: { rows: [['claude', 'ok', 'Claude Code', '3 chats open, all read. Version 2.1.358', ''], ['codex', 'off', 'Codex', 'No Codex folder found', ''], ['paseo', 'ok', 'Paseo', 'Answers', ''], ['github', 'problem', 'GitHub', 'gh is not signed in', 'Run gh auth login in a terminal.'], ['office', 'unknown', 'Office', 'The settings file did not answer in time', 'Press Check again.']].map(([id, state, title, found, fix]) => ({ id, state, title, found, fix })) } }); await run('__step(5)'); await shot('setup-' + name)
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(projects()); await run('__step(600)'); await tab(); await shot('office-' + name)
  }
  await start(1400, 900, office(0)); await run(`document.querySelector('#open-setup').click(); __step(10)`); await post({ setup: { rows: [] } }); await run(`document.querySelector('#tabs [data-tab=needs]').click(); __step(5)`); await shot('list-empty-wide')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(3)`); await start(1400, 900); await run(`document.body.classList.add('night')`); await shot('list-night')
} else if (mode === 'shots') {
  // Colour transitions run on the real clock, so they get a moment to finish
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
  const openNeeds = () => run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(30)`)
  // What a card says about checks and files, answers on their way, and the demo
  const click = clicking(30)
  await click('#list [data-id=p1]'); await run('__step(90)'); await shot('card-proof')
  await click('#card .check'); await post({ answered: { key: 'check:p1', status: 'sent' } }); await run('document.querySelector("#card details").open = true; document.querySelector("#card").scrollTop = 9999; __step(10)'); await shot('card-files')
  await click('#card .close'); await openNeeds(); await click('.group')
  await click('[data-id=n3] .opts button'); await post({ answered: { key: 'need:n3', status: 'gone' } }); await run('__step(5)'); await shot('answered')
  await post({ ...office(12), update: { current: '0.2.0', latest: '0.3.0' } }); await click('#update .how'); await run('__step(10)'); await shot('update')
  const size = sizedAt(2)
  // Glass rooms: several sessions, one with its lead away, at night and on a narrow screen
  const many = [['Ada', 4], ['Ben', 0], ['Cy', 2], ['Dee', 3]]
  await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(900)'); await shot('rooms')
  await run(`document.querySelector('#list [data-id=Ada]').click(); __step(120)`); await shot('rooms-lead')
  await run(`document.querySelector('#card .close').click(); __step(90)`)
  await post(sessions(many, ['Cy'])); await run('__step(900)'); await shot('rooms-away')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(300)`); await shot('rooms-night')
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(600)'); await shot('rooms-narrow')
  await size(1400, 900); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(120)'); await shot('rooms-reduced')
  await send('Emulation.setEmulatedMedia', { features: [] })
  await open('#virtual'); await run('__step(2)'); await feed(0); await run('__step(120)'); await shot('empty-new')
  await click('#items .act'); await run('__step(900)'); await click('#fit'); await run('__step(90)'); await shot('demo')
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(300)'); await shot('narrow'); for (const name of tabs.slice(0, 4)) await tab(name, '-narrow')
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(90)`); await shot('card-narrow')
  await run(`document.querySelector('#card').scrollTop = 420; __step(5)`); await shot('card-narrow-scrolled')
  await click('#card .close'); await openNeeds(); await shot('needs-narrow-answers')
  await post({ ...office(12), update: { current: '0.2.0', latest: '0.3.0' } }); await click('#update .how'); await run('__step(10)'); await shot('update-narrow')
  await open('#virtual'); await run('__step(2)'); await feed(0); await run('__step(120)'); await click('#items .act'); await run('__step(300)'); await shot('demo-narrow')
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
  // Four sessions, three of them with a team, so three glass rooms are on screen
  const several = () => post(sessions([['Ada', 4], ['Ben', 0], ['Cy', 2], ['Dee', 3]]))
  await open(''); await several(); const again = setInterval(() => several().catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('4 sessions')); clearInterval(again)
  await open(''); await feed(12)
  await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`); await sleep(1000); rows.push(await measure('view hidden'))
  clearInterval(feeder)
  const listed = () => post({ ...office(12), isList: true })
  await open(''); await listed(); const reading = setInterval(() => listed().catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('list view')); clearInterval(reading)
  await open(''); await feed(0); await sleep(4000); rows.push(await measure('no agents'))
  console.table(rows)
  console.log(`page script: ${Math.round(game.length / 1024)} KB`)
}
console.log(errors.length ? 'PAGE ERRORS: ' + [...new Set(errors)].slice(0, 3).join('\n') : 'no page errors')
await quit(); process.exit(errors.length ? 1 : 0)
