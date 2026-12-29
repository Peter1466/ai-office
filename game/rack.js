// A database cabinet on the right wall, with lights that get busy while someone is using it.
import * as THREE from 'three'
import { box, tube, mat, canvasTexture } from './world.js'

const LEDS = 48, tint = new THREE.Color()

export function makeRack(g, x, z, { name, note, color }) {
  const r = new THREE.Group(); r.position.set(x, 0, z); r.userData.db = name; g.add(r)
  box(r, .8, 2.3, 1.7, '#262f34', 0, 1.17, 0, .04); box(r, .84, .08, 1.74, color, 0, 2.34, 0, .02); box(r, .84, .1, 1.74, '#171c1f', 0, .05, 0)
  for (let i = 0; i < 6; i++) { box(r, .05, .27, 1.52, '#3a464c', -.4, .34 + i * .33, 0, .015); box(r, .03, .04, .5, '#171c1f', -.43, .34 + i * .33, .42) }
  const light = mat(color, { emissive: color, emissiveIntensity: .9 }); for (const s of [-.8, .8]) box(r, .03, 2.1, .04, light, -.41, 1.2, s)
  // A stack of disks on top marks it as a database
  for (let i = 0; i < 3; i++) { tube(r, .27, .27, .13, color, 0, 2.47 + i * .17, 0, 24); tube(r, .24, .24, .04, '#f4efe6', 0, 2.555 + i * .17, 0, 24) }
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(.02, .045, .045), new THREE.MeshBasicMaterial({ toneMapped: false }), LEDS), at = new THREE.Matrix4()
  for (let i = 0; i < LEDS; i++) { at.setPosition(-.435, .34 + Math.floor(i / 8) * .33, -.68 + (i % 8) * .095); leds.setMatrixAt(i, at); leds.setColorAt(i, tint.set('#1b2a22')) }
  r.add(leds)
  const s = canvasTexture(640, 200), c = s.ctx; c.fillStyle = color; c.fillRect(0, 0, 640, 200); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'
  c.font = '800 92px "Avenir Next",system-ui,sans-serif'; c.fillText(name, 320, 70); c.font = '600 54px "Avenir Next",system-ui,sans-serif'; c.fillText(note, 320, 152)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .53), new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false })); m.rotation.y = -Math.PI / 2; m.position.set(-.45, 2.62, 0); r.add(m)
  box(r, .04, .59, 1.76, '#f4efe6', -.42, 2.62, 0, .01)
  let last = -1
  function blink(t, isBusy) {
    if (t - last < (isBusy ? .09 : .5)) return
    last = t
    for (let i = 0; i < LEDS; i++) { const on = Math.random() < (isBusy ? .65 : .2); leds.setColorAt(i, tint.set(on ? (isBusy ? '#fff0a8' : color) : '#1d292e')) }
    leds.instanceColor.needsUpdate = true
  }
  return { g: r, name, note, blink }
}
