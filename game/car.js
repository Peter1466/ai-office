// Cars pointing along +x: rounded bodies per model, shared turning wheels and lamps that glow after dark.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { paint } from './bake.js'
import { canvasTexture } from './world.js'
import { CHRISTMAS, capCar } from './christmas.js'

const TRIM = '#2a3034', CHROME = '#c5ccce', GLASS_LOW = '#1c323e', GLASS_HIGH = '#6d94a6'
// Length, width, half the wheelbase and wheel radius
export const MODELS = {
  sedan: { len: 3.7, wide: 1.65, axle: 1.15, r: .34 }, taxi: { len: 3.7, wide: 1.65, axle: 1.15, r: .34 }, suv: { len: 3.8, wide: 1.74, axle: 1.2, r: .38 },
  van: { len: 4.1, wide: 1.76, axle: 1.32, r: .36 }, bus: { len: 7, wide: 2.05, axle: 2.45, r: .43 },
}

const at = new THREE.Matrix4(), tone = new THREE.Color()
const flatPaint = (geo, color, x = 0, y = 0, z = 0) => paint(geo, tone.set(color), at.makeTranslation(x, y, z))
const slab = (w, h, d, color, x, y, z, r = .03) => flatPaint(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), color, x, y, z)
// A side view pulled out to the car's width, with soft edges
function side(points, wide, color, bevel = .1, arches = null) {
  const s = new THREE.Shape(); s.moveTo(...points[0])
  if (arches) for (const x of arches.x) { s.lineTo(x - arches.r, points[0][1]); s.absarc(x, points[0][1], arches.r, Math.PI, 0, true) }
  for (const p of points.slice(1)) s.lineTo(...p)
  const g = new THREE.ExtrudeGeometry(s, { depth: wide - bevel * 2, bevelThickness: bevel, bevelSize: bevel * .6, bevelOffset: -bevel * .6, bevelSegments: 2, curveSegments: 5 })
  g.translate(0, 0, bevel - wide / 2)
  return flatPaint(g, color)
}
// Glass is darker at the sill than at the roof, like a reflected sky
function tint(g, from, to) {
  const p = g.attributes.position, c = g.attributes.color, low = new THREE.Color(GLASS_LOW), high = new THREE.Color(GLASS_HIGH)
  for (let i = 0; i < p.count; i++) { tone.lerpColors(low, high, Math.max(0, Math.min(1, (p.getY(i) - from) / (to - from)))); c.setXYZ(i, tone.r, tone.g, tone.b) }
  return g
}

function shell(model, color) {
  const { len, wide, axle, r } = MODELS[model], h = len / 2, body = [], glass = [], lamps = [], arches = { x: [-axle, axle], r: r + .07 }
  let lampY = .66, tailY = .7
  if (model === 'bus') {
    lampY = .78; tailY = .82
    body.push(side([[-h, .42], [h, .42], [h, 1.3], [h - .16, 2.38], [h - .4, 2.46], [-h + .2, 2.46], [-h, 2.25]], wide, color, .14, arches))
    glass.push(tint(slab(len - 1.5, .72, wide + .03, '#000', -.35, 1.75, 0, .06), 1.4, 2.1), tint(side([[h - .42, 1.3], [h + .03, 1.3], [h - .13, 2.2], [h - .42, 2.2]], wide - .2, '#000', .04), 1.3, 2.2), tint(slab(.55, 1.45, wide + .045, '#000', h - 1.05, 1.28, 0, .04), .6, 2))
    for (let x = -h + 1.3; x < h - 1.5; x += .95) body.push(slab(.07, .72, wide + .045, color, x, 1.75, 0, .01))
    body.push(slab(len - .1, .09, wide + .02, '#f4efe6', 0, 1.24, 0), slab(2.2, .16, wide - .6, '#e4ddcd', -.8, 2.52, 0, .07), slab(.05, 1.42, .03, TRIM, h - 1.05, 1.27, wide / 2 + .02), slab(.05, 1.42, .03, TRIM, h - 1.05, 1.27, -wide / 2 - .02), slab(.06, .18, .9, TRIM, h, 2.2, 0, .02))
    lamps.push(slab(.04, .09, .62, '#ffd15c', h + .005, 2.2, 0, .01))
  } else if (model === 'van') {
    body.push(side([[-h, .36], [h, .36], [h + .02, .8], [h - .12, 1.02], [h - .55, 1.16], [h - 1.05, 1.82], [h - 1.3, 1.9], [-h + .12, 1.9], [-h, 1.75]], wide, color, .13, arches))
    glass.push(tint(side([[h - 1.02, 1.2], [h - .5, 1.2], [h - .97, 1.78], [h - 1.02, 1.78]], wide + .03, '#000', .02), 1.2, 1.8), tint(side([[h - .5, 1.17], [h - .46, 1.2], [h - .99, 1.86], [h - 1.04, 1.83]], wide - .22, '#000', .015), 1.2, 1.85), tint(slab(.62, .55, wide + .03, '#000', h - 1.5, 1.47, 0, .05), 1.2, 1.8), tint(slab(.04, .42, wide - .5, '#000', -h - .005, 1.45, 0, .01), 1.2, 1.7))
    body.push(slab(.04, 1.35, .02, TRIM, -.35, 1.05, wide / 2), slab(.04, 1.35, .02, TRIM, -.35, 1.05, -wide / 2), slab(len * .62, .07, wide + .015, '#f4efe6', -.55, .9, 0))
  } else if (model === 'suv') {
    lampY = .76; tailY = .82
    body.push(side([[-h, .4], [h, .4], [h + .02, .72], [h - .1, .96], [.95, 1.08], [-h + .06, 1.1], [-h, .9]], wide, color, .13, arches))
    glass.push(tint(side([[-h + .1, 1.04], [1, 1.04], [.45, 1.62], [-h + .3, 1.62]], wide - .18, '#000', .09), 1.05, 1.65))
    body.push(side([[-h + .24, 1.58], [.5, 1.58], [.3, 1.69], [-h + .36, 1.69]], wide - .2, color, .07), slab(.11, .56, wide - .15, color, -.28, 1.33, 0), slab(.1, .56, wide - .15, color, -1.25, 1.33, 0))
    for (const z of [-.55, .55]) body.push(slab(1.7, .045, .05, TRIM, -.55, 1.73, z, .01))
    body.push(slab(.2, .5, .5, TRIM, -h - .06, .9, 0, .09))
  } else {
    body.push(side([[-h, .36], [h - .02, .36], [h + .02, .6], [h - .12, .78], [.92, .9], [-1.2, .95], [-h + .04, .9], [-h - .01, .6]], wide, color, .13, arches))
    glass.push(tint(side([[-1.22, .88], [.98, .86], [.42, 1.38], [-.66, 1.39]], wide - .2, '#000', .09), .9, 1.42))
    body.push(side([[-.72, 1.34], [.47, 1.34], [.3, 1.45], [-.6, 1.46]], wide - .23, color, .07), slab(.1, .48, wide - .18, color, -.18, 1.12, 0))
    if (model === 'taxi') {
      body.push(slab(.34, .16, .72, '#fff3d6', -.15, 1.53, 0, .05), slab(.36, .04, .74, TRIM, -.15, 1.47, 0, .01))
      for (let i = 0; i < 12; i++) body.push(slab(.14, .07, wide + .012, i % 2 ? TRIM : '#f4efe6', -.77 + i * .14, .66, 0, .005))
    }
  }
  // Bumpers, sills, mirrors, handles and number plates
  body.push(slab(.16, .2, wide - .06, TRIM, h - .02, .47, 0, .07), slab(.16, .2, wide - .06, TRIM, -h + .02, .47, 0, .07), slab(axle * 2 - r * 2 - .2, .1, wide + .03, TRIM, 0, .38, 0, .03))
  body.push(slab(.02, .13, .42, '#f4efe6', h + .07, .47, 0, .005), slab(.02, .13, .42, '#f4efe6', -h - .07, .47, 0, .005), slab(.03, .12, .5, TRIM, h + .015, lampY - .02, 0, .01))
  const mirrorX = { bus: h - .18, van: h - .72, suv: .82, sedan: .8, taxi: .8 }[model], mirrorY = { bus: 1.7, van: 1.27, suv: 1.16, sedan: .98, taxi: .98 }[model]
  for (const z of [-1, 1]) {
    body.push(slab(.13, .13, .22, color, mirrorX, mirrorY, z * (wide / 2 + .09), .05), slab(.16, .03, .03, CHROME, mirrorX - .55, mirrorY - .16, z * (wide / 2 + .005), .01))
    lamps.push(slab(.07, .14, .34, '#fff6d2', h - .01, lampY, z * (wide / 2 - .33), .03), slab(.07, .14, .3, '#e23826', -h + .01, tailY, z * (wide / 2 - .29), .03), slab(.09, .07, .08, '#ffb22e', h - .05, lampY, z * (wide / 2 - .1), .02))
  }
  if (CHRISTMAS) body.push(...capCar(model, h, wide, slab))
  return { body: mergeGeometries(body), glass: mergeGeometries(glass), lamps: mergeGeometries(lamps), lampY, tailY }
}

function wheelGeo() {
  const turn = new THREE.Matrix4().makeRotationX(Math.PI / 2), disc = (r1, r2, w, color, seg = 20) => paint(new THREE.CylinderGeometry(r1, r2, w, Math.min(seg, 14)), tone.set(color), turn)
  const parts = [paint(new THREE.TorusGeometry(.74, .26, 6, 16), tone.set('#1b2023'), at.makeScale(1, 1, .42)), disc(.62, .62, .2, '#3a4247'), disc(.46, .46, .23, CHROME), disc(.14, .14, .27, '#59656b', 10)]
  for (let i = 0; i < 5; i++) parts.push(paint(new THREE.BoxGeometry(.09, .34, .25), tone.set('#59656b'), at.makeRotationZ(i * 1.2566).multiply(new THREE.Matrix4().makeTranslation(0, .27, 0))))
  return mergeGeometries(parts)
}

// All cars of one street: n cars at most, each made with add() and then moved by changing its group
export function makeFleet(parent, n) {
  const shells = new Map(), cars = []
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .12 }), glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .08, metalness: .35 })
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const wheels = new THREE.InstancedMesh(wheelGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .15 }), n * 4)
  wheels.castShadow = true; wheels.frustumCulled = false; wheels.userData.isBaked = true; parent.add(wheels)
  // One point of glow on each lamp and a beam on the road ahead, only at night
  const dot = canvasTexture(64, 64), c = dot.ctx, f = c.createRadialGradient(32, 32, 1, 32, 32, 31); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.25, 'rgba(255,255,255,.55)'); f.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = f; c.fillRect(0, 0, 64, 64)
  const spots = new Float32Array(n * 12), hues = new Float32Array(n * 12)
  for (let i = 0; i < n * 4; i++) tone.set(i % 4 < 2 ? '#ffe7a8' : '#ff3a22').toArray(hues, i * 3)
  const points = new THREE.BufferGeometry(); points.setAttribute('position', new THREE.BufferAttribute(spots, 3)); points.setAttribute('color', new THREE.BufferAttribute(hues, 3))
  const glows = new THREE.Points(points, new THREE.PointsMaterial({ map: dot.t, size: 1.1, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  glows.frustumCulled = false; glows.userData.isBaked = true; glows.visible = false; parent.add(glows)
  const ray = canvasTexture(128, 64), b = ray.ctx, q = b.createRadialGradient(8, 32, 2, 34, 32, 92); q.addColorStop(0, 'rgba(255,236,180,.75)'); q.addColorStop(1, 'rgba(255,236,180,0)')
  b.fillStyle = q; b.beginPath(); b.moveTo(0, 22); b.lineTo(128, 0); b.lineTo(128, 64); b.lineTo(0, 42); b.fill()
  const beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.6, 2.3).rotateX(-Math.PI / 2).translate(2.3, .035, 0), new THREE.MeshBasicMaterial({ map: ray.t, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending }), n)
  beams.frustumCulled = false; beams.userData.isBaked = true; beams.visible = false; parent.add(beams)

  const place = new THREE.Matrix4(), offset = new THREE.Matrix4(), v = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < n * 4; i++) wheels.setMatrixAt(i, none)
  for (let i = 0; i < n; i++) beams.setMatrixAt(i, none)

  // The group only holds where the car is; its shapes are drawn from the shared batches
  function add(model, color, isMoving) {
    const key = model + color; if (!shells.has(key)) shells.set(key, shell(model, color))
    const car = { group: new THREE.Group(), model: MODELS[model], made: shells.get(key), isMoving, angle: 0, index: cars.length }
    cars.push(car); return car
  }
  // Once every car is added: all bodies, all glass and all lamps become one draw call each
  let batches = []
  function seal() {
    batches = [['body', skin], ['glass', glass], ['lamps', lamp]].map(([part, material]) => {
      const vertices = [...shells.values()].reduce((sum, s) => sum + s[part].attributes.position.count, 0)
      const batch = new THREE.BatchedMesh(cars.length, vertices, 0, material), ids = new Map()
      batch.castShadow = material !== lamp; batch.receiveShadow = material === skin; batch.userData.isBaked = true; batch.sortObjects = false; batch.frustumCulled = false
      for (const s of shells.values()) { ids.set(s, batch.addGeometry(s[part])); s[part].dispose() }
      for (const car of cars) { const id = batch.addInstance(ids.get(car.made)); car.group.updateMatrix(); batch.setMatrixAt(id, car.group.matrix); batch.setVisibleAt(id, car.group.visible) }
      parent.add(batch); return batch
    })
  }
  // Rolls a car's wheels by the distance driven and puts its wheels, glows and beam where it now is
  function settle(car, driven = 0) {
    const { group, model: { len, wide, axle, r }, made: { lampY, tailY }, index } = car
    car.angle -= driven / r
    group.updateMatrix()
    for (const batch of batches) { batch.setMatrixAt(index, group.matrix); batch.setVisibleAt(index, group.visible) }
    for (let k = 0; k < 4; k++) {
      offset.makeRotationZ(car.angle).scale(v.set(r, r, r)).setPosition(k < 2 ? -axle : axle, r, (k % 2 ? 1 : -1) * (wide / 2 - .1))
      wheels.setMatrixAt(index * 4 + k, group.visible ? place.multiplyMatrices(group.matrix, offset) : none)
      v.set(k < 2 ? len / 2 + .08 : -len / 2 - .08, k < 2 ? lampY : tailY, (k % 2 ? 1 : -1) * (wide / 2 - .31)).applyMatrix4(group.matrix)
      if (!group.visible || !car.isMoving) v.y = -40
      v.toArray(spots, (index * 4 + k) * 3)
    }
    beams.setMatrixAt(index, group.visible && car.isMoving ? place.multiplyMatrices(group.matrix, offset.makeTranslation(len / 2, 0, 0)) : none)
  }
  function flush() { wheels.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = points.attributes.position.needsUpdate = true }
  function night(isNight) { glows.visible = beams.visible = isNight; lamp.color.setScalar(isNight ? 1.35 : .72) }
  return { add, seal, settle, flush, night }
}
