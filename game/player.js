// You: walking about, fetching coffee, sitting on the couch and clicking things.
import * as THREE from 'three'
import { Person } from './person.js'
import { $, set, office, workers, taken, keyOf, hasModifier } from './state.js'
import { scene, camera, orbit, renderer, letGo } from './view.js'
import { show, closeCard } from './hud.js'
import { showTab, hidePanel, nextNeed } from './inbox.js'
import { nabil } from './nabil.js'
import { takeReaderKey } from './reader.js'
import { takeRecapKey, toggleRecap } from './recap.js'
import { chooseView, takeListKey, clearFilter, focusList } from './list.js'

// You
export const player = new Person('you', { shirt: '#22282b', skin: '#e2ab80', cap: '#f2b632' }); player.face = -2.4; scene.add(player.g)
export const youTag = document.createElement('div'); youTag.className = 'tag you'; youTag.textContent = 'You'; $('#tags').append(youTag)
export const keys = new Set(); let errand = null, sayUntil = 0, hintAt = 0, coffees = 0
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// Close enough to hand something over, and not on the other side of glass
const isReach = (w, d) => flat(player.pos, w.body.pos) < d && office.room.roomAt(player.pos) === office.room.roomAt(w.body.pos)
const say = text => { set($('#hint'), text); sayUntil = office.now + 2.6 }
function grabCoffee() { player.carry('cup'); say('Coffee in hand. Take it to someone who is working hard.') }
function giveCoffee(w) {
  player.carry(null); coffees++; w.body.cheerUntil = office.now + 2
  set($('#score'), `☕ ${coffees} delivered`); say(`${w.p.name} loved it.`)
}
function interact(w) { if (player.carrying === 'cup') giveCoffee(w); else show(w.id) }
export function meet(w) { if (player.carrying === 'cup') sendPlayer(w.body.pos, w); else show(w.id) }
let couchSpot = null
function sitDown(spot) {
  if (taken.has(spot)) return say('Someone just took that seat.')
  taken.set(spot, player); couchSpot = spot; player.path = []; player.pos.copy(spot.seat); player.face = spot.face; say('Nice and comfy. Press E or walk to get up.')
}
function standUp() { if (!couchSpot) return; taken.delete(couchSpot); player.pos.copy(couchSpot.at); couchSpot = null }
function freeSeat(to) {
  let best, d = Infinity
  for (const s of office.room.seats) if (!taken.has(s) && flat(s.at, to) < d) { best = s; d = flat(s.at, to) }
  return best
}
function goSit(to) { const s = freeSeat(to); if (s) sendPlayer(s.at, s); else say('The couch is full.') }
function sendPlayer(to, then) { standUp(); errand = then || null; player.walk(office.room.path(player.pos.clone(), to)) }
function nearby() {
  if (couchSpot) return { up: true }
  if (flat(player.pos, office.room.coffee) < 1.6 && player.carrying !== 'cup') return { coffee: true }
  const seat = freeSeat(player.pos); if (seat && flat(player.pos, seat.at) < .9) return { seat }
  let best = null, d = 1.7; for (const w of workers.values()) { const n = flat(player.pos, w.body.pos); if (n < d && !w.isLeaving && isReach(w, d)) { d = n; best = w } }
  return best && { w: best }
}
function use() { const n = nearby(); if (n?.up) { standUp(); say('Back on your feet.') } else if (n?.seat) sitDown(n.seat); else if (n?.coffee) grabCoffee(); else if (n) interact(n.w) }
export function movePlayer(t, dt) {
  const room = office.room
  const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0), z = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0)
  if (x || z) {
    standUp()
    player.path = []; errand = null; letGo()
    const a = Math.atan2(x, z) + orbit.getAzimuthalAngle(), dx = Math.sin(a) * 4.2 * dt, dz = Math.cos(a) * 4.2 * dt, p = player.pos, old = p.clone(); player.face = a; player.anim = 'walk'
    p.x += dx; if (!room.isFree(p)) p.x = old.x
    p.z += dz; if (!room.isFree(p)) p.z = old.z
    const m = p.clone().sub(old).multiplyScalar(.35); orbit.target.add(m); camera.position.add(m)
  } else if (player.isWalking) {
    if (errand?.body && isReach(errand, 1.3)) player.path = []; else player.step(dt, 4.2)
    if (!player.isWalking && errand) { const e = errand; errand = null; if (e === 'coffee') grabCoffee(); else if (e.seat) sitDown(e); else if (workers.has(e.id)) isReach(e, 1.8) ? interact(e) : sendPlayer(e.body.pos, e) }
  }
  player.anim = x || z || player.isWalking ? 'walk' : couchSpot ? 'relax' : 'stand'; player.animate(t, dt)
  // The hint is for reading, so ten looks a second are plenty
  if (office.now > sayUntil && office.now > hintAt) {
    hintAt = office.now + .1
    const n = nearby()
    set($('#hint'), n?.up ? 'Press E or walk to get up' : n?.seat ? 'Press E to sit on the couch' : n?.coffee ? 'Press E to grab a coffee' : n ? (player.carrying === 'cup' ? `Press E to give ${n.w.p.name} the coffee` : `Press E to see what ${n.w.p.name} is doing`) : 'Walk with WASD or click the floor. Click a person to see their work.')
  }
}
addEventListener('keydown', e => {
  // Shortcuts of the app and keys still composing a word are not ours, Escape included
  if (hasModifier(e) || e.isComposing) return
  const k = keyOf(e)
  // A held Enter would press whatever the first one moved the focus to
  if (k === 'enter' && e.repeat) return e.preventDefault()
  if (takeReaderKey(e, k) || takeRecapKey(e, k)) return
  // In the reply box Escape only leaves the box; a filter is left before the card is closed
  if (k === 'escape') return e.target.tagName === 'INPUT' && e.target.id !== 'find' ? e.target.blur() : office.isList && clearFilter() ? undefined : office.openId ? closeCard() : hidePanel()
  if (/^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName)) return
  if (k === 'v') return e.repeat ? undefined : chooseView(!office.isList)
  if (k === 'r') return e.repeat ? undefined : toggleRecap()
  if (office.isList && takeListKey(e, k)) return e.preventDefault()
  if (k === 'n') return nextNeed()
  if (k === 'p') return showTab('prs')
  if (k === 't') return office.isList ? focusList() : showTab('team')
  // There is nobody to walk about in the list, and the arrows scroll it
  if (office.isList) return
  if (k === 'e') return use()
  if (/^(w|a|s|d|arrow(up|down|left|right))$/.test(k)) { keys.add(k); e.preventDefault() }
})
addEventListener('keyup', e => keys.delete(keyOf(e))); addEventListener('blur', () => keys.clear())

const ray = new THREE.Raycaster(), REACH = 14; let down = null, pressed = null
function aimAt(e) {
  const r = renderer.domElement.getBoundingClientRect()
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera)
  return r
}
// Somebody walking is small and moves on, so a click just beside them counts
function findWalker(e, r) {
  const toScreen = (pos, y) => { const v = new THREE.Vector3(pos.x, y, pos.z).project(camera); return new THREE.Vector3(r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, 0) }
  const at = new THREE.Vector3(e.clientX, e.clientY, 0), near = new THREE.Vector3()
  const farFrom = w => new THREE.Line3(toScreen(w.body.pos, 0), toScreen(w.body.pos, 1.8)).closestPointToPoint(at, true, near).distanceTo(at)
  return [...workers.values()].filter(w => w.body.isWalking).map(w => [farFrom(w), w]).sort((a, b) => a[0] - b[0]).find(([far]) => far < REACH)?.[1]
}
function findPerson(e) {
  const r = aimAt(e), hit = ray.intersectObjects([...[...workers.values()].map(w => w.body.g), nabil.body.g])[0]
  if (hit) return hit.object.userData.id === 'nabil' ? nabil : workers.get(hit.object.userData.id)
  return findWalker(e, r)
}
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; pressed = office.room && findPerson(e) })
renderer.domElement.addEventListener('pointerup', e => {
  const room = office.room
  if (!down || !room || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
  // Whoever was there at the press, as they may have walked on by now
  const person = pressed || findPerson(e), people = [...workers.values()]
  if (person === nabil) return nabil.greet()
  if (workers.has(person?.id)) return meet(workers.get(person.id))
  aimAt(e)
  const owner = people.find(w => ray.intersectObjects(w.desk.screens)[0]); if (owner) return show(owner.id)
  const rack = Object.values(room.racks).find(r => ray.intersectObject(r.g)[0]); if (rack) return say(`${rack.name}: ${rack.note}. Agents come here when they query it.`)
  const sofa = ray.intersectObject(room.couch)[0]; if (sofa) return goSit(sofa.point)
  if (ray.intersectObject(room.machine)[0]) return sendPlayer(room.coffee, 'coffee')
  const f = ray.intersectObjects([room.floor, room.lounge.floor])[0]; if (f) sendPlayer(f.point)
})

// A new room: stand up, stop, and step back if the old spot is now inside something
export function resetPlayer() {
  couchSpot = null; player.path = []
  if (!office.room.isFree(player.pos)) player.pos.copy(office.room.home)
}
