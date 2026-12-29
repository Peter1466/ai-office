// The game room: ping-pong for two, arcade machines for one, and beanbags for everyone else.
import * as THREE from 'three'
import { box, tube, mat, canvasTexture, W } from './world.js'
import { makeFoosball } from './foosball.js'
import { bake } from './bake.js'
import { makeDrinksBar } from './props.js'

export const LOUNGE = 8.5
const FONT = '"Avenir Next",system-ui,sans-serif'

export function makeLounge(room, D, block) {
  const g = new THREE.Group(); room.add(g); const right = -W / 2, left = right - LOUNGE, mid = right - LOUNGE / 2, V = (x, z, face) => ({ at: new THREE.Vector3(x, 0, z), face })
  // Shell, carpet and a low glass divider with a way through
  const f = canvasTexture(256, 256), c = f.ctx; c.fillStyle = '#46607f'; c.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { c.fillStyle = '#4d698a'; c.fillRect(i * 64, j * 64, 64, 64) }
  f.t.wrapS = f.t.wrapT = THREE.RepeatWrapping; f.t.repeat.set(LOUNGE / 4, D / 4)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(LOUNGE, D), new THREE.MeshStandardMaterial({ map: f.t, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.set(mid, 0, D / 2); floor.receiveShadow = true; g.add(floor)
  box(g, LOUNGE + .3, .4, D + .3, '#6b4a30', mid - .15, -.22, D / 2 - .15); box(g, LOUNGE + .3, 3.4, .3, '#dfe5e8', mid - .15, 1.7, -.15); box(g, LOUNGE, .22, .06, '#8a5f3c', mid, .11, .03)
  box(g, LOUNGE, .5, .03, '#e0a526', mid, 1.2, .02); box(g, LOUNGE, .14, .03, '#c8452e', mid, .82, .02)
  const gap = [D - 6.2, D - 3.9], pane = new THREE.MeshStandardMaterial({ color: '#bfe3ee', transparent: true, opacity: .28, roughness: .1, depthWrite: false })
  for (const [a, b] of [[.05, gap[0]], [gap[1], D]]) { box(g, .14, .5, b - a, '#e8dcc4', right, .25, (a + b) / 2, .02); const glass = box(g, .05, .75, b - a, pane, right, .87, (a + b) / 2); glass.castShadow = false; box(g, .12, .06, b - a, '#8a5f3c', right, 1.27, (a + b) / 2, .02); block(right, (a + b) / 2, .5, b - a) } // thicker than the glass, so the walk grid cannot slip between its cells
  for (const z of gap) box(g, .18, 1.36, .18, '#8a5f3c', right, .68, z, .02)

  // Ping-pong table
  const tx = mid - .1, tz = 5.4, TOP = .78
  box(g, 6.9, .02, 3.6, '#c25b3f', tx, .012, tz)
  box(g, 3, .06, 1.7, '#1f6f8a', tx, TOP - .03, tz, .015); for (const s of [-1, 1]) { box(g, 3, .008, .04, '#f7f7f2', tx, TOP + .003, tz + s * .82); box(g, .04, .008, 1.68, '#f7f7f2', tx + s * 1.47, TOP + .003, tz); for (const q of [-.65, .65]) box(g, .07, .74, .07, '#2c3438', tx + s * 1.15, .37, tz + q, .01) }
  box(g, 3, .009, .025, '#f7f7f2', tx, TOP + .003, tz)
  const net = box(g, .02, .17, 1.84, new THREE.MeshStandardMaterial({ color: '#f7f7f2', transparent: true, opacity: .6 }), tx, TOP + .085, tz); net.castShadow = false; box(g, .035, .02, 1.86, '#ffffff', tx, TOP + .18, tz)
  block(tx, tz, 3, 1.7)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.055, 14, 10), new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffb347', emissiveIntensity: .35 })); ball.castShadow = true; g.add(ball)

  // Foosball, between ping-pong and the beanbags: red plays from the front, blue from the back
  const fx = left + 2.9, fz = 8.7, playFoosball = makeFoosball(g, fx, fz); block(fx, fz, 2.1, 1.5)

  // Arcade machines against the back wall
  const arcades = [['#c8452e', 'ROCKET'], ['#6a55a5', 'BLOCKS']].map(([color, name], i) => {
    const a = new THREE.Group(), x = left + 1.3 + i * 1.5; a.position.set(x, 0, .62); g.add(a)
    box(a, .96, .95, .8, color, 0, .48, 0, .03); box(a, .96, 1.2, .42, color, 0, 1.5, -.2, .03); for (const s of [-.47, .47]) { box(a, .06, 1.15, .72, '#1c2226', s, 1.52, -.05, .02); box(a, .07, 2.1, .05, mat('#ffd15c', { emissive: '#ffb52e', emissiveIntensity: .8 }), s, 1.05, .39) }
    const deck = box(a, .92, .07, .44, '#1c2226', 0, 1, .25, .02); deck.rotation.x = .16
    tube(a, .018, .018, .14, '#d5dcde', -.24, 1.1, .26, 8); const knob = tube(a, .045, .045, .05, '#e8604c', -.24, 1.18, .26, 12); for (const [k, col] of ['#5fe08a', '#ffd15c', '#5fb8ff'].entries()) tube(a, .035, .035, .03, mat(col, { emissive: col, emissiveIntensity: .7 }), .06 + k * .11, 1.055, .27, 12)
    const s = canvasTexture(192, 160), scr = new THREE.Mesh(new THREE.PlaneGeometry(.82, .68), new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false })); scr.position.set(0, 1.5, .03); scr.rotation.x = -.12; a.add(scr)
    const q = canvasTexture(256, 72); q.ctx.fillStyle = '#ffd15c'; q.ctx.fillRect(0, 0, 256, 72); q.ctx.fillStyle = '#3a1d16'; q.ctx.font = `900 48px ${FONT}`; q.ctx.textAlign = 'center'; q.ctx.textBaseline = 'middle'; q.ctx.fillText(name, 128, 38)
    box(a, .96, .3, .6, '#1c2226', 0, 2.18, -.06, .03); const top = new THREE.Mesh(new THREE.PlaneGeometry(.88, .25), new THREE.MeshBasicMaterial({ map: q.t, toneMapped: false })); top.position.set(0, 2.18, .25); a.add(top)
    block(x, .55, 1, .9); knob.userData.isLive = true
    return { s, knob, spot: V(x, 1.5, Math.PI), kind: i, drawn: -1 }
  })

  // Scoreboard, beanbags, a low table and a plant
  box(g, 2.9, 1.5, .1, '#1c2226', mid + 1.7, 2.35, .06, .03); const sb = canvasTexture(640, 320), sm = new THREE.Mesh(new THREE.PlaneGeometry(2.74, 1.36), new THREE.MeshBasicMaterial({ map: sb.t, toneMapped: false })); sm.position.set(mid + 1.7, 2.35, .12); g.add(sm)
  const bz = D - 1.7; box(g, 4.2, .02, 2.7, '#e2c48f', left + 2.7, .012, bz)
  const bags = [['#e0705a', left + 1.4, bz + .3, Math.PI * .85], ['#3f8f8c', left + 3.9, bz + .3, -Math.PI * .85]].map(([color, x, z, face]) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(.62, 18, 12), mat(color)); b.scale.set(1, .62, 1); b.position.set(x, .3, z); b.castShadow = b.receiveShadow = true; g.add(b)
    const back = new THREE.Mesh(new THREE.SphereGeometry(.46, 16, 12), mat(color)); back.scale.set(1, .95, .7); back.position.set(x - Math.sin(face) * .34, .66, z - Math.cos(face) * .34); back.rotation.y = face; back.castShadow = true; g.add(back)
    block(x, z, 1.1, 1.1); return { at: new THREE.Vector3(x, 0, z - 1.25), seat: new THREE.Vector3(x + Math.sin(face) * .12, 0, z + Math.cos(face) * .12), face }
  })
  tube(g, .42, .42, .06, '#c98d55', left + 2.65, .42, bz + .35, 28); tube(g, .05, .2, .4, '#2c3438', left + 2.65, .2, bz + .35, 14); block(left + 2.65, bz + .35, .8, .8)
  box(g, .3, .03, .22, '#2f7fb5', left + 2.6, .47, bz + .3, .01); tube(g, .05, .04, .1, '#ffffff', left + 2.85, .5, bz + .5, 14)

  // Drinks bar on the back wall, under the scoreboard
  const bar = makeDrinksBar(g, mid + 1.7, block)

  function drawArcade(a, t, isOn) {
    if (t - a.drawn < (isOn ? .07 : .6)) return
    a.drawn = t; const { ctx: k, w, h } = a.s; k.fillStyle = '#080c1c'; k.fillRect(0, 0, w, h); k.textAlign = 'center'
    for (let i = 0; i < 18; i++) { k.fillStyle = '#5b6a9a'; k.fillRect(i * 53 % w, (i * 37 + t * (isOn ? 60 : 10) * (1 + i % 3)) % h, 2, 2) }
    if (!isOn) { k.fillStyle = Math.floor(t * 1.5) % 2 ? '#ffd15c' : '#8a7434'; k.font = `800 24px ${FONT}`; k.fillText('PRESS START', w / 2, h / 2 + 8) }
    else if (a.kind === 0) {
      const px = w / 2 + Math.sin(t * 1.7) * 62; for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) if ((Math.floor(t / 2) + i * 5 + r * 3) % 7) { k.fillStyle = ['#ff7a5c', '#5fe08a', '#5fb8ff'][r]; k.fillRect(24 + i * 25 + Math.sin(t * 2) * 10, 26 + r * 19, 14, 10) }
      k.fillStyle = '#fff'; k.beginPath(); k.moveTo(px, h - 26); k.lineTo(px - 10, h - 10); k.lineTo(px + 10, h - 10); k.fill(); k.fillStyle = '#ffd15c'; const by = h - 28 - (t * 190) % 105; k.fillRect(px - 1.5, by, 3, 10)
    } else {
      for (let i = 0; i < 10; i++) for (let r = 0; r < 3 + (i * 7 + Math.floor(t / 4)) % 4; r++) { k.fillStyle = ['#ff7a5c', '#ffd15c', '#5fe08a', '#5fb8ff', '#c79bff'][(i * 3 + r) % 5]; k.fillRect(17 + i * 16, h - 14 - r * 14, 14, 12) }
      const y = (t * 55) % 80, n = Math.floor(t * 55 / 80), x = 17 + n * 5 % 8 * 16; k.fillStyle = '#fff'; for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [1, 1]]) k.fillRect(x + dx * 16, y + dy * 14, 14, 12)
    }
    if (isOn) { k.fillStyle = '#fff'; k.font = `700 13px ${FONT}`; k.textAlign = 'left'; k.fillText(`SCORE ${Math.floor(t * 37) % 9000}`, 6, 14); a.knob.position.x = -.24 + Math.sin(t * 7) * .03 }
    a.s.t.needsUpdate = true
  }
  let boardKey = ''
  function drawScore(names, score) {
    const key = names + '|' + score; if (key === boardKey) return
    boardKey = key; const { ctx: k, w, h } = sb; k.fillStyle = '#10202a'; k.fillRect(0, 0, w, h); k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#ffd15c'; k.font = `800 46px ${FONT}`; k.fillText('PING-PONG', w / 2, 46)
    if (names.length < 2) { k.fillStyle = '#b9d2d2'; k.font = `600 40px ${FONT}`; k.fillText(names.length ? 'Waiting for player 2' : 'Table is free', w / 2, 180) }
    else { k.strokeStyle = '#2f4a56'; k.lineWidth = 4; k.beginPath(); k.moveTo(w / 2, 90); k.lineTo(w / 2, 300); k.stroke(); names.forEach((name, i) => { const x = w * (i ? .75 : .25); k.fillStyle = '#e6f0f2'; k.font = `600 32px ${FONT}`; k.fillText(name, x, 112, w / 2 - 24); k.fillStyle = i ? '#7fd3e6' : '#ff9d7c'; k.font = `800 150px ${FONT}`; k.fillText(score[i], x, 222) }) }
    sb.t.needsUpdate = true
  }

  // One rally at a time: each shot flies to the other side, bounces once, and sooner or later somebody misses
  const game = { score: [0, 0], side: 0, at: 0, from: 0, to: .3, left: 6, wait: 0, key: '' }, SHOT = .78, REACH = 1.72
  const aim = () => (Math.random() - .5) * 1.15
  function pong(t, dt, players) {
    const isOn = players.length === 2; ball.visible = isOn; drawScore(players.map(p => p.name), game.score); if (!isOn) return
    const key = players.map(p => p.id).join(); if (key !== game.key) Object.assign(game, { key, score: [0, 0], side: 0, at: t + .8, left: 5, from: 0, to: aim() })
    let u = (t - game.at) / SHOT
    if (u >= 1 && game.left <= 0) {
      const winner = game.side; if (u < 1.9) { ball.position.set(tx + (winner ? -1 : 1) * (REACH + (u - 1) * 1.6), Math.max(.06, TOP + .25 - (u - 1) * 1.4), tz + game.to); return }
      game.score[winner]++; players[winner].body.cheerUntil = t + 1.1; if (game.score[winner] >= 11) game.score = [0, 0]
      Object.assign(game, { side: winner, at: t + 1.2, left: 3 + Math.floor(Math.random() * 8), from: 0, to: aim() }); u = -1
    } else if (u >= 1) { Object.assign(game, { side: 1 - game.side, at: t, from: game.to, to: aim(), left: game.left - 1 }); u = 0 }
    const way = game.side ? -1 : 1, v = Math.max(0, Math.min(1, u)), y = v < .62 ? .26 + Math.sin(v / .62 * Math.PI) * .3 - .26 * v / .62 : Math.sin((v - .62) / .38 * Math.PI * .6) * .27
    ball.position.set(tx + way * (-REACH + v * REACH * 2), TOP + .06 + y, tz + game.from + (game.to - game.from) * v)
    players.forEach((p, i) => {
      const isHitter = i === game.side, z = tz + (isHitter ? u < .35 ? game.from : 0 : game.to) * .8
      p.body.pos.z += (z - p.body.pos.z) * (1 - .88 ** (dt * 60)); p.body.swing = isHitter ? Math.max(0, 1 - Math.max(0, u) * 3.2) : u > .8 ? (u - .8) * 2 : 0
    })
  }
  ball.userData.isLive = true; bake(g)
  return {
    g, left, floor, gap, spots: { pong: [V(tx - 2.2, tz, Math.PI / 2), V(tx + 2.2, tz, -Math.PI / 2)], foosball: [V(fx, fz + 1.08, Math.PI), V(fx, fz - 1.08, 0)], arcade: arcades.map(a => a.spot), bags, bar },
    frame(t, dt, resting) { pong(t, dt, resting.pong); playFoosball(t, dt, resting.foosball); arcades.forEach(a => drawArcade(a, t, resting.arcade.includes(a.spot))) },
  }
}
