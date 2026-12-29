// The ground the street is painted on: asphalt, grass and paving textures, markings, kerbs, iron covers and the traffic light.
import * as THREE from 'three'
import { box, tube, canvasTexture } from './world.js'

const LINE = '#f1ece0'
// The same speckle every time, so the street looks the same on every visit
let seed = 1
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

function speckle(base, tones, n, size, extra) {
  const s = canvasTexture(256, 256), c = s.ctx; seed = 7; c.fillStyle = base; c.fillRect(0, 0, 256, 256)
  for (let i = 0; i < n; i++) { c.fillStyle = tones[i % tones.length]; const w = 1 + rnd() * size; c.fillRect(rnd() * 256, rnd() * 256, w, w) }
  extra?.(c)
  s.t.wrapS = s.t.wrapT = THREE.RepeatWrapping
  return s.t
}
export function makeSurfaces() {
  const textures = {
    asphalt: speckle('#585f64', ['#51585d', '#60676b', '#555c61', '#666c6f'], 2200, 2),
    grass: speckle('#8db670', ['#82ac66', '#99c07b', '#87b36c'], 900, 7, c => { for (let i = 0; i < 9; i++) { const g = c.createRadialGradient(0, 0, 2, 0, 0, 30); g.addColorStop(0, 'rgba(70,120,50,.22)'); g.addColorStop(1, 'rgba(70,120,50,0)'); c.save(); c.translate(30 + rnd() * 196, 30 + rnd() * 196); c.fillStyle = g; c.fillRect(-30, -30, 60, 60); c.restore() } }),
    paving: speckle('#cfc8ba', ['#c4bdaf', '#d8d2c6'], 1200, 2, c => { c.strokeStyle = '#b1a999'; c.lineWidth = 2; for (let j = 0; j <= 4; j++) { c.beginPath(); c.moveTo(0, j * 64); c.lineTo(256, j * 64); c.stroke(); for (let i = 0; i < 4; i++) { const x = i * 64 + (j % 2) * 32; c.beginPath(); c.moveTo(x, j * 64); c.lineTo(x, j * 64 + 64); c.stroke() } } }),
  }
  // A flat patch of one surface; the texture keeps the same size whatever the patch measures
  function lay(g, kind, w, d, x, y, z) {
    const geo = new THREE.PlaneGeometry(w, d), uv = geo.attributes.uv, every = { asphalt: 5, grass: 14, paving: 3.4 }[kind]
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / every, uv.getY(i) * d / every)
    if (!mats[kind]) mats[kind] = new THREE.MeshStandardMaterial({ map: textures[kind], roughness: .95 })
    const m = new THREE.Mesh(geo, mats[kind]); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m
  }
  const mats = {}
  return lay
}

// Kerb stones, edge lines, manhole covers and drains along one road
export function dressRoad(g, z, edge, Y, crossing) {
  for (const s of [-1, 1]) {
    for (let x = -edge, i = 0; x < edge; x += 2, i++) box(g, 1.97, .13, .24, i % 2 ? '#e3ddd0' : '#cbc4b6', x + 1, Y + .045, z + s * 3.32).castShadow = false
    for (const [a, b] of crossing ? [[-edge, crossing[0]], [crossing[1], edge]] : [[-edge, edge]]) box(g, b - a, .008, .09, LINE, (a + b) / 2, Y + .012, z + s * 2.92).castShadow = false
    for (let x = -edge + 9; x < edge; x += 23) { box(g, .7, .01, .28, '#2c3235', x, Y + .013, z + s * 3.02).castShadow = false; for (let k = -2; k < 3; k++) box(g, .05, .012, .24, '#59656b', x + k * .12, Y + .015, z + s * 3.02).castShadow = false }
  }
}
export function makeManholes(g, spots, Y) {
  const s = canvasTexture(128, 128), c = s.ctx
  const ring = (r, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(64, 64, r, 0, 7); c.stroke() }
  c.fillStyle = '#41484c'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill(); ring(58, '#737b7f', 6); ring(42, '#30363a', 4); c.fillStyle = '#687074'
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i * i + j * j < 9) c.fillRect(61 + i * 13, 61 + j * 13, 7, 7)
  const covers = new THREE.InstancedMesh(new THREE.CircleGeometry(.46, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: s.t, transparent: true, roughness: .6, metalness: .2, depthWrite: false }), spots.length), at = new THREE.Matrix4()
  spots.forEach(([x, z], i) => covers.setMatrixAt(i, at.setPosition(x, Y + .013, z)))
  covers.receiveShadow = true; covers.userData.isBaked = true; g.add(covers)
}

// One signal for both lanes of the crossing: green, then amber, then red
export function makeSignal(g, posts, Y) {
  const COLORS = [['#ff4436', '#4a211e'], ['#ffc02e', '#4a3a16'], ['#48e06a', '#173d24']]
  const lamps = COLORS.map(([, off]) => new THREE.MeshBasicMaterial({ color: off, toneMapped: false })), bulb = new THREE.SphereGeometry(.1, 12, 8)
  // All the bulbs of one colour are drawn together
  const bulbs = lamps.map(m => { const all = new THREE.InstancedMesh(bulb, m, posts.length * 2); all.userData.isBaked = true; g.add(all); return all }), put = new THREE.Matrix4()
  posts.forEach(([x, z], n) => {
    tube(g, .06, .08, 2.9, '#3d484d', x, Y + 1.45, z, 10); box(g, .3, .86, .34, '#23292d', x, Y + 3.2, z, .06)
    bulbs.forEach((all, i) => [-1, 1].forEach((s, k) => { all.setMatrixAt(n * 2 + k, put.makeScale(.5, 1, 1).setPosition(x + s * .155, Y + 3.46 - i * .26, z)); box(g, .1, .03, .26, '#23292d', x + s * .19, Y + 3.585 - i * .26, z) }))
  })
  let lit = -1
  function show(phase) { if (phase === lit) return; lit = phase; lamps.forEach((m, i) => m.color.set(COLORS[i][i === phase ? 0 : 1])) }
  // Returns 2 for green, 1 for amber and 0 for red
  function at(t) { const u = t % 24, phase = u < 14 ? 2 : u < 16 ? 1 : 0; show(phase); return phase }
  show(2)
  return { at }
}
