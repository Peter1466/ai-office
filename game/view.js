// The renderer, camera, lights and sky.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { W, LEFT } from './world.js'
import { makeSky, HAZE } from './sky.js'
import { $, office, isStill, isSheet } from './state.js'
import { makeFollower } from './follow.js'

// Stands in where WebGL can't start, so the rest of the page works on and the list is shown
function makeRenderer() {
  try { return new THREE.WebGLRenderer({ canvas: $('#view'), antialias: true, alpha: true }) } catch {
    office.blind = 'none'
    const skip = () => {}
    return { domElement: $('#view'), shadowMap: {}, setPixelRatio: skip, setSize: skip, setAnimationLoop: skip, render: skip }
  }
}
export const renderer = makeRenderer()
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
// The loop says when shadows are drawn again
renderer.shadowMap.autoUpdate = false
export const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .5, 200), orbit = new OrbitControls(camera, renderer.domElement)
Object.assign(orbit, { enableDamping: true, zoomToCursor: true, minAzimuthAngle: -1.35, maxAzimuthAngle: .25, minPolarAngle: .25, maxPolarAngle: 1.3, minDistance: 6, maxDistance: 70 })
const sky = new THREE.HemisphereLight('#ffffff', '#b08a66', 1.5), sun = new THREE.DirectionalLight('#fff1d8', 2.4)
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; scene.add(sky, sun, sun.target)
const skyAt = makeSky(); scene.fog = new THREE.Fog(HAZE.day, 60, 140)

export function daylight() {
  const room = office.room
  const h = new Date().getHours(), isNight = h < 6 || h >= 19
  document.body.classList.toggle('night', isNight)
  sky.intensity = isNight ? .8 : 1.55; sky.color.set(isNight ? '#a9bcf0' : '#ffffff'); sky.groundColor.set(isNight ? '#6a5648' : '#b08a66'); sun.intensity = isNight ? .65 : 2.3; sun.color.set(isNight ? '#a9c0ff' : '#ffecca')
  scene.background = skyAt(isNight); scene.fog.color.set(isNight ? HAZE.night : HAZE.day)
  if (room) {
    room.outside.night(isNight); room.night(isNight)
    const d = new Date(), m = d.getMinutes(); room.hands[0].rotation.z = -(h % 12 + m / 60) * Math.PI / 6; room.hands[1].rotation.z = -m * Math.PI / 30
    for (const l of room.lamps) l.intensity = isNight ? 16 : 3
    renderer.shadowMap.needsUpdate = true
    room.glass.color.set(isNight ? '#16233f' : '#9fd4f0'); room.glass.emissive.copy(room.glass.color) }
}

// Turns the sun and its shadow to fit a new room
export function fitSun(D) {
  sun.position.set(-11, 20, D * .75); sun.target.position.set(-2, 0, D / 2)
  const c = sun.shadow.camera, r = Math.max(W, D) * .72 + 12; c.left = c.bottom = -r; c.right = c.top = r; c.far = 90; c.updateProjectionMatrix()
}

const follower = makeFollower(camera, orbit)
// The camera glides to the whole office until you take over by dragging or walking; a picked person is followed
let goal = null, isHeld = false
export const focusOn = id => { goal = null; follower.follow(id) }
export const findFollowed = () => follower.id
export const letGo = () => { goal = null; follower.follow(null); isHeld = true }
function overview() {
  const room = office.room
  const isTall = camera.aspect < 1, dir = new THREE.Vector3(isTall ? -.5 : -.6, isTall ? 1 : .72, .85).normalize(), mid = new THREE.Vector3((LEFT + W / 2) / 2, .6, room.D / 2), v = new THREE.Vector3(), c = camera.clone()
  // The part of the width hidden behind the panel, which the room is framed beside
  const isUnder = isSheet(), covered = !isUnder && !$('#body').hidden ? ($('#side').offsetWidth + 12) / innerWidth : 0, target = mid.clone()
  // With the sheet, the office goes in the band it leaves free, under the header too on a phone
  const high = isUnder && innerWidth <= 640 ? Math.min(.84, 1 - 2 * ($('#head').offsetHeight + 12) / innerHeight) : .84
  const low = isUnder ? Math.max(-.86, -1 + 2 * ($('#side').offsetHeight + 12) / innerHeight) : -.86
  for (let d = 10; d < 70; d += .5) {
    c.position.copy(mid).addScaledVector(dir, d); c.lookAt(mid)
    const reach = d * Math.tan(c.fov * Math.PI / 360), rise = v.set(0, 1, 0).applyQuaternion(c.quaternion).clone()
    target.set(1, 0, 0).applyQuaternion(c.quaternion).multiplyScalar(covered * reach * c.aspect).addScaledVector(rise, isUnder ? -(high + low) / 2 * reach : 0); c.position.add(target); target.add(mid); c.updateMatrixWorld()
    let fits = true
    for (const x of [LEFT, W / 2]) for (const y of [0, 2.8]) for (const z of [0, room.D]) { v.set(x, y, z).project(c); if (v.x < -1 || v.x > 1 - 2 * covered || v.y > high || v.y < low) fits = false }
    if (fits) break
  }
  return { target, pos: c.position.clone() }
}
export function frameAll(isInstant) {
  follower.follow(null); isHeld = false; goal = overview()
  if (isInstant || isStill) { orbit.target.copy(goal.target); camera.position.copy(goal.pos); goal = null }
}
export function glide(dt) {
  follower.step(dt)
  if (!goal) return
  const k = isStill ? 1 : 1 - Math.exp(-dt * 4); orbit.target.lerp(goal.target, k); camera.position.lerp(goal.pos, k)
  if (camera.position.distanceTo(goal.pos) < .03) goal = null
}
// A turn or a zoom ends the glide to the whole office, but keeps following
orbit.addEventListener('start', () => { goal = null; isHeld = true; follower.keepArm() })
// 2 is how OrbitControls says it is panning, which ends following
renderer.domElement.addEventListener('pointermove', () => { if (orbit.state === 2) letGo() })
// Frames the room again when the panel opens or closes, unless you are looking around yourself
export const reframe = () => { if (!isHeld && !follower.id && office.room) frameAll() }

// Zooming follows the mouse, so the point looked at is held inside the room and above the floor
export function keepInside() {
  const room = office.room, p = orbit.target, move = p.clone(); p.set(Math.max(LEFT, Math.min(W / 2, p.x)), Math.max(.4, Math.min(2, p.y)), Math.max(0, Math.min(room.D, p.z)))
  camera.position.add(move.subVectors(p, move))
}

export function fitFog() { scene.fog.near = camera.position.distanceTo(orbit.target) + 22; scene.fog.far = scene.fog.near + 75 }

let width = 0, height = 0, density = 0, sharpest = 2
const pickDensity = () => Math.max(1, Math.min(devicePixelRatio, sharpest))
// Fewer pixels for a machine that cannot keep up
export function setLighter(isOn) { sharpest = isOn ? 1.25 : 2; renderer.setPixelRatio(pickDensity()) }
function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return
  renderer.setPixelRatio(pickDensity()); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (office.room && !follower.id) frameAll(true)
}
// Checked on every frame, because moving to another display changes the pixel density without a resize event
export function fitDisplay() {
  if (width === innerWidth && height === innerHeight && density === devicePixelRatio) return
  width = innerWidth; height = innerHeight; density = devicePixelRatio; resize()
}
addEventListener('resize', fitDisplay); fitDisplay(); daylight(); setInterval(daylight, 60000)
