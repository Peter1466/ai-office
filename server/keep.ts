// @ts-nocheck
// Small lists remembered across reloads, beside the other cached readings.
import fs from 'node:fs'
import path from 'node:path'
import { CACHE } from './scan.ts'

const fileOf = name => path.join(path.dirname(CACHE), name + '.json')
export function loadKept(name) {
  try { return new Map(JSON.parse(fs.readFileSync(fileOf(name), 'utf8'))) } catch { return new Map() }
}
export function saveKept(name, map) {
  try {
    fs.mkdirSync(path.dirname(CACHE), { recursive: true, mode: 0o700 })
    fs.writeFileSync(fileOf(name) + '.tmp', JSON.stringify([...map]), { mode: 0o600 })
    fs.renameSync(fileOf(name) + '.tmp', fileOf(name))
  } catch { /* remembered in memory only */ }
}
