// Fingerprints everything in the scene: triangles, area and position per colour and finish, in world space.
// Merging or instancing leaves it unchanged; losing or moving a prop does not.
// node scripts/inventory.mjs            compare with scripts/inventory.json
// node scripts/inventory.mjs --write [root]   save a new baseline
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const here = fileURLToPath(new URL('..', import.meta.url)), isWrite = process.argv[2] === '--write', root = process.argv[3] || here
const out = path.join(here, 'node_modules/.cache-inventory.mjs'), golden = path.join(here, 'scripts/inventory.json')
const src = f => JSON.stringify(path.join(root, 'game', f))
await build({ stdin: { contents: `export * as THREE from 'three'; export { buildRoom } from ${src('world.js')}; export { Person, Cat } from ${src('person.js')}`, resolveDir: here }, bundle: true, format: 'esm', outfile: out, nodePaths: [path.join(here, 'node_modules')], logLevel: 'error' })

let seed = 5; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const stub = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 0 : stub(), set: () => true, apply: () => stub() })
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => stub() }) }
const { THREE, buildRoom, Person, Cat } = await import(pathToFileURL(out))
fs.rmSync(out)

function fingerprint(scene) {
  const sums = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), own = new THREE.Matrix4(), color = new THREE.Color(), tint = new THREE.Color(), ab = new THREE.Vector3(), ac = new THREE.Vector3()
  const add = (key, area, x, y, z) => { const s = sums[key] ||= [0, 0, 0, 0, 0]; s[0]++; s[1] += area; s[2] += x * area; s[3] += y * area; s[4] += z * area }
  scene.updateMatrixWorld(true)
  scene.traverseVisible(o => {
    if (o.isLight) return add(`light ${o.type} ${o.color.getHexString()}`, 1, o.position.x, o.position.y, o.position.z)
    if (!(o.isMesh || o.isPoints) || !o.material.visible || (o.material.transparent && !o.material.opacity)) return
    const mt = o.material, g = o.geometry, p = g.attributes.position, idx = g.index, hue = g.attributes.color, n = idx ? idx.count : p.count
    const finish = [o.isPoints ? 'points' : mt.type.replace('Mesh', ''), mt.map ? 'textured' : '', mt.transparent ? 'see-through ' + mt.opacity : '', mt.roughness, mt.metalness, mt.emissive?.getHexString(), o.castShadow ? 'casts' : ''].join(' ')
    const at = (v, i) => o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(p, i)
    const many = o.isBatchedMesh ? o.instanceCount : o.isInstancedMesh ? o.count : 1
    for (let k = 0; k < many; k++) {
      let from = 0, to = n
      if (o.isBatchedMesh) { if (!o.getVisibleAt(k)) continue; const r = o.getGeometryRangeAt(o.getGeometryIdAt(k)); from = r.vertexStart; to = from + r.vertexCount }
      if (o.isInstancedMesh || o.isBatchedMesh) { o.getMatrixAt(k, own); m.multiplyMatrices(o.matrixWorld, own) } else m.copy(o.matrixWorld)
      if (o.isInstancedMesh && o.instanceColor) o.getColorAt(k, tint); else tint.setRGB(1, 1, 1)
      if (o.isPoints) { for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(m); if (a.y > -10) add(finish + ' ' + mt.color.getHexString(), 1, a.x, a.y, a.z) } continue }
      for (let i = from; i < to; i += 3) {
        const [u, v, w] = [0, 1, 2].map(j => idx ? idx.getX(i + j) : i + j)
        at(a, u).applyMatrix4(m); at(b, v).applyMatrix4(m); at(c, w).applyMatrix4(m)
        const area = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2
        if (area < 1e-9) continue
        if (mt.vertexColors && hue) color.fromBufferAttribute(hue, u); else color.copy(mt.color)
        add(finish + ' ' + color.multiply(tint).getHexString(), area, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)
      }
    }
  })
  return Object.fromEntries(Object.keys(sums).sort().map(k => { const [n, area, x, y, z] = sums[k]; return [k, [n, ...[area, x / area, y / area, z / area].map(v => Math.round(v * 100) / 100 + 0)]] }))
}

const result = {}
const lead = { isRoom: true, lead: 'p', name: 'A session' }, open = { isRoom: false }
for (const [rows, parked, isNight] of [[1, 4, false], [3, 12, true], [6, 24, false], [[lead, open, lead], 8, false]]) {
  seed = 5
  const scene = new THREE.Scene(), room = buildRoom(rows); scene.add(room.g)
  room.outside.park(parked); room.outside.night(isNight); room.night(isNight)
  const people = ['you', 'lead', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, i) => { const p = new Person(id, { isShortHair: i === 1, agent: i ? 'claude' : undefined }); p.pos.set(i - 4, 0, 3); p.carry([null, 'cup', 'paddle', 'shelf', 'web', 'team', 'prod', 'staging'][i]); scene.add(p.g); return p })
  const cat = new Cat(); cat.g.position.set(0, 0, 9); scene.add(cat.g)
  result[`${Array.isArray(rows) ? 'glass rooms in ' + rows.length : rows} rows, ${parked} parked, ${isNight ? 'night' : 'day'}`] = fingerprint(scene)
}

// An agent wears the clay jumper and its sparkle twinkles only while it thinks; a person with no agent wears neither
const hues = look => { const scene = new THREE.Scene(); scene.add(new Person('p1', look).g); return Object.keys(fingerprint(scene)).map(k => k.split(' ').at(-1)) }
const worn = hue => [hues({}).includes(hue), hues({ agent: 'claude' }).includes(hue)].join()
const thinker = new Person('p1', { agent: 'claude' }), looks = (anim, t) => { thinker.anim = anim; thinker.animate(t, .03); return [thinker.spark.visible, thinker.spark.scale.x] }
if (worn('d97757') !== 'false,true' || worn('fbf0dc') !== 'false,true') { console.log('FAIL  only an agent wears the jumper and its sparkle'); process.exit(1) }
if (looks('type', 1)[0] || !looks('think', 1)[0] || looks('think', 1)[1] === looks('think', 1.3)[1] || looks('think', 0)[1] !== looks('think', 0)[1]) { console.log('FAIL  the sparkle twinkles only while thinking'); process.exit(1) }
// Codex wears black and white, with no sparkle of Claude's
const codex = hue => hues({ agent: 'codex' }).includes(hue) && !hues({ agent: 'claude' }).includes(hue)
if (!codex('131315') || !codex('f7f7f5') || hues({ agent: 'codex' }).includes('fbf0dc') || new Person('p1', { agent: 'codex' }).spark) { console.log('FAIL  a Codex agent wears the black hoodie and white prompt'); process.exit(1) }

if (isWrite) { fs.writeFileSync(golden, JSON.stringify(result)); console.log('baseline saved') }
else {
  const base = JSON.parse(fs.readFileSync(golden, 'utf8')); let bad = 0
  for (const name in base) {
    const was = base[name], is = result[name], keys = new Set([...Object.keys(was), ...Object.keys(is)])
    const off = [...keys].filter(k => !was[k] || !is[k] || was[k][0] !== is[k][0] || was[k].some((v, i) => i && Math.abs(v - is[k][i]) > Math.max(.02, Math.abs(v) * 1e-4)))
    bad += off.length
    console.log(`${name}: ${keys.size} colour groups, ${Object.values(is).reduce((s, v) => s + v[0], 0)} triangles and points (baseline ${Object.values(was).reduce((s, v) => s + v[0], 0)}), ${off.length} groups differ`)
    for (const k of off.slice(0, 4)) console.log('  ', k, 'was', was[k], 'is', is[k])
  }
  process.exit(bad ? 1 : 0)
}
