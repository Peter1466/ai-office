// One workstation: table, screens, lit keyboard, lamp and chair.
import * as THREE from 'three'
import { box, tube, mat, canvasTexture } from './world.js'

const WOOD = '#c98d55', EDGE = '#a56d3b', METAL = '#2c3438', LIGHT = '#dfe4e4'
const PALE = '#f1ead8', RIM = '#3b2416'
const KEY_ROWS = 5, KEY_COLS = 15, KEY = .036, GAP = .046
const keyGeo = new THREE.BoxGeometry(KEY, .02, KEY), tint = new THREE.Color()
const lit = map => new THREE.MeshBasicMaterial({ map, toneMapped: false })
let glowMap = null
function glow() {
  if (glowMap) return glowMap
  const s = canvasTexture(128, 64), c = s.ctx, f = c.createRadialGradient(64, 32, 4, 64, 32, 62)
  f.addColorStop(0, 'rgba(255,255,255,.95)'); f.addColorStop(.5, 'rgba(255,255,255,.4)'); f.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = f; c.fillRect(0, 0, 128, 64); glowMap = s.t; return glowMap
}

function screen(parent, w, h, px, py) {
  box(parent, .05, h + .07, w + .07, '#171c1f', 0, 0, 0, .02); box(parent, .05, h * .5, w * .45, METAL, .04, 0, 0, .02)
  const s = canvasTexture(px, py), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit(s.t))
  m.rotation.y = -Math.PI / 2; m.position.x = -.028; parent.add(m); return s
}

// The short arm of the lead's L, along the far wall beside the chair, with a laptop, books and a plant
export const RETURN = { x: -.66, z: -1.18, wide: 1.38, deep: .66 }
function makeReturn(g, x, z) {
  const cx = x + RETURN.x, cz = z + RETURN.z
  box(g, RETURN.wide, .06, RETURN.deep, PALE, cx, .77, cz, .025); box(g, RETURN.wide + .08, .04, RETURN.deep + .08, RIM, cx, .725, cz, .01)
  box(g, .08, .68, RETURN.deep - .08, RIM, cx - RETURN.wide / 2 + .1, .37, cz, .02)
  box(g, .34, .02, .26, METAL, cx - .12, .81, cz, .008); box(g, .34, .24, .02, METAL, cx - .12, .93, cz - .13, .008); box(g, .3, .2, .006, '#7fd0e8', cx - .12, .93, cz - .117)
  for (const [i, color] of ['#2f7fb5', '#e0a526', '#d9583b'].entries()) box(g, .26, .05, .34, color, cx + .34, .825 + i * .05, cz, .01)
  tube(g, .09, .07, .15, '#c4633f', cx - .48, .875, cz); for (const [dx, dz, h] of [[0, 0, .3], [.05, .03, .22], [-.04, -.03, .24]]) box(g, .06, h, .06, '#3f8f5c', cx - .48 + dx, .94 + h / 2, cz + dz, .025)
}

// A lead's desk is a pale L with a dark rim, a wider screen and a high-backed chair
export function makeDesk(g, x, z, n, isLead) {
  const TOP = .8, deep = isLead ? 1.34 : 1.12, long = isLead ? 2.6 : 2.16, mid = isLead ? .7 : .6, foot = long / 2 - .12
  box(g, deep, .06, long, isLead ? PALE : WOOD, x + mid, TOP - .03, z, .025)
  if (isLead) { box(g, deep + .08, .04, long + .08, RIM, x + mid, TOP - .075, z, .01); makeReturn(g, x, z) } else box(g, deep - .06, .035, long - .06, EDGE, x + mid, TOP - .075, z, .01)
  for (const s of [-1, 1]) {
    box(g, .07, .68, .07, METAL, x + .16, .38, z + s * foot, .015); box(g, .07, .68, .07, METAL, x + mid * 2 - .14, .38, z + s * foot, .015)
    box(g, deep - .14, .05, .09, METAL, x + mid + .01, .03, z + s * foot, .015)
  }
  box(g, .03, .34, long - .36, LIGHT, x + mid * 2 - .12, .52, z, .01)
  // Drawers under the far end
  box(g, .62, .54, .44, LIGHT, x + .66, .36, z - .66, .02)
  for (const y of [.2, .37, .54]) { box(g, .02, .145, .4, '#f6f8f8', x + .345, y, z - .66, .008); box(g, .025, .018, .14, METAL, x + .33, y + .03, z - .66) }
  // Desk mat, main screen turned a little towards the room, and a tall side screen
  box(g, .52, .012, 1.16, '#26343a', x + .36, TOP + .005, z + .06, .004)
  const stand = new THREE.Group(); stand.position.set(x + .9, TOP, z + .1); stand.rotation.y = .2; g.add(stand)
  box(stand, .3, .025, .42, METAL, 0, .012, 0, .01); box(stand, .05, .36, .09, METAL, .06, .18, 0, .01)
  const main = new THREE.Group(); main.position.y = isLead ? .62 : .56; stand.add(main)
  const scr = screen(main, isLead ? 1.4 : 1.2, isLead ? .84 : .72, 640, 384)
  const side = new THREE.Group(); side.position.set(x + .8, TOP + .47, z - .8); side.rotation.y = -.3; g.add(side)
  const steps = screen(side, .42, .72, 224, 384); box(g, .22, .025, .24, METAL, x + .84, TOP + .012, z - .8, .01); box(g, .04, .2, .06, METAL, x + .86, TOP + .1, z - .8)
  // Keyboard: a dark plate, one light per key and a glow on the mat around it
  const kx = x + .33, kz = z + .02
  box(g, .27, .025, .74, '#14191c', kx, TOP + .022, kz, .01)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.05, .56), new THREE.MeshBasicMaterial({ map: glow(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  halo.rotation.set(-Math.PI / 2, 0, Math.PI / 2); halo.position.set(kx, TOP + .014, kz); g.add(halo)
  const keys = new THREE.InstancedMesh(keyGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), KEY_ROWS * KEY_COLS), at = new THREE.Matrix4()
  for (let i = 0; i < KEY_ROWS * KEY_COLS; i++) {
    const r = Math.floor(i / KEY_COLS), k = i % KEY_COLS, isSpace = r === 0 && k > 3 && k < 10
    at.makeScale(1, 1, isSpace ? 1.3 : 1); at.setPosition(kx + (r - 2) * GAP, TOP + .042, kz + (k - 7) * GAP); keys.setMatrixAt(i, at); keys.setColorAt(i, tint.set('#26343a'))
  }
  g.add(keys)
  // Mouse, mug or plant, notebook and a small lamp
  box(g, .13, .035, .08, '#14191c', x + .33, TOP + .028, z + .5, .016); box(g, .03, .008, .012, '#5fe3ff', x + .37, TOP + .048, z + .5)
  if (n % 2) { tube(g, .07, .055, .12, '#c4633f', x + .3, TOP + .06, z - .85); for (const [dx, dz, h] of [[0, 0, .26], [.04, .03, .18], [-.03, -.04, .2]]) box(g, .05, h, .05, '#3f8f5c', x + .3 + dx, TOP + .1 + h / 2, z - .85 + dz, .02) }
  else { tube(g, .05, .045, .11, '#f4efe6', x + .3, TOP + .055, z - .55); tube(g, .042, .042, .01, '#4a2b18', x + .3, TOP + .108, z - .55) }
  box(g, .24, .025, .3, ['#d9583b', '#2f7fb5', '#e0a526'][n % 3], x + .36, TOP + .013, z + .86, .006); box(g, .22, .008, .28, '#fbf7ec', x + .36, TOP + .029, z + .86)
  tube(g, .09, .1, .025, METAL, x + .92, TOP + .012, z + .92); const arm = box(g, .025, .46, .025, METAL, x + .88, TOP + .23, z + .92); arm.rotation.z = .16
  const shade = tube(g, .05, .11, .11, '#e0a526', x + .8, TOP + .46, z + .92); shade.rotation.z = -.35
  const bulb = tube(g, .085, .085, .01, mat('#fff0c2', { emissive: '#ffd98a', emissiveIntensity: 1.4 }), x + .775, TOP + .405, z + .92); bulb.rotation.z = -.35
  // Chair
  const seat = isLead ? '#7a3b2c' : '#3d5058'
  if (isLead) { box(g, .1, .22, .4, seat, x - .6, 1.2, z, .05); for (const s of [-.31, .31]) box(g, .36, .07, .08, seat, x - .34, .71, z + s, .03) }
  box(g, .52, .1, .54, seat, x - .3, .47, z, .04); box(g, .09, .56, .5, seat, x - .59, .84, z, .04); box(g, .05, .3, .08, METAL, x - .61, .56, z)
  for (const s of [-.29, .29]) box(g, .3, .04, .05, METAL, x - .3, .68, z + s, .015)
  tube(g, .04, .04, .32, METAL, x - .3, .26, z); for (let i = 0; i < 5; i++) { const leg = box(g, .3, .035, .06, METAL, x - .3 + Math.cos(i * 1.257) * .14, .07, z + Math.sin(i * 1.257) * .14, .01); leg.rotation.y = -i * 1.257 }

  // mode: 'type' flashes the keys being hit, 'on' only waves, 'off' leaves a faint light
  const heat = new Float32Array(KEY_ROWS * KEY_COLS)
  function shine(t, mode) {
    if (mode === 'type') for (let i = 0; i < 3; i++) heat[Math.floor(Math.random() * heat.length)] = 1
    for (let i = 0; i < heat.length; i++) {
      const r = Math.floor(i / KEY_COLS), k = i % KEY_COLS, hue = (((k * .045 + r * .03 - t * .22) % 1) + 1) % 1
      if (mode === 'off') tint.setHSL(hue, .35, .13); else tint.setHSL(hue, .95, .5 + heat[i] * .45)
      keys.setColorAt(i, tint); heat[i] *= .55
    }
    keys.instanceColor.needsUpdate = true
    halo.visible = mode !== 'off'; halo.material.opacity = halo.visible ? .5 : 0; halo.material.color.setHSL((((.3 - t * .22) % 1) + 1) % 1, .9, .55)
  }
  shine(0, 'off')
  return { scr, steps, shine, screens: [main, side] }
}
