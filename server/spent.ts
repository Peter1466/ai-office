// @ts-nocheck
// Who used the tokens of the last 5 hours, closed chats included: the end of every log written since. Nothing is kept.
import fs from 'node:fs'
import path from 'node:path'
import { CLAUDE, areSessionsUnsure } from './claude.ts'
import { CODEX, areHoldersUnknown, createReader, isCodexLog, isLsofMissing, readMeta } from './codex.ts'
import { isShown, listChats, nick, paseoRecords } from './office.ts'
import { clip, mask } from './text.ts'
import { splitUse } from './usage.ts'

const WINDOW = 5 * 60 * 60_000
const PIECE = 1024 * 1024, MOST_READ = 512 * PIECE
const LISTED = 5

// A folder that is not there is empty; any other failure to list fails the count
async function listFolder(dir, options) {
  try { return await fs.promises.readdir(dir, options) } catch (error) { if ((error.code === 'ENOENT' || error.code === 'ENOTDIR') && error.path === dir) return []; throw error }
}
async function listLogs() {
  const found = [], root = path.join(CLAUDE, 'projects')
  for (const project of await listFolder(root)) {
    const dir = path.join(root, project)
    for (const name of await listFolder(dir)) {
      if (name.endsWith('.jsonl')) found.push({ tool: 'claude', file: path.join(dir, name), id: name.slice(0, -6), isHelper: false })
      else for (const f of await listFolder(path.join(dir, name, 'subagents'), { recursive: true })) {
        if (f.endsWith('.jsonl')) found.push({ tool: 'claude', file: path.join(dir, name, 'subagents', f), id: name, isHelper: true })
      }
    }
  }
  for (const folder of ['sessions', 'archived_sessions']) {
    const dir = path.join(CODEX, folder)
    for (const f of await listFolder(dir, { recursive: true })) if (isCodexLog(f) && f.endsWith('.jsonl')) found.push({ tool: 'codex', file: path.join(dir, f), id: f.slice(-42, -6) })
  }
  return found
}

// What each message of one line used, and when; nothing when the line has a count that can't be read
function readUses(tool, line, translate) {
  if (tool === 'claude' ? !(/"type"\s*:\s*"assistant"/.test(line) && line.includes('"usage"')) : !line.includes('"token_count"')) return []
  try {
    const row = JSON.parse(line), info = row.type === 'event_msg' && row.payload?.type === 'token_count' && row.payload.info
    const uses = (translate ? translate(row) : [row]).filter(r => r.type === 'assistant' && r.message?.usage)
    // Codex writes rows with no count at all
    if (tool === 'codex' && info && (!uses.length || info.total_token_usage?.total_tokens === undefined)) return null
    return uses.every(r => r.message.id && Date.parse(r.timestamp)) ? uses.map(r => ({ id: r.message.id, at: Date.parse(r.timestamp), use: splitUse(r.message.usage), cwd: r.cwd })) : null
  } catch { return null }
}

// From the end back, in pieces cut at line ends, until a row is older than the window
async function readLog({ tool, file, size }, since, budget) {
  const ids = new Map(), old = new Set(), translate = tool === 'codex' && createReader()
  let cwd = '', end = size, rest = Buffer.alloc(0), isUnsure = false, isTail = true
  const handle = await fs.promises.open(file, 'r')
  try {
    while (end > 0 && !old.size) {
      if (budget.left <= 0) { isUnsure = true; break }
      const start = Math.max(0, end - PIECE), piece = Buffer.alloc(end - start)
      const { bytesRead } = await handle.read(piece, 0, piece.length, start)
      if (bytesRead < piece.length) throw new Error('shorter than listed')
      budget.left -= bytesRead; end = start
      const data = Buffer.concat([piece, rest]), from = start ? data.indexOf(10) + 1 : 0
      if (start && !from) { rest = data; continue }
      rest = data.subarray(0, from)
      const lines = data.toString('utf8', from).split('\n')
      for (const [i, line] of lines.entries()) {
        const uses = readUses(tool, line, translate)
        // The last line of a log being written may be unfinished
        if (!uses) isUnsure ||= !(isTail && i === lines.length - 1)
        for (const u of uses || []) {
          cwd ||= u.cwd || ''
          if (u.at < since) old.add(u.id)
          else ids.set(u.id, u.use.map((n, i) => Math.max(n, ids.get(u.id)?.[i] || 0)))
        }
      }
      isTail = false
    }
  } finally { await handle.close() }
  // Codex writes a count again later, with the same total: it was used when first written
  if (translate) for (const id of old) ids.delete(id)
  return { ids, cwd, isUnsure }
}

const readCodexMeta = file => { try { return file ? readMeta(file) : null } catch { return null } }
async function readTask(helper) {
  if (helper.meta) return helper.meta.teammate?.description || helper.meta.teammate?.name || ''
  try { return JSON.parse(await fs.promises.readFile(helper.file.replace(/\.jsonl$/, '.meta.json'), 'utf8')).description || '' } catch { return '' }
}

// The name of a chat, or nothing when "show" leaves it out or it cannot be told safely
function nameChat(chat, open, records, logs) {
  const session = open.get(chat.id)
  if (session) return isShown(session) ? nick(session.name, session.title) : null
  let cwd = chat.cwd || chat.helpers.find(h => h.cwd)?.cwd || ''
  if (chat.tool === 'codex') {
    const meta = readCodexMeta(logs.find(l => l.tool === 'codex' && l.id === chat.id)?.file)
    // Codex's own reviewers, and a chat whose first line is gone, stay unnamed
    if (!meta?.isOwnThread) return null
    cwd = meta.cwd
  }
  const closed = { name: cwd ? path.basename(cwd) : '', title: records.get(chat.id)?.title || '', cwd, tool: chat.tool }
  // A folder alone never passes "show" for a closed Claude chat
  return isShown(chat.tool === 'claude' ? { ...closed, name: '' } : closed) ? nick(closed.name, closed.title) : null
}

async function describeChat(chat, name, isClosed) {
  const helpers = chat.helpers.sort((a, b) => b.tokens - a.tokens || a.file.localeCompare(b.file)), top = helpers[0]
  const byHelpers = helpers.reduce((n, h) => n + h.tokens, 0)
  return { id: chat.id, name, isClosed, tokens: chat.tokens, byHelpers, helpers: helpers.length, most: top ? { task: clip(mask(await readTask(top)), 60), tokens: top.tokens } : null }
}

async function count(now, most) {
  const since = now - WINDOW, budget = { left: most }, unread = new Set()
  const logs = await listLogs(), recent = []
  for (const log of logs) {
    try {
      const { mtimeMs, birthtimeMs, size } = await fs.promises.stat(log.file)
      if (mtimeMs >= since) recent.push({ ...log, size, bornAt: birthtimeMs })
    // Deleted since it was listed
    } catch (error) { if (error.code !== 'ENOENT') unread.add(log.tool) }
  }
  // A message copied into a helper or a later chat stays with the log that had it first
  recent.sort((a, b) => !!a.isHelper - !!b.isHelper || a.bornAt - b.bornAt || a.file.localeCompare(b.file))
  const chats = new Map(), seen = new Set()
  for (const log of recent) {
    try {
      const { ids, cwd, isUnsure } = await readLog(log, since, budget)
      if (isUnsure) unread.add(log.tool)
      let tokens = 0
      for (const [id, use] of ids) {
        if (log.tool === 'claude' && seen.has(id)) continue
        if (log.tool === 'claude') seen.add(id)
        tokens += use.reduce((a, b) => a + b, 0)
      }
      if (!tokens) continue
      const meta = log.tool === 'codex' ? readCodexMeta(log.file) : null
      const id = meta?.lead || log.id, key = `${log.tool}:${id}`
      const chat = chats.get(key) || { tool: log.tool, id, tokens: 0, cwd: '', helpers: [] }
      chats.set(key, chat)
      chat.tokens += tokens
      if (log.isHelper || meta?.lead) chat.helpers.push({ file: log.file, tokens, cwd, meta })
      else chat.cwd = cwd
    } catch { unread.add(log.tool) }
  }
  const open = new Map(listChats().map(s => [s.sessionId, s])), records = paseoRecords()
  // While a registry is half written, or lsof has not answered, an open chat would read as closed
  const isSure = { claude: !areSessionsUnsure(), codex: process.platform !== 'win32' && !areHoldersUnknown() && !isLsofMissing() }
  const tools = []
  for (const tool of ['claude', 'codex']) {
    const all = [...chats.values()].filter(c => c.tool === tool).sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id))
    const listed = [], more = { chats: 0, tokens: 0 }, hidden = { chats: 0, tokens: 0 }
    for (const chat of all) {
      const name = nameChat(chat, open, records, logs)
      const rest = name === null ? hidden : listed.length === LISTED ? more : null
      if (rest) { rest.chats++; rest.tokens += chat.tokens }
      else listed.push(await describeChat(chat, name, isSure[tool] && !open.has(chat.id)))
    }
    const tokens = all.reduce((n, c) => n + c.tokens, 0), isAtLeast = unread.has(tool)
    if (tokens || isAtLeast) tools.push({ tool, tokens, isAtLeast, chats: listed, more, hidden })
  }
  return { at: now, tools }
}

let running = null
// A second ask while one count runs gets the same answer
export const readSpent = (now = Date.now(), most = MOST_READ) => running ||= count(now, most).finally(() => { running = null })
