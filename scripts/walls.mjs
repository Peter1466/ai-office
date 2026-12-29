// Asserts that no walking route or keyboard step goes through the glass divider between the office and the lounge.
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
const at = p => fileURLToPath(new URL('../' + p, import.meta.url))
const out = at('node_modules/.cache-walls.mjs')
await build({ entryPoints: [at('game/world.js')], bundle: true, format: 'esm', outfile: out, logLevel: 'error' })

// Just enough of a canvas for the room to build without a browser
const stub = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 0 : stub(), set: () => true, apply: () => stub() })
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => stub() }) }
const { buildRoom, W } = await import(pathToFileURL(out))
fs.rmSync(out)

const WALL = -W / 2, BODY = .2, POST = .09
let failed = 0
for (let rows = 1; rows <= 8; rows++) {
  const room = buildRoom(rows), [a, b] = room.lounge.gap, lo = a + POST + BODY, hi = b - POST - BODY
  const crosses = (p, q) => {
    if ((p.x - WALL) * (q.x - WALL) >= 0) return false
    const z = p.z + (q.z - p.z) * (WALL - p.x) / (q.x - p.x)
    return z < lo || z > hi
  }
  const places = [{ at: room.door }, { at: room.home }, { at: room.barista }, ...room.desks.map(d => ({ at: d.serve })), ...Object.values(room.spots).flat(), ...room.desks.map(d => ({ at: d.side }))]
  let routes = 0, through = 0, short = 0
  for (const from of places) for (const to of places) {
    if (from === to) continue
    const pts = [from.at, ...room.path(from.at.clone(), to.at)]; routes++
    if (pts.some((p, i) => i && crosses(pts[i - 1], p))) through++
    if (pts.at(-1).distanceTo(to.at) > .8) short++
  }
  // A new errand in mid walk starts from wherever the body is, the doorway included
  let turns = 0, bad = 0
  for (const from of places) for (const to of places) {
    if (from === to) continue
    const pts = [from.at, ...room.path(from.at.clone(), to.at)]
    for (let i = 1; i < pts.length; i++) {
      const mid = pts[i - 1].clone().lerp(pts[i], .5)
      if (Math.abs(mid.x - WALL) > 1.5) continue
      for (const next of [room.door, room.desks[0].side, room.spots.arcade[0].at]) {
        const again = [mid, ...room.path(mid.clone(), next)]; turns++
        if (again.some((p, k) => k && crosses(again[k - 1], p))) bad++
      }
    }
  }
  const shut = [-.8, .8].filter(x => !room.isFree(room.door.clone().set(WALL + x, 0, (a + b) / 2))).length
  // Keyboard walking: step straight at the divider from both sides, away from the doorway
  let leaks = 0
  for (let z = .5; z < room.D - .5; z += .05) {
    if (z > a - BODY && z < b + BODY) continue
    for (const side of [-1, 1]) {
      const p = room.door.clone().set(WALL + side * .8, 0, z)
      if (!room.isFree(p)) continue
      while (Math.abs(p.x - WALL) < .9) { const x = p.x; p.x -= side * .07; if (!room.isFree(p)) { p.x = x; break } }
      if ((p.x - WALL) * side < 0) leaks++
    }
  }
  console.log(`rows ${rows}: ${routes} routes, ${through} through the wall, ${short} stop short; ${leaks} keyboard leaks; ${bad}/${turns} mid-walk turns through; ${shut} doorway points blocked`)
  failed += through + short + leaks + bad + shut
}
if (failed) process.exit(1)
