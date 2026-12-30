import fs from 'node:fs'
import path from 'node:path'
import { root } from '../bench/browser.mjs'

// The listing draws the icon, so it has to ship with the plugin
export default function checkIcon(check) {
  const read = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name)) : Buffer.alloc(0)
  const { icon = '' } = JSON.parse(read('paseo-plugin.json')), png = icon ? read(icon) : Buffer.alloc(0)
  check('the listing has a 256 px icon that ships', png.toString('latin1', 1, 4) === 'PNG' && png.readUInt32BE(16) === 256 && png.readUInt32BE(20) === 256 && JSON.parse(read('package.json')).files.includes(icon))
}
