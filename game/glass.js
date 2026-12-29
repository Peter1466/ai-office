// The leads' glass rooms: a door on the near side, the session's name low on it, and one mesh of glass for them all.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { box, canvasTexture } from './world.js'

export const ROOM = { x0: -8.7, x1: -4.9, half: 1.7, door: [-8.7, -7.3], desk: -7.2 }
// Slate frame, and a pale line along the top of the glass that still shows from across the office
const FRAME = '#3a4b54', EDGE = '#d5f3fc', CARPET = '#6a548c', TALL = 1.75, FOOT = .12
// A plate further from the eye than this cannot be read, so the name tag does its job
const READABLE = 20
// Blocks are thicker than the glass, so the walk grid cannot slip between its cells
const THICK = .36
// A room whose lead has gone home: the floor in shadow
const shadeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMat = new THREE.MeshBasicMaterial({ color: '#0b1722', transparent: true, opacity: .42, depthWrite: false })
const glassMat = new THREE.MeshStandardMaterial({ color: '#9fdcf5', transparent: true, opacity: .24, roughness: .1, depthWrite: false })
// The soft streaks of light that make a pane read as glass
const glintMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: .25, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide })

export function makeGlassRooms(g, zs, block) {
  const panes = [], glints = [], rooms = [], { x0, x1, half, door } = ROOM
  const wall = (ax, az, bx, bz) => {
    const x = (ax + bx) / 2, z = (az + bz) / 2, isAcross = az === bz, len = isAcross ? bx - ax : bz - az
    const size = (long, thin) => isAcross ? [long, thin] : [thin, long]
    const [w, d] = size(len, .1), pane = new THREE.BoxGeometry(...size(len, .03).toSpliced(1, 0, TALL - FOOT))
    block(x, z, ...size(len, THICK))
    if (!len) return
    panes.push(pane.translate(x, (TALL + FOOT) / 2, z))
    // Two slanted streaks near the start of the pane, high up and clear of the lead
    for (const [along, width, height] of [[.34, .09, .62], [.52, .035, .42]]) {
      const glint = new THREE.PlaneGeometry(width, height).rotateZ(-.62)
      if (!isAcross) glint.rotateY(Math.PI / 2)
      glints.push(glint.translate(isAcross ? ax + along : x, TALL - .48, isAcross ? z : az + along))
    }
    const [ew, ed] = size(len, .075)
    box(g, w, FOOT, d, FRAME, x, FOOT / 2, z); box(g, ew, .055, ed, EDGE, x, TALL, z)
  }
  for (const zc of zs) {
    const near = zc + half, far = zc - half
    box(g, x1 - x0, .02, half * 2, CARPET, (x0 + x1) / 2, .024, zc)
    wall(x0, far, x1, far); wall(x0, far, x0, near); wall(x1, far, x1, near)
    // No pane left of the door, but the block at that corner still keeps walkers off it
    wall(x0, near, door[0], near); wall(door[1], near, x1, near)
    for (const [x, z] of [[x0, far], [x1, far], [x0, near], [x1, near]]) box(g, .11, TALL + .06, .11, FRAME, x, (TALL + .06) / 2, z, .02)
    for (const x of door) box(g, .11, 2.12, .11, FRAME, x, 1.06, near, .02)
    box(g, door[1] - door[0], .08, .1, FRAME, (door[0] + door[1]) / 2, 2.12, near)
    const s = canvasTexture(512, 104), plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2 * 104 / 512), new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false }))
    // Low on the glass, where it hides neither the lead nor the screen
    plaque.position.set((door[1] + x1) / 2, .36, near + .065); plaque.userData.isLive = true; g.add(plaque)
    const shade = new THREE.Mesh(shadeGeo, shadeMat); shade.scale.set(x1 - x0 - .1, 1, half * 2 - .1); shade.position.set((x0 + x1) / 2, .045, zc); shade.userData.isLive = true; shade.visible = false; g.add(shade)
    rooms.push({ x0, x1, z0: far, z1: near, door, s, plaque, shade, text: null })
  }
  if (panes.length) {
    for (const [parts, material] of [[panes, glassMat], [glints, glintMat]]) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material); mesh.userData.isLive = true; g.add(mesh)
      for (const p of parts) p.dispose()
    }
  }
  return rooms
}

export function showPlates(rooms, eye) { for (const r of rooms) r.plaque.visible = eye.distanceTo(r.plaque.position) < READABLE }

// The session's name, cut short to fit; dimmed, with the floor, while its lead is away
export function setRoom(room, name, isAway) {
  const key = name + isAway; if (room.text === key) return
  room.text = key; room.shade.visible = isAway
  const { ctx: c, w, h } = room.s, full = (name || 'Lead') + (isAway ? ' · away' : '')
  c.fillStyle = isAway ? '#3b4346' : '#23423f'; c.fillRect(0, 0, w, h); c.fillStyle = isAway ? '#aab4b6' : '#fff3d6'; c.font = '700 54px "Avenir Next",system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'
  let text = full; while (text.length > 1 && c.measureText(text + '…').width > w - 32) text = text.slice(0, -1)
  c.fillText(text === full ? text : text.trimEnd() + '…', w / 2, h / 2 + 3); room.s.t.needsUpdate = true
}
