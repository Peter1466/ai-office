import { office } from '../../game/demo.mjs'
import { send, run, hooked, visit, post, size } from '../bench/browser.mjs'

// The camera stays with whoever you picked, and leaves the angle and distance to you
export default async function checkFollow(check) {
  const page = await hooked(); let visits = 0
  // Everybody at their desk, so only the person a check moves is walking
  const seated = (change = {}, count = 12) => {
    const data = office(count); data.needs = []
    for (const p of data.people) Object.assign(p, { status: 'working', blocker: null, isShellRunning: false }, change[p.id])
    return data
  }
  const open = async (data = seated()) => {
    await visit(`file://${page}?${visits++}#virtual`); await run('__step(2)'); await post(data)
    // Nabil's rounds are not what is being looked at
    await run(`__office.nabil.frame = () => {}; __step(120)`)
  }
  const PROBE = `(id => { const { camera, orbit, workers } = __office, w = workers.get(id), p = w?.body.pos.clone().setY(.9).project(camera), arm = camera.position.clone().sub(orbit.target)
    return { x: p && (p.x + 1) / 2 * innerWidth, y: p && (1 - p.y) / 2 * innerHeight, far: arm.length(), up: Math.acos(arm.y / arm.length()), round: Math.atan2(arm.x, arm.z), cam: camera.position.toArray(), at: orbit.target.toArray(), isWalking: !!w?.body.isWalking } })`
  const look = (id = 'p1') => run(`${PROBE}('${id}')`)
  // Every frame as it is drawn
  const watch = (frames, id = 'p1', ms = 1000 / 30) => run(`Array.from({ length: ${frames} }, () => (__step(1, ${ms}), ${PROBE}('${id}')))`)
  const moved = (a, b) => Math.hypot(...a.cam.map((n, i) => n - b.cam[i]))
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  const isSameView = (a, b) => Math.abs(a.far - b.far) < .02 && Math.abs(a.up - b.up) < .002 && Math.abs(a.round - b.round) < .002
  const isStanding = (a, b) => moved(a, b) < .01
  const pick = async (id = 'p1', frames = 150) => { await run(`__office.workers.get('${id}').tag.click(); __step(${frames})`); return look(id) }
  // Sends somebody to the bell or back to their desk, and returns every frame of the way
  let away = false
  const walk = async (id = 'p1', isBack = false) => {
    await post(seated(isBack ? {} : { [id]: { status: 'waiting' } }))
    const frames = []
    for (let i = 0; i < 12 && !(frames.some(f => f.isWalking) && !frames.at(-1).isWalking); i++) frames.push(...await watch(60, id))
    away = !isBack; frames.push(...await watch(90, id)); return frames
  }
  const stayedWith = (frames, start) => frames.some(f => f.isWalking) && frames.every(f => apart(f, start) * f.far / 11 < 140) && apart(frames.at(-1), start) < 3
  const longest = frames => Math.max(...frames.slice(1).map((f, i) => moved(f, frames[i])))
  const mouse = (type, x, y, more) => send('Input.dispatchMouseEvent', { type, x, y, ...more })
  const drag = async (x, y, dx, dy, button = 'left', modifiers = 0) => {
    const buttons = button === 'left' ? 1 : 2
    await mouse('mousePressed', x, y, { button, buttons, modifiers, clickCount: 1 })
    for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', x + dx * i / 6, y + dy * i / 6, { button, buttons, modifiers }); await run('__step(1)') }
    // The turn runs on by itself for a while
    await mouse('mouseReleased', x + dx, y + dy, { button, modifiers, clickCount: 1 }); await run('__step(300)')
  }
  const wheel = async (dy, x = 150, y = 750) => { await mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy }); await run('__step(90)') }
  // Two fingers that spread and slide
  const pinch = async () => {
    const at = i => [{ x: 420 - 8 * i + 12 * i, y: 500, id: 1 }, { x: 560 + 8 * i + 12 * i, y: 500, id: 2 }]
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let i = 1; i <= 8; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await run('__step(1)') }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await run('__step(90)')
  }
  const key = (type, name, more) => send('Input.dispatchKeyEvent', { type, key: name, ...more })
  const press = async name => { await key('keyDown', name, name === 'Enter' ? { text: '\r', windowsVirtualKeyCode: 13 } : {}); await run('__step(3)'); await key('keyUp', name) }
  const click = async sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(150)`)
  await size(1400, 900)

  // A real click on somebody walking: a little beside them, a small slide, and they walk on before the button is let go
  const opened = []
  for (const [tries, beside] of [[25, 9], [32, 0], [40, -9]]) {
    await open(); await post(seated({ p1: { status: 'waiting' } })); await watch(tries)
    const at = await look(); if (!at.isWalking) continue
    await mouse('mousePressed', at.x + beside, at.y, { button: 'left', buttons: 1, clickCount: 1 }); await run('__step(3)')
    await mouse('mouseMoved', at.x + beside + 2, at.y + 1, { button: 'left', buttons: 1 }); await run('__step(2)')
    await mouse('mouseReleased', at.x + beside + 2, at.y + 1, { button: 'left', clickCount: 1 }); await run('__step(3)')
    opened.push(await run(`document.querySelector('#card').hidden ? 'none' : __office.office.openId`))
  }
  check(`a click on somebody walking opens their card (${opened.join(', ')})`, opened.length === 3 && opened.every(id => id === 'p1'))

  // A walk there and back
  await open(); let start = await pick()
  check(`a picked person stands clear of the card (${Math.round(start.x)}px)`, start.x < 600)
  let way = await walk()
  check(`a picked person stays in view through a walk and after it (${Math.round(Math.max(...way.map(f => apart(f, start))))}px)`, stayedWith(way, start))
  check(`and the camera takes no jumps (${longest(way).toFixed(2)})`, longest(way) < .2)
  check('and the angle and distance stay as they were', way.every(f => isSameView(f, start)))
  way = await walk('p1', true); check('and through the walk back to the desk, where they sit down', stayedWith(way, start) && !way.at(-1).isWalking)
  const sat = way.findLastIndex(f => f.isWalking) + 60
  check('two seconds after they sit the camera is exactly still', moved(way[sat], way[sat + 6]) < 1e-9)

  // Turning and zooming are yours
  await drag(400, 500, 90, 30); let mine = await look()
  check('a turn goes round the person, who stays where they were on screen', Math.abs(mine.round - start.round) > .2 && apart(mine, start) < 8)
  way = await walk(); check('after a turn they are still followed, at the angle you chose', stayedWith(way, mine) && way.every(f => isSameView(f, mine)))
  await walk('p1', true); const before = await look(); await wheel(240); mine = await look()
  check(`a zoom goes to the person, not to the pointer (${Math.round(apart(mine, before))}px)`, mine.far > before.far + 1 && apart(mine, before) < 40)
  way = await walk(); check('after a zoom they are still followed, at the distance you chose', stayedWith(way, mine) && way.every(f => isSameView(f, mine)))
  await walk('p1', true); mine = await look(); await pinch(); const pinched = await look()
  check('two fingers zoom and turn, and keep following', Math.abs(pinched.far - mine.far) > .5 && Math.abs(pinched.round - mine.round) > .05 && apart(pinched, mine) < 60 && stayedWith(await walk(), pinched))

  // A turn or a zoom in the first glide ends it where you are
  for (const [what, act] of [['a zoom', () => mouse('mouseWheel', 150, 750, { deltaX: 0, deltaY: 120 })], ['a turn', async () => { await mouse('mousePressed', 400, 500, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseMoved', 440, 500, { button: 'left', buttons: 1 }); await mouse('mouseReleased', 440, 500, { button: 'left', clickCount: 1 }) }]]) {
    await open(); await pick('p1', 4); await act(); await run('__step(60)'); mine = await look(); await run('__step(150)'); const later = await look()
    check(`${what} during the first glide ends it (${mine.far.toFixed(1)})`, mine.far > 14 && Math.abs(mine.far - later.far) < .02)
  }

  // A real click slides a little, and a turn runs on for a while after it
  const clickOn = async (id, slide) => {
    const p = await look(id); await mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: 1 })
    if (slide) await mouse('mouseMoved', p.x + slide, p.y, { button: 'left', buttons: 1 })
    await run('__step(1)'); await mouse('mouseReleased', p.x + slide, p.y, { button: 'left', clickCount: 1 }); await run('__step(200)')
  }
  await open(); await clickOn('p1', 2); mine = await look()
  check(`a click that slides a little still brings the view close (${mine.far.toFixed(1)})`, mine.far < 12)
  await open(); await mouse('mousePressed', 400, 800, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseMoved', 460, 800, { button: 'left', buttons: 1 }); await run('__step(1)'); await mouse('mouseReleased', 460, 800, { button: 'left', clickCount: 1 }); await run('__step(3)')
  mine = await pick('p1', 200); check(`and so does a pick right after a turn (${mine.far.toFixed(1)})`, mine.far < 12)

  // What ends following
  const ends = async (name, act, id = 'p1') => {
    await open(); await pick(id); await act(); await run('__step(150)'); const from = await look(id), frames = await walk(id)
    const isFree = await run(`__office.orbit.touches.TWO === 2`)
    check(`${name} ends following`, frames.some(f => f.isWalking) && frames.every(f => isStanding(f, from)) && isFree)
  }
  await ends('a right drag', () => drag(400, 500, 80, 40, 'right'))
  await ends('a drag with Shift', () => drag(400, 500, 80, 40, 'left', 8))
  await ends('a walking key', async () => { await key('keyDown', 'a'); await run('__step(10)'); await key('keyUp', 'a') })
  await ends('Whole office', () => click('#fit'))
  await ends('closing the card', () => click('#card .close'))
  await open(); await pick(); start = await look(); await post(seated({ p1: { status: 'waiting' } })); await watch(12)
  await mouse('mousePressed', 400, 500, { button: 'right', buttons: 2, clickCount: 1 }); await watch(6); await mouse('mouseReleased', 400, 500, { button: 'right', clickCount: 1 }); way = await watch(400)
  check('a right click that moves nothing keeps following', way.some(f => f.isWalking) && apart(way.at(-1), start) < 3)
  await open(); await pick(); await drag(400, 500, 80, 40, 'right'); const panned = await look(); await run('__step(90)')
  check('a pan stays where you put it', isStanding(panned, await look()))
  await open(); await pick(); await mouse('mousePressed', 400, 800, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', 400, 800, { button: 'left', clickCount: 1 }); await run('__step(150)')
  start = await look(); check('a click on the floor keeps following', stayedWith(await walk(), start))

  // Somebody else
  await open(); await pick(); start = await pick('p5')
  const first = await walk('p1'), second = await walk('p5')
  check('picking somebody else follows them instead', first.every(f => isStanding(f, first[0])) && stayedWith(second, start))

  // Gone home, the card still open
  await open(); await pick()
  const left = seated(); left.people = left.people.filter(p => p.id !== 'p1'); left.home = [{ id: 'p1', name: 'Gone', task: 'Done', agentId: '', at: left.now, last: 'Ran the tests' }]
  const from = await look(); await post(left); way = await watch(90)
  check('somebody who walks to the door with their card open is not followed', way.some(f => f.isWalking) && way.every(f => isStanding(f, from)) && await run(`!document.querySelector('#card').hidden`))

  // A chat that starts anew is missing from a reading
  await open(); await pick(); start = await look()
  await run(`__office.workers.get('p1').isLeaving = true`); await watch(10); way = await walk(); await run('__step(900)'); mine = await look()
  check('somebody missing for a moment is followed again', way.some(f => f.isWalking) && !mine.isWalking && apart(mine, start) < 3)
  // The first frame after a short absence: a zoom meanwhile adds no jump of its own
  const firstStep = async dy => {
    await open(); await pick(); await run(`__office.workers.get('p1').isLeaving = true`)
    if (dy) await mouse('mouseWheel', 150, 750, { deltaX: 0, deltaY: dy }); await run('__step(12)')
    const before = await look(); await run(`__office.workers.get('p1').isLeaving = false`); const [next] = await watch(1)
    return moved(before, next)
  }
  const [still, zoomed] = [await firstStep(0), await firstStep(480)]
  check(`the view does not jump when they come back after a zoom (${still.toFixed(2)}, ${zoomed.toFixed(2)})`, zoomed < still + .2)
  await open(); await pick(); const more = seated({}, 20); more.people = more.people.filter(p => p.id !== 'p1'); more.home = left.home
  const shape = await run('__office.office.shape'); await post(more); await run('__step(5)'); const framed = await run('__office.camera.position.distanceTo(__office.orbit.target)')
  check(`a room rebuilt as they go home, others coming in, is shown whole (${framed.toFixed(1)})`, shape !== await run('__office.office.shape') && framed > 14)

  // On a narrow window they stay near the middle on the way
  await size(390, 800); await open(); start = await pick(); way = await walk(); const strayed = Math.max(...way.map(f => Math.abs(f.x - start.x)))
  check(`on a narrow window a walk stays near the middle (${Math.round(strayed)}px)`, way.some(f => f.isWalking) && strayed < 70); await size(1400, 900)

  // Seated, the camera is at rest and the office draws as rarely as with nobody picked
  const resting = () => run(`(() => { let changes = 0, drawn = 0; const count = () => changes++; __office.orbit.addEventListener('change', count)
    for (let i = 0; i < 120; i++) { const n = __n.draws; __step(1, 1000 / 60); if (__n.draws > n) drawn++ }
    __office.orbit.removeEventListener('change', count); return { changes, fps: drawn / 2 } })()`)
  await open(); await run('__step(600)'); const none = await resting()
  const loud = []
  for (let i = 0; i < 12; i++) { await pick('p' + i, 240); const r = await resting(); if (r.changes || r.fps > none.fps) loud.push(`p${i} ${r.changes} ${r.fps}`) }
  check(`a picked person at any desk leaves the camera at rest and the pace at ${none.fps} a second (${loud})`, !loud.length && none.fps <= 16)

  // Every way of picking
  const followsAfter = async (name, act, id) => {
    await act(); await run('__step(150)'); id ||= await run(`__office.office.openId`); start = await look(id)
    const frames = await walk(id), isThere = frames.every(f => f.x > 0 && f.x < 1400 && f.y > 0 && f.y < 900)
    check(`${name} follows`, !!id && isThere && stayedWith(frames, start))
  }
  await open(); await followsAfter('a click on the person', async () => {
    const p = await look('p1'); await mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', p.x, p.y, { button: 'left', clickCount: 1 })
  })
  await open(); await followsAfter('a row of the Team tab, by keyboard,', async () => { await click('#tabs [data-tab=team]'); await run(`document.querySelector('#list [data-id=p2]').focus()`); await press('Enter') }, 'p2')
  const asking = () => { const d = seated(); d.needs = [{ ...office(12).needs[0], id: 'n', person: 'p3', agentId: '' }]; return d }
  await open(asking()); await followsAfter('a card of the inbox', () => click('#items [data-id=n] .go, #items button[data-id=n]'), 'p3')
  await open(asking()); await followsAfter('the N key', () => press('n'), 'p3')
  await open(); await followsAfter('a pick in the list view, once 3D is shown,', async () => { await press('v'); await click('#groups [data-id=p4]'); await press('v') }, 'p4')
  await open({ ...seated(), isList: true }); await followsAfter('a pick made before the 3D view was ever shown', async () => { await click('#groups [data-id=p4]'); await press('v') }, 'p4')

  // A new room and a new window size keep them
  await open(); await pick(); await drag(400, 500, 90, 30); mine = await look(); const rooms = await run(`__office.office.shape`)
  await post(seated({}, 20)); await run('__step(150)'); const rebuilt = await look()
  check('a rebuilt room keeps following, at your angle and distance', rooms !== await run(`__office.office.shape`) && isSameView(mine, rebuilt) && apart(mine, rebuilt) < 60)
  await size(1100, 800); await run('dispatchEvent(new Event("resize")); __step(150)'); const small = await look()
  check('a resize keeps following, at your angle and distance', isSameView(mine, small) && small.x > 0 && small.x < 1100 && small.y > 0 && small.y < 800)
  await size(1400, 900)

  // With motion turned off the view goes there at once, and only when somebody has moved
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open(); await run(`__office.workers.get('p1').tag.click()`)
  let frames = await watch(30, 'p1', 300)
  check('with motion turned off a pick is there at once', frames[0].far < 12 && frames.every(f => isStanding(f, frames[0])))
  await post(seated({ p1: { status: 'waiting' } })); frames = await watch(30, 'p1', 300)
  const jumps = frames.slice(1).filter((f, i) => moved(f, frames[i]) > .001).length
  check(`and follows a move in one step (${jumps})`, jumps <= 1 && apart(frames.at(-1), await look()) < 1 && Math.abs(frames.at(-1).x - 458) < 60)
  await send('Emulation.setEmulatedMedia', { features: [] })
}
