// The street around the office: roads with traffic, the staff car park, trees, lamps, neighbours and passers-by.
import * as THREE from 'three'
import { box, tube, mat, canvasTexture, W, LEFT } from './world.js'
import { Person } from './person.js'
import { makeFleet } from './car.js'
import { makeSurfaces, dressRoad, makeManholes, makeSignal } from './road.js'
import { bake } from './bake.js'
import { makePlants } from './plants.js'
import { makeGlows } from './glow.js'
import { makeTown } from './town.js'
import { CHRISTMAS, makeWinter } from './christmas.js'

const PAINT = ['#c8452e', '#2f7fb5', '#f0ece2', '#3a4348', '#e0a526', '#3f8f5c', '#7a8f9c', '#6a55a5', '#a9c4cf', '#8c2f23']
const LINE = '#f1ece0', EDGE = 85

function flat(g, w, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), typeof color === 'string' ? mat(color, { roughness: 1 }) : color)
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m
}
export function makeOutside(room, D) {
  const g = new THREE.Group(); room.add(g); const Y = -.44, half = W / 2
  const lights = { bulb: new THREE.MeshStandardMaterial({ color: '#fff6da', emissive: '#ffdf95', emissiveIntensity: 0 }) }
  const lay = makeSurfaces(), winter = CHRISTMAS ? makeWinter(D, Y) : null
  lay(g, 'grass', 300, 300, 0, Y - .03, D / 2)
  // Pavement around the building and the way to the car park
  lay(g, 'paving', half - LEFT + 7, D + 5.6, (half + LEFT) / 2, Y, D / 2 + .3)

  // One road in front, one behind
  const lanes = [], CROSSING = [5.2, 12.7]
  const road = (z, crossing) => {
    lay(g, 'asphalt', EDGE * 2, 6.4, 0, Y + .006, z); for (const s of [-1, 1]) lay(g, 'paving', EDGE * 2, 1.7, 0, Y + .002, z + s * 4.25)
    dressRoad(g, z, EDGE, Y, crossing)
    const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, .01, .13), mat(LINE), 50), at = new THREE.Matrix4()
    for (let i = 0; i < 50; i++) { const x = -EDGE + i * 3.4; at.setPosition(x, crossing && x > 4.5 && x < 13 ? -9 : Y + .014, z); dashes.setMatrixAt(i, at) }
    g.add(dashes); lanes.push({ z: z + 1.55, way: 1, crossing }, { z: z - 1.55, way: -1, crossing })
  }
  const front = D + 7.4, back = -11; road(front, CROSSING); road(back)
  for (let i = 0; i < 7; i++) box(g, .5, .008, 5.6, LINE, 6 + i * .95, Y + .013, front).castShadow = false
  // Stop lines, one before the crossing in each direction
  box(g, .28, .008, 2.7, LINE, CROSSING[0], Y + .013, front + 1.5).castShadow = false; box(g, .28, .008, 2.7, LINE, CROSSING[1], Y + .013, front - 1.5).castShadow = false
  makeManholes(g, [-52, -31, -13, 20, 41, 63].flatMap((x, i) => [[x, front + (i % 2 ? 1.5 : -1.6)], [x + 9, back + (i % 2 ? -1.4 : 1.7)]]), Y)
  const signalPosts = [[CROSSING[0] + .1, front + 3.65], [CROSSING[1] - .1, front - 3.65]], signal = makeSignal(g, signalPosts, Y)

  // Traffic: every lane keeps one speed, so nobody drives into anybody
  const fleet = makeFleet(g, 48), MIX = ['sedan', 'suv', 'taxi', 'sedan', 'van', 'bus', 'suv', 'sedan']
  const traffic = lanes.flatMap((l, i) => [0, 1, 2, 3].map(k => {
    const model = MIX[(i * 4 + k + (i > 1 ? 3 : 0)) % MIX.length], car = fleet.add(model, model === 'taxi' ? '#f2b632' : model === 'bus' ? ['#e0a526', '#2f7fb5', '#c8452e', '#3f8f5c'][i] : PAINT[(i * 3 + k * 2 + 1) % PAINT.length], true)
    car.group.position.set(-EDGE + ((k * 43 + i * 17 + (k % 2) * 9) % (EDGE * 2)), Y + .01, l.z); car.group.rotation.y = l.way > 0 ? 0 : Math.PI
    return Object.assign(car, { speed: l.way * (6.5 + i * .8), lane: i, stop: l.crossing && (l.way > 0 ? l.crossing[0] : -l.crossing[1]) - .2 })
  }))

  // Staff car park beside the door: one parked car for each person in the office
  const x0 = half + 3.4, lotW = 13.4, spots = Math.max(4, Math.floor((D + 1) / 2.5)); lay(g, 'asphalt', lotW, D + 5.6, x0 + lotW / 2, Y + .008, D / 2 + .3)
  const parked = []
  for (const [px, turn] of [[x0 + 2.4, 0], [x0 + lotW - 2.4, Math.PI]]) for (let i = 0; i <= spots; i++) {
    const z = D + 1 - i * 2.5; box(g, 4.3, .008, .1, LINE, px, Y + .014, z).castShadow = false
    if (i < spots && parked.length < 32) { const n = parked.length, car = fleet.add(['sedan', 'suv', 'sedan', 'van', 'sedan', 'suv'][n % 6], PAINT[(n * 7 + 1) % PAINT.length]); car.group.position.set(px, Y + .01, z - 1.25); car.group.rotation.y = turn; car.group.visible = false; parked.push(car) }
  }
  const s = canvasTexture(256, 256), c = s.ctx; c.fillStyle = '#2f6fb0'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#fff'; c.font = '800 210px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 128, 140)
  tube(g, .05, .05, 2.4, '#59656b', x0 + .1, .75, D + 2.6, 8); const p = new THREE.Mesh(new THREE.PlaneGeometry(.9, .9), new THREE.MeshStandardMaterial({ map: s.t, side: THREE.DoubleSide })); p.position.set(x0 + .1, 2, D + 2.66); p.rotation.y = -.5; g.add(p)
  // Awning over the entrance
  box(g, 1.5, .12, 2.8, '#23423f', half + .95, 2.75, D - 2.9, .03); for (const z of [-1.25, 1.25]) box(g, .08, 3.1, .08, '#23423f', half + 1.6, 1.2, D - 2.9 + z)

  // Street lamps with a pool of light at night
  const gl = canvasTexture(128, 128), gc = gl.ctx, grad = gc.createRadialGradient(64, 64, 2, 64, 64, 63); grad.addColorStop(0, 'rgba(255,214,130,.6)'); grad.addColorStop(1, 'rgba(255,214,130,0)'); gc.fillStyle = grad; gc.fillRect(0, 0, 128, 128)
  const poolMat = new THREE.MeshBasicMaterial({ map: gl.t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const posts = [[front - 4.1, 1], [back + 4.1, -1]].flatMap(([z, side]) => [-56, -42, -28, -14, 0, 14, 28, 42, 56].map(x => [x, z, side]))
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(.24, .1, .5), lights.bulb, posts.length), pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), poolMat, posts.length), put = new THREE.Matrix4()
  posts.forEach(([x, z, side], i) => {
    tube(g, .06, .09, 4, '#3d484d', x, 1.55, z, 8); box(g, .08, .08, 1.3, '#3d484d', x, 3.55, z + side * .6)
    winter?.capLamp(x, z, side)
    bulbs.setMatrixAt(i, put.setPosition(x, 3.48, z + side * 1.2)); pools.setMatrixAt(i, put.setPosition(x, Y + .03, z + side * 1.3))
  })
  pools.visible = false; g.add(bulbs, pools)
  const halos = makeGlows(g, posts.map(([x, z, side]) => [x, 3.45, z + side * 1.2]), '#ffd488', 2.8); halos.visible = false
  // Trees, hedges, flowers and benches, kept low and clear of the view into the room
  const plants = makePlants(g), KINDS = [0, 2, 0, 1, 0, 3, 0, 1, 2, 0]
  winter?.capPlants(plants)
  ;[[-16.5, -3, 1.5], [-19, 3, 1.3], [-23, 9, 1.6], [-20, 15, 1.2], [-28, 1, 1.7], [-31, 13, 1.5], [-26, -5, 1.4], [-37, 6, 1.8], [-9, -4.6, 1.5], [-2, -4.8, 1.3], [5, -4.6, 1.6], [12, -4.4, 1.4], [-17, -4.7, 1.4], [19, -4.6, 1.5], [30, 2, 1.7], [32, 8, 1.5], [30.5, 14, 1.6], [38, 5, 1.8], [40, 14, 1.6], [-44, 16, 1.7]].forEach(([x, z, k], n) => plants.tree(x < -14 && z > -4 ? x - 9 : x, z, k, KINDS[n % KINDS.length], Y, n))
  for (let x = -40, n = 0; x <= 60; x += 9, n++) plants.tree(x, front + 8.5 + (x % 2), n % 3 === 1 ? 1.3 : 1.15, KINDS[(n + 3) % KINDS.length], Y, n)
  for (const z of [1.5, 5, 8.5]) if (z < D - 2) plants.hedge(LEFT - 2.4, z, 2.8, Y)
  ;[[-24.5, 5], [-27, 12], [-33, 8], [-21.5, -3.5], [-36, 15], [-30, -4.5], [31, 11], [34, 3], [-13, -5.2], [1.5, -5.4], [15.5, -5.2], [-24, 19], [33, 18], [22, -5]].forEach(([x, z], n) => plants.bush(x, z, .9 + (n % 3) * .25, Y, n))
  for (const x of [-14, -4, 3]) { winter?.capBench(x, D + 2.3); box(g, 1.9, .09, .5, '#a56d3b', x, Y + .5, D + 2.3, .02); box(g, 1.9, .4, .08, '#a56d3b', x, Y + .82, D + 2.55, .02); for (const q of [-.75, .75]) box(g, .09, .48, .45, '#3d484d', x + q, Y + .24, D + 2.3) }
  const isGrass = (x, z) => !(x > LEFT - 3.6 && x < half + 17 && z > -3 && z < D + 3.3) && Math.abs(z - front) > 5.3 && Math.abs(z - back) > 5.3
  // Under snow there are no flowers, and only the tips of the grass show
  plants.finish(CHRISTMAS ? [] : [[-24, 2, 2.6, 2, 45], [-25, 14, 3, 1.8, 50], [-33, -3, 3, 1.6, 40], [-22.5, 8, 1.6, 3, 30], [33, 12, 2.4, 2.4, 40], [-6, -5.2, 5, .9, 45], [9, -5.2, 5, .9, 45], [-20, front + 6.4, 8, 1, 55], [4, front + 6.4, 8, 1, 55], [28, front + 6.4, 8, 1, 45]], isGrass, CHRISTMAS ? Y - .1 : Y - .02)

  // Neighbouring buildings with shopfronts, rooftops and windows that light up at night
  const town = makeTown(g, Y), building = town.building
  const raise = (x, z, w, h, d, i) => { building(x, z, w, h, d, i); winter?.capBuilding(x, z, w, d, Y + h, z + d / 2 + .45) }
  ;[[-44, 13, 9, 10], [-28, 12, 13, 11], [-13, 13, 8, 10], [2, 12, 12, 11], [17, 13, 9, 10], [32, 12, 15, 11], [47, 13, 11, 10], [62, 12, 14, 11]].forEach(([x, w, h, d], i) => raise(x, -23, w, h, d, i))
  ;[[48, 4, 11, 8, 12], [49, 19, 11, 12, 12], [-64, 2, 12, 9, 13]].forEach(([x, z, w, h, d], i) => raise(x, z, w, h, d, i + 2))

  town.finish()

  // People walking past on the pavement
  const walkers = [0, 1, 2].map(i => { const q = new Person('passer' + i * 37, { isShortHair: i % 2 === 0 }); q.pos.set(-30 + i * 24, Y, D + 3.3 + (i % 2) * .7); q.way = i % 2 ? -1 : 1; q.anim = 'walk'; q.face = q.way * Math.PI / 2; q.g.userData.isLive = true; g.add(q.g); return q })

  fleet.seal()
  for (const car of traffic) fleet.settle(car)
  fleet.flush()
  winter?.lay(g, { front, back, crossing: CROSSING, lot: [x0, lotW], signals: signalPosts })
  bake(g)
  const lanesOfCars = [0, 1, 2, 3].map(i => traffic.filter(c => c.lane === i))
  let clock = 0, seats = -1
  return {
    g,
    park(count) {
      if (count === seats) return
      seats = count; parked.forEach((car, i) => { car.group.visible = i < count; fleet.settle(car) }); fleet.flush()
    },
    night(isNight) { winter?.night(isNight); fleet.night(isNight); lights.bulb.emissiveIntensity = isNight ? 3 : 0; pools.visible = halos.visible = isNight; town.night(isNight) },
    frame(t, dt) {
      const phase = signal.at(clock += dt)
      plants.sway(clock)
      // Cars brake for a red light and for the car ahead, so nobody drives into anybody
      for (let i = 0; i < lanesOfCars.length; i++) for (const car of lanesOfCars[i]) {
        const p = car.group.position, way = Math.sign(car.speed), u = p.x * way, half = car.model.len / 2
        let room = 99
        for (const other of lanesOfCars[i]) if (other !== car) { const ahead = (other.group.position.x * way - u + EDGE * 2) % (EDGE * 2); room = Math.min(room, ahead - half - other.model.len / 2 - 1.2) }
        const toLine = car.stop === undefined ? -1 : car.stop - u - half
        if (phase < 2 && toLine > (phase ? 4 : -.3)) room = Math.min(room, toLine)
        const driven = Math.max(0, Math.min(room, Math.abs(car.speed) * dt * Math.min(1, .15 + room / 8)))
        p.x += way * driven; if (Math.abs(p.x) > EDGE) p.x = -way * EDGE
        fleet.settle(car, driven)
      }
      fleet.flush()
      for (const q of walkers) { q.pos.x += q.way * 1.3 * dt; if (Math.abs(q.pos.x) > 45) q.pos.x = -q.way * 45; q.animate(t * .75, dt) }
    },
  }
}
