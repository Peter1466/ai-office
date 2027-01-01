// Merges the still, plain-coloured meshes under a group into one vertex-coloured mesh per finish, to save draw calls.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Its place within its parent is worked out once, not on every frame
export function pin(o) { o.updateMatrix(); o.matrixAutoUpdate = false; o.matrixWorldNeedsUpdate = true }
const finishes = new Map()
function finishOf(m) {
  const key = [m.roughness, m.metalness, m.side, m.emissive.getHex(), m.emissiveIntensity].join()
  if (!finishes.has(key)) finishes.set(key, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: m.roughness, metalness: m.metalness, side: m.side, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity }))
  return finishes.get(key)
}
const isPlain = o => o.isMesh && !o.isInstancedMesh && o.visible && !o.children.length && !Array.isArray(o.material) && o.material.isMeshStandardMaterial && !o.material.vertexColors && !o.material.map && !o.material.transparent && !o.material.userData.isLive

// Returns a copy of the geometry, moved by the matrix and painted one colour, ready to be merged
export function paint(geo, color, matrix, isFlat) {
  const g = geo.index ? geo.toNonIndexed() : new THREE.BufferGeometry().copy(geo) // clone() would first build a default shape
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
  if (isFlat) g.computeVertexNormals()
  g.applyMatrix4(matrix)
  const n = g.attributes.position.count, rgb = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) color.toArray(rgb, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  return g
}

// Anything marked userData.isLive (it moves, hides or is clicked on its own) is left alone, with all it holds
export function bake(root) {
  root.updateMatrixWorld(true)
  const inverse = root.matrixWorld.clone().invert(), found = new Map(), matrix = new THREE.Matrix4()
  const visit = o => {
    if (o !== root && o.userData.isLive) return
    if (o !== root && isPlain(o)) {
      const key = [finishOf(o.material).id, o.castShadow, o.receiveShadow].join()
      if (!found.has(key)) found.set(key, [])
      found.get(key).push(o)
    }
    o.children.forEach(visit)
  }
  visit(root)
  for (const list of found.values()) {
    const parts = list.map(o => paint(o.geometry, o.material.color, matrix.multiplyMatrices(inverse, o.matrixWorld), o.material.flatShading))
    const mesh = new THREE.Mesh(mergeGeometries(parts), finishOf(list[0].material))
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; mesh.userData.isBaked = true
    pin(mesh)
    for (const p of parts) p.dispose()
    for (const o of list) o.removeFromParent()
    root.add(mesh)
  }
  return root
}
// A skinned copy of each finish: sharing one material with still meshes would rebuild its shader on every switch
const skinned = new Map(), skinShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
function skinOf(m) {
  if (!skinned.has(m)) skinned.set(m, m.clone())
  return skinned.get(m)
}
// Draws the baked parts of many moving joints in one call each finish: every vertex follows its own joint, rigidly
export function rig(owner, joints, reach) {
  const found = new Map()
  joints.forEach((joint, bone) => {
    for (const m of joint.children.filter(o => o.userData.isBaked && !o.isSkinnedMesh)) {
      const key = [m.material.id, m.castShadow, m.receiveShadow].join()
      if (!found.has(key)) found.set(key, [])
      found.get(key).push([m, bone])
    }
  })
  const skeleton = new THREE.Skeleton(joints, joints.map(() => new THREE.Matrix4()))
  for (const list of found.values()) {
    const parts = list.map(([m, bone]) => {
      const g = m.geometry, n = g.attributes.position.count, index = new Uint16Array(n * 4), weight = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) { index[i * 4] = bone; weight[i * 4] = 1 }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
      return g
    })
    const [first] = list[0], mesh = new THREE.SkinnedMesh(mergeGeometries(parts), skinOf(first.material))
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.userData.isBaked = true
    mesh.bind(skeleton, new THREE.Matrix4()); pin(mesh); mesh.customDepthMaterial = skinShadow
    // Wide enough for every pose, so it is never worked out again from one of them
    mesh.boundingSphere = reach
    for (const [m] of list) { m.geometry.dispose(); m.removeFromParent() }
    owner.add(mesh)
  }
}
// Frees the merged geometries of something that has left the scene
export function dropBaked(root) { root.traverse(o => { if (o.userData.isBaked) o.geometry.dispose(); o.skeleton?.dispose() }) }
