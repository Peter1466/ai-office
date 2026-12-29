// Christmas: trees, presents, garlands, lights, a wreath, desk treats, Santa hats and snow outside. CHRISTMAS = false removes it all.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { paint } from './bake.js'
import { box, tube, mat, W, LEFT } from './world.js'
import { makeGlows } from './glow.js'

export const CHRISTMAS = true

const NEEDLE = ['#2f7a4c', '#276b42', '#3a8a55'], RED = '#c8352e', GOLD = '#f2c14e', SNOW = '#fbf7ec', BLUE = '#2f7fb5', WIRE = '#21402f'
const BAUBLES = [RED, GOLD, BLUE, SNOW], BULBS = ['#ff5a48', '#ffd15c', '#5fe08a', '#6cc4ff']
const WALL_TOP = 3.36

const shapes = new Map()
const shape = (key, make) => { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key) }
const ball = (r, w = 8, h = 6) => shape(`b${r},${w}`, () => new THREE.SphereGeometry(r, w, h))
const leaf = () => shape('leaf', () => new THREE.IcosahedronGeometry(1, 0))
const cone = (r, h, seg = 11) => shape(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg))
const ring = (r, t, arc = Math.PI * 2) => shape(`r${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 6, 20, arc))
const star = () => shape('star', () => {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? .075 : .17; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r) }
  return new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: false }).translate(0, 0, -.025)
})

function put(parent, geo, color, x, y, z, scale) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? mat(color) : color)
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true
  if (scale) m.scale.setScalar(scale)
  parent.add(m); return m
}

// Green sprigs along a sagging line, with a bulb every few sprigs
function hangGarland(g, bulbs, from, to, sag, out) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), n = Math.max(2, Math.round(a.distanceTo(b) / .085)), p = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const u = i / n; p.lerpVectors(a, b, u); p.y -= Math.sin(u * Math.PI) * sag
    const sprig = put(g, leaf(), NEEDLE[i % 3], p.x, p.y + (i % 2 ? .018 : -.018), p.z, .065); sprig.rotation.set(i * 1.3, i * 2.1, i * .7)
    if (bulbs && i % 4 === 2) bulbs.push([p.x + out[0] * .085, p.y - .045, p.z + out[1] * .085, .042])
  }
}
// Swags between evenly spaced hooks, with a red bow on each hook
function hangSwags(g, bulbs, from, to, out) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), n = Math.max(1, Math.round(a.distanceTo(b) / 1.7)), hook = i => a.clone().lerp(b, i / n).toArray()
  for (let i = 0; i < n; i++) hangGarland(g, bulbs, hook(i), hook(i + 1), .13, out)
  for (let i = 0; i <= n; i++) { const [x, y, z] = hook(i); tieBow(g, x + out[0] * .07, y, z + out[1] * .07, out[0] ? Math.PI / 2 : 0, .8) }
}
function tieBow(parent, x, y, z, turn, k = 1) {
  const b = new THREE.Group(); b.position.set(x, y, z); b.rotation.y = turn; b.scale.setScalar(k); parent.add(b)
  for (const s of [-1, 1]) { box(b, .13, .08, .04, RED, s * .07, .005, 0, .015).rotation.z = s * .35; box(b, .045, .17, .025, RED, s * .045, -.1, 0).rotation.z = s * .3 }
  box(b, .055, .06, .06, GOLD, 0, 0, 0, .015)
}

// A tree standing on the floor: full size is about 2.5 high and 1.7 wide
function plantTree(g, bulbs, x, z, k) {
  const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(k); g.add(t)
  tube(t, .3, .23, .3, RED, 0, .16, 0, 18); tube(t, .32, .32, .06, GOLD, 0, .31, 0, 18); tube(t, .09, .11, .25, '#6d4526', 0, .42, 0, 10)
  const bulb = (a, r, y, size) => bulbs.push([x + Math.cos(a) * r * k, y * k, z + Math.sin(a) * r * k, size * k])
  ;[[.85, .82, .42], [.69, .74, .86], [.53, .66, 1.3], [.37, .56, 1.72]].forEach(([r, h, foot], tier) => {
    put(t, cone(r, h), NEEDLE[tier % 3], 0, foot + h / 2, 0).rotation.y = tier * .4
    const n = 8 - tier
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + tier * .9, rim = r * .86
      put(t, ball(.068, 10, 8), BAUBLES[(i + tier) % 4], Math.cos(a) * rim, foot + h * .13, Math.sin(a) * rim)
      const b = a + Math.PI / n, up = .32 + (i % 2) * .18
      bulb(b, r * (1 - up) + .045, foot + h * up, .045)
    }
  })
  put(t, star(), mat(GOLD, { emissive: '#ffb52e', emissiveIntensity: .9 }), 0, 2.4, 0).rotation.y = -.6
}
function wrapPresent(g, x, z, w, h, color, ribbon, turn) {
  const p = new THREE.Group(); p.position.set(x, 0, z); p.rotation.y = turn; g.add(p)
  box(p, w, h, w, color, 0, h / 2, 0, .02); box(p, w + .012, h + .012, .06, ribbon, 0, h / 2, 0); box(p, .06, h + .014, w + .012, ribbon, 0, h / 2, 0)
  for (const s of [-1, 1]) { const loop = put(p, ring(.05, .018), ribbon, s * .045, h + .045, 0); loop.rotation.z = s * -.5 }
}
// Presents sit round the front and sides of a tree, the side the camera sees
function layPresents(g, x, z, k, count) {
  ;[[-.78, .32, .34, .24, RED, GOLD], [-.3, .76, .27, .3, BLUE, SNOW], [.34, .72, .38, .2, GOLD, RED], [.8, .24, .26, .26, '#3f8f5c', SNOW], [-.82, -.28, .24, .18, SNOW, RED]]
    .slice(0, count).forEach(([dx, dz, w, h, color, ribbon], i) => wrapPresent(g, x + dx * k, z + dz * k, w * k + .04, h * k + .04, color, ribbon, i * .7 - .5))
}

// On the back face of the wall that looks into the room at x, facing -x
function hangWreath(g, x, y, z) {
  const w = new THREE.Group(); w.position.set(x, y, z); w.rotation.y = -Math.PI / 2; g.add(w)
  put(w, ring(.27, .075), NEEDLE[1], 0, 0, 0)
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, r = .27 + (i % 2 ? .06 : -.045); const s = put(w, leaf(), NEEDLE[i % 3], Math.cos(a) * r, Math.sin(a) * r, .045, .062); s.rotation.set(i, i * 2, i * 3) }
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + .35; put(w, ball(.038), i % 2 ? GOLD : RED, Math.cos(a) * .27, Math.sin(a) * .27, .105) }
  tieBow(w, 0, -.27, .13, 0, 1.3)
}
function hangStocking(g, x, y, z, color) {
  box(g, .13, .26, .05, color, x, y - .15, z, .02); box(g, .2, .11, .055, color, x + .035, y - .29, z, .035); box(g, .17, .07, .065, SNOW, x, y - .025, z, .015)
}
function standCane(g, x, y, z) {
  const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = -.7; g.add(c)
  tube(c, .03, .034, .025, GOLD, 0, .012, 0, 10)
  for (let i = 0; i < 6; i++) tube(c, .019, .019, .042, i % 2 ? SNOW : RED, 0, .045 + i * .042, 0, 8)
  put(c, ring(.047, .019, Math.PI), RED, .047, .276, 0)
}
function standTinyTree(g, x, y, z) {
  tube(g, .055, .045, .06, RED, x, y + .03, z, 12)
  for (const [r, h, up] of [[.11, .15, .12], [.085, .13, .2], [.06, .11, .27]]) put(g, cone(r, h, 9), NEEDLE[1], x, y + up, z)
  put(g, star(), GOLD, x, y + .36, z, .3).rotation.y = -.9
  for (let i = 0; i < 5; i++) put(g, ball(.017, 6, 5), BAUBLES[i % 4], x + Math.cos(i * 1.9) * (.09 - i * .012), y + .09 + i * .045, z + Math.sin(i * 1.9) * (.09 - i * .012))
}

// One draw call for every bulb in both rooms: twinkling only changes their colours
const bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false })
function makeBulbs(g, bulbs) {
  const mesh = new THREE.InstancedMesh(ball(1, 6, 4), bulbMat, bulbs.length), at = new THREE.Matrix4(), tint = new THREE.Color()
  bulbs.forEach(([x, y, z, r], i) => { mesh.setMatrixAt(i, at.makeScale(r, r, r).setPosition(x, y, z)); mesh.setColorAt(i, tint.set(BULBS[i % 4])) })
  g.add(mesh)
  let step = -1
  return t => {
    const now = Math.floor(t * 2.5); if (now === step) return
    step = now
    for (let i = 0; i < bulbs.length; i++) mesh.setColorAt(i, tint.set(BULBS[i % 4]).multiplyScalar((i * 7 + now) % 5 < 2 ? .42 : 1))
    mesh.instanceColor.needsUpdate = true
  }
}

const FALL = 9, clock = { value: 0 }
const snowMat = new THREE.PointsMaterial({ color: '#ffffff', size: .11, transparent: true, opacity: .85, depthWrite: false })
snowMat.onBeforeCompile = shader => {
  shader.uniforms.time = clock
  shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    transformed.y = mod(position.y - time * (.55 + fract(position.x * 7.3) * .35), ${FALL.toFixed(1)}) - .4;
    transformed.x += sin(time * .7 + position.z * 3.) * .25;`)
  shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n    if (length(gl_PointCoord - .5) > .5) discard;')
}
// Flakes fall round the building, never inside it; the shader moves them, so nothing is uploaded again
function makeSnow(g, D) {
  let seed = 23
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, spots = []
  while (spots.length < 900 * 3) {
    const x = -48 + rnd() * 92, z = -20 + rnd() * (D + 40), y = rnd() * FALL
    if (x > LEFT - 1 && x < W / 2 + 1 && z > -1 && z < D + 1) continue
    spots.push(x, y, z)
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
  const snow = new THREE.Points(geo, snowMat); snow.frustumCulled = false; g.add(snow)
}

// Everything in both rooms; the still parts merge into the room's own meshes. Returns what moves and what changes after dark.
export function decorate(g, D, block, desks) {
  const bulbs = [], half = W / 2

  // Trees by the couch and in the game room's front corner, clear of doorways, seats and paths
  const big = { x: -2.25, z: D - 1.5 }, small = { x: -13.1, z: D - 1.35 }
  plantTree(g, bulbs, big.x, big.z, 1); layPresents(g, big.x, big.z, 1, 5); block(big.x, big.z, 1.9, 1.8)
  plantTree(g, bulbs, small.x, small.z, .66); layPresents(g, small.x, small.z, .72, 4); block(small.x, small.z, 1.3, 1.2)

  // Along the walls, leaving the pull request board bare
  for (const [a, b] of [[LEFT + .1, -half - .1], [-half + .15, -3.4], [3.75, half - .12]]) hangSwags(g, bulbs, [a, WALL_TOP, .09], [b, WALL_TOP, .09], [0, 1])
  hangSwags(g, bulbs, [half - .09, WALL_TOP, .25], [half - .09, WALL_TOP, D - 4.15], [-1, 0])
  for (let z = 6.9; z < D - 4.2; z += 3.6) { hangGarland(g, null, [half - .1, 2.78, z - 1.12], [half - .1, 2.78, z + 1.12], .06, [-1, 0]); tieBow(g, half - .17, 2.76, z, Math.PI / 2) }

  // The entrance: a garland round the way out and a wreath above it
  for (const z of [D - 4.05, D - 1.75]) hangGarland(g, bulbs, [half - .07, 2.64, z], [half - .07, .3, z], 0, [-1, 0])
  hangGarland(g, bulbs, [half - .07, 2.62, D - 4.05], [half - .07, 2.62, D - 1.75], .05, [-1, 0])
  hangWreath(g, half - .08, 3.03, D - 2.9)

  // The play room bar: a garland under the counter top and stockings between the stools
  const barX = -half - 4.25 + 1.7
  for (const s of [-1, 0]) hangGarland(g, bulbs, [barX + s * 1.55, .9, 1.83], [barX + (s + 1) * 1.55, .9, 1.83], .09, [0, 1])
  ;[-1.35, -.45, .45, 1.35].forEach((dx, i) => hangStocking(g, barX + dx, .76, 1.79, i % 2 ? '#3f8f5c' : RED))

  // A treat on two desks in three, where neither the mug nor the plant stands
  desks.forEach(([x, z], n) => { if (n % 3 < 2) (n % 3 ? standCane : standTinyTree)(g, x + .28, .8, z + (n % 2 ? -.52 : -.86)) })

  const twinkle = makeBulbs(g, bulbs), isStill = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const halos = makeGlows(g, [[big.x, 2.4, big.z], [small.x, 1.6, small.z], [half - .3, 3.03, D - 2.9]], '#ffc766', 1.8, .75)
  if (!isStill) makeSnow(g, D)
  return { frame(t) { clock.value = t % 3600; twinkle(t) }, night(isNight) { halos.visible = isNight } }
}

// A Santa hat for some people, built from the same finish as the rest of the head so it costs no extra draw call
export function wearSantaHat(head) {
  const hat = new THREE.Group(); hat.position.set(0, .21, -.008); hat.rotation.x = -.35
  const soft = color => mat(color, { roughness: .75 })
  put(hat, shape('crown', () => new THREE.SphereGeometry(.222, 18, 8, 0, Math.PI * 2, 0, 1.15)), soft(RED), 0, 0, 0)
  put(hat, ring(.204, .034), soft(SNOW), 0, .091, 0).rotation.x = Math.PI / 2
  put(hat, cone(.14, .2, 14), soft(RED), .045, .26, -.02).rotation.z = -.6
  put(hat, ball(.048, 10, 8), soft(SNOW), .12, .335, -.02)
  // Head parts must be direct children, or the head's bake would not merge them
  for (const m of [...hat.children]) { m.position.applyEuler(hat.rotation).add(hat.position); m.quaternion.premultiply(hat.quaternion); head.add(m) }
}

// Lying snow: a little blue, so it does not glare by day, and it keeps a faint glow of its own so it is not grey at night
const WHITE = '#d5dfee', SHADE = '#c2d0e5', SLUSH = '#848f9b', TRODDEN = '#b4bfce'
const lying = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#7189bd', emissiveIntensity: 0 })
const dome1 = new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2), cube = new THREE.BoxGeometry(1, 1, 1)

// The outdoor snow of one building. Everything still is merged into one mesh; caps on plants go into the plant mesh so they sway with it
export function makeWinter(D, Y) {
  let seed = 41
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const parts = [], tone = new THREE.Color(), matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), angle = new THREE.Euler()
  const half = W / 2
  function shapeAt(geo, x, y, z, sx, sy, sz, color, rx = 0) {
    matrix.compose(at.set(x, y, z), turn.setFromEuler(angle.set(rx, 0, 0)), size.set(sx, sy, sz))
    parts.push(paint(geo, tone.set(color), matrix))
  }
  const slab = (w, h, d, x, y, z, color = WHITE, rx = 0) => shapeAt(cube, x, y, z, w, h, d, color, rx)
  const mound = (x, y, z, rx, h, rz, color = WHITE) => shapeAt(dome1, x, y, z, rx, h, rz, color)
  // One smooth ridge along a line, rounded across, swelling and thinning as it goes and tapering at both ends
  function drift(x0, z0, x1, z1, wide, high, y = Y) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(4, Math.ceil(len / .45)), m = 6, ux = (x1 - x0) / len, uz = (z1 - z0) / len
    const pos = [], index = [], phase = rnd() * 9
    for (let i = 0; i <= n; i++) {
      const d = len * i / n, end = Math.min(1, Math.sqrt(Math.max(0, Math.min(d, len - d)) / .7)), swell = .5 * Math.sin(d * 1.7 + phase) + .5 * Math.sin(d * .63 + phase * 2)
      const w = wide * (1 + swell * .22) * (.3 + .7 * end), h = high * (1 + swell * .35) * end
      for (let j = 0; j <= m; j++) { const a = Math.PI * j / m; pos.push(x0 + ux * d - uz * Math.cos(a) * w, y + Math.sin(a) * h, z0 + uz * d + ux * Math.cos(a) * w) }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; index.push(a, b, b + 1, a, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals()
    parts.push(paint(g, tone.set(WHITE), matrix.identity()))
  }
  // A flat sheet at height y over the given cells, coloured corner by corner so neighbours blend without seams
  function sheet(cells, y, colorAt) {
    const pos = [], rgb = []
    for (const quad of cells) for (const i of [0, 1, 2, 0, 2, 3]) { const [x, z] = quad[i]; pos.push(x, y, z); tone.set(colorAt(x, z)).toArray(rgb, rgb.length) }
    const g = new THREE.BufferGeometry(), up = new Float32Array(pos.length)
    for (let i = 1; i < up.length; i += 3) up[i] = 1
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    parts.push(g)
  }
  // A strip along x whose two edges wander
  function ribbon(x0, x1, near, far, y, color) {
    const cells = [], n = Math.ceil((x1 - x0) / 1.3), edge = []
    for (let i = 0; i <= n; i++) edge.push([x0 + (x1 - x0) * i / n, near(), far()])
    for (let i = 0; i < n; i++) { const [a, b] = [edge[i], edge[i + 1]]; cells.push([[a[0], a[1]], [a[0], a[2]], [b[0], b[2]], [b[0], b[1]]]) }
    sheet(cells, y, () => color)
  }

  // Lawn and pavement in one sheet with holes for the roads, the car park and the building, so nothing overlaps
  function cover(holes) {
    const marks = (lo, hi, step, extra) => { const all = [...extra]; for (let v = lo; v <= hi; v += step) all.push(v); return [...new Set([-150, 150, ...all])].sort((a, b) => a - b) }
    const xs = marks(-60, 60, 2.5, holes.flatMap(h => [h[0], h[1]])), zs = marks(-30, D + 30, 2.5, holes.flatMap(h => [h[2], h[3]])), cells = []
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2
      if (!holes.some(h => x > h[0] && x < h[1] && z > h[2] && z < h[3])) cells.push([[xs[i], zs[j]], [xs[i], zs[j + 1]], [xs[i + 1], zs[j + 1]], [xs[i + 1], zs[j]]])
    }
    const soft = new THREE.Color(SHADE), bright = new THREE.Color(WHITE), mix = new THREE.Color()
    sheet(cells, Y + .022, (x, z) => mix.lerpColors(soft, bright, .5 + .5 * Math.sin(x * .83 + Math.sin(z * .47) * 2) * Math.cos(z * .61 + x * .19)))
  }

  function capPlants(plants) {
    const { tree, bush, hedge, piece } = plants, lump = new THREE.IcosahedronGeometry(1, 1), cone = new THREE.ConeGeometry(1, 1, 10)
    const cap = (x, y, z, rx, ry, rz, sway) => piece(lump, WHITE, x, y, z, rx, ry, rz, sway)
    plants.tree = (x, z, s, kind, y = -.44, n = 0) => {
      tree(x, z, s, kind, y, n)
      mound(x, y, z, .75 * s, .16 * s, .7 * s)
      if (kind === 1) for (let i = 0; i < 4; i++) { const r = (.92 - i * .18) * s, h = (.95 - i * .08) * s; piece(cone, WHITE, x, y + (.95 + i * .48) * s + h * .22 + .07 * s, z, r * .83, h * .56, r * .83, .022 * s, 0, i * .7, 0) }
      else if (kind === 2) for (const [dx, dy, dz, r] of [[0, 2.15, 0, .55], [.3, 1.75, .12, .4], [-.28, 1.85, -.14, .42], [.02, 2.6, .02, .4]]) cap(x + dx * s, y + (dy + r * .85) * s, z + dz * s, r * .72 * s, r * .5 * s, r * .72 * s, .05 * s)
      else for (const [dx, dy, dz, r] of [[0, 0, 0, .78], [.52, -.28, .2, .52], [-.5, -.22, -.24, .56], [.14, .48, -.1, .54], [-.3, .24, .38, .48], [.26, -.1, -.5, .46]]) cap(x + dx * s, y + (1.95 + dy + r * .62) * s, z + dz * s, r * .76 * s, r * .42 * s, r * .76 * s, .035 * s)
    }
    plants.bush = (x, z, s, y = -.44, n = 0) => {
      bush(x, z, s, y, n)
      mound(x, y, z, .7 * s, .14, .6 * s)
      for (const [dx, dy, dz, r] of [[0, .34, 0, .44], [.34, .24, .08, .3], [-.33, .26, -.06, .32]]) cap(x + dx * s, y + (dy + r * .65) * s, z + dz * s, r * .76 * s, r * .42 * s, r * .76 * s, .012)
    }
    plants.hedge = (x, z, len, y = -.44) => {
      hedge(x, z, len, y)
      drift(x - .4, z - len / 2, x - .4, z + len / 2, .34, .15)
      for (let d = -len / 2 + .35; d < len / 2 - .2; d += .42) cap(x, y + .7, z + d, .36, .15, .3, .008)
    }
  }
  const capLamp = (x, z, side) => { slab(.3, .09, .6, x, 3.6, z + side * 1.2); slab(.14, .05, .8, x, 3.61, z + side * .5); mound(x, Y, z, .45, .2, .45) }
  function capBench(x, z) { slab(1.86, .07, .34, x, Y + .575, z - .05); slab(1.92, .08, .12, x, Y + 1.055, z + .25); mound(x + .7, Y, z + .45, .5, .18, .35) }
  // Flat roof, parapets, the cooling unit and the shop awnings
  function capBuilding(x, z, w, d, top, awningZ) {
    slab(w - .3, .05, d - .3, x, top + .065, z)
    for (const s of [-1, 1]) { slab(w + .36, .09, .28, x, top + .4, z + s * d / 2); slab(.28, .1, d - .2, x + s * w / 2, top + .4, z) }
    slab(1.86, .1, 1.66, x - w * .22, top + 1.09, z); mound(x - w * .22, top + 1.1, z, .7, .2, .6)
    drift(x - w / 2 + .3, z - d / 2 + .7, x + w / 2 - .3, z - d / 2 + .7, .55, .3, top + .09)
    for (const s of [-.27, .27]) slab(w * .3, .06, .6, x + s * w, Y + 1.93, awningZ - .12, WHITE, .32)
  }

  // Everything that depends on where the roads and the car park run
  function lay(g, { front, back, crossing, lot: [x0, lotW], signals }) {
    cover([[-85, 85, back - 3.2, back + 3.2], [-85, 85, front - 3.2, front + 3.2], [x0, x0 + lotW, -2.5, D + 3.1], [LEFT - .3, half + .4, -.3, D]])
    // Roads: banks along the kerbs and slush between the wheel tracks, so the tarmac still reads
    for (const [z, spans] of [[front, [[-85, crossing[0] - .3], [crossing[1] + .3, 85]]], [back, [[-85, 85]]]]) for (const [a, b] of spans) for (const s of [-1, 1]) {
      ribbon(a, b, () => z + s * (2.55 + rnd() * .35), () => z + s * 3.2, Y + .019, WHITE)
      ribbon(a, b, () => z + s * (1.55 - .08 - rnd() * .14), () => z + s * (1.55 + .08 + rnd() * .14), Y + .0105, SLUSH)
    }
    for (const z of [front, back]) for (const s of [-1, 1]) { slab(170, .035, .26, 0, Y + .122, z + s * 3.32); drift(-60, z + s * 3.58, 60, z + s * 3.58, .24, .1) }
    // Car park: banks round the edge and a little slush down the aisle
    for (const x of [x0 + .2, x0 + lotW - .2]) drift(x, -2.4, x, D + 3, .3, .2)
    drift(x0, -2.3, x0 + lotW, -2.3, .34, .22); drift(x0, D + 2.95, x0 + lotW, D + 2.95, .22, .15)
    for (const dx of [-.9, .9]) ribbon(x0 + lotW / 2 + dx - .2, x0 + lotW / 2 + dx + .2, () => -2.2, () => D + 2.8, Y + .02, SLUSH)
    // Against the walls, clear of the way out
    drift(LEFT - .9, -.68, half + .9, -.68, .42, .44)
    drift(LEFT - .72, -.6, LEFT - .72, D + .5, .42, .34)
    drift(LEFT - .6, D + .38, half + .6, D + .38, .3, .2)
    drift(half + .78, -.3, half + .78, D - 4.3, .34, .34); drift(half + .78, D - 1.45, half + .78, D + .4, .34, .28)
    for (const z of [D - 4.35, D - 1.45]) mound(half + .9, Y, z, .5, .3, .34)
    // The way from the door to the cars is trodden
    sheet([[[half + .45, D - 3.55], [half + .45, D - 2.25], [x0, D - 2.25], [x0, D - 3.55]]], Y + .028, () => TRODDEN)
    for (let i = 0; i < 7; i++) slab(.2, .006, .11, half + .75 + i * .38, Y + .033, D - 2.9 + (i % 2 ? .17 : -.17), SLUSH)
    // Along the top of the office walls, the entrance awning, the signals and the parking sign
    drift(LEFT - .3, -.15, half + .3, -.15, .17, .12, 3.39); drift(half + .15, -.1, half + .15, D, .17, .12, 3.39)
    slab(1.54, .09, 2.84, half + .95, 2.85, D - 2.9); drift(half + .95, D - 4.3, half + .95, D - 1.5, .66, .15, 2.89)
    for (const [x, z] of signals) mound(x, Y + 3.62, z, .22, .12, .24)
    slab(.9, .07, .1, x0 + .1, 2.48, D + 2.66)

    const mesh = new THREE.Mesh(mergeGeometries(parts), lying)
    mesh.receiveShadow = true; mesh.userData.isBaked = true; g.add(mesh)
    for (const p of parts) p.dispose()
    parts.length = 0
  }
  return { capPlants, capLamp, capBench, capBuilding, lay, night(isNight) { lying.emissiveIntensity = isNight ? .2 : .03 } }
}

// Snow on a car's roof and bonnet, part of its body so it rides along at no extra cost
export function capCar(model, half, wide, slab) {
  const top = (len, d, x, y, h = .09) => slab(len, h, d, WHITE, x, y, 0, .045)
  if (model === 'bus') return [slab(half * 2 - .9, .2, wide - .45, WHITE, -.2, 2.54, 0, .1)]
  if (model === 'van') return [top(half * 2 - 1.55, wide - .3, -.6, 1.93), top(.4, wide - .35, half - .32, 1.11, .05)]
  if (model === 'suv') return [top(1.9, wide - .36, -.62, 1.76), top(.65, wide - .35, half - .5, 1.03, .05)]
  if (model === 'taxi') return [top(.38, wide - .4, .25, 1.48), top(.28, wide - .4, -.52, 1.48), top(.7, wide - .35, half - .55, .87, .05), top(.45, wide - .35, -half + .34, .95, .05)]
  return [top(1.02, wide - .32, -.13, 1.49), top(.72, wide - .35, half - .55, .87, .05), top(.45, wide - .35, -half + .34, .95, .05)]
}
