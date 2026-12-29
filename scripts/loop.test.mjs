// The draw loop on a made-up clock. Run: node --test scripts/loop.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { startLoop } from '../game/loop.js'

globalThis.innerWidth = globalThis.innerHeight = 800
globalThis.document = { hidden: false, addEventListener() {} }
globalThis.IntersectionObserver = class { observe() {} }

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
