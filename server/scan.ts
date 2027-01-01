// @ts-nocheck
// Reads whole transcripts in the background: pull requests opened, tokens, busy time and recent writes.
import fs from 'node:fs'
import path from 'node:path'
import { CODEX, createReader, isCodexLog, listTeamLogs } from './codex.ts'
import { databaseOf } from './describe.ts'
import { CACHE } from './paths.ts'
import { settle, startScript, takeEdit, takeShellEdits } from './proof.ts'
import { fingerprintShow } from './settings.ts'
import { resultText } from './text.ts'
import { isHelperCall, readCacheTime, splitUse, sumUse } from './usage.ts'

export const RECENT = 30 * 60_000
// Rows of one message are written together, so only the latest ids need remembering
const IDS_KEPT = 200

// Only the URL printed by a session's own "gh pr create" counts, never a link it merely read.
const HEREDOC = /<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\b/g
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g
const PR_CREATE = /(^|[;&|\n(]\s*)(\w+=\S*\s+)*(\S*\/)?gh\s+pr\s+create\b/
const PR_URL = /^\s*(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)\s*$/m
export const isPrCreate = command => PR_CREATE.test(String(command ?? '').replace(HEREDOC, '').replace(QUOTED, '""'))

export const newTally = () => ({
  offset: 0, ino: 0, rest: Buffer.alloc(0), isRead: false, asked: new Map(), found: new Map(),
  ids: new Map(), tokens: { input: 0, cached: 0, output: 0 }, busy: 0, mark: 0,
  asking: new Set(), writing: new Map(), writes: new Map(), risky: new Map(), prod: [],
  files: new Map(), edit: null, checking: new Map(), checks: new Map(), unsure: new Map(), scripts: new Map(), blind: new Map(), ciAt: 0, monitors: new Map(), background: new Map(), context: { used: 0, compactions: 0 },
  calls: new Map(), spend: new Map(), calledAt: new Map(), reply: { at: 0, cacheTime: 0 }, lead: '',
})
const MAPS = ['asked', 'found', 'ids', 'writing', 'writes', 'risky', 'files', 'checking', 'checks', 'unsure', 'scripts', 'blind', 'monitors', 'background', 'calls', 'spend', 'calledAt']

function takeUsage(tally, message, at) {
  const u = message.usage
  if (!u || !message.id) return
  const held = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)
  if (held) { tally.context.used = held; tally.reply = { at, cacheTime: readCacheTime(u, tally.reply.cacheTime) } }
  const was = tally.ids.get(message.id) || [0, 0, 0]
  const is = splitUse(u).map((n, i) => Math.max(n, was[i]))
  tally.tokens.input += is[0] - was[0]; tally.tokens.cached += is[1] - was[1]; tally.tokens.output += is[2] - was[2]
  tally.ids.set(message.id, is)
  // By the time the log names, so a log read late never looks like a burst
  const minute = Math.floor(at / 60_000), isNow = at > Date.now() - RECENT, used = is[0] + is[1] + is[2] - was[0] - was[1] - was[2]
  if (isNow && used) tally.spend.set(minute, (tally.spend.get(minute) || 0) + used)
  if (tally.calls.has(message.id) || message.content.some(b => b.type === 'tool_use' && isHelperCall(b.name))) {
    tally.calls.set(message.id, is)
    if (isNow) tally.calledAt.set(message.id, minute)
  }
  if (tally.ids.size > IDS_KEPT) tally.ids.delete(tally.ids.keys().next().value)
}

// A command sent to the background runs on after its turn, until a notification or a stop says it ended
function trackBackground(tally, id, result, at) {
  const task = result?.backgroundTaskId || (tally.monitors.delete(id) && result?.taskId)
  if (task) tally.background.set(id, { task, at })
  for (const [key, run] of tally.background) if (result?.task_id === run.task) tally.background.delete(key)
}
function settleNotified(tally, text, at) {
  if (typeof text === 'string' && text.includes('<status>')) tally.background.delete(/<tool-use-id>([\w-]+)<\/tool-use-id>/.exec(text)?.[1])
  settle(tally, text, at)
}
// Commands started before this run of the session ended with the run before
export const findNewestRun = (tally, since) => [...tally.background].filter(([, run]) => run.at >= since).sort(([, a], [, b]) => b.at - a.at)[0]

export function takeRow(tally, row) {
  const at = Date.parse(row.timestamp) || 0
  const askPr = (id, name, input) => { if (id && name === 'Bash' && isPrCreate(input?.command)) tally.asked.set(id, at) }
  if (row.type === 'call-started') return askPr(row.toolUseId, row.name, row.input)
  if (row.type === 'system' && row.subtype === 'compact_boundary') {
    const { preTokens, postTokens } = row.compactMetadata || {}
    tally.context = { used: postTokens || 0, compactions: tally.context.compactions + 1, tokensBeforeCompaction: preTokens }
    return
  }
  if (row.type === 'attachment' && row.attachment?.type === 'queued_command') {
    tally.mark = at
    if (row.attachment.origin?.kind === 'task-notification') settleNotified(tally, row.attachment.prompt, at)
    return
  }
  // Codex's answer read apart from its question arrives as the end of a step
  if (row.type === 'step-ended') { if (tally.asking.delete(row.id)) tally.mark = Math.max(tally.mark, at); return }
  const content = row.message?.content
  // Time between two rows of one turn is time spent working; a new prompt starts the clock again
  const spend = () => { if (tally.mark) tally.busy += Math.max(0, at - tally.mark); tally.mark = Math.max(tally.mark, at) }
  if (row.type === 'assistant' && Array.isArray(content)) {
    takeUsage(tally, row.message, at); spend()
    for (const b of content) {
      if (b.type !== 'tool_use') continue
      askPr(b.id, b.name, b.input)
      if (b.name === 'Monitor') tally.monitors.set(b.id, true)
      if (b.name === 'AskUserQuestion' || b.name === 'ExitPlanMode') tally.asking.add(b.id)
      else if (/^(Edit|Write|NotebookEdit)$/.test(b.name)) tally.writing.set(b.id, b.input?.file_path || b.input?.notebook_path)
      else if (b.name === 'Bash') {
        startScript(tally, b.id, b.input?.command, at, row.cwd)
        const db = databaseOf(b.input?.command, b.input?.description)
        if (db?.kind === 'prod' && db.isWrite) tally.risky.set(b.id, at)
      }
    }
  } else if (row.type === 'user') {
    const results = Array.isArray(content) ? content.filter(b => b.type === 'tool_result') : []
    if (!results.length) {
      tally.mark = at
      if (row.origin?.kind === 'task-notification' && typeof content === 'string') settleNotified(tally, content, at)
      return
    }
    for (const b of results) {
      const id = b.tool_use_id
      // The wait for an answer is the person's time, not the agent's
      if (tally.asking.delete(id)) tally.mark = at; else spend()
      if (tally.asked.has(id)) {
        const url = !b.is_error && PR_URL.exec(resultText(b.content))?.[1]
        if (url) tally.found.set(url, tally.asked.get(id))
        tally.asked.delete(id)
      }
      if (tally.writing.has(id)) {
        if (!b.is_error) { tally.writes.set(tally.writing.get(id), at); takeEdit(tally, tally.writing.get(id), at, 'edit') }
        tally.writing.delete(id)
      }
      if (!b.is_error) trackBackground(tally, id, row.toolUseResult, at)
      takeShellEdits(tally, b, row.toolUseResult, at)
      settle(tally, b, at, row.toolUseResult)
      if (tally.risky.has(id)) { if (!b.is_error) tally.prod.push({ id, at }); tally.risky.delete(id) }
    }
  }
}
function takeLine(tally, line, isSide, translate) {
  if (translate ? !/"type":"(event_msg|turn_context|function_call|function_call_output)"/.test(line) : line.startsWith('{"type":"api-request') || !/"type":"(assistant|user|call-started|queued_command)"|"subtype":"compact_boundary"/.test(line)) return
  try {
    const row = JSON.parse(line)
    for (const one of translate ? translate(row) : [row]) if (!one.isSidechain || isSide) takeRow(tally, one)
  } catch { /* not JSON, or not as expected */ }
}
function forgetOld(tally, now) {
  for (const [file, at] of tally.writes) if (now - at > RECENT) tally.writes.delete(file)
  tally.prod = tally.prod.filter(p => now - p.at <= RECENT)
  const oldest = Math.floor((now - RECENT) / 60_000)
  for (const [minute] of tally.spend) if (minute <= oldest) tally.spend.delete(minute)
  for (const [id, minute] of tally.calledAt) if (minute <= oldest) tally.calledAt.delete(id)
}

// Every "subagents" folder a log is under: the teams it counts for
function listTeamFolders(file) {
  const mark = path.sep + 'subagents' + path.sep, folders = []
  for (let at = file.indexOf(mark); at >= 0; at = file.indexOf(mark, at + 1)) folders.push(file.slice(0, at + mark.length))
  return folders
}
// Indexed in "set" itself, so no writer can miss it: a team is listed every second, and the logs of long closed chats stay
class Tallies extends Map {
  // "places" is the order of the map itself
  folders = new Map(); places = new Map(); next = 0
  set(file, tally) {
    if (!this.has(file)) {
      this.places.set(file, this.next++)
      for (const folder of listTeamFolders(file)) this.folders.set(folder, (this.folders.get(folder) || new Set()).add(file))
    }
    return super.set(file, tally)
  }
  delete(file) {
    if (this.places.delete(file)) for (const folder of listTeamFolders(file)) {
      const files = this.folders.get(folder)
      files.delete(file)
      if (!files.size) this.folders.delete(folder)
    }
    return super.delete(file)
  }
  clear() { this.folders.clear(); this.places.clear(); super.clear() }
}

// What was learned is kept on disk, so the board is full again straight after a reload
export const tallies = new Tallies(), opened = new Map(), views = new Map()
// What GitHub said and who is shown is kept at once. How far each log was read only saves reading its end again
const SOON = 2000, LATER = 60_000
let saving = null, savedBy = Infinity
// All that is kept of a chat: never its name, its folder or its tool
const CHAT_FIELDS = 'seenAt,isShown,show'
// One kept by an earlier version is not known to be shown
const readKeptChat = (chat, now) => ({ seenAt: Number(chat?.seenAt) || now, isShown: chat?.isShown === true, show: String(chat?.show ?? '') })
function restore() {
  try {
    const kept = JSON.parse(fs.readFileSync(CACHE, 'utf8'))
    if (![8, 9, 10].includes(kept.version)) return
    // Logs counted by an earlier version are read again
    if (kept.version === 10) for (const [file, v] of kept.scans) tallies.set(file, { ...newTally(), ...v, ...Object.fromEntries(MAPS.map(k => [k, new Map(v[k])])), asking: new Set(v.asking) })
    for (const [id, urls, chat] of kept.opened) opened.set(id, { urls: new Map(urls), chat: readKeptChat(chat, Date.now()), isBusy: false, isRead: false, at: 0 })
    // Written again without what an earlier version kept of a chat
    if (kept.opened.some(([, , chat]) => Object.keys(chat || {}).join() !== CHAT_FIELDS)) save()
    // Shown at once; unfinished ones are asked about again straight away, merged and closed ones at their usual pace
    for (const [url, pr, readAt] of kept.views) views.set(url, { pr, readAt, askedAt: pr.state === 'merged' || pr.state === 'closed' ? Date.now() : 0, isBusy: false })
  } catch { /* first run, or an unreadable cache: everything is read again */ }
}
export function save(wait = SOON) {
  const by = performance.now() + wait
  if (by >= savedBy) return
  clearTimeout(saving); savedBy = by
  saving = setTimeout(() => {
    savedBy = Infinity
    const kept = {
      version: 10,
      // A half read line is read again next time, so the offset stops before it
      scans: [...tallies].map(([file, { rest, ...v }]) => [file, { ...v, offset: v.offset - rest.length, ...Object.fromEntries(MAPS.map(k => [k, [...v[k]]])), asking: [...v.asking] }]),
      opened: [...opened].filter(([, v]) => v.urls.size).map(([id, v]) => [id, [...v.urls], v.chat]),
      views: [...views].filter(([, v]) => v.pr).map(([url, v]) => [url, v.pr, v.readAt]),
    }
    try {
      fs.mkdirSync(path.dirname(CACHE), { recursive: true, mode: 0o700 })
      fs.writeFileSync(CACHE + '.tmp', JSON.stringify(kept), { mode: 0o600 })
      fs.renameSync(CACHE + '.tmp', CACHE)
    } catch { /* the cache is only a head start */ }
  }, wait)
  saving.unref?.()
}
restore()

// The whole file is streamed the first time, and only what was appended after that
export async function scanFile(file, isSide) {
  if (!tallies.has(file)) tallies.set(file, newTally())
  let tally = tallies.get(file)
  const { size, ino } = await fs.promises.stat(file)
  if (size < tally.offset || (tally.ino && ino !== tally.ino)) tallies.set(file, tally = newTally())
  tally.ino = ino
  if (size > tally.offset) {
    save(tally.isRead ? LATER : SOON)
    const translate = isCodexLog(file) ? createReader() : null
    for await (const chunk of fs.createReadStream(file, { start: tally.offset, end: size - 1, highWaterMark: 1024 * 1024 })) {
      tally.offset += chunk.length
      const data = Buffer.concat([tally.rest, chunk]), end = data.lastIndexOf(10)
      tally.rest = Buffer.from(data.subarray(end + 1))
      const whole = data.subarray(0, end + 1)
      for (let from = 0; from < whole.length;) { const to = whole.indexOf(10, from); takeLine(tally, whole.toString('utf8', from, to), isSide, translate); from = to + 1 }
    }
    forgetOld(tally, Date.now())
  }
  tally.isRead = true
  return tally
}

const folderOfTeam = file => path.join(file.slice(0, -6), 'subagents')
// Everybody whose log was read, also one deleted since
export function listMates(file, crew) {
  // In the order first counted: of two copies of a message, the first one counts
  const files = new Set([...tallies.folders.get(folderOfTeam(file) + path.sep) || [], ...crew])
  return [...files].filter(f => tallies.get(f)?.isRead).sort((a, b) => tallies.places.get(a) - tallies.places.get(b)).map(f => tallies.get(f))
}

// "crew" holds teammates whose logs are not kept beside the session's own
async function scanSession(state, id, file, crew) {
  const dir = folderOfTeam(file)
  let subs = [], isUnread = false
  // A teammate may be known by its record alone
  try { subs = [...new Set((await fs.promises.readdir(dir, { recursive: true })).filter(f => /\.(jsonl|meta\.json)$/.test(f)).map(f => path.join(dir, f.replace(/\.meta\.json$/, '.jsonl'))))] } catch (error) { isUnread = error.code !== 'ENOENT' }
  // Those of Codex who left are on no list, only in their logs
  const team = isCodexLog(file) ? listTeamLogs(id, file) : { files: [], isUnsure: false }, mates = [...new Set([...crew, ...team.files])]
  for (const f of [file, ...subs, ...mates]) {
    try {
      const tally = await scanFile(f, f !== file)
      for (const [url, at] of tally.found) state.urls.set(url, at)
      if (mates.includes(f)) tally.lead = id
    } catch { isUnread = true /* gone or being rewritten */ }
  }
  // By the name kept with their counts, as Codex moves a log away once its chat is archived
  const lead = tallies.get(file), named = [...tallies].filter(([, t]) => t.lead === id).map(([f]) => f)
  const all = lead?.isRead ? [lead, ...listMates(file, named)] : []
  Object.assign(state, { isUnread, isRead: true, team: all, use: all.length ? sumUse(lead, all.slice(1), isUnread || team.isUnsure) : null })
}
// Starts the next background reading of a session when the last one is old, and answers from what is known
export function openedBy(id, file, crew = []) {
  if (!opened.has(id)) opened.set(id, { urls: new Map(), isBusy: false, isRead: false, at: 0 })
  const state = opened.get(id)
  if (!state.isBusy && Date.now() - state.at > 5000) {
    state.isBusy = true
    scanSession(state, id, file, crew).catch(() => {}).finally(() => { state.isBusy = false; state.at = Date.now() })
  }
  return state
}

// A name added to "show" only widens it, so a chat that was shown still is
export function carryShownChats(before) {
  const show = fingerprintShow()
  for (const { chat } of opened.values()) if (chat?.isShown && chat.show === before) { chat.show = show; save() }
}

// Claude names a log after its chat, Codex ends the name with it
const isLogOf = (file, id) => { const name = path.basename(file, '.jsonl'); return name === id || (isCodexLog(file) && name.endsWith('-' + id)) }
const openIds = new Set()
// Its own log, one under its "subagents" folder, or one that named it as lead
function isCountedForOpenChat(file, tally) {
  const logs = [file, ...listTeamFolders(file).map(folder => path.dirname(folder) + '.jsonl')]
  return openIds.has(tally.lead) || [...openIds].some(id => logs.some(log => isLogOf(log, id)))
}
// A failed look never counts as "not there"
const isMissing = async file => { try { await fs.promises.stat(file); return false } catch (error) { return error.code === 'ENOENT' } }
// Codex moves the log of an archived chat, and a lead resumed later still counts it
const isGone = async (file, tally) => await isMissing(file) && (!tally.lead || !isCodexLog(file) || await isMissing(path.join(CODEX, 'archived_sessions', path.basename(file))))
// One stat at a time, so thousands of logs never hold up a reading
async function forgetGone() {
  for (const [file, tally] of [...tallies]) {
    if (isCountedForOpenChat(file, tally) || !await isGone(file, tally)) continue
    // Its chat may have been opened, or the log counted anew, while the disk was asked
    if (isCountedForOpenChat(file, tally) || tallies.get(file) !== tally) continue
    tallies.delete(file)
    save()
  }
}

// A pull request outlives its chat on the list for this long
const CHAT_GONE_KEPT = 14 * 24 * 60 * 60_000
// Whether each open chat is shown, kept for when it is closed. Told again now and then, so its last day is known
const SEEN_EVERY = 60 * 60_000
// Looking for deleted logs costs a stat for each counted one
const LOOK_EVERY = 60 * 60_000
let lookedAt = 0
// "isSure" is false while an open chat could be missing from the list
export function rememberChats(chats, now, isSure = false) {
  if (isSure) openIds.clear()
  for (const { id } of chats) openIds.add(id)
  const show = fingerprintShow()
  for (const { id, isShown } of chats) {
    const state = opened.get(id), was = state?.chat
    if (!state?.urls.size) continue
    if (was?.isShown === isShown && was.show === show && was.seenAt <= now && now - was.seenAt < SEEN_EVERY) continue
    state.chat = { seenAt: now, isShown, show }
    save()
  }
  for (const [id, { chat }] of opened) {
    if (!chat) continue
    // The clock was set back
    if (chat.seenAt > now) chat.seenAt = now
    if (now - chat.seenAt > CHAT_GONE_KEPT) { opened.delete(id); save() }
  }
  if (isSure && Math.abs(now - lookedAt) >= LOOK_EVERY) { lookedAt = now; return forgetGone() }
}
