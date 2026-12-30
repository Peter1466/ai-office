// @ts-nocheck
// Once a day, reads the version number published on GitHub; it sends nothing and never updates by itself.
import { readInstall } from './installed.ts'
import { settings } from './settings.ts'
import { version } from './version.ts'

const LATEST = 'https://raw.githubusercontent.com/Peter1466/ai-office/main/package.json'
const DAY = 24 * 60 * 60_000, RETRY = 60 * 60_000
const VERSION = /^\d+\.\d+\.\d+$/
const MAX_BYTES = 64 * 1024
let latest = '', askAt = 0

export function isNewer(a, b) {
  if (!VERSION.test(a) || !VERSION.test(b)) return false
  const [x, y] = [a, b].map(v => v.split('.').map(Number)), at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}
// A package.json is small, so a reply that keeps coming is dropped
async function readSmall(reply) {
  const chunks = []
  let size = 0
  for await (const chunk of reply.body) {
    if ((size += chunk.length) > MAX_BYTES) throw new Error('too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function ask(read) {
  try {
    const reply = await read(LATEST, { signal: AbortSignal.timeout(10_000) })
    // No package.json at that address yet: nothing to say until tomorrow
    if (reply.status === 404) return void (askAt = Date.now() + DAY)
    if (!reply.ok) return
    const found = JSON.parse(await readSmall(reply)).version
    if (typeof found === 'string' && found.length <= 20 && VERSION.test(found)) { latest = found; askAt = Date.now() + DAY }
  } catch { /* offline, or the repo is private: asked again later */ }
}
// Answers from the last reading; the question goes out in the background
export function newVersion(read = fetch) {
  // An update problem must never break the reading it is part of
  try {
    if (settings().checkUpdates && Date.now() >= askAt) { askAt = Date.now() + RETRY; void ask(read) }
    return settings().checkUpdates && isNewer(latest, version) ? { current: version, latest, ...readInstall() } : null
  } catch { return null }
}
