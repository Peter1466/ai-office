// A foosball table for two: rods that slide and spin, a ball, goals and a score.
import * as THREE from 'three'
import { box, tube, canvasTexture } from './world.js'
import { bake, rig } from './bake.js'

const LONG = 2, WIDE = 1.06, TOP = .86, RED = '#d5463a', BLUE = '#2f7fc4'
// Rods from left to right: how many players each has and which side holds it
const RODS = [[1, 0], [2, 0], [3, 1], [5, 0], [5, 1], [3, 0], [2, 1], [1, 1]]

export function makeFoosball(g, x, z) {
  const f = new THREE.Group(); f.position.set(x, 0, z); g.add(f); const metal = new THREE.MeshStandardMaterial({ color: '#d5dcde', roughness: .25, metalness: .5 })
  for (const a of [-1, 1]) for (const b of [-1, 1]) { box(f, .13, .66, .13, '#5b3823', a * (LONG / 2 - .1), .33, b * (WIDE / 2 - .1), .02); box(f, .17, .05, .17, '#22292d', a * (LONG / 2 - .1), .03, b * (WIDE / 2 - .1), .01) }
  box(f, LONG, .1, WIDE, '#5b3823', 0, .62, 0, .02)
  for (const s of [-1, 1]) { box(f, LONG + .06, .36, .07, '#8a5a34', 0, .78, s * WIDE / 2, .02); box(f, .07, .36, WIDE + .06, '#8a5a34', s * LONG / 2, .78, 0, .02); box(f, LONG + .08, .03, .09, '#c98d55', 0, .965, s * WIDE / 2, .01); box(f, .09, .03, WIDE + .08, '#c98d55', s * LONG / 2, .965, 0, .01); box(f, .02, .13, .34, '#12181b', s * (LONG / 2 - .036), .76, 0) }
  const p = canvasTexture(512, 256), c = p.ctx; for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#3f9a56' : '#48a861'; c.fillRect(i * 64, 0, 64, 256) }
  c.strokeStyle = '#f4fff4'; c.lineWidth = 5; c.strokeRect(8, 8, 496, 240); c.beginPath(); c.moveTo(256, 8); c.lineTo(256, 248); c.stroke(); c.beginPath(); c.arc(256, 128, 42, 0, 7); c.stroke(); c.strokeRect(8, 70, 66, 116); c.strokeRect(438, 70, 66, 116)
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(LONG - .07, WIDE - .07), new THREE.MeshStandardMaterial({ map: p.t, roughness: .8 })); pitch.rotation.x = -Math.PI / 2; pitch.position.y = .69; pitch.receiveShadow = true; f.add(pitch)
  const rods = RODS.map(([n, side], i) => {
    const r = new THREE.Group(); r.userData.isLive = true; const rx = (i - 3.5) * .232; r.position.set(rx, TOP + .02, 0); f.add(r)
    const bar = tube(r, .013, .013, WIDE + .62, metal, 0, 0, 0, 8); bar.rotation.x = Math.PI / 2
    const grip = tube(r, .034, .034, .16, '#1d2225', 0, 0, (side ? -1 : 1) * (WIDE / 2 + .3), 10); grip.rotation.x = Math.PI / 2
    const gap = n === 1 ? 0 : n === 2 ? .34 : n === 3 ? .26 : .175
    for (let k = 0; k < n; k++) { const m = new THREE.Group(); m.position.z = (k - (n - 1) / 2) * gap; r.add(m); box(m, .05, .15, .065, side ? BLUE : RED, 0, -.02, 0, .015); box(m, .055, .055, .055, '#f3cfae', 0, .08, 0, .02); box(m, .07, .04, .055, '#22292d', 0, -.115, 0, .01) }
    return { r, side, x: rx, spin: 0 }
  })
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff2c0', emissiveIntensity: .3 })); ball.position.set(0, .725, 0); f.add(ball)
  // Score plate on the end facing the room
  const s = canvasTexture(256, 96), plate = new THREE.Mesh(new THREE.PlaneGeometry(.8, .3), new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false })); plate.rotation.y = -Math.PI / 2; plate.position.set(-LONG / 2 - .075, 1.18, 0); f.add(plate); box(f, .03, .34, .84, '#22292d', -LONG / 2 - .05, 1.18, 0, .01); for (const q of [-.3, .3]) box(f, .03, .2, .03, '#22292d', -LONG / 2 - .05, .98, q)
  const game = { score: [0, 0], key: '', drawn: '', from: new THREE.Vector2(), to: new THREE.Vector2(), at: 0, time: .5, isGoal: false }
  const draw = () => { const key = game.score.join(); if (key === game.drawn) return; game.drawn = key; const k = s.ctx; k.fillStyle = '#10202a'; k.fillRect(0, 0, 256, 96); k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = '800 74px "Avenir Next",system-ui'; k.fillStyle = '#ff8f7c'; k.fillText(game.score[0], 66, 52); k.fillStyle = '#7fc3f2'; k.fillText(game.score[1], 190, 52); k.fillStyle = '#fff'; k.fillText(':', 128, 46); s.t.needsUpdate = true }
  draw(); ball.userData.isLive = true; for (const r of rods) bake(r.r); rig(f, rods.map(r => r.r), new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6)); bake(f); f.userData.isLive = true
  // Players: 0 has red and shoots right, 1 has blue and shoots left
  return (t, dt, players) => {
    if (players.length < 2) return
    const key = players.map(q => q.id).join(); if (key !== game.key) { Object.assign(game, { key, score: [0, 0], at: t + .6, isGoal: false }); game.from.set(0, 0); game.to.set(.1, 0) }
    let u = (t - game.at) / game.time
    if (u >= 1) {
      if (game.isGoal) {
        if (u < 1 + .9 / game.time) { ball.visible = false; return }
        const w = game.to.x > 0 ? 0 : 1; game.score[w]++; players[w].body.cheerUntil = t + 1; if (game.score[w] >= 10) game.score = [0, 0]
        game.isGoal = false; game.from.set(0, 0); game.to.set((Math.random() - .5) * .3, (Math.random() - .5) * .5)
      } else {
        // The rod nearest to the ball kicks it towards the goal its side attacks
        const rod = rods.reduce((a, b) => Math.abs(b.x - game.to.x) < Math.abs(a.x - game.to.x) ? b : a), way = rod.side ? -1 : 1; rod.spin = 1
        game.from.copy(game.to); const next = game.from.x + way * (.25 + Math.random() * .8); game.isGoal = Math.abs(next) > LONG / 2 - .1 && Math.random() < .35
        game.to.set(game.isGoal ? way * (LONG / 2 - .05) : Math.max(-.86, Math.min(.86, next)), game.isGoal ? (Math.random() - .5) * .26 : (Math.random() - .5) * .84)
      }
      game.at = t; game.time = .22 + game.from.distanceTo(game.to) * .42; u = 0; draw()
    }
    const v = Math.max(0, u); ball.visible = true; ball.position.x = game.from.x + (game.to.x - game.from.x) * v; ball.position.z = game.from.y + (game.to.y - game.from.y) * v
    for (const r of rods) { const near = Math.abs(r.x - ball.position.x) < .5 ? .3 : .1; r.r.position.z += (Math.max(-.11, Math.min(.11, ball.position.z * near)) - r.r.position.z) * Math.min(1, dt * 12); r.spin = Math.max(0, r.spin - dt * 3); r.r.rotation.z = (r.side ? -1 : 1) * (r.spin > 0 ? Math.sin(r.spin * Math.PI * 2) * 1.1 : Math.sin(t * 2 + r.x * 9) * .12) }
    for (const [i, q] of players.entries()) q.body.swing = Math.max(...rods.filter(r => r.side === i).map(r => r.spin))
  }
}
