// @ts-nocheck
// Which app and folder a chat outside Paseo runs in, from one `ps` per new process.
import { execFile } from 'node:child_process'
import path from 'node:path'
import { mask } from './text.ts'

const apps = new Map(), asked = new Map()

// The first app above the process; its own path is skipped, since Claude can itself be an app bundle
function appAbove(pid, rows) {
  for (let row = rows.get(rows.get(pid)?.parent), depth = 0; row && depth < 20; row = rows.get(row.parent), depth++) {
    const app = row.command.match(/\/([^/]+)\.app\//)
    if (app) return app[1]
  }
  return ''
}

function ask() {
  const batch = [...asked]
  asked.clear()
  execFile('ps', ['-axo', 'pid=,ppid=,comm='], { timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (error, out) => {
    const rows = new Map()
    for (const line of error ? [] : out.split('\n')) {
      const [, pid, parent, command] = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/) || []
      if (pid) rows.set(Number(pid), { parent: Number(parent), command })
    }
    for (const [key, pid] of batch) apps.set(key, appAbove(pid, rows))
  })
}

// Answers at once: the app is empty until `ps` has answered, and stays empty when it can't tell
export function placeOf(s) {
  const key = `${s.pid}:${s.startedAt}`
  if (!apps.has(key)) {
    apps.set(key, '')
    // Every new process of one reading goes into the same `ps`
    if (!asked.size) setImmediate(() => { try { ask() } catch { /* no ps here: the folder shows alone */ } })
    asked.set(key, s.pid)
  }
  return { app: mask(apps.get(key)), folder: mask(path.basename(String(s.cwd || ''))) }
}
