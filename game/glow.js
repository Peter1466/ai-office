// Cheap light: glow sprites around lamps and soft patches painted on floors, with no real light sources.
import * as THREE from 'three'
import { canvasTexture } from './world.js'

let dot = null, patch = null
function dotMap() {
  if (dot) return dot
  const s = canvasTexture(64, 64), c = s.ctx, f = c.createRadialGradient(32, 32, 1, 32, 32, 31)
  f.addColorStop(0, 'rgba(255,255,255,.9)'); f.addColorStop(.2, 'rgba(255,255,255,.45)'); f.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = f; c.fillRect(0, 0, 64, 64)
  return (dot = s.t)
}
// A rectangle with feathered edges
function patchMap() {
  if (patch) return patch
  const s = canvasTexture(128, 128), c = s.ctx
  c.shadowColor = '#fff'; c.shadowBlur = 26; c.shadowOffsetX = 200; c.fillStyle = '#fff'; c.fillRect(-200 + 30, 30, 68, 68)
  return (patch = s.t)
}
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }

export function makeGlows(parent, spots, color, size, opacity = .8) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(), 3))
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: dotMap(), color, size, opacity, ...additive }))
  points.userData.isBaked = true; parent.add(points); return points
}
// Patches are [x, z, width, depth, turn]; all of one kind are drawn together
export function makePatches(parent, list, y, color, opacity) {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: patchMap(), color, opacity, ...additive }), list.length), at = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  list.forEach(([x, z, w, d, a = 0], i) => mesh.setMatrixAt(i, at.compose(new THREE.Vector3(x, y, z), turn.setFromAxisAngle(up, a), new THREE.Vector3(w, 1, d))))
  mesh.userData.isBaked = true; parent.add(mesh); return mesh
}
