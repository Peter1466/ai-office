// The neighbours and the sky: a few facade styles with shopfronts and busy rooftops, all drawn in a handful of calls.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { box, tube, mat, canvasTexture } from './world.js'
import { CHRISTMAS } from './christmas.js'

const WALLS = ['#d8b08c', '#b9c7cc', '#c98f78', '#e2d6bd', '#9fb2a5'], FRAME = '#f5efe2', PANE = '#6f98ab', AWNINGS = ['#c8452e', '#2f7f8c', '#e0a526', '#6a55a5', '#3f8f5c']
const TILE = 5, FOOT = 2.2
let seed = 3
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

// One tile is two storeys and four windows wide; the second canvas holds what shines at night
function facade(style) {
  const day = canvasTexture(256, 256), glow = canvasTexture(256, 256), c = day.ctx, e = glow.ctx; seed = 31 + style * 17
  c.fillStyle = WALLS[style]; c.fillRect(0, 0, 256, 256); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256)
  c.fillStyle = 'rgba(80,50,30,.14)'
  if (style === 2) for (let y = 0; y < 256; y += 16) { c.fillRect(0, y, 256, 2); for (let x = (y % 32) / 2; x < 256; x += 32) c.fillRect(x, y, 2, 16) }
  const window = (x, y, w, h, isArched) => {
    const shape = (k, grow) => { k.beginPath(); if (isArched) k.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, [w / 2 + grow, w / 2 + grow, 2, 2]); else k.rect(x - grow, y - grow, w + grow * 2, h + grow * 2) }
    c.fillStyle = FRAME; shape(c, 4); c.fill()
    const sheen = c.createLinearGradient(x, y, x + w, y + h); sheen.addColorStop(0, '#9fc3d0'); sheen.addColorStop(.45, PANE); sheen.addColorStop(1, '#4f7486'); c.fillStyle = sheen; shape(c, 0); c.fill()
    c.fillStyle = FRAME; c.fillRect(x + w / 2 - 1, y, 2, h)
    if (rnd() < .28) { c.fillStyle = '#e9dcc0'; c.fillRect(x, y + (isArched ? w / 3 : 0), w, h * (.2 + rnd() * .25)) }
    if (rnd() < .55) { e.fillStyle = ['#ffd98a', '#ffc766', '#ffe9bd', '#bfe0ff'][Math.floor(rnd() * rnd() * 4)]; shape(e, 0); e.fill(); e.fillStyle = '#000'; e.fillRect(x + w / 2 - 1, y, 2, h) }
  }
  for (let row = 0; row < 2; row++) {
    const y = row * 128
    if (style === 1) { for (let i = 0; i < 4; i++) window(i * 64 + 4, y + 30, 56, 62); c.fillStyle = FRAME; c.fillRect(0, y + 108, 256, 8) }
    else if (style === 0) for (let i = 0; i < 4; i++) window(i * 64 + 16, y + 26, 32, 74, true)
    else if (style === 3) for (let i = 0; i < 4; i++) { window(i * 64 + 14, y + 20, 36, 78); c.fillStyle = '#5b6468'; c.fillRect(i * 64 + 6, y + 92, 52, 4); for (let k = 0; k < 7; k++) c.fillRect(i * 64 + 8 + k * 8, y + 94, 2, 18); c.fillRect(i * 64 + 6, y + 110, 52, 5) }
    else if (style === 4) for (let i = 0; i < 2; i++) window(i * 128 + 18, y + 28, 92, 66)
    else for (let i = 0; i < 4; i++) { window(i * 64 + 14, y + 30, 36, 56); c.fillStyle = FRAME; c.fillRect(i * 64 + 8, y + 90, 48, 7) }
  }
  day.t.wrapS = day.t.wrapT = glow.t.wrapS = glow.t.wrapT = THREE.RepeatWrapping
  return new THREE.MeshStandardMaterial({ map: day.t, emissiveMap: glow.t, emissive: '#ffffff', emissiveIntensity: 0, roughness: .9 })
}
// The ground floor: a door, big windows and nothing to read
function shopfront() {
  const day = canvasTexture(256, 128), glow = canvasTexture(256, 128), c = day.ctx, e = glow.ctx
  c.fillStyle = '#5d5048'; c.fillRect(0, 0, 256, 128); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 128)
  for (const [x, w] of [[10, 92], [154, 92]]) { c.fillStyle = FRAME; c.fillRect(x - 4, 36, w + 8, 76); c.fillStyle = '#5f8698'; c.fillRect(x, 40, w, 68); e.fillStyle = '#ffe0a0'; e.fillRect(x, 40, w, 68); c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(x + 8, 40, 12, 68); for (let i = 0; i < 4; i++) { c.fillStyle = AWNINGS[i]; c.fillRect(x + 10 + i * 20, 92, 13, 16); e.fillStyle = '#6a4a20'; e.fillRect(x + 10 + i * 20, 92, 13, 16) } }
  c.fillStyle = '#3d2c22'; c.fillRect(110, 40, 36, 88); c.fillStyle = '#7fa6b6'; c.fillRect(115, 46, 26, 48); c.fillStyle = '#e0b25a'; c.fillRect(137, 98, 5, 5); e.fillStyle = '#c99a58'; e.fillRect(115, 46, 26, 48)
  day.t.wrapS = glow.t.wrapS = THREE.RepeatWrapping
  return new THREE.MeshStandardMaterial({ map: day.t, emissiveMap: glow.t, emissive: '#ffffff', emissiveIntensity: 0, roughness: .8 })
}

export function makeTown(g, Y) {
  const skins = [0, 1, 2, 3, 4].map(facade), shop = shopfront(), walls = [[], [], [], [], [], []]
  // The four sides of a block, with the picture repeated to fit
  function sides(list, x, y, z, w, h, d, repeatUp) {
    for (const [len, turn, dx, dz] of [[w, 0, 0, d / 2], [w, Math.PI, 0, -d / 2], [d, Math.PI / 2, w / 2, 0], [d, -Math.PI / 2, -w / 2, 0]]) {
      const geo = new THREE.PlaneGeometry(len, h), uv = geo.attributes.uv, across = Math.max(1, Math.round(len / TILE))
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * repeatUp)
      list.push(geo.rotateY(turn).translate(x + dx, y + h / 2, z + dz))
    }
  }
  const slab = (w, h, d, color, x, y, z, r = 0) => { box(g, w, h, d, color, x, y, z, r).castShadow = h > .5 }
  // Rooftop things, a different set on each building
  function roof(x, z, w, d, top, n) {
    slab(w, .06, d, '#8a8f8c', x, top + .01, z)
    for (const s of [-1, 1]) { slab(w + .3, .42, .22, '#f0e8d8', x, top + .15, z + s * d / 2); slab(.22, .42, d, '#f0e8d8', x + s * w / 2, top + .15, z) }
    slab(1.8, 1, 1.6, '#aab2b3', x - w * .22, top + .5, z, .08); tube(g, .5, .5, .08, '#5b6468', x - w * .22, top + 1.02, z, 14)
    if (n % 3 === 0) { for (const a of [-.55, .55]) for (const b of [-.55, .55]) slab(.12, .9, .12, '#5b4332', x + w * .2 + a, top + .45, z + b); tube(g, .9, .9, 1.3, '#a56d3b', x + w * .2, top + 1.5, z, 16); tube(g, .04, 1, .55, '#6b4a30', x + w * .2, top + 2.4, z, 16) }
    else if (n % 3 === 1) { tube(g, .05, .07, 3, '#59656b', x + w * .24, top + 1.5, z, 6); for (const h of [2.1, 2.6]) slab(.9, .06, .06, '#59656b', x + w * .24, top + h, z); slab(.14, .14, .14, '#d5463a', x + w * .24, top + 3.02, z) }
    else for (let i = 0; i < 5; i++) { slab(.7, .28, .7, '#a56d3b', x + w * .06 + i * .9, top + .15, z + d * .22); box(g, .6, .5, .6, ['#5d9a55', '#6fab58', '#4c8a55'][i % 3], x + w * .06 + i * .9, top + .5, z + d * .22, .2).castShadow = false }
  }
  function building(x, z, w, h, d, i) {
    const style = i % 5, up = Math.max(1, Math.round((h - FOOT) / TILE))
    sides(walls[5], x, Y, z, w + .08, FOOT, d + .08, 1); sides(walls[style], x, Y + FOOT, z, w, h - FOOT, d, up)
    slab(w + .34, .2, d + .34, '#f0e8d8', x, Y + FOOT + .02, z)
    if (i % 2 === 0) for (const s of [-1, 1]) slab(.28, h - FOOT, .28, '#f0e8d8', x + s * (w / 2), Y + FOOT + (h - FOOT) / 2, z + d / 2)
    // Striped awnings over the shop windows, on the side facing the office
    for (const s of [-.27, .27]) for (let k = 0; k < 7; k++) { const a = box(g, w * .3 / 7, .07, .95, k % 2 ? '#f7f1e4' : AWNINGS[i % 5], x + s * w - w * .15 + (k + .5) * w * .3 / 7, Y + 1.78, z + d / 2 + .45); a.rotation.x = .32; a.castShadow = false }
    roof(x, z, w, d, Y + h, i)
  }
  function finish() {
    const night = [...skins, shop]
    walls.forEach((list, i) => {
      if (!list.length) return
      const m = new THREE.Mesh(mergeGeometries(list), night[i]); m.receiveShadow = true; m.userData.isBaked = true; g.add(m)
      for (const geo of list) geo.dispose()
    })
    // A far row of plain towers that fades into the haze
    seed = 97
    for (let x = -80; x <= 90; x += 9) {
      const h = 7 + rnd() * 12, m = box(g, 7 + rnd() * 2, h, 4, ['#a9bcc2', '#bfb6a8', '#b8a39a', '#a6b5ad'][Math.floor(rnd() * 4)], x, Y + h / 2, -40 - rnd() * 6); m.castShadow = false
      if (CHRISTMAS) box(g, m.geometry.parameters.width + .2, .3, 4.2, '#d5dfee', x, Y + h + .1, m.position.z).castShadow = false
    }
  }
  return { building, finish, night(isNight) { for (const m of skins) m.emissiveIntensity = isNight ? .9 : 0; shop.emissiveIntensity = isNight ? .62 : 0 } }
}
