// Turns a folder of pictures into one moving WebP that plays by itself on GitHub: only what changed is stored in each picture.
import fs from 'node:fs'

// Runs in the page, where Chrome can write WebP: the changed blocks of a picture, or nothing when none did
async function encodeChange({ png, width, height, quality, far }) {
  // The size WebP itself works in, so a block kept never mixes with one left out
  const BLOCK = 16, load = Object.assign(new Image(), { src: 'data:image/png;base64,' + png }); await load.decode()
  const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(load, 0, 0, width, height)
  const now = ctx.getImageData(0, 0, width, height), px = now.data, cols = Math.ceil(width / BLOCK), rows = Math.ceil(height / BLOCK), before = window.__shown
  const eachRow = (c, r, visit) => { for (let y = r * BLOCK; y < Math.min(height, (r + 1) * BLOCK); y++) if (visit((y * width + c * BLOCK) * 4, (y * width + Math.min(width, (c + 1) * BLOCK)) * 4)) return true; return false }
  const isChanged = (c, r) => !before || eachRow(c, r, (from, to) => { for (let i = from; i < to; i++) if (Math.abs(px[i] - before[i]) > far) return true })
  const changed = Array.from({ length: cols * rows }, (_, i) => isChanged(i % cols, Math.floor(i / cols))), hits = changed.flatMap((is, i) => is ? [i] : [])
  if (!hits.length) return null
  const shown = window.__shown = before || px.slice(), mask = new ImageData(width, height)
  changed.forEach((is, i) => {
    const c = i % cols, r = Math.floor(i / cols)
    if (is) return eachRow(c, r, (from, to) => { shown.set(px.subarray(from, to), from); for (let k = from + 3; k < to; k += 4) mask.data[k] = 255 })
    // Next to a changed block the real colours stay under the mask, or its edge would show; the rest is made plain to weigh nothing
    const isBeside = [-1, 0, 1].some(y => [-1, 0, 1].some(x => c + x >= 0 && c + x < cols && changed[(r + y) * cols + c + x]))
    if (!isBeside) eachRow(c, r, (from, to) => { for (let k = from; k < to; k++) px[k] = k % 4 === 3 ? 255 : 128 })
  })
  const x = hits.map(i => i % cols), y = hits.map(i => Math.floor(i / cols)), left = Math.min(...x) * BLOCK, top = Math.min(...y) * BLOCK, w = Math.min(width, (Math.max(...x) + 1) * BLOCK) - left, h = Math.min(height, (Math.max(...y) + 1) * BLOCK) - top
  const encode = async picture => {
    const part = new OffscreenCanvas(w, h); part.getContext('2d').putImageData(picture, -left, -top)
    const bytes = new Uint8Array(await (await part.convertToBlob({ type: 'image/webp', quality })).arrayBuffer()); let text = ''
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(text)
  }
  return { left, top, width: w, height: h, colours: await encode(now), mask: await encode(mask) }
}

const u24 = n => Buffer.from([n & 255, n >> 8 & 255, n >> 16 & 255])
function chunk(name, data) {
  const head = Buffer.alloc(8); head.write(name, 'latin1'); head.writeUInt32LE(data.length, 4)
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)])
}
// One part of a still WebP, or nothing when it has none
function readChunk(webp, name) {
  const file = Buffer.from(webp, 'base64')
  for (let at = 12; at < file.length;) { const end = at + 8 + file.readUInt32LE(at + 4) + file[at + 4] % 2; if (file.toString('latin1', at, at + 4) === name) return file.subarray(at, end); at = end }
  return Buffer.alloc(0)
}

// picks: which pictures to keep, as [file, milliseconds]
export async function packWebp({ run, picks, file, width, height, quality }) {
  const pictures = []; await run('window.__shown = null')
  for (const [i, [name, ms]] of picks.entries()) {
    // Small drifts are only put right now and then
    const part = await run(`(${encodeChange})(${JSON.stringify({ png: fs.readFileSync(name, 'base64'), width, height, quality, far: i % 16 ? 18 : 4 })})`)
    if (part) pictures.push({ ...part, ms }); else pictures.at(-1).ms += ms
  }
  // Drawn over the one before, and left standing
  const frames = pictures.map(p => chunk('ANMF', Buffer.concat([u24(p.left / 2), u24(p.top / 2), u24(p.width - 1), u24(p.height - 1), u24(Math.round(p.ms)), Buffer.from([0]), readChunk(p.mask, 'ALPH'), readChunk(p.colours, 'VP8 ')])))
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', Buffer.concat([Buffer.from([0x12, 0, 0, 0]), u24(width - 1), u24(height - 1)])), chunk('ANIM', Buffer.alloc(6)), ...frames]), head = Buffer.alloc(8)
  head.write('RIFF', 'latin1'); head.writeUInt32LE(body.length, 4); fs.writeFileSync(file, Buffer.concat([head, body]))
  console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB, ${frames.length} pictures`)
}
