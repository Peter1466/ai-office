// The water cooler, the coffee bar and the drinks bar.
import * as THREE from 'three'
import { box, tube, mat, canvasTexture } from './world.js'

const CHROME = new THREE.MeshStandardMaterial({ color: '#d5dcde', roughness: .25, metalness: .55 }), DARK = '#22292d', glowing = (color, power = 1.2) => mat(color, { emissive: color, emissiveIntensity: power })

// Both face -x, towards the default camera
export function makeCooler(g, x, z) {
  const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c)
  box(c, .62, 1.12, .62, '#f3f6f6', 0, .58, 0, .07); box(c, .66, .08, .66, '#2f6f8f', 0, .05, 0, .02)
  box(c, .05, .36, .46, '#34444c', -.3, .84, 0, .02); box(c, .16, .04, .4, '#22292d', -.34, .68, 0, .01); box(c, .12, .015, .34, CHROME, -.35, .705, 0)
  for (const [dz, col] of [[-.11, '#2f86d0'], [.11, '#d5463a']]) { box(c, .12, .06, .07, '#f3f6f6', -.36, .93, dz, .015); box(c, .05, .05, .06, glowing(col, .5), -.4, .975, dz, .01); tube(c, .018, .018, .06, DARK, -.39, .88, dz, 8) }
  box(c, .03, .34, .42, '#e2e8e9', -.31, .34, 0, .03); box(c, .02, .03, .14, '#9aa8ad', -.33, .44, 0, .005)
  tube(c, .15, .2, .1, '#f3f6f6', 0, 1.18, 0, 24)
  const water = new THREE.MeshStandardMaterial({ color: '#58b4e6', transparent: true, opacity: .72, roughness: .15 }), shell = new THREE.MeshStandardMaterial({ color: '#d6effa', transparent: true, opacity: .38, roughness: .05, depthWrite: false })
  tube(c, .225, .225, .42, water, 0, 1.5, 0, 28); tube(c, .25, .25, .62, shell, 0, 1.58, 0, 28); tube(c, .1, .25, .14, shell, 0, 1.96, 0, 28); tube(c, .25, .1, .1, shell, 0, 1.22, 0, 28)
  for (const y of [1.42, 1.62, 1.8]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.252, .012, 6, 28), mat('#a9d9ee')); r.rotation.x = Math.PI / 2; r.position.y = y; c.add(r) }
  // Paper cups on the side
  tube(c, .055, .055, .42, '#c6ced1', -.12, .98, .37, 14); for (let i = 0; i < 3; i++) tube(c, .055, .04, .1, '#ffffff', -.12, .74 - i * .035, .37, 14)
  const bubbles = Array.from({ length: 5 }, (_, i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(.018 + i % 2 * .01, 8, 6), mat('#f2fbff')); b.position.set(Math.cos(i * 2.4) * .12, 1.4, Math.sin(i * 2.4) * .12); b.userData.isLive = true; c.add(b); return b })
  return t => bubbles.forEach((b, i) => { const u = (t * .35 + i * .23) % 1; b.position.y = 1.32 + u * .37; b.visible = Math.floor(t / 5) % 2 === 0 })
}

export function makeCoffeeBar(g, x, z) {
  const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c)
  box(c, .84, .9, 2.7, '#315a58', 0, .47, 0, .03); box(c, .96, .08, 2.84, '#f1e7d3', -.02, .96, 0, .025); box(c, .78, .08, 2.6, DARK, .02, .04, 0)
  for (const dz of [-.88, 0, .88]) { box(c, .03, .68, .8, '#3b6b68', -.425, .47, dz, .02); box(c, .04, .03, .26, '#e0b25a', -.45, .74, dz, .01) }
  // Espresso machine
  const m = new THREE.Group(); m.position.set(.06, 1, -.55); c.add(m)
  box(m, .56, .1, 1.02, DARK, 0, .06, 0, .03); box(m, .3, .5, 1, '#b5382a', .12, .36, 0, .05); box(m, .56, .2, 1.02, '#c8452e', 0, .66, 0, .05); box(m, .5, .03, .94, CHROME, 0, .775, 0, .01)
  box(m, .02, .11, .5, '#fff3d6', -.285, .67, 0, .01); for (const [i, col] of ['#5fe08a', '#ffd15c', '#ff7a5c'].entries()) box(m, .03, .035, .035, glowing(col), -.295, .67, .32 + i * .055, .008)
  box(m, .3, .015, .86, CHROME, -.13, .12, 0)
  for (const dz of [-.22, .2]) { tube(m, .075, .065, .09, CHROME, -.15, .52, dz, 18); tube(m, .08, .07, .04, DARK, -.15, .46, dz, 18); box(m, .24, .035, .045, DARK, -.33, .465, dz, .015); tube(m, .06, .045, .09, '#ffffff', -.15, .175, dz, 16); tube(m, .05, .05, .01, '#4a2b18', -.15, .218, dz, 16) }
  const wand = tube(m, .012, .012, .3, CHROME, -.24, .42, -.46, 8); wand.rotation.z = -.25
  for (let i = 0; i < 6; i++) tube(m, .055, .04, .08, i % 2 ? '#ffffff' : '#f2d9b8', -.1 + (i % 2) * .2, .83, -.32 + Math.floor(i / 2) * .3, 14)
  const pour = [-.22, .2].map(dz => tube(m, .008, .008, .22, '#4a2b18', -.15, .33, dz, 6)); for (const p of pour) p.userData.isLive = true
  // Grinder, jars, cups and a menu board
  box(c, .26, .34, .24, DARK, .1, 1.18, .25, .04); tube(c, .14, .08, .24, new THREE.MeshStandardMaterial({ color: '#6b4327', transparent: true, opacity: .85 }), .1, 1.47, .25, 18); tube(c, .145, .145, .03, DARK, .1, 1.6, .25, 18)
  for (const [i, col] of ['#e9d8b4', '#8a5a34', '#f4efe6'].entries()) { tube(c, .07, .07, .17, col, .2, 1.09, .55 + i * .19, 14); tube(c, .075, .075, .03, '#b98547', .2, 1.19, .55 + i * .19, 14) }
  for (let i = 0; i < 4; i++) { tube(c, .06, .045, .1, ['#ffffff', '#e8604c', '#ffffff', '#3d93c9'][i], -.22, 1.05, .45 + i * .2, 16); tube(c, .09, .07, .015, '#ffffff', -.22, 1.005, .45 + i * .2, 16) }
  const s = canvasTexture(384, 224), d = s.ctx; d.fillStyle = '#22302f'; d.fillRect(0, 0, 384, 224); d.fillStyle = '#ffe2a3'; d.textAlign = 'center'; d.font = '800 58px "Avenir Next",system-ui'; d.fillText('Coffee bar', 192, 70); d.fillStyle = '#fff'; d.font = '500 36px "Avenir Next",system-ui'; d.fillText('Espresso · Latte', 192, 132); d.fillText('Tea · Always free', 192, 184)
  for (const dz of [-1.2, 1.2]) box(c, .05, 1.35, .05, '#8a5f3c', .36, 1.65, dz); box(c, .06, .74, 2.5, '#8a5f3c', .36, 2.2, 0, .02)
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.16, .66), new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false })); menu.rotation.y = -Math.PI / 2; menu.position.set(.32, 2.2, .6); c.add(menu)
  box(c, .3, .04, 1.1, '#a56d3b', .2, 2.02, -.6, .01); for (let i = 0; i < 4; i++) tube(c, .06, .045, .1, i % 2 ? '#e0a526' : '#ffffff', .18, 2.09, -1 + i * .26, 14)
  const puffMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .35, depthWrite: false }), puffs = Array.from({ length: 5 }, () => { const p = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), puffMat); c.add(p); return p })
  return t => {
    puffs.forEach((p, i) => { const u = (t * .4 + i / 5) % 1; p.position.set(-.12 + Math.sin(t + i * 2) * .04, 1.25 + u * .75, -.55 + (i % 2 ? .2 : -.22) + Math.sin(t * .8 + i) * .05); p.scale.setScalar((.4 + u) * (1 - u) * 1.8) })
    const isPouring = t % 9 < 4; for (const p of pour) p.visible = isPouring
  }
}

// The drinks bar faces +z: a lit back shelf against the wall, a counter in front and three stools
export function makeDrinksBar(g, x, block) {
  const c = new THREE.Group(); c.position.set(x, 0, 0); g.add(c)
  const WOOD = '#8a5f3c', TOP = '#f1e7d3', GREEN = '#315a58'
  // Back shelf with its bottles
  box(c, 2.9, .92, .42, GREEN, 0, .46, .28, .02); box(c, 3, .06, .5, WOOD, 0, .95, .3, .015)
  for (const dx of [-.96, 0, .96]) box(c, .88, .7, .03, '#3b6b68', dx, .46, .495, .01)
  box(c, 2.9, .04, .24, WOOD, 0, 1.3, .15, .01)
  const drinks = ['#2f7a4c', '#c8452e', '#e0a526', '#2f7fb5', '#6a55a5', '#d97a52', '#58b4e6']
  const bottle = (color, dx, y, z, h) => { const glass = mat(color, { roughness: .2, metalness: .15 }); tube(c, .055, .06, h, glass, dx, y + h / 2, z, 10); tube(c, .02, .045, .07, glass, dx, y + h + .035, z, 8); tube(c, .022, .022, .03, '#f2c14e', dx, y + h + .085, z, 8); tube(c, .061, .061, h * .35, '#fbf7ec', dx, y + h * .45, z, 10) }
  for (let i = 0; i < 13; i++) { bottle(drinks[i % 7], -1.26 + i * .21, .98, .2, .2 + (i % 3) * .035); if (i % 4 !== 3) bottle(drinks[(i + 3) % 7], -1.26 + i * .21, 1.32, .15, .13 + (i % 2) * .03) }
  // Counter, with a warm strip under its lip, a foot rail and drinks on top
  box(c, 3, .86, .5, GREEN, 0, .45, 1.45, .03); box(c, 3.16, .08, .66, TOP, 0, .92, 1.47, .025); box(c, 2.84, .08, .42, '#22292d', 0, .04, 1.43)
  for (const dx of [-1, 0, 1]) box(c, .9, .6, .03, '#3b6b68', dx, .44, 1.71, .01)
  box(c, 2.9, .035, .03, glowing('#ffb52e', .9), 0, .83, 1.72, .008)
  const rail = tube(c, .025, .025, 2.9, CHROME, 0, .18, 1.82, 10); rail.rotation.z = Math.PI / 2
  for (const dx of [-1.3, 0, 1.3]) box(c, .04, .04, .14, CHROME, dx, .18, 1.75, .008)
  for (const [dx, color] of [[-.9, '#e8604c'], [0, '#f2c14e'], [.9, '#5fe08a']]) { tube(c, .065, .045, .15, mat(color, { roughness: .2 }), dx, 1.035, 1.6, 14); const straw = tube(c, .008, .008, .16, '#ffffff', dx + .025, 1.16, 1.6, 6); straw.rotation.z = -.3; tube(c, .04, .04, .012, '#ffd15c', dx - .05, 1.11, 1.6, 12).rotation.x = Math.PI / 2 }
  // Beer taps and an ice bucket
  box(c, .5, .1, .18, CHROME, -.45, 1.01, 1.35, .02); for (const [dx, color] of [[-.6, '#c8452e'], [-.45, '#2f7fb5'], [-.3, '#3f8f5c']]) { tube(c, .02, .02, .2, CHROME, dx, 1.15, 1.35, 8); box(c, .05, .14, .05, color, dx, 1.31, 1.35, .015) }
  tube(c, .14, .11, .18, CHROME, .48, 1.05, 1.38, 18); const spare = tube(c, .04, .045, .28, '#2f7a4c', .5, 1.2, 1.38, 10); spare.rotation.z = -.28
  block(x, .86, 3.2, 1.75)
  // Stools, each a place to sit: seat height matches the sitting pose
  return [-.9, 0, .9].map(dx => {
    tube(c, .2, .2, .09, '#c8452e', dx, .455, 2.2, 20); tube(c, .035, .035, .4, CHROME, dx, .22, 2.2, 10); tube(c, .17, .2, .04, '#22292d', dx, .02, 2.2, 18)
    block(x + dx, 2.2, .4, .4)
    return { at: new THREE.Vector3(x + dx, 0, 2.95), seat: new THREE.Vector3(x + dx, 0, 2.2), face: Math.PI }
  })
}
