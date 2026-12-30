// A flat-cartoon sitcom townsperson with a small pose system.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { box, tube, mat } from './world.js'
import { bake, pin, rig } from './bake.js'
import { CHRISTMAS, wearSantaHat } from './christmas.js'

const SKIN = ['#ffd2b0', '#f7bd90', '#dd9c6b', '#b57747', '#8a5533', '#ffdcc0'], HAIR = ['#24170f', '#6b3d1f', '#c2561f', '#f2c33c', '#8b9097', '#a32c22']
const SHIRT = ['#e8432f', '#2f8fe0', '#ffc21f', '#8a5bd6', '#2fae5b', '#ec5a9a', '#fdfbf2', '#ff8a2a'], PANTS = ['#2f4f9e', '#8a6038', '#3b3f4a', '#3f8a4a']
// A Codex agent's clothes: a near-black hoodie with a white ">_" prompt, white headphones and white shoes
const NIGHT = '#131315', SLATE = '#2c2c30', CHALK = '#f7f7f5'
// A Claude agent's clothes: a terracotta jumper, cream trim and a four-point sparkle of our own
const CLAY = '#d97757', CREAM = '#fbf0dc', TWINKLE = new THREE.MeshBasicMaterial({ color: '#ff9a5c', toneMapped: false })
// Any other agent's clothes: plain grey-blue, no logo
const MIST = '#7e93aa', DUSK = '#4d5b70', BOOT = '#38414e'
const STYLES = [0, 1, 2, 3, 5, 6], SHORT = 4, INK = '#1d1714', WHITE = '#fbf7ec', DARK = '#22282b', EYE = '#ffffff', LIP = '#7a2f24', SHOE = ['#2a2422', '#6b3f22']
export const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }

const shapes = new Map()
const shape = (key, make) => { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key) }
const ball = (r, w = 14, h = 10) => shape(`b${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h))
const pill = (r, len) => shape(`p${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10))
const can = (a, b, h) => shape(`c${a},${b},${h}`, () => new THREE.CylinderGeometry(a, b, h, 16))
const soft = (w, h, d, r) => shape(`s${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r))
const ring = (r, t, arc = Math.PI * 2) => shape(`r${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 6, 20, arc))
// A dome: the top of a ball, down to the given angle
const dome = (r, to) => shape(`d${r},${to}`, () => new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, to))
// A ball with the face left open, for longer hair
const hood = (r, from, to) => shape(`h${r},${from},${to}`, () => new THREE.SphereGeometry(r, 18, 10, Math.PI / 2 + .95, Math.PI * 2 - 1.9, from, to - from))
const torso = () => shape('torso', () => new THREE.LatheGeometry([[0, .03], [.15, .035], [.175, .09], [.17, .2], [.2, .36], [.21, .46], [.18, .53], [.09, .575], [0, .58]].map(p => new THREE.Vector2(...p)), 16).scale(1, 1, .68))

function part(parent, geo, color, x, y, z, scale, turn) {
  const m = new THREE.Mesh(geo, mat(color, { roughness: .75 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true
  if (scale) m.scale.set(...scale)
  if (turn) m.rotation.set(...turn)
  parent.add(m); return m
}
const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); j.userData.isLive = true; parent.add(j); return j }

function dressTorso(body, top, shirt, pants, skin, girth) {
  part(body, torso(), shirt, 0, 0, 0, [girth, 1, girth])
  part(body, can(.168, .178, .12), pants, 0, .065, 0, [1.03 * girth, 1, .72 * girth])
  part(body, box0(), skin, 0, .6, 0, [.13, .1, .12])
  if (top === 0) part(body, ring(.075, .018), WHITE, 0, .565, .005, [1, .85, 1], [Math.PI / 2, 0, 0])
  else if (top === 1) part(body, ring(.082, .024), shirt, 0, .562, 0, [1, .9, 1], [Math.PI / 2, 0, 0])
  else if (top === 2) for (const s of [-1, 1]) part(body, soft(.1, .035, .055, .014), WHITE, s * .062, .535, .115 * girth, null, [.55, 0, s * -.5])
  else {
    for (const s of [-1, 1]) part(body, soft(.085, .03, .05, .012), WHITE, s * .052, .54, .112 * girth, null, [.55, 0, s * -.5])
    part(body, soft(.05, .25, .022, .01), DARK, 0, .37, .143 * girth, null, [-.07, 0, 0])
  }
}
// Near-black and white: cords at the neck, and a large ">_" straight on the chest
function dressHoodie(body, girth) {
  part(body, ring(.092, .04), NIGHT, 0, .555, -.008, [1.05, .95, 1], [Math.PI / 2, 0, 0])
  part(body, soft(.29, .19, .1, .048), SLATE, 0, .47, -.135 * girth)
  part(body, soft(.23, .085, .05, .024), SLATE, 0, .17, .112 * girth)
  for (const s of [-1, 1]) part(body, soft(.014, .1, .012, .005), CHALK, s * .046, .49, .14 * girth, null, [-.2, 0, s * .08])
  const on = (x, y, w, tilt = 0) => part(body, soft(w, .032, .018, .008), CHALK, x, y, .152 * girth, null, [0, 0, tilt])
  on(-.05, .366, .098, -.65); on(-.05, .306, .098, .65); on(.058, .28, .09)
}
// The prompt again on the outside of each sleeve, which is what shows when they sit with their back to you
function patchSleeve(arm, s) {
  const on = (x, y, w, tilt = 0) => part(arm, soft(.016, .026, w, .006), CHALK, s * .07, -.085 + y, -s * x, null, [s * tilt, 0, 0])
  on(-.032, .022, .066, -.65); on(-.032, -.022, .066, .65); on(.036, -.042, .056)
}
const gem = () => shape('gem', () => new THREE.OctahedronGeometry(1))
// Two crossed diamonds make the sparkle; flat is how thick it is, and it faces along z unless turned
function sparkle(parent, size, x, y, z, turn = 0) {
  for (const [w, h] of [[.3, 1], [.82, .27]]) part(parent, gem(), CREAM, x, y, z, [w * size, h * size, .012], [0, turn, 0])
}
function dressJumper(body, girth) {
  part(body, ring(.084, .022), CREAM, 0, .562, 0, [1, .9, 1], [Math.PI / 2, 0, 0])
  sparkle(body, .1, -.012, .35, .146 * girth); sparkle(body, .045, .068, .425, .14 * girth)
}
// The one that twinkles over a desk while its agent thinks: a single mesh, hidden the rest of the time
function makeTwinkle(parent) {
  const ray = (x, y, z) => new THREE.OctahedronGeometry(1).scale(x, y, z)
  // A ray along each axis, so it is never seen edge-on
  const m = new THREE.Mesh(shape('twinkle', () => mergeGeometries([ray(.055, .21, .055), ray(.17, .05, .05), ray(.05, .05, .17)])), TWINKLE)
  m.position.set(0, 1.76, 0); m.visible = false; m.userData.isLive = true; parent.add(m); return m
}
const box0 = () => shape('unit', () => new THREE.BoxGeometry(1, 1, 1))

function makeHair(head, style, color) {
  const cap = (to = 1.62, tilt = -.56) => part(head, dome(.202, to), color, 0, .207, -.006, [1.02, 1.04, 1], [tilt, 0, 0])
  if (style === 1) {
    cap(); part(head, hood(.212, 1, 2.25), color, 0, .2, -.008); part(head, soft(.33, .3, .11, .05), color, 0, .055, -.125)
    for (const s of [-1, 1]) part(head, pill(.04, .16), color, s * .17, .07, -.02)
  } else if (style === 5) { cap(); part(head, hood(.214, .9, 2.15), color, 0, .2, -.006, [1.06, 1, 1.02]); part(head, soft(.25, .06, .07, .028), color, .02, .32, .135, null, [0, 0, -.12]) }
  else if (style === 2) { cap(); part(head, ball(.092), color, 0, .39, -.1); part(head, ring(.055, .016), '#c8452e', 0, .345, -.085, null, [1.05, 0, 0]) }
  else if (style === 3) {
    cap(1.5)
    for (let i = 0; i < 16; i++) { const a = i * 2.4, up = .25 + (i % 8) * .15, r = .19; const x = Math.cos(a) * Math.sin(up) * r, z = Math.sin(a) * Math.sin(up) * r - .02, y = .21 + Math.cos(up) * r; if (z < .1 || y > .32) part(head, ball(.072, 9, 7), color, x, y, z) }
  } else if (style === 6) { cap(); part(head, ball(.055), color, 0, .29, -.19); part(head, pill(.052, .17), color, 0, .16, -.245, null, [.42, 0, 0]); part(head, ring(.045, .014), '#2f7f8c', 0, .27, -.208, null, [1.3, 0, 0]) }
  else if (style === SHORT) { cap(1.5, -.5); part(head, ball(.1), color, .025, .365, .085, [1.35, .42, .8], [-.2, 0, -.14]) }
  else { cap(1.66); part(head, ball(.09), color, -.055, .36, .09, [1.5, .5, .85], [0, 0, .28]) }
}

// Jaw width, height, depth, then its centre height and forward reach
const JAWS = [[1.08, .66, 1.06, .108, .032], [1.24, .7, 1.08, .104, .03], [1.02, .82, 1.12, .09, .042]]

function makeHead(head, skin, hair, style, look, hasPhones, jaw, hasGlasses) {
  const isClaude = look.agent === 'claude', isCodex = look.agent === 'codex'
  const [w, h, d, y, z] = JAWS[jaw], front = z + .145 * d
  part(head, ball(.19, 22, 16), skin, 0, .2, 0, [1, 1.04, .95]); part(head, ball(.145, 18, 12), skin, 0, y, z, [w, h, d])
  for (const s of [-1, 1]) { part(head, ball(.042, 9, 7), skin, s * .188, .2, -.005, [.6, 1, .9]); part(head, soft(.074, .018, .016, .007), style === SHORT || look.cap ? '#3a2a1f' : hair, s * .062, .335, .178, null, [-.45, s * .3, s * -.1]) }
  part(head, ball(.036, 12, 9), skin, 0, .18, .205, [1, .86, 1.15])
  part(head, ring(.056, .0075, Math.PI * .7), LIP, 0, .163, front + .002, [1, .85, 1], [0, 0, Math.PI * 1.15])
  if (look.cap) {
    part(head, dome(.213, 1.45), look.cap, 0, .236, -.008, [1.03, 1, 1.03], [-.3, 0, 0]); part(head, soft(.25, .024, .17, .011), look.cap, 0, .338, .2, null, [.08, 0, 0]); part(head, ball(.028, 8, 6), look.cap, 0, .447, -.05)
    part(head, hood(.195, 1.3, 2.1), hair, 0, .2, -.008)
  } else makeHair(head, style, hair)
  if (hasPhones) {
    part(head, ring(.228, isCodex ? .027 : .019, Math.PI), isCodex ? CHALK : DARK, 0, .215, -.02, [1, 1.04, 1])
    for (const s of [-1, 1]) { part(head, pill(.052, .035), isClaude ? CLAY : isCodex ? CHALK : DARK, s * .218, .2, -.015, [.75, 1, 1]); part(head, ball(.028, 8, 6), isClaude ? CREAM : isCodex ? NIGHT : '#e0a526', s * .254, .2, -.015, [.35, 1, 1]) }
  }
  if (hasGlasses) {
    for (const s of [-1, 1]) { part(head, ring(.064, .0075), DARK, s * .066, .255, .214, null, [0, s * .12, 0]); part(head, box0(), DARK, s * .158, .258, .13, [.008, .01, .17], [0, s * .42, 0]) }
  }
  const eyes = joint(head, 0, .255, .158)
  for (const s of [-1, 1]) { part(eyes, ball(.062, 14, 11), EYE, s * .056, 0, 0, [1, 1.06, .72]); part(eyes, ball(.014, 8, 6), INK, s * .046, -.004, .045, [1, 1, .55]) }
  for (const m of bake(eyes).children) m.castShadow = false
  return eyes
}

export class Person {
  constructor(id, look = {}) {
    const h = hash(id), isClaude = look.agent === 'claude', isCodex = look.agent === 'codex', isOther = look.agent === 'other', skin = look.skin || SKIN[h % 6], hair = HAIR[(h >>> 4) % 6], style = look.isShortHair ? SHORT : STYLES[(h >>> 13) % 6]
    const shirt = isCodex ? NIGHT : isClaude ? CLAY : isOther ? MIST : look.shirt || SHIRT[(h >>> 8) % 8], pants = isCodex ? SLATE : isOther ? DUSK : PANTS[(h >>> 11) % 4]
    const jaw = (h >>> 24) % 3, hasGlasses = !look.cap && (h >>> 26) % 4 === 0, girth = (h >>> 28) % 3 === 0 ? 1.14 : 1, shoe = isCodex ? CHALK : isOther ? BOOT : SHOE[(h >>> 19) % 2]
    const top = look.cap || isClaude || isCodex || isOther ? 1 : (h >>> 21) % 4, isLongSleeve = top === 1 || top === 2
    this.g = new THREE.Group(); this.body = new THREE.Group(); this.g.add(this.body)
    dressTorso(this.body, top, shirt, pants, skin, girth)
    if (isClaude) dressJumper(this.body, girth)
    if (isCodex) dressHoodie(this.body, girth)
    this.head = joint(this.body, 0, .6, 0); this.head.scale.setScalar(1.14)
    const hasPhones = look.hasPhones ?? (isCodex || ((h >>> 17) % 4 === 0 && !look.cap))
    this.eyes = makeHead(this.head, skin, hair, style, look, hasPhones, jaw, hasGlasses)
    if (CHRISTMAS && (look.hasHat ?? (!look.cap && !hasPhones && style !== 2 && style !== 3 && (h >>> 5) % 2 === 0))) wearSantaHat(this.head)
    this.arms = [-1, 1].map(s => {
      const a = joint(this.body, s * .232, .49, 0); part(a, ball(.067), shirt, 0, -.005, 0); part(a, pill(.062, .12), shirt, s * .008, -.095, 0)
      if (isClaude) sparkle(a, .068, s * .074, -.085, 0, Math.PI / 2)
      if (isCodex) patchSleeve(a, s)
      a.elbow = joint(a, s * .012, -.2, 0); part(a.elbow, pill(isLongSleeve ? .058 : .05, .1), isLongSleeve ? shirt : skin, 0, -.065, 0)
      if (!isLongSleeve) part(a, ring(.056, .012), shirt, s * .012, -.18, 0, null, [Math.PI / 2, 0, 0])
      if (isClaude) part(a.elbow, ring(.052, .016), CREAM, 0, -.128, 0, null, [Math.PI / 2, 0, 0])
      part(a.elbow, ball(.061), skin, 0, -.183, .004, [.85, 1.05, 1]); part(a.elbow, ball(.026, 8, 6), skin, s * -.038, -.17, .04)
      return a
    })
    this.legs = [-1, 1].map(s => {
      const t = joint(this.body, s * .105, .04, 0); part(t, pill(.088, .18), pants, 0, -.14, 0)
      const k = joint(t, 0, -.29, 0); part(k, pill(.073, .17), pants, 0, -.11, 0)
      part(k, soft(.18, .105, .28, .05), shoe, 0, -.262, .05); part(k, soft(.186, .03, .29, .014), DARK, 0, -.306, .05)
      bake(k); bake(t); return { t, k }
    })
    for (const a of this.arms) { bake(a.elbow); bake(a) }
    look.dress?.(this.body)
    bake(this.head); bake(this.body)
    // Eyes that cast a shadow join the body's mesh, one draw call fewer
    if (look.isOneMesh) for (const m of this.eyes.children) m.castShadow = true
    const limbs = [...this.arms.flatMap(a => [a, a.elbow]), ...this.legs.flatMap(l => [l.t, l.k])]
    rig(this.g, [this.body, this.head, this.eyes, ...limbs], new THREE.Sphere(new THREE.Vector3(0, .8, 0), 1.5))
    this.items = {
      shelf: box(this.body, .34, .25, .07, '#e0a526', 0, .3, .36, .01), web: box(this.body, .28, .28, .28, '#3d93c9', 0, .32, .4, .04), team: box(this.body, .3, .38, .03, '#fbf7ec', 0, .34, .36, .01),
      prod: tube(this.body, .15, .15, .26, '#c23a2b', 0, .34, .38), staging: tube(this.body, .15, .15, .26, '#2b8f5e', 0, .34, .38),
      paddle: new THREE.Group(),
      cup: tube(this.body, .065, .05, .13, '#ffffff', .265, .36, .3),
    }
    for (const k of ['prod', 'staging']) for (const y of [-.045, .045]) tube(this.items[k], .153, .153, .018, '#f4efe6', 0, y, 0)
    tube(this.items.cup, .052, .052, .01, '#4a2b18', 0, .065, 0)
    this.arms[1].elbow.add(this.items.paddle); const blade = tube(this.items.paddle, .15, .15, .03, '#c8452e', 0, -.4, .05, 18); blade.rotation.x = Math.PI / 2; box(this.items.paddle, .05, .16, .04, '#c98d55', 0, -.23, .05, .01)
    for (const k in this.items) this.items[k].traverse(pin)
    this.spark = isClaude ? makeTwinkle(this.g) : null
    this.swing = 0; this.carry(null)
    this.pose = { hip: .62, a0: 0, a1: 0, e0: 0, e1: 0, z0: 0, z1: 0, l0: 0, l1: 0, k0: 0, k1: 0, tilt: 0, twist: 0, roll: 0, hy: 0, hx: 0 }
    this.target = { ...this.pose }
    this.g.traverse(o => { o.userData.id = id })
    this.pos = this.g.position; this.path = []; this.anim = 'stand'; this.phase = h % 100; this.cheerUntil = 0
  }
  carry(what) { this.carrying = what; for (const k in this.items) this.items[k].visible = k === what }
  walk(path) { this.path = path; this.anim = 'walk' }
  get isWalking() { return this.path.length > 0 }
  step(dt, speed) { // Returns true on the frame the walk ends.
    if (!this.path.length) return false
    let left = speed * dt
    while (left > 0 && this.path.length) {
      const to = this.path[0], dx = to.x - this.pos.x, dz = to.z - this.pos.z, d = Math.hypot(dx, dz)
      if (d > .01) this.face = Math.atan2(dx, dz)
      if (d <= left) { this.pos.x = to.x; this.pos.z = to.z; this.path.shift(); left -= d } else { this.pos.x += dx / d * left; this.pos.z += dz / d * left; left = 0 }
    }
    return !this.path.length
  }
  animate(t, dt) {
    const s = t + this.phase, sw = Math.sin(s * 9), p = this.target, breath = Math.sin(s * 2.1)
    p.hip = .62 + breath * .004; p.a0 = p.a1 = p.l0 = p.l1 = p.k0 = p.k1 = p.tilt = p.twist = p.roll = p.hy = 0; p.e0 = p.e1 = -.18; p.z0 = -.05; p.z1 = .05; p.hx = Math.sin(s * 1.3) * .03
    const sit = () => { p.hip = .53 + breath * .003; p.l0 = p.l1 = -1.5; p.k0 = p.k1 = 1.45 }
    if (this.anim === 'walk') {
      p.l0 = sw * .65; p.l1 = -sw * .65; p.k0 = Math.max(0, -Math.sin(s * 9 + .9)) * .9; p.k1 = Math.max(0, Math.sin(s * 9 + .9)) * .9; p.a0 = -sw * .55; p.a1 = sw * .55; p.e0 = -.3 - Math.max(0, sw) * .35; p.e1 = -.3 - Math.max(0, -sw) * .35
      p.hip = .62 + Math.abs(Math.cos(s * 9)) * .035; p.tilt = .07; p.twist = sw * .09; p.roll = Math.cos(s * 9) * .025; p.hy = -sw * .07
    } else if (this.anim === 'type') { sit(); p.a0 = -.88 + Math.sin(s * 19) * .04; p.a1 = -.88 - Math.sin(s * 23) * .04; p.e0 = -.62 + Math.sin(s * 19) * .1; p.e1 = -.62 - Math.sin(s * 23) * .1; p.z0 = .1; p.z1 = -.1; p.tilt = .09; p.hx += .1; p.hy = Math.sin(s * .7) * .07 }
    else if (this.anim === 'think') { sit(); p.a0 = -.55; p.e0 = -.75; p.a1 = -1.05; p.e1 = -2.15; p.z1 = -.42; p.hy = Math.sin(s * .8) * .3; p.hx -= .08; p.roll = .03 }
    else if (this.anim === 'relax') { sit(); p.tilt = -.2; p.a0 = -.15; p.a1 = -.2; p.e0 = -1.15; p.e1 = -1.15; p.z0 = .12; p.z1 = -.12; p.hy = Math.sin(s * .4) * .3 }
    else if (this.anim === 'reach') { p.a0 = -2 + Math.sin(s * 5) * .3; p.a1 = -1.7 - Math.sin(s * 4) * .3; p.e0 = p.e1 = -.45; p.hx -= .2 }
    else if (this.anim === 'talk') { p.a0 = -.3 + Math.sin(s * 3) * .25; p.a1 = -.55 + Math.sin(s * 4.3) * .3; p.e0 = -1 + Math.sin(s * 3.6) * .4; p.e1 = -1.2 + Math.sin(s * 2.7) * .5; p.hy = Math.sin(s * 1.1) * .4 }
    else if (this.anim === 'pong') { p.a1 = -.5 - this.swing; p.e1 = -.6 - this.swing * .5; p.z1 = .5 - this.swing * .9; p.a0 = -.25; p.e0 = -.85; p.tilt = .14; p.hy = -this.swing * .2; p.hip = .58 + Math.abs(Math.sin(s * 5)) * .025; p.l0 = .16; p.l1 = -.16 }
    else if (this.anim === 'foosball') { p.a0 = -.65 + Math.sin(s * 5) * .1; p.a1 = -.65 - this.swing * .35 + Math.sin(s * 6) * .08; p.e0 = -.7; p.e1 = -.7 - this.swing * .2; p.tilt = .2; p.hx += .12; p.hy = Math.sin(s * 2.1) * .2; p.hip = .6 }
    else if (this.anim === 'arcade') { p.a0 = -.7 + Math.sin(s * 7) * .06; p.a1 = -.7 + Math.max(0, Math.sin(s * 13)) * .1; p.e0 = -.85; p.e1 = -.85; p.tilt = .1; p.hx += .08; p.hy = Math.sin(s * 1.7) * .08 }
    else if (this.anim === 'wave') { p.a1 = -2.65; p.e1 = -.5 + Math.sin(s * 8) * .25; p.z1 = .3 + Math.sin(s * 8) * .3; p.hip += Math.abs(Math.sin(s * 4)) * .06 }
    else { p.hy = Math.sin(s * .5) * .4; p.roll = Math.sin(s * .6) * .015; if (this.carrying === 'cup') { const sip = Math.max(0, Math.sin(s * .9) - .7); p.a1 = -.35 - sip; p.e1 = -1.2 - sip * 2.5; p.z1 = -sip } }
    if (this.carrying && this.carrying !== 'cup' && this.carrying !== 'paddle' && this.anim === 'walk') { p.a0 = p.a1 = -.55; p.e0 = p.e1 = -.9; p.z0 = .18; p.z1 = -.18 }
    if (this.carrying === 'cup' && this.anim === 'walk') { p.a1 = -.35; p.e1 = -1.2 }
    if (this.holdsTray) { p.a0 = p.a1 = -.55; p.e0 = p.e1 = -.95; p.z0 = .06; p.z1 = -.06 }
    if (this.giving) { p.a1 = -1.2; p.e1 = -.3; p.z1 = .05; p.tilt = .14; p.hx = .2; p.hy = 0 }
    if (t < this.nodUntil) p.hx += .16 + Math.sin(t * 11) * .14
    if (t < this.cheerUntil) { p.a0 = -2.8; p.a1 = -2.8; p.e0 = p.e1 = -.2; p.z0 = -.25; p.z1 = .25; p.hip += Math.abs(Math.sin(t * 8)) * .16 }
    const k = 1 - Math.exp(-dt * 14), q = this.pose; for (const n in p) q[n] += (p[n] - q[n]) * k
    this.body.position.y = q.hip; this.body.rotation.set(q.tilt, q.twist, q.roll); this.head.rotation.set(q.hx, q.hy, 0)
    this.arms[0].rotation.set(q.a0, 0, q.z0); this.arms[1].rotation.set(q.a1, 0, q.z1); this.arms[0].elbow.rotation.x = q.e0; this.arms[1].elbow.rotation.x = q.e1
    for (let i = 0; i < 2; i++) { const l = this.legs[i]; l.t.rotation.x = (i ? q.l1 : q.l0) - q.tilt; l.k.rotation.x = i ? q.k1 : q.k0 }
    // The clock stands still with reduced motion, so the sparkle does too
    if (this.spark) { this.spark.visible = this.anim === 'think'; this.spark.scale.setScalar(.8 + .25 * Math.sin(s * 5)); this.spark.rotation.y = s * 1.4 }
    this.eyes.scale.y = s % 4.3 < .13 ? .12 : 1
    if (this.face !== undefined) { let d = this.face - this.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.g.rotation.y += d * (1 - Math.exp(-dt * 12)) }
  }
}

// The office cat, which walks wherever it likes.
export class Cat {
  constructor() {
    this.g = new THREE.Group(); const fur = '#e08a3c', pale = '#f4e2c8', b = this.g
    part(b, pill(.11, .2), fur, 0, .27, 0, null, [Math.PI / 2, 0, 0]); part(b, ball(.09), pale, 0, .24, .12, [1, .9, .9])
    const h = joint(b, 0, .43, .27); part(h, ball(.125), fur, 0, 0, 0, [1.05, .92, .95]); part(h, ball(.055, 9, 7), pale, 0, -.035, .09, [1.2, .7, .7]); part(h, ball(.016, 6, 5), '#c4636b', 0, -.015, .128)
    for (const s of [-1, 1]) { part(h, shape('ear', () => new THREE.ConeGeometry(.052, .1, 8)), fur, s * .07, .115, -.005, null, [0, 0, s * -.3]); part(h, ball(.019, 8, 6), INK, s * .05, .022, .11, [1, 1.3, .6]) }
    for (const z of [-.08, .02]) part(b, ring(.108, .014, Math.PI), '#b96a26', 0, .272, z)
    this.tail = joint(b, 0, .31, -.2); part(this.tail, pill(.032, .26), fur, 0, .15, 0); part(this.tail, ball(.037, 8, 6), pale, 0, .31, 0)
    this.legs = [[-.065, .13], [.065, .13], [-.065, -.13], [.065, -.13]].map(([x, z]) => { const l = joint(b, x, .2, z); part(l, pill(.035, .12), fur, 0, -.09, 0); part(l, ball(.042, 8, 6), pale, 0, -.175, .012, [1, .6, 1.2]); bake(l); return l })
    bake(h); bake(this.tail); bake(b)
    rig(b, [b, h, this.tail, ...this.legs], new THREE.Sphere(new THREE.Vector3(0, .3, 0), .8))
    this.path = []; this.until = 0
  }
  frame(t, dt, room) {
    if (this.path.length) {
      const to = this.path[0], p = b2(to, this.g.position), step = 1.3 * dt
      if (p.d <= step) { this.path.shift(); if (!this.path.length) this.until = t + 3 + Math.random() * 7 } else { this.g.position.x += p.x / p.d * step; this.g.position.z += p.z / p.d * step; this.g.rotation.y = Math.atan2(p.x, p.z) }
    } else if (t > this.until) { const p = new THREE.Vector3(-18 + Math.random() * 27, 0, 1.5 + Math.random() * (room.D - 3)); if (room.isFree(p)) this.path = room.path(this.g.position.clone(), p) }
    const m = this.path.length ? 1 : 0
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 11 + (i % 3 ? Math.PI : 0)) * .6 * m }); this.tail.rotation.set(-.4, 0, Math.sin(t * 2.2) * .5)
  }
}
const b2 = (a, b) => { const x = a.x - b.x, z = a.z - b.z; return { x, z, d: Math.hypot(x, z) } }
