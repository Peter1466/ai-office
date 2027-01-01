// Asserts that no walking route or keyboard step goes through glass: the lounge divider or the leads' rooms.
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { build } from 'esbuild'
import { pickPart } from './walls-part.mjs'
// Every office size with open rows only, then with a glass room in every row and in every other row
const open = { isRoom: false }, lead = { isRoom: true, lead: 'p', name: 'A session' }
const plans = Array.from({ length: 8 }, (_, i) => i + 1).flatMap(rows => [['open', rows], ['all rooms', Array(rows).fill(lead)], ...rows > 1 ? [['rooms between', Array.from({ length: rows }, (_, k) => k % 2 ? open : lead)]] : []])
// CI runs the plans in parts on separate runners, as WALLS_PART=1/2
const picked = pickPart(plans, process.env.WALLS_PART)

const at = p => fileURLToPath(new URL('../' + p, import.meta.url))
const out = isMainThread ? at(`node_modules/.cache-walls-${process.pid}.mjs`) : workerData.out
if (isMainThread) await build({ entryPoints: [at('game/world.js')], bundle: true, format: 'esm', outfile: out, logLevel: 'error' })

// Just enough of a canvas for the room to build without a browser
const stub = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 0 : stub(), set: () => true, apply: () => stub() })
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => stub() }) }
const { buildRoom, W } = await import(pathToFileURL(out))

const WALL = -W / 2, BODY = .2, POST = .09
function checkPlan([kind, plan]) {
  const room = buildRoom(plan), rows = typeof plan === 'number' ? plan : plan.length, [a, b] = room.lounge.gap, lo = a + POST + BODY, hi = b - POST - BODY
  // Each room wall as a line, the near one in two pieces either side of the door
  const panes = room.rooms.flatMap(({ x0, x1, z0, z1, door: [l, r] }) => [[x0, z0, x1, z0], [x0, z0, x0, z1], [x1, z0, x1, z1], [x0, z1, l + BODY, z1], [r - BODY, z1, x1, z1]])
  const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax)
  const isThroughPane = (p, q) => panes.some(([ax, az, bx, bz]) => side(ax, az, bx, bz, p.x, p.z) * side(ax, az, bx, bz, q.x, q.z) < 0 && side(p.x, p.z, q.x, q.z, ax, az) * side(p.x, p.z, q.x, q.z, bx, bz) < 0)
  const crosses = (p, q) => {
    if (isThroughPane(p, q)) return true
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
      if (Math.abs(mid.x - WALL) > 1.5 && !room.rooms.some(r => mid.x > r.x0 - 1 && mid.x < r.x1 + 1 && mid.z > r.z0 - 1 && mid.z < r.z1 + 1)) continue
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
  // And straight at every pane from both sides
  let shutRooms = 0
  for (const [ax, az, bx, bz] of panes) for (let u = .1; u < 1; u += .05) for (const way of [-1, 1]) {
    const isAcross = az === bz, p = room.door.clone().set(ax + (bx - ax) * u + (isAcross ? 0 : way * .8), 0, az + (bz - az) * u + (isAcross ? way * .8 : 0)), from = p.clone()
    if (!room.isFree(p)) continue
    for (let i = 0; i < 24; i++) { const was = p.clone(); if (isAcross) p.z -= way * .07; else p.x -= way * .07; if (!room.isFree(p)) { p.copy(was); break } }
    if (isThroughPane(from, p)) leaks++
  }
  // Each doorway is open, and a lead's chair is inside its room
  for (const [i, { z1, door: [l, r] }] of room.rooms.entries()) shutRooms += [-.5, 0, .5].filter(dz => !room.isFree(room.door.clone().set((l + r) / 2, 0, z1 + dz))).length + (room.roomAt(room.desks.filter((_, n) => n % 4 === 0 && plan[n / 4].isRoom)[i].seat) !== i)
  const line = `rows ${rows} ${kind}: ${routes} routes, ${through} through the wall, ${short} stop short; ${leaks} keyboard leaks; ${bad}/${turns} mid-walk turns through; ${shut} doorway points blocked; ${shutRooms} room doors shut`
  return { line, failed: through + short + leaks + bad + shut + shutRooms }
}
// Each plan stands alone, so they are checked side by side, the biggest first, and reported in order
if (isMainThread) {
  const results = []; let next = picked.length
  const work = async () => {
    while (next > 0) {
      const i = --next
      results[i] = await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { out, i } }).once('message', ok).once('error', no).once('exit', code => no(new Error(`plan ${i} stopped with code ${code}`))))
    }
  }
  try { await Promise.all(Array.from({ length: os.availableParallelism() }, work)) } finally { fs.rmSync(out) }
  for (const r of results) console.log(r.line)
  console.log(`${results.length} of ${plans.length} plans, part ${process.env.WALLS_PART ?? '1/1'}`)
  if (results.length !== picked.length || results.some(r => r.failed)) process.exit(1)
} else parentPort.postMessage(checkPlan(picked[workerData.i]))
