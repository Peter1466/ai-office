// The draw loop, the desk screens and the still parts, on a made-up clock. Run: node --test scripts/loop.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { bake, paint, pin, rig } from '../game/bake.js'
import { Person } from '../game/person.js'
import { startLoop } from '../game/loop.js'

globalThis.innerWidth = globalThis.innerHeight = 800
globalThis.document = { hidden: false, addEventListener() {} }
globalThis.IntersectionObserver = class { observe() {} }
globalThis.matchMedia = () => ({ matches: false })
const { paintScreen } = await import('../game/screen.js')

function run(fps) {
  const seen = { frames: 0, shadows: 0, changes: [] }
  let tick, ms = 0
  const renderer = { setAnimationLoop: f => { tick = f }, shadowMap: { set needsUpdate(v) { seen.shadows++ } } }
  startLoop(renderer, {}, () => seen.frames++, () => fps, isOn => seen.changes.push(isOn))
  const pass = (times, gap) => { for (let i = 0; i < times; i++) tick(ms += gap) }
  return { seen, pass }
}
const FINE = 1000 / 30

test('a machine that keeps up, or one slow spell, stays sharp', () => {
  const { seen, pass } = run(30)
  pass(600, FINE); pass(100, 90); pass(600, FINE); pass(1, 60_000); pass(100, 90)
  assert.deepEqual(seen.changes, [])
})

test('long gaps between frames, as after a hidden or sleeping view, do not make the office lighter', () => {
  const { seen, pass } = run(30)
  pass(300, 1500)
  assert.deepEqual(seen.changes, [])
})

test('a slow machine goes lighter and comes back once it keeps up', () => {
  const { seen, pass } = run(30)
  pass(300, 90)
  assert.deepEqual(seen.changes, [true])
  pass(9 * 60, FINE)
  assert.deepEqual(seen.changes, [true])
  pass(2 * 60, FINE)
  assert.deepEqual(seen.changes, [true, false])
})

test('a 30 Hz display, which gives 15 frames of the 20 asked for, comes back to sharp too', () => {
  const { seen, pass } = run(20)
  pass(300, 200); pass(11 * 60, 1000 / 15)
  assert.deepEqual(seen.changes, [true, false])
})

test('each return to sharp waits twice as long as the one before', () => {
  const { seen, pass } = run(30)
  pass(300, 90); pass(11 * 60, FINE); pass(300, 90)
  assert.deepEqual(seen.changes, [true, false, true])
  pass(19 * 60, FINE)
  assert.deepEqual(seen.changes, [true, false, true])
  pass(3 * 60, FINE)
  assert.deepEqual(seen.changes, [true, false, true, false])
})

test('a lighter office draws at most 30 frames and 10 shadows a second', () => {
  const { seen, pass } = run(60)
  Object.assign(seen, { frames: 0, shadows: 0 }); pass(600, 1000 / 60)
  assert.deepEqual([seen.frames, seen.shadows], [600, 300])
  const slow = run(30); slow.pass(300, 90); Object.assign(slow.seen, { frames: 0, shadows: 0 }); slow.pass(540, 1000 / 60)
  assert.deepEqual([slow.seen.frames, slow.seen.shadows], [270, 90])
})

test('everyone at their desks: shadows are drawn 10 times a second at most', () => {
  const { seen, pass } = run(15); Object.assign(seen, { frames: 0, shadows: 0 }); pass(600, 1000 / 60)
  assert.deepEqual([seen.frames, seen.shadows], [150, 75])
})

test('behind another app the display never wakes the office; a timer does, and a click at once', async () => {
  let tick = null, frames = 0, fps = 1
  const { wake } = startLoop({ setAnimationLoop: f => { tick = f }, shadowMap: {} }, {}, () => frames++, () => fps, () => {})
  tick(2000); await null
  assert.deepEqual([frames, tick], [1, null])
  fps = 60; wake(); tick(2100); await null
  assert.deepEqual([frames, typeof tick], [2, 'function'])
})

test('the page says when it is hidden and draws nothing until it is seen again', () => {
  let tick = null, change; const said = [], was = document.addEventListener
  document.addEventListener = (_, f) => { change = f }
  startLoop({ setAnimationLoop: f => { tick = f }, shadowMap: {} }, {}, () => {}, () => 1, () => {}, isSeen => said.push(isSeen))
  tick(2000); document.hidden = true; change()
  assert.equal(tick, null)
  document.hidden = false; change()
  assert.equal(typeof tick, 'function'); assert.deepEqual(said, [true, false, true])
  document.addEventListener = was
})

test('a page that starts hidden says so at once and draws nothing', () => {
  let tick = 'untouched'; const said = []
  document.hidden = true
  startLoop({ setAnimationLoop: f => { tick = f }, shadowMap: {} }, {}, () => {}, () => 30, () => {}, isSeen => said.push(isSeen))
  document.hidden = false
  assert.deepEqual([tick, said], [null, [false]])
})

test('a paused view draws nothing and still says it is seen; hidden says it is not', () => {
  let tick = null, change; const said = [], was = document.addEventListener
  document.addEventListener = (_, f) => { change = f }
  const { setPaused } = startLoop({ setAnimationLoop: f => { tick = f }, shadowMap: {} }, {}, () => {}, () => 30, () => {}, isSeen => said.push(isSeen))
  setPaused(true)
  assert.deepEqual([tick, said], [null, [true]])
  document.hidden = true; change(); document.hidden = false; change()
  assert.deepEqual([tick, said], [null, [true, false, true]])
  setPaused(false)
  assert.equal(typeof tick, 'function'); assert.deepEqual(said, [true, false, true])
  document.addEventListener = was
})

// A screen that keeps the drawing steps of its last picture, and how often it was sent to the graphics card
function makeScreen() {
  const scr = { w: 640, h: 384, key: null, sent: 0, steps: [] }; let steps = []
  scr.t = { set needsUpdate(_) { scr.sent++; scr.steps = steps; steps = [] } }
  scr.ctx = new Proxy({}, {
    get: (_, k) => k === 'measureText' ? s => ({ width: s.length * 11 }) : (...all) => { steps.push([k, ...all]); return { addColorStop() {} } },
    set: (_, k, v) => { steps.push([k, v]); return true },
  })
  return scr
}
const START = Date.UTC(2025, 0, 1, 12), LINES = ['+const total = 1', ' return total', '-old line'], OUT = ['ok first', 'FAIL second', 'third 3']
const SCREENS = {
  code: { kind: 'code', peek: { lines: LINES } },
  shell: { kind: 'terminal', peek: { lines: ['npm test'], out: OUT } },
  'shell with no output': { kind: 'terminal', peek: { lines: ['npm test', 'and more'] } },
  web: { kind: 'web', text: 'Reading a page', peek: { out: OUT } },
  'web still loading': { kind: 'web', text: 'Reading a page' },
  team: { kind: 'team', peek: { lines: ['Please look at this'] } },
  search: { kind: 'read', peek: { lines: ['total'], out: OUT } },
  reading: { kind: 'read', peek: { out: [...OUT, ...OUT, ...OUT, ...OUT] } },
  'reading still loading': { kind: 'read', text: 'Reading a file' },
}

test('a desk screen always shows what a fresh drawing would, and is drawn again only when that differs', t => {
  t.mock.timers.enable({ apis: ['Date'], now: START })
  for (const [name, act] of Object.entries(SCREENS)) for (const status of ['working', 'thinking']) for (const isRunning of [true, false]) for (const isStill of [false, true]) {
    const scr = makeScreen(), what = [name, status, isRunning, isStill].join(), doing = { ...act, at: START }; let sent = 0
    for (let ms = 7; ms < 63_000; ms += ms < 9000 ? 13 : 331) {
      t.mock.timers.setTime(START + ms)
      const p = { status, name: 'Alex', log: [], [isRunning ? 'now' : 'lastAction']: doing }, fresh = makeScreen()
      paintScreen(scr, p, ms / 1000, isStill); paintScreen(fresh, p, ms / 1000, isStill); sent++
      assert.deepEqual(scr.steps, fresh.steps, `${what} at ${ms} ms`)
    }
    assert.ok(scr.sent < sent * .6, `${what}: sent ${scr.sent} times of ${sent}`)
    if (isStill && !isRunning) assert.equal(scr.sent, 1, what)
  }
})

test('a desk screen follows its person: another command, more output, another status', () => {
  const scr = makeScreen(), at = Date.now(), p = { status: 'working', name: 'Alex', log: [], lastAction: { at, ...SCREENS.shell } }
  const isRepainted = change => { const was = scr.sent; Object.assign(p, change); paintScreen(scr, p, 5, true); return scr.sent > was }
  assert.equal(isRepainted({}), true); assert.equal(isRepainted({}), false)
  assert.equal(isRepainted({ lastAction: { at, ...SCREENS.shell, peek: { lines: ['npm test'], out: [...OUT, 'fourth'] } } }), true)
  assert.equal(isRepainted({ lastAction: { at, ...SCREENS.shell, peek: { lines: ['npm run page'], out: [...OUT, 'fourth'] } } }), true)
  assert.equal(isRepainted({ status: 'thinking' }), true); assert.equal(isRepainted({ status: 'waiting' }), true); assert.equal(isRepainted({ status: 'working' }), true)
})

test('painting a rounded box copies it without building another one', () => {
  let built = 0
  class Counted extends RoundedBoxGeometry { constructor(...a) { super(...a); built++ } }
  const box = new Counted(.4, .2, .7, 2, .05), color = new THREE.Color('#3d93c9'), matrix = new THREE.Matrix4().makeRotationY(1).setPosition(2, 3, 4)
  const old = box.clone().deleteAttribute('uv').applyMatrix4(matrix)
  built = 0
  const g = paint(box, color, matrix)
  assert.equal(built, 0, 'painting built a box of its own')
  assert.deepEqual(Object.keys(g.attributes), ['position', 'normal', 'color'])
  assert.deepEqual([g.index, g.attributes.position.count, g.attributes.color.count], [null, old.attributes.position.count, old.attributes.position.count])
  assert.deepEqual([g.groups, g.drawRange], [old.groups, old.drawRange])
  for (const name of ['position', 'normal']) assert.deepEqual(g.attributes[name].array, old.attributes[name].array, name)
  assert.deepEqual(Array.from(g.attributes.color.array.slice(-3)), Array.from(new Float32Array(color.toArray())))
})

test('what never moves within its parent is worked out once, and still follows that parent', () => {
  const root = new THREE.Group(), joint = new THREE.Group(); root.add(joint)
  joint.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())); bake(joint)
  const [still] = joint.children
  root.position.x = 3; joint.position.y = 2; root.updateMatrixWorld()
  assert.deepEqual([still.matrixAutoUpdate, still.matrixWorld.elements.slice(12, 15)], [false, [3, 2, 0]])
  rig(root, [joint], new THREE.Sphere())
  const skin = root.children.find(o => o.isSkinnedMesh); root.position.x = 5; root.updateMatrixWorld()
  assert.deepEqual([skin.matrixAutoUpdate, skin.matrixWorld.elements[12], skin.getVertexPosition(0, new THREE.Vector3()).x], [false, 5, .5])
  const cup = new THREE.Object3D(); cup.position.set(0, 1, 0); joint.add(cup); pin(cup); root.updateMatrixWorld()
  assert.deepEqual([cup.matrixAutoUpdate, cup.matrixWorld.elements.slice(12, 15)], [false, [5, 3, 0]])
  assert.ok(skin.customDepthMaterial, 'the shadow of a skinned mesh has a material of its own')
})

test('what a person carries stays put in their hands, and follows them', () => {
  const { g, items } = new Person('p1', {}); g.position.x = 4; g.updateMatrixWorld()
  for (const [name, item] of Object.entries(items)) item.traverse(o => assert.equal(o.matrixAutoUpdate, false, name))
  assert.ok(Math.abs(items.cup.matrixWorld.elements[12] - 4.265) < .001)
})
