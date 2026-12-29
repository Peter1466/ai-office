// The room: furniture, walkable grid and the places people go to.
import * as THREE from 'three'
import { makeDesk, RETURN } from './desk.js'
import { makeRack } from './rack.js'
import { makeOutside } from './outside.js'
import { makeLounge } from './lounge.js'
import { makeCooler, makeCoffeeBar } from './props.js'
import { bake } from './bake.js'
import { makeGlows, makePatches } from './glow.js'
import { CHRISTMAS, decorate } from './christmas.js'
import { ROOM, makeGlassRooms, setRoom } from './glass.js'
import { COLS } from './seats.mjs'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export const W = 20, ROW = 3.4, FIRST = 6
// A row with a glass room is deeper, so there is still a way past it
const ROOMY = 4.6
const CELL = 0.5
export const LEFT = -W / 2 - 8.5
const mats = new Map()
export const mat = (color, extra) => {
  const key = color + JSON.stringify(extra || '')
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: .85, ...extra }))
  return mats.get(key)
}
const geos = new Map()
const boxGeo = (w, h, d, r) => {
  const key = [w, h, d, r].join()
  if (!geos.has(key)) geos.set(key, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d))
  return geos.get(key)
}
export function box(parent, w, h, d, color, x, y, z, r = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d, r), typeof color === 'string' ? mat(color) : color)
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m)
  return m
}
const tubeGeo = (r1, r2, h, seg) => {
  const key = ['tube', r1, r2, h, seg].join()
  if (!geos.has(key)) geos.set(key, new THREE.CylinderGeometry(r1, r2, h, seg))
  return geos.get(key)
}
export function tube(parent, r1, r2, h, color, x, y, z, seg = 16) {
  const m = new THREE.Mesh(tubeGeo(r1, r2, h, seg), typeof color === 'string' ? mat(color) : color)
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m)
  return m
}
export function canvasTexture(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
  return { ctx: c.getContext('2d'), t, w, h }
}
function sign(parent, text, x, y, z, w = 2.4) {
  const s = canvasTexture(512, 96), c = s.ctx
  c.fillStyle = '#23423f'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#fff3d6'
  c.font = '700 52px "Avenir Next",system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 50)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 96 / 512), new THREE.MeshStandardMaterial({ map: s.t }))
  m.position.set(x, y, z); parent.add(m); return m
}
const leafGeo = new THREE.SphereGeometry(1, 8, 6)
function plant(g, x, z) {
  tube(g, .28, .2, .45, '#c4633f', x, .23, z); tube(g, .3, .3, .07, '#d97a52', x, .45, z); tube(g, .25, .25, .02, '#4a2f20', x, .485, z)
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, lean = .25 + (i % 4) * .2, len = .3 + (i * 5 % 7) * .025, leaf = new THREE.Mesh(leafGeo, mat(['#3f8f5c', '#2f7a4c', '#55a469'][i % 3]))
    leaf.scale.set(.085, len, .03); leaf.rotation.set(0, -a, -lean); leaf.rotation.order = 'YXZ'
    leaf.position.set(x + Math.cos(a) * Math.sin(lean) * len, .46 + Math.cos(lean) * len * 1.05, z + Math.sin(a) * Math.sin(lean) * len); leaf.castShadow = leaf.receiveShadow = true; g.add(leaf)
  }
}

// plan: a number of open rows, or the rows from seatPeople
export function buildRoom(plan) {
  const list = typeof plan === 'number' ? Array.from({ length: plan }, () => ({ isRoom: false })) : plan, rows = list.length
  const deep = list.map(r => r.isRoom ? ROOMY : ROW), deepest = deep.reduce((a, b) => a + b, 0)
  const rowZ = deep.map((d, i) => FIRST - ROW / 2 + deep.slice(0, i).reduce((a, b) => a + b, 0) + d / 2)
  const places = list.flatMap((r, i) => Array.from({ length: COLS }, (_, k) => { const isLead = r.isRoom && !k; return { x: isLead ? ROOM.desk : -7 + k * 4.5, z: rowZ[i], isLead } }))
  const g = new THREE.Group(), D = FIRST + deepest + 4.2, blocks = []
  const block = (x, z, w, d) => blocks.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2])
  const nx = Math.round((W / 2 - LEFT) / CELL), nz = Math.round(D / CELL)

  // Floor and walls
  const f = canvasTexture(256, 256), c = f.ctx
  for (let i = 0; i < 4; i++) { c.fillStyle = ['#c79a68', '#bf9160', '#cda172', '#c39564'][i]; c.fillRect(0, i * 64, 256, 64); c.fillStyle = '#a97c4e'; c.fillRect(0, i * 64, 256, 2); c.fillRect((i * 97) % 256, i * 64, 2, 64) }
  f.t.wrapS = f.t.wrapT = THREE.RepeatWrapping; f.t.repeat.set(W / 4, D / 4)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: f.t, roughness: .8 }))
  floor.rotation.x = -Math.PI / 2; floor.position.z = D / 2; floor.receiveShadow = true; floor.name = 'floor'; g.add(floor)
  box(g, W + .6, .4, D + .3, '#6b4a30', .15, -.22, D / 2 - .15)
  const wall = '#e8dcc4'
  box(g, W + .3, 3.4, .3, wall, .15, 1.7, -.15); box(g, .3, 3.4, D - 4, wall, W / 2 + .15, 1.7, (D - 4) / 2)
  box(g, .3, 3.4, 1.8, wall, W / 2 + .15, 1.7, D - .9); box(g, .3, .8, 2.2, wall, W / 2 + .15, 3, D - 2.9)
  box(g, W, .22, .06, '#8a5f3c', 0, .11, .03); box(g, .06, .22, D - 4, '#8a5f3c', W / 2 - .03, .11, (D - 4) / 2)
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd4f0', emissive: '#9fd4f0', emissiveIntensity: .5 }); glass.userData.isLive = true
  for (let z = 6.9; z < D - 4.2; z += 3.6) { box(g, .1, 1.6, 2.2, '#fbf6ea', W / 2 - .02, 1.95, z); box(g, .1, 1.4, .95, glass, W / 2 - .05, 1.95, z - .52); box(g, .1, 1.4, .95, glass, W / 2 - .05, 1.95, z + .52) }
  // Door mat
  box(g, 1.4, .03, 1.8, '#7a3b2c', W / 2 - 1, .02, D - 2.9)
  // Rug under the desks
  box(g, W - 2.2, .02, deepest + .2, '#5f8f8b', -.3, .012, FIRST - ROW / 2 + deepest / 2)

  // Library: files are fetched here
  for (const x of [-8.3, -6.3, -4.3]) {
    box(g, 1.9, 2.5, .1, '#6d4526', x, 1.25, .1); for (const s of [-.92, .92]) box(g, .08, 2.5, .55, '#7d5230', x + s, 1.25, .33)
    for (let i = 0; i < 5; i++) {
      box(g, 1.84, .07, .52, '#7d5230', x, .06 + i * .6, .33)
      if (i < 4) for (let b = 0, bx = -.82; bx < .75; b++) {
        const n = (b * 7 + i * 5 + Math.round(x * 3) + 90) % 11, w = .1 + (n % 3) * .035
        box(g, w - .012, .32 + (n % 4) * .045, .32, ['#c8452e', '#2f7fb5', '#e0a526', '#3f8f5c', '#6a55a5', '#efe4cc'][n % 6], x + bx + w / 2, .26 + i * .6 + (n % 4) * .022, .33); bx += w + (n === 4 ? .2 : 0)
      }
    }
  }
  block(-6.3, .3, 6.1, .7); sign(g, 'Files', -6.3, 2.95, .02)

  // Databases: production is look only, staging takes changes
  const racks = {
    prod: makeRack(g, 9.55, 2.05, { name: 'PROD DB', note: 'read only', color: '#c23a2b' }),
    staging: makeRack(g, 9.55, 4.35, { name: 'STAGING DB', note: 'read + write', color: '#2b8f5e' }),
  }
  block(9.55, 2.05, .9, 1.8); block(9.55, 4.35, .9, 1.8)

  // Meeting table and whiteboard
  tube(g, 1.15, 1.15, .1, '#d8a873', 0, .74, 2.5, 32); tube(g, .14, .4, .7, '#5b3e27', 0, .36, 2.5); block(0, 2.5, 2, 2)
  box(g, 6.75, 3.52, .08, '#23423f', .17, 2.47, .06, .03)
  const board = canvasTexture(1600, 824)
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(6.55, 3.373), new THREE.MeshStandardMaterial({ map: board.t, emissiveMap: board.t, emissive: '#ffffff', emissiveIntensity: .22 })); bm.position.set(.17, 2.47, .11); g.add(bm)

  // Globe station: anything on the internet
  box(g, 5, .85, .8, '#33555a', 6.2, .43, .5, .04); block(6.2, .5, 5.1, 1); sign(g, 'Internet', 6.2, 2.95, .02)
  const globes = [4.6, 6.2, 7.8].map(x => {
    tube(g, .1, .2, .25, '#c9a14a', x, .97, .5); const s = new THREE.Group(); s.position.set(x, 1.45, .5); g.add(s)
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.42, 2), mat('#3d93c9', { emissive: '#1d5f8f', emissiveIntensity: .5, flatShading: true })); ball.castShadow = true; s.add(ball)
    for (const [a, b, r] of [[.4, .3, .22], [2.3, -.2, .26], [4.2, .4, .2], [5.2, -.6, .16]]) {
      const land = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat('#5bb06c', { flatShading: true })); land.position.setFromSphericalCoords(.28, Math.PI / 2 - b, a); s.add(land)
    }
    return s
  })

  // Coffee corner, front left
  const cz = D - 2.1
  box(g, 5.6, .025, 3.4, '#b5533c', -6.9, .015, cz)
  const lounge = makeLounge(g, D, block), barX = -W / 2 - .62, runCoffee = makeCoffeeBar(g, barX, cz); block(barX, cz, 1, 2.9)
  const coffee = new THREE.Vector3(barX - 1.05, 0, cz - .5)
  const machine = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 2.9), new THREE.MeshBasicMaterial({ visible: false })); machine.position.set(barX, 1.3, cz); g.add(machine)
  // Couch with three seats, facing the room
  const couch = new THREE.Group(); g.add(couch); const cx = -6.2, cb = D - .7
  box(couch, 3.3, .24, .95, '#c08a2b', cx, .2, cb, .08); box(couch, 3.3, .72, .24, '#d09a35', cx, .66, D - .3, .1)
  for (const s of [-1.6, 1.6]) box(couch, .24, .5, .98, '#d09a35', cx + s, .46, cb, .09)
  for (const s of [-.93, 0, .93]) { box(couch, .9, .2, .74, '#e3ae48', cx + s, .4, cb - .08, .07); box(couch, .86, .44, .16, '#e3ae48', cx + s, .72, D - .47, .07) }
  const pillow = box(couch, .36, .34, .13, '#2f7f8c', cx + 1.28, .66, cb + .02, .06); pillow.rotation.set(-.25, -.5, 0)
  for (const a of [-1.45, 1.45]) for (const b of [-.36, .36]) box(couch, .08, .1, .08, '#5b3e27', cx + a, .05, cb + b)
  block(cx, cb, 3.5, 1)
  const seats = [0, -.93, .93].map(s => ({ at: new THREE.Vector3(cx + s, 0, D - 1.6), seat: new THREE.Vector3(cx + s, 0, D - .8), face: Math.PI }))

  // Bell desk, front centre: someone needs you
  box(g, 2.2, .95, .7, '#8c2f23', 1, .48, D - 1, .05); box(g, 2.3, .07, .8, '#5b3e27', 1, .98, D - 1); block(1, D - 1, 2.3, .9)
  tube(g, .13, .18, .12, '#f2c14e', 1, 1.08, D - 1); tube(g, .03, .03, .07, '#fff', 1, 1.17, D - 1)

  plant(g, -9.3, 2.6); plant(g, 9.3, .6); plant(g, 5.6, D - .7); block(-9.3, 2.6, .6, .6); block(9.3, .6, .6, .6); block(5.6, D - .7, .6, .6)

  // Desks
  const desks = places.map(({ x, z, isLead }, n) => {
    const desk = makeDesk(g, x, z, n, isLead)
    if (isLead) { block(x + .7, z, 1.34, 2.6); block(x + RETURN.x, z + RETURN.z, RETURN.wide, RETURN.deep) } else block(x + .6, z, 1.1, 2.16)
    return { seat: new THREE.Vector3(x - .3, 0, z), side: new THREE.Vector3(x - .55, 0, z + 1.1), face: Math.PI / 2, serve: isLead ? new THREE.Vector3(x - .5, 0, z + 1.05) : new THREE.Vector3(x + .25, 0, z + 1.45), ...desk }
  })
  const roomRows = list.flatMap((r, i) => r.isRoom ? [i] : []), rooms = makeGlassRooms(g, roomRows.map(i => rowZ[i]), block)

  // Warm light over each desk row, a wall clock and a soft shadow under the room
  const lamps = []
  for (let r = 0; r < rows; r++) for (const x of [-4.6, 4.4]) {
    const z = rowZ[r]
    const light = new THREE.PointLight('#ffc67a', 0, 9, 1.6); light.position.set(x, 2.9, z); g.add(light); lamps.push(light)
  }
  const face = tube(g, .42, .42, .06, '#fffdf6', 4.12, 2.45, .05, 32); face.rotation.x = Math.PI / 2
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.42, .045, 8, 40), mat('#23423f')); rim.position.set(4.12, 2.45, .08); g.add(rim)
  const hands = [[.2, .05], [.32, .035]].map(([len, w]) => { const h = new THREE.Group(); h.position.set(4.12, 2.45, .1); box(h, w, len, .02, '#22282b', 0, len / 2, 0); g.add(h); return h })
  const outside = makeOutside(g, D)
  // Water cooler
  const runCooler = makeCooler(g, 9.5, D - 5.2); block(9.5, D - 5.2, .7, .8)

  const xmas = CHRISTMAS ? decorate(g, D, block, places.map(p => [p.x, p.z])) : null

  // Merge what never moves; what moves or is clicked on its own is merged by itself
  const own = [...hands, ...globes, couch, racks.prod.g, racks.staging.g, outside.g, lounge.g, ...desks.flatMap(d => d.screens)]
  for (const o of own) o.userData.isLive = true
  for (const o of own) if (o !== outside.g && o !== lounge.g) bake(o)
  bake(g)

  // Daylight lies on the floor under the windows; after dark the lamps glow and the room spills onto the street
  const sills = []; for (let z = 6.9; z < D - 4.2; z += 3.6) sills.push(z)
  const daylit = makePatches(g, sills.map(z => [W / 2 - 1.5, z, 3.4, 2.7]), .03, '#ffe2a8', .2)
  const lit = [
    makeGlows(g, places.map(p => [p.x + .77, 1.19, p.z + .92]), '#ffc766', 1.6, .9),
    makePatches(g, places.map(p => [p.x + .55, p.z + .5, 2.6, 3]), .03, '#ff9d3c', .22),
    makePatches(g, [[-4, D + 1, 20, 2.6], [-14.2, D + 1, 9, 2.6], ...sills.map(z => [W / 2 + 1.9, z, 3.2, 2.6])], -.4, '#ffbe6a', .3),
    makeGlows(g, sills.map(z => [W / 2 - .12, 1.95, z]), '#ffb45c', 2.6, .3),
    // The game room has its own warm light over each corner, and the arcade machines colour the floor
    makePatches(g, [[-12.55, 2.2, 4, 2.8], [-14.3, 5.4, 7.5, 4.8], [-15.6, 8.7, 4.2, 3.4], [-15.8, D - 1.5, 5.6, 4]], .035, '#ffb866', .22),
    makePatches(g, [[-17.2, 1.8, 2.2, 2.2]], .04, '#ff5a48', .28), makePatches(g, [[-15.7, 1.8, 2.2, 2.2]], .04, '#9a78ff', .34),
  ]
  function night(isNight) { daylit.visible = !isNight; for (const o of lit) o.visible = isNight; xmas?.night(isNight) }

  // Walkable grid and A*
  const solid = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = LEFT + (i + .5) * CELL, z = (j + .5) * CELL
    if (blocks.some(b => x > b[0] - .15 && x < b[2] + .15 && z > b[1] - .15 && z < b[3] + .15)) solid[j * nx + i] = 1
  }
  const clampI = (v, n) => Math.max(0, Math.min(n - 1, v))
  const cellOf = p => clampI(Math.floor(p.z / CELL), nz) * nx + clampI(Math.floor((p.x - LEFT) / CELL), nx)
  const center = i => new THREE.Vector3(LEFT + (i % nx + .5) * CELL, 0, (Math.floor(i / nx) + .5) * CELL)
  const isFree = p => p.x > LEFT + .25 && p.x < W / 2 - .25 && p.z > .25 && p.z < D - .25 && !solid[cellOf(p)]
  const nearestFree = i => {
    if (!solid[i]) return i
    let best = i, bd = 1e9; const c0 = center(i)
    for (let k = 0; k < solid.length; k++) if (!solid[k]) { const d = center(k).distanceToSquared(c0); if (d < bd) { bd = d; best = k } }
    return best
  }
  const canSee = (a, b) => { const n = Math.ceil(a.distanceTo(b) / .15), p = new THREE.Vector3(); for (let i = 1; i < n; i++) if (solid[cellOf(p.lerpVectors(a, b, i / n))]) return false; return true }
  function walk(from, to) {
    const s = nearestFree(cellOf(from)), e = nearestFree(cellOf(to)), cost = new Map([[s, 0]]), came = new Map(), openSet = new Map([[s, 0]]), done = new Set()
    const h = i => Math.hypot(i % nx - e % nx, Math.floor(i / nx) - Math.floor(e / nx))
    while (openSet.size) {
      let cur, low = Infinity; for (const [k, v] of openSet) if (v < low) { low = v; cur = k }
      if (cur === e) break
      openSet.delete(cur); done.add(cur); const cx = cur % nx, cj = Math.floor(cur / nx)
      for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
        const i = cx + di, j = cj + dj, n = j * nx + i
        if ((!di && !dj) || i < 0 || j < 0 || i >= nx || j >= nz || solid[n] || done.has(n) || (di && dj && (solid[cj * nx + i] || solid[j * nx + cx]))) continue
        const v = cost.get(cur) + Math.hypot(di, dj); if (v < (cost.get(n) ?? Infinity)) { cost.set(n, v); came.set(n, cur); openSet.set(n, v + h(n)) }
      }
    }
    const pts = []; for (let i = e; i !== undefined && i !== s; i = came.get(i)) pts.unshift(center(i))
    if (!solid[cellOf(to)]) pts.push(to.clone())
    const out = []; let at = from
    while (pts.length) { let k = pts.length - 1; while (k > 0 && !canSee(at, pts[k])) k--; at = pts[k]; out.push(at); pts.splice(0, k + 1) }
    return out
  }
  // Changing rooms always goes square through the middle of the doorway
  const wallX = -W / 2, doorZ = (lounge.gap[0] + lounge.gap[1]) / 2, mouth = side => new THREE.Vector3(wallX + side * .8, 0, doorZ)
  function path(from, to) {
    const a = from.x < wallX ? -1 : 1, b = to.x < wallX ? -1 : 1
    return a === b ? walk(from, to) : [...walk(from, mouth(a)), mouth(b), ...walk(mouth(b), to)]
  }

  const V = (x, z, face) => ({ at: new THREE.Vector3(x, 0, z), face })
  const spots = {
    prod: [1.65, 2.5].map(z => V(8.6, z, Math.PI / 2)), staging: [3.95, 4.8].map(z => V(8.6, z, Math.PI / 2)),
    shelf: [-6.3, -8.4, -4.2, -7.3, -5.2].map(x => V(x, 1.15, Math.PI)),
    web: [6.2, 4.6, 7.8].map(x => V(x, 1.5, Math.PI)),
    team: [0, 1, 2, 3, 4, 5].map(i => { const a = i * 1.047 + .5; return V(Math.sin(a) * 1.75, 2.5 + Math.cos(a) * 1.75, a + Math.PI) }),
    coffee: [...lounge.spots.bar, ...seats, V(barX - 1.05, cz + .5, Math.PI / 2), V(barX - 1.05, cz - .5, Math.PI / 2), ...lounge.spots.bags, V(-7.1, cz - 1, .6), V(-5.9, cz - .9, -.6), V(-4.6, cz - .1, -1.6)],
    pong: lounge.spots.pong, foosball: lounge.spots.foosball, arcade: lounge.spots.arcade,
    bell: [V(1, D - 1.9, 0), V(.1, D - 2.1, 0), V(1.9, D - 2.1, 0), V(2.8, D - 2.2, -.3)],
  }
  // Which glass room a spot is in, or -1: nobody hands anything over through glass
  const roomAt = p => rooms.findIndex(r => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1)
  const dress = (row, name, isAway) => { const room = rooms[roomRows.indexOf(row)]; if (room) setRoom(room, name, isAway) }
  return { g, D, rooms, roomAt, dress, night, lamps, hands, desks, spots, seats, couch, racks, outside, lounge, runProps(t) { runCoffee(t); runCooler(t); xmas?.frame(t) }, path, isFree, board, globes, glass, coffee, floor, machine, barista: new THREE.Vector3(barX - 1, 0, cz - 1.5), door: new THREE.Vector3(W / 2 - .6, 0, D - 2.9), home: new THREE.Vector3(3.6, 0, D - 2.6) }
}
