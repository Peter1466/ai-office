// Trees, bushes, flowers and grass: a few species merged into one mesh that sways gently.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { paint } from './bake.js'

const LEAVES = [['#5d9a55', '#6fab58', '#548f4d'], ['#4c8a55', '#5b9a5c', '#417b4c'], ['#7cab4e', '#8fbb55', '#6c9a45']]
const PINE = ['#2f6b4a', '#397a52', '#46875a'], BLOSSOM = ['#e8a3b4', '#f2bcc6', '#d98aa0']

export function makePlants(group) {
  const parts = [], tone = new THREE.Color(), matrix = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), angle = new THREE.Euler()
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const time = { value: 0 }
  const leafy = isFlat => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: isFlat })
    m.onBeforeCompile = shader => {
      shader.uniforms.time = time
      shader.vertexShader = 'uniform float time;\nattribute float sway;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 here = instanceMatrix[3].xyz;
        #else
        vec3 here = position;
        #endif
        transformed.x += sin(time * 1.5 + here.x * .35 + here.z * .2) * sway;
        transformed.z += cos(time * 1.15 + here.z * .4 + here.x * .15) * sway * .7;`)
    }
    return m
  }
  // How far each vertex moves: nothing at the foot, the most at the given height
  function bend(g, amount, foot, top) {
    const p = g.attributes.position, sway = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) sway[i] = amount * Math.max(0, Math.min(1, (p.getY(i) - foot) / (top - foot || 1)))
    g.setAttribute('sway', new THREE.BufferAttribute(sway, 1)); return g
  }
  function piece(geo, color, x, y, z, sx, sy, sz, sway = 0, rx = 0, ry = 0, rz = 0) {
    matrix.compose(at.set(x, y, z), turn.setFromEuler(angle.set(rx, ry, rz)), size.set(sx, sy, sz))
    const g = paint(geo, tone.set(color), matrix, true)
    parts.push(bend(g, sway, y - sy * 2.2, y + sy))
  }
  // A lumpy ball of leaves; the same corner always moves the same way so no holes open
  const clump = new THREE.IcosahedronGeometry(1, 1), p = clump.attributes.position
  for (let i = 0; i < p.count; i++) { at.fromBufferAttribute(p, i); const n = Math.sin(at.x * 12.9 + at.y * 78.2 + at.z * 37.7) * 43758.5; at.multiplyScalar(.86 + (n - Math.floor(n)) * .28); p.setXYZ(i, at.x, at.y, at.z) }
  const trunk = new THREE.CylinderGeometry(.62, 1, 1, 8), cone = new THREE.ConeGeometry(1, 1, 10), bud = new THREE.IcosahedronGeometry(1, 0)

  function crown(x, z, y, s, colors, spread, sway) {
    const lumps = [[0, 0, 0, .78], [.52, -.28, .2, .52], [-.5, -.22, -.24, .56], [.14, .48, -.1, .54], [-.3, .24, .38, .48], [.26, -.1, -.5, .46], [-.12, -.34, .46, .42]]
    lumps.forEach(([dx, dy, dz, r], i) => piece(clump, colors[i === 3 || i === 4 ? 1 : i % 3 === 1 ? 2 : 0], x + dx * s * spread, y + dy * s, z + dz * s * spread, r * s, r * s * .9, r * s, sway * s, 0, i * 1.7 + x, 0))
  }
  // Kinds: 0 broadleaf, 1 pine, 2 birch, 3 blossom
  function tree(x, z, s, kind, y = -.44, n = 0) {
    if (kind === 1) {
      piece(trunk, '#6b4a30', x, y + .35 * s, z, .15 * s, .7 * s, .15 * s)
      for (let i = 0; i < 4; i++) piece(cone, PINE[i % 3], x, y + (.95 + i * .48) * s, z, (.92 - i * .18) * s, (.95 - i * .08) * s, (.92 - i * .18) * s, .022 * s, 0, i * .7, 0)
    } else if (kind === 2) {
      piece(trunk, '#e9e4da', x, y + .9 * s, z, .11 * s, 1.8 * s, .11 * s)
      for (let i = 0; i < 4; i++) piece(bud, '#4a4540', x + (i % 2 ? .07 : -.07) * s, y + (.35 + i * .3) * s, z + (i % 2 ? -.03 : .05) * s, .05 * s, .025 * s, .06 * s)
      for (const [dx, dy, dz, r] of [[0, 2.15, 0, .55], [.3, 1.75, .12, .4], [-.28, 1.85, -.14, .42], [.02, 2.6, .02, .4], [-.16, 1.5, .24, .3]]) piece(clump, LEAVES[2][r > .41 ? 0 : 1], x + dx * s, y + dy * s, z + dz * s, r * s, r * 1.2 * s, r * s, .05 * s, 0, dx * 9, 0)
    } else {
      piece(trunk, '#7a5434', x, y + .65 * s, z, .18 * s, 1.3 * s, .18 * s)
      for (const side of [-1, 1]) piece(trunk, '#7a5434', x + side * .22 * s, y + 1.3 * s, z, .07 * s, .7 * s, .07 * s, 0, 0, 0, side * -.6)
      crown(x, z, y + 1.95 * s, s, kind === 3 ? BLOSSOM : LEAVES[n % 2], 1, .035)
    }
  }
  function bush(x, z, s, y = -.44, n = 0) {
    for (const [dx, dy, dz, r] of [[0, .34, 0, .44], [.34, .24, .08, .3], [-.33, .26, -.06, .32], [.02, .24, .3, .28]]) piece(clump, LEAVES[n % 3][r > .4 ? 1 : 0], x + dx * s, y + dy * s, z + dz * s, r * s, r * .85 * s, r * s, .012, 0, dx * 7 + n, 0)
  }
  // A clipped hedge running along z, with rounded tufts on top
  function hedge(x, z, len, y = -.44) {
    for (let d = -len / 2 + .35, i = 0; d < len / 2 - .2; d += .42, i++) piece(clump, LEAVES[0][i % 3], x + (i % 2 ? .06 : -.06), y + .34, z + d, .46, .42, .4, .008, 0, i * 2.3, 0)
  }
  function geometry(list) { return list.map(([geo, color, x, y, z, sx, sy, sz, sway]) => { matrix.compose(at.set(x, y, z), turn.identity(), size.set(sx, sy, sz)); return bend(paint(geo, tone.set(color), matrix, true), sway, 0, .25) }) }
  function sow(shape, spots, y, tints) {
    const mesh = new THREE.InstancedMesh(shape, leafy(false), spots.length)
    spots.forEach(([x, z], i) => { const s = .75 + rnd() * .6; matrix.compose(at.set(x, y, z), turn.setFromEuler(angle.set(0, rnd() * 6.28, 0)), size.set(s, s, s)); mesh.setMatrixAt(i, matrix); if (tints) mesh.setColorAt(i, tone.set(tints[i % tints.length])) })
    mesh.receiveShadow = true; mesh.userData.isBaked = true; group.add(mesh)
  }
  // Flower beds are [x, z, width, depth, how many]; tufts fill the grass wherever isGrass says so
  function finish(beds, isGrass, y = -.46) {
    const stem = new THREE.ConeGeometry(.02, 1, 4), flowers = [], tufts = []
    for (const [x, z, w, d, n] of beds) for (let i = 0; i < n; i++) flowers.push([x + (rnd() - .5) * w, z + (rnd() - .5) * d])
    for (let i = 0; i < 9000 && tufts.length < 1100; i++) { const x = -52 + rnd() * 100, z = -18 + rnd() * 46; if (isGrass(x, z)) for (let k = 0; k < 2; k++) tufts.push([x + rnd() * .5 * k, z + rnd() * .5 * k]) }
    // Petals take the instance colour, so they are white here and the leaves stay dark enough to read as green
    const bloom = mergeGeometries([...geometry([[stem, '#6fa85a', 0, .12, 0, 1, .24, 1, .02], [bud, '#ffffff', 0, .26, 0, .085, .055, .085, .03], [bud, '#ffffff', .07, .17, .03, .055, .04, .055, .02]])])
    sow(bloom, flowers, y, ['#ffffff', '#ffd15c', '#ff7a5c', '#d68ad0', '#ffffff', '#ff5d6c'])
    const blades = mergeGeometries(geometry([-1, 0, 1].map(k => [new THREE.ConeGeometry(.035, 1, 3), k ? '#7fb064' : '#93c072', k * .06, .08 + (k ? 0 : .03), k * .025, 1, k ? .17 : .24, 1, .025])))
    sow(blades, tufts, y)
    const all = new THREE.Mesh(mergeGeometries(parts), leafy(true)); all.castShadow = all.receiveShadow = true; all.userData.isBaked = true; group.add(all)
    for (const g of parts) g.dispose()
    parts.length = 0
  }
  return { tree, bush, hedge, piece, finish, sway(t) { time.value = t } }
}
