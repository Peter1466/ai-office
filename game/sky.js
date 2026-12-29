// The sky behind everything: a soft gradient with a few clouds by day and stars by night.
import { canvasTexture } from './world.js'

export const HAZE = { day: '#c3dde2', night: '#1b2a42' }
function paintSky(isNight) {
  const s = canvasTexture(512, 512), c = s.ctx, f = c.createLinearGradient(0, 0, 0, 512)
  f.addColorStop(0, isNight ? '#0d1730' : '#8fc2e4'); f.addColorStop(.55, isNight ? HAZE.night : HAZE.day); f.addColorStop(1, isNight ? HAZE.night : HAZE.day)
  c.fillStyle = f; c.fillRect(0, 0, 512, 512)
  if (isNight) for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(230,238,255,${.25 + i % 5 * .14})`; const size = i % 11 ? 1.2 : 2.2; c.fillRect(i * 197 % 512, i * 89 % 190, size, size) }
  for (const [x, y, k] of [[70, 46, 1], [290, 22, .75], [430, 76, 1.15], [180, 112, .6]]) {
    c.fillStyle = isNight ? 'rgba(120,140,180,.14)' : 'rgba(255,255,255,.8)'; c.beginPath()
    for (const [dx, dy, r] of [[0, 0, 16], [20, -8, 20], [42, -1, 15], [22, 5, 17]]) { c.moveTo(x + (dx + r) * k, y + dy * k); c.arc(x + dx * k, y + dy * k, r * k, 0, 7) }
    c.fill()
  }
  return s.t
}
export function makeSky() {
  const day = paintSky(false), night = paintSky(true)
  return isNight => isNight ? night : day
}
