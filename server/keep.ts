// @ts-nocheck
// Small lists remembered across reloads, beside the other cached readings.
import fs from 'node:fs'
import path from 'node:path'
import { CACHE } from './paths.ts'

const fileOf = name => path.join(path.dirname(CACHE), name + '.json')
export function loadKept(name) {
  try { return new Map(JSON.parse(fs.readFileSync(fileOf(name), 'utf8'))) } catch { return new Map() }
}
export function saveKept(name, map) {
  try {
    fs.mkdirSync(path.dirname(CACHE), { recursive: true, mode: 0o700 })
    fs.writeFileSync(fileOf(name) + '.tmp', JSON.stringify([...map]), { mode: 0o600 })
    fs.renameSync(fileOf(name) + '.tmp', fileOf(name))
    return true
  // Remembered in memory only
  } catch { return false }
}

// The view chosen last: which chat, the list or the office, and the panel minimized or not
export const view = loadKept('view')
export function rememberView({ session, isList, isFolded }: { session?: string, isList?: boolean, isFolded?: boolean }): { status: "sent" | "failed" } {
  if (session !== undefined) view.set('session', session)
  if (isList !== undefined) view.set('isList', isList)
  if (isFolded !== undefined) view.set('isFolded', isFolded)
  return { status: saveKept('view', view) ? 'sent' : 'failed' }
}
