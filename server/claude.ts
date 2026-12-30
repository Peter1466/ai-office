// @ts-nocheck
// Where Claude Code keeps its live sessions, their logs and their teams, under ~/.claude.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')

// Registry and teammate records are asked for every second and seldom change, so they are parsed only when they do
const records = new Map()
export function readJson(file) {
  const { mtimeMs, size } = fs.statSync(file), known = records.get(file)
  if (known?.mtimeMs === mtimeMs && known.size === size) return known.data
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  records.set(file, { mtimeMs, size, data })
  return data
}

export const isAlive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

// Whether the last look at the open chats could have missed one
let isMissingSome = false
export const areSessionsUnsure = () => isMissingSome
export function liveSessions() {
  const dir = path.join(CLAUDE, 'sessions'), out = []
  let files = []
  isMissingSome = false
  try { files = fs.readdirSync(dir) } catch (error) { isMissingSome = error.code !== 'ENOENT' /* no registry yet */ }
  for (const f of files) {
    if (!f.endsWith('.json')) continue
    try {
      const s = readJson(path.join(dir, f))
      isMissingSome ||= !s.pid || (!s.sessionId && isAlive(s.pid))
      if (s.sessionId && isAlive(s.pid)) out.push(s)
    } catch { isMissingSome = true /* being rewritten */ }
  }
  return out.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))
}

const sessionFiles = new Map()
export function sessionFile(id, isGone = file => false) {
  const kept = sessionFiles.get(id)
  if (kept && !isGone(kept)) return kept
  const root = path.join(CLAUDE, 'projects')
  let projects = []
  // No folder yet means no log; anything else is a failed read
  try { projects = fs.readdirSync(root) } catch (error) { if (error.code !== 'ENOENT') throw error }
  for (const p of projects) {
    const f = path.join(root, p, id + '.jsonl')
    if (fs.existsSync(f)) { sessionFiles.set(id, f); return f }
  }
  // Nowhere else either: the old place, which reads as missing
  return kept
}

// Everybody a session has started, oldest first; "file" is the session's own log
export function listCrew(file) {
  const dir = path.join(file.slice(0, -6), 'subagents')
  let metas = []
  try { metas = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.meta.json')) } catch { return [] }
  return metas.map(f => {
    const full = path.join(dir, f), jsonl = full.replace(/\.meta\.json$/, '.jsonl')
    try { return { jsonl, meta: readJson(full), stat: fs.statSync(jsonl) } } catch { return null }
  }).filter(Boolean).sort((a, b) => a.stat.birthtimeMs - b.stat.birthtimeMs)
}
