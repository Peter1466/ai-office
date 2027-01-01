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
// Named after its process, so a broken file of one that is gone hides no open chat
const isLeftover = file => /^\d+\.json$/.test(file) && !isAlive(parseInt(file))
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
      isMissingSome ||= (!s.pid && !isLeftover(f)) || (!s.sessionId && isAlive(s.pid))
      if (s.sessionId && isAlive(s.pid)) out.push(s)
    } catch { isMissingSome ||= !isLeftover(f) /* being rewritten */ }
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

// Finished ones only: an unfinished one can be on screen after any quiet, as a held step has no limit
const QUIET_FINISHED = 15 * 60_000, SLOW_LOOK = 5000
const isLongQuiet = ({ meta, stat }, now) => !!meta.finished && now - stat.mtimeMs > QUIET_FINISHED
// Far longer than the office and its badge take to ask again, so only a closed chat's folder goes
const CREW_KEPT = 5 * 60_000
// By a chat's folder of helpers: what the last look at each found, and when the folder was asked for
const crews = new Map()
export const countCrews = () => crews.size

// Everybody a session has started, oldest first; "file" is the session's own log
export function listCrew(file) {
  const dir = path.join(file.slice(0, -6), 'subagents')
  let files = []
  try { files = fs.readdirSync(dir, { recursive: true }) } catch { crews.delete(dir); return [] }
  const listed = new Set(files), kept = crews.get(dir), looks = new Map(), now = Date.now()
  for (const [other, { askedAt }] of crews) if (now - askedAt > CREW_KEPT) crews.delete(other)
  crews.set(dir, { askedAt: now, looks })
  return files.filter(f => f.endsWith('.meta.json')).map(f => {
    const log = f.replace(/\.meta\.json$/, '.jsonl')
    if (!listed.has(log)) return null
    let look = kept?.looks.get(f)
    // A long-quiet finished one that changes, in log or record, is seen up to a slow look late
    if (!look || Math.abs(now - look.at) >= SLOW_LOOK || !isLongQuiet(look.it, now)) {
      const full = path.join(dir, f), jsonl = path.join(dir, log)
      try { look = { at: now, it: { jsonl, meta: readJson(full), stat: fs.statSync(jsonl) } } } catch { return null }
    }
    looks.set(f, look)
    return look.it
  }).filter(Boolean).sort((a, b) => a.stat.birthtimeMs - b.stat.birthtimeMs)
}
