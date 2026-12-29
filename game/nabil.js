// Nabil, the office coffee man: takes coffee from the bar to whoever is working, one desk after another.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Person } from './person.js'
import { paint } from './bake.js'
import { mat } from './world.js'
import { scene } from './view.js'
import { $, office, workers, isStill } from './state.js'

// Cups per trip, seconds a cup stays on a desk, seconds of pouring at the bar, one hand-over, and how long his card stays open
const TRAY = 4, KEEP = 180, POUR = 2.5, GIVE = 1.4, CARD = 5, SPEED = 2.4, DESK_TOP = .8
// He faces the coffee bar while he waits
const AT_BAR = Math.atan2(1, .8)

// Apron and tray are part of his body mesh, so they cost no draw call
function dress(body) {
  const add = (geo, color, x, y, z) => { const m = new THREE.Mesh(geo, mat(color, { roughness: .75 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; body.add(m); return m }
  const slab = (w, h, d, color, x, y, z) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z)
  slab(.28, .22, .02, '#1f7a5c', 0, .35, .143); slab(.37, .24, .025, '#1f7a5c', 0, .13, .138); add(new THREE.CylinderGeometry(.183, .183, .03, 20), '#f2c14e', 0, .235, 0).scale.z = .7
  slab(.16, .09, .012, '#f2c14e', 0, .14, .156)
  for (const s of [-1, 1]) slab(.03, .14, .02, '#f2c14e', s * .09, .5, .128).rotation.x = -.3
  slab(.5, .022, .26, '#c9ced1', 0, .31, .34); for (const s of [-1, 1]) slab(.015, .02, .26, '#8d979c', s * .25, .33, .34)
  for (const [x, z] of [[-.14, .31], [.01, .39], [.15, .32]]) { add(new THREE.CylinderGeometry(.045, .036, .09, 12), '#fbf7ec', x, .366, z); add(new THREE.CylinderGeometry(.037, .037, .008, 12), '#5a3218', x, .414, z) }
}

// Desk cups with their steam, one instance each and one draw call in all
const clock = { value: 0 }
function makeCups() {
  const tone = new THREE.Color(), at = new THREE.Matrix4(), turn = new THREE.Matrix4()
  const part = (geo, color, x, y, z, puff = 0) => {
    const g = paint(geo, tone.set(color), at.makeTranslation(x, y, z).multiply(turn))
    g.setAttribute('puff', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(puff), 1)); return g
  }
  const parts = [part(new THREE.CylinderGeometry(.085, .07, .014, 16), '#e8604c', 0, .014, 0), part(new THREE.CylinderGeometry(.056, .044, .11, 16), '#ffffff', 0, .075, 0), part(new THREE.CylinderGeometry(.047, .047, .006, 16), '#5a3218', 0, .132, 0), part(new THREE.TorusGeometry(.03, .009, 6, 12), '#ffffff', -.062, .078, 0)]
  for (let i = 1; i <= 3; i++) parts.push(part(new THREE.IcosahedronGeometry(.022, 1), '#ffffff', 0, .16, 0, i))
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, emissive: '#ffffff', emissiveIntensity: .08 })
  // The steam rises and fades away to nothing in the shader, so nothing is uploaded while it moves
  material.onBeforeCompile = shader => {
    shader.uniforms.time = clock
    shader.vertexShader = 'uniform float time;\nattribute float puff;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (puff > 0.) {
        float u = fract(time * .55 + puff / 3. + instanceMatrix[3].x);
        transformed = (transformed - vec3(0., .16, 0.)) * sin(u * 3.14) + vec3(sin(u * 7. + puff) * .025, .16 + u * .22, 0.);
      }`)
  }
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), material, 64)
  mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh)
  return mesh
}

const isAtDesk = w => !!w && workers.get(w.id) === w && !w.isLeaving && w.place === 'desk' && !w.body.isWalking && (w.p.status === 'working' || w.p.status === 'thinking')

class Nabil {
  constructor() {
    this.body = new Person('nabil', { skin: '#c68a5c', shirt: '#fdfbf2', isShortHair: true, hasPhones: false, hasHat: true, isOneMesh: true, dress })
    this.body.holdsTray = true; scene.add(this.body.g)
    this.cups = new Map(); this.served = new Map(); this.mesh = makeCups(); this.state = 'wait'; this.until = 0; this.load = 0; this.target = null; this.room = null
    // Not a button.tag: those are the sessions
    const tag = this.tag = document.createElement('div'); tag.className = 'tag nabil'; tag.setAttribute('role', 'button'); tag.tabIndex = 0; tag.innerHTML = '<b>Nabil</b><small hidden>Nabil, coffee</small>'
    tag.onclick = () => this.greet(); tag.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.greet() } }
    $('#tags').append(tag); this.closeAt = 0
  }
  greet() { const card = this.tag.querySelector('small'); card.textContent = 'Nabil, coffee'; card.hidden = !card.hidden; this.closeAt = office.now + CARD }
  // Walks to where you stand to pass the news on, then carries on with his rounds
  tell(spot, news) {
    if (isStill || !this.room || !this.room.isFree(spot)) return
    this.target = null; this.news = news; this.spot = spot.clone(); this.walkTo(this.spot, 'tell')
  }
  report(t, dt) {
    const card = this.tag.querySelector('small')
    if (this.state === 'told') { if (t >= this.until) this.moveOn(); return }
    this.body.step(dt, SPEED)
    if (this.body.isWalking && this.body.pos.distanceTo(this.spot) > 1.1) return
    this.body.path = []; this.body.face = Math.atan2(this.spot.x - this.body.pos.x, this.spot.z - this.body.pos.z)
    this.state = 'told'; this.until = t + CARD; this.closeAt = this.until; card.textContent = this.news; card.hidden = false
  }
  // A new room: back to the bar, and the cups move with their desks
  settle(room) {
    this.room = room; this.body.path = []; this.body.pos.copy(room.barista); this.body.face = this.body.g.rotation.y = AT_BAR
    this.state = 'wait'; this.target = null; this.body.giving = false; this.until = office.now + POUR; this.draw()
  }
  draw() {
    const at = new THREE.Matrix4(); let n = 0
    for (const id of this.cups.keys()) { const w = workers.get(id); if (w && n < 64) this.mesh.setMatrixAt(n++, at.setPosition(w.desk.seat.x + .92, DESK_TOP, w.desk.seat.z + .66)) }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true
  }
  clearCups(t) {
    let isChanged = false
    for (const [id, since] of this.cups) if (t - since > KEEP || !workers.has(id) || workers.get(id).isLeaving) { this.cups.delete(id); isChanged = true }
    for (const id of this.served.keys()) if (!workers.has(id)) this.served.delete(id)
    if (isChanged) this.draw()
  }
  // Whoever has waited longest, so everyone gets a turn
  pickNext() {
    const due = w => this.served.get(w.id) ?? -1
    return [...workers.values()].filter(w => isAtDesk(w) && !this.cups.has(w.id)).sort((a, b) => due(a) - due(b) || a.slot - b.slot)[0]
  }
  walkTo(to, state) { this.state = state; this.body.giving = false; this.body.walk(this.room.path(this.body.pos.clone(), to)) }
  moveOn() {
    const next = this.load > 0 && this.pickNext()
    this.target = next || null
    if (next) this.walkTo(next.desk.serve, 'walk'); else this.walkTo(this.room.barista, 'back')
  }
  work(t, dt) {
    if (this.state === 'wait') {
      if (t < this.until) return
      if (!this.pickNext()) { this.until = t + .5; return }
      this.load = TRAY; this.moveOn(); return
    }
    if (this.state === 'tell' || this.state === 'told') return this.report(t, dt)
    // The one he was going to has left or got up: on to somebody else
    if (this.state !== 'back' && !isAtDesk(this.target)) return this.moveOn()
    if (this.state === 'give') {
      if (!this.cups.has(this.target.id) && t > this.until - GIVE / 2) { this.cups.set(this.target.id, t); this.served.set(this.target.id, t); this.load--; this.target.body.nodUntil = t + .9; this.draw() }
      if (t >= this.until) this.moveOn()
      return
    }
    this.body.step(dt, SPEED)
    if (this.body.isWalking) return
    if (this.state === 'back') { this.state = 'wait'; this.until = t + POUR; this.body.face = AT_BAR; return }
    const seat = this.target.desk.seat
    this.state = 'give'; this.until = t + GIVE; this.body.giving = true; this.body.face = Math.atan2(seat.x + .92 - this.body.pos.x, seat.z + .66 - this.body.pos.z)
  }
  frame(t, dt) {
    if (office.room !== this.room) this.settle(office.room)
    if (this.closeAt && t > this.closeAt) { this.closeAt = 0; this.tag.querySelector('small').hidden = true }
    // With motion turned off he stays at the bar
    if (!isStill) { clock.value = t % 3600; this.clearCups(t); this.work(t, dt) }
    this.body.anim = this.body.isWalking ? 'walk' : 'stand'; this.body.animate(isStill ? 0 : t, dt)
  }
}
export const nabil = new Nabil()
