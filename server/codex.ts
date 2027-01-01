// @ts-nocheck
// Where Codex keeps its open chats under ~/.codex, and its log lines as the rows the office already reads.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { isAlive, readJson } from './claude.ts'
import { isPlausibleReset } from './reset.ts'
import { run } from './run.ts'
import { clip, mask } from './text.ts'

export const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
const LOCKS = path.join(CODEX, 'thread-writer-locks')
// A dead owner's lock stays behind, and another process may have taken it up since
const ASK_AGAIN = 60_000, ASK_AGAIN_WHEN_NEW = 2000
const RECENTLY_WRITTEN = 15 * 60_000
const FIRST_LINE_MOST = 1024 * 1024
export const KNOWN_LINES = new Set(['session_meta', 'turn_context', 'event_msg', 'response_item', 'world_state', 'token_usage_record', 'inter_agent_communication_metadata', 'compacted', 'retained_context'])

export const isCodexLog = file => path.basename(file).startsWith('rollout-')

// Which process holds each lock; the lock itself is never taken, which could block a real chat
let owners = new Map(), asked = { names: '', at: 0, isBusy: false }, isWithoutLsof = false, hasAnswered = false, misses = 0, hasUnheld = false
function isNewLock(id) {
  try { return Date.now() - fs.statSync(path.join(LOCKS, id + '.lock')).mtimeMs < ASK_AGAIN } catch { return false }
}
function askOwners(ids) {
  const names = ids.join()
  hasUnheld = ids.some(id => !isAlive(owners.get(id)))
  // A new lock can be listed a moment before its process holds it
  const again = misses === 1 || ids.some(id => !owners.has(id) && isNewLock(id)) ? ASK_AGAIN_WHEN_NEW : ASK_AGAIN
  if (asked.isBusy || (asked.names === names && !(hasUnheld && Date.now() - asked.at > again))) return
  asked = { names, at: Date.now(), isBusy: true }
  run('lsof', ['-w', '-F', 'pn', '+d', LOCKS], { timeout: 5000 }, (error, out, words) => {
    asked.isBusy = false
    // lsof exits 1 when nothing is open, which is an answer; without the program there is none
    isWithoutLsof = error?.code === 'ENOENT'
    // It exits 1 for a failure too, and then only its words tell; a stopped one listed only part of the holders
    const isMiss = !!error && !isWithoutLsof && (error.code !== 1 || !out && !!words)
    misses = isMiss ? misses + 1 : 0
    if (isMiss) return
    hasAnswered = true
    const found = new Map()
    let pid = 0
    for (const line of String(out || '').split('\n')) {
      if (line[0] === 'p') pid = Number(line.slice(1))
      else if (line[0] === 'n' && line.endsWith('.lock')) found.set(path.basename(line, '.lock'), pid)
    }
    owners = found
  })
}

// Logs sit in folders by date; older ones are compressed and left alone
const logs = new Map()
let listed = { at: 0, files: [] }
function listLogs() {
  if (Date.now() - listed.at > 1000) {
    try { listed = { at: Date.now(), files: fs.readdirSync(path.join(CODEX, 'sessions'), { recursive: true }) } } catch { listed = { at: Date.now(), files: [] } }
  }
  return listed.files
}
function findLog(id) {
  if (logs.has(id) && fs.existsSync(logs.get(id))) return logs.get(id)
  const found = listLogs().find(f => f.endsWith(`-${id}.jsonl`))
  if (found) logs.set(id, path.join(CODEX, 'sessions', found))
  return found && logs.get(id)
}

// The first line says where the chat runs and what started it, and can be long
const metas = new Map()
export function readMeta(file) {
  if (metas.has(file)) return metas.get(file)
  const fd = fs.openSync(file, 'r')
  try {
    let text = ''
    const chunk = Buffer.alloc(64 * 1024)
    while (!text.includes('\n') && text.length < FIRST_LINE_MOST) {
      const got = fs.readSync(fd, chunk, 0, chunk.length, null)
      if (!got) break
      text += chunk.toString('utf8', 0, got)
    }
    // Still being written, and tried again
    if (!text.includes('\n')) return null
    const first = JSON.parse(text.slice(0, text.indexOf('\n')))
    // A chat that starts in an unknown way still shows, as one the office can't read
    const { cwd, source, thread_source, timestamp, session_id } = first.payload || {}
    const spawned = source?.subagent?.thread_spawn
    const meta = {
      cwd: typeof cwd === 'string' ? cwd : '', startedAt: Date.parse(timestamp) || 0, isOwnThread: (!thread_source || thread_source === 'user') && !source?.subagent,
      // A teammate names the chat it works for; reviewers Codex starts by itself have no such name and stay hidden
      lead: spawned ? session_id || spawned.parent_thread_id : '',
      teammate: spawned && { agentType: spawned.agent_role || 'agent', name: spawned.agent_nickname, description: path.basename(spawned.agent_path || '').replace(/_/g, ' '), spawnDepth: spawned.depth },
    }
    metas.set(file, meta)
    return meta
  } finally { fs.closeSync(fd) }
}

// The logs of every teammate a chat ever had, closed ones too; unsure when one that could be a teammate's can't be read
export function listTeamLogs(id, file) {
  if (!fs.existsSync(file)) return { files: [], isUnsure: true }
  const dayOf = f => Date.parse(path.basename(f).slice(8, 18)), files = []
  // Named after the local day they began, which a journey can set back by one
  const since = dayOf(file) - 24 * 60 * 60_000, later = listLogs().filter(f => isCodexLog(f) && dayOf(f) >= since)
  let isUnsure = !later.length
  for (const f of later) {
    const full = path.join(CODEX, 'sessions', f)
    try {
      const meta = f.endsWith('.jsonl') && readMeta(full)
      if (!meta) isUnsure = true
      else if (meta.lead === id) files.push(full)
    } catch { isUnsure = true }
  }
  return { files, isUnsure }
}

// What the person first typed names a chat nothing else does; injected instructions are not logged as their messages
const prompts = new Map()
function firstPromptOf(file) {
  if (prompts.has(file)) return prompts.get(file)
  const head = Buffer.alloc(FIRST_LINE_MOST)
  let got = 0
  try {
    const fd = fs.openSync(file, 'r')
    try { got = fs.readSync(fd, head, 0, head.length, 0) } finally { fs.closeSync(fd) }
  } catch { return '' }
  for (const line of head.toString('utf8', 0, got).split('\n')) {
    if (!line.includes('"UserMessage"')) continue
    try {
      const item = JSON.parse(line).payload.item
      const said = item.type === 'UserMessage' && textOf(item.content).split('\n').map(l => l.trim()).find(l => l && !l.startsWith('<'))
      if (said) { prompts.set(file, clip(mask(said), 60)); return prompts.get(file) }
    } catch { /* half written */ }
  }
  // Past this much of a log there is no first message left to find
  if (got === head.length) prompts.set(file, '')
  return ''
}

// Codex names a chat after a while, in an index it appends to
let titles = { stamp: '', byId: new Map() }
function titleOf(id) {
  const file = path.join(CODEX, 'session_index.jsonl')
  try {
    const { mtimeMs, size } = fs.statSync(file), stamp = `${mtimeMs}:${size}`
    if (stamp !== titles.stamp) {
      const byId = new Map()
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        try { const row = JSON.parse(line); byId.set(row.id, row.thread_name) } catch { /* half written */ }
      }
      titles = { stamp, byId }
    }
  } catch { /* none yet */ }
  return titles.byId.get(id)
}

function listLocks() {
  try { return fs.readdirSync(LOCKS).filter(f => f.endsWith('.lock')).map(f => f.slice(0, -5)).sort() } catch { return [] }
}
// Locks are there, and lsof has not said who holds them: not yet, or its last look hung
export const areHoldersUnknown = () => (!hasAnswered || misses > 0) && listLocks().length > 0
// A lock whose holder is not known, and lsof that does not say
export const areHoldersUnread = () => misses > 0 && hasUnheld

export const isLsofMissing = () => isWithoutLsof

// Every open thread that has a log and a live holder
function openThreads() {
  const ids = listLocks()
  if (ids.length) askOwners(ids); else hasUnheld = false
  return ids.flatMap(id => {
    try {
      const pid = owners.get(id)
      if (!isWithoutLsof && !(pid && isAlive(pid))) return []
      const file = findLog(id)
      if (!file) return []
      const stat = fs.statSync(file)
      if (isWithoutLsof && Date.now() - stat.mtimeMs > RECENTLY_WRITTEN) return []
      const lockedAt = fs.statSync(path.join(LOCKS, id + '.lock')).mtimeMs
      try {
        const meta = readMeta(file)
        return meta ? [{ id, pid, file, stat, meta, lockedAt }] : []
      // A log that fails from the start still gets a row, which says so
      } catch (error) { return [{ id, pid, file, stat, meta: { cwd: '', startedAt: stat.birthtimeMs, isOwnThread: true, lead: '' }, lockedAt, error }] }
    } catch { return [] }
  })
}

export function liveSessions() {
  // Without lsof nothing tells an open chat from a closed one, so Windows lists none
  if (process.platform === 'win32') return []
  const threads = openThreads()
  return threads.filter(t => t.meta.isOwnThread).map(({ id, pid, file, meta, lockedAt, error }) => ({
    tool: 'codex', sessionId: id, pid, file, lockedAt, error, cwd: meta.cwd, startedAt: meta.startedAt, isUntitled: !titleOf(id), name: titleOf(id) || firstPromptOf(file) || path.basename(meta.cwd || '') || 'Codex chat',
    crew: threads.filter(t => t.meta.lead === id).sort((a, b) => a.meta.startedAt - b.meta.startedAt).map(t => ({ jsonl: t.file, meta: t.meta.teammate, stat: t.stat })),
  }))
}

// Has lsof asked again on the next look, since a closed chat may have been opened since
export const forgetHolders = () => { if (!asked.isBusy) asked.names = '' }
// Where the chats of Codex's own reviewers work, which have no desk, and whether any open chat could be missing
export function readStrays() {
  if (process.platform === 'win32') return { folders: [], isUnknown: fs.existsSync(CODEX) }
  const ids = listLocks(), threads = openThreads(), leads = new Set(threads.filter(t => t.meta.isOwnThread).map(t => t.id))
  const isHeld = id => isWithoutLsof || (owners.has(id) ? isAlive(owners.get(id)) : isNewLock(id))
  const isAnswered = !ids.length || (!areHoldersUnknown() && !asked.isBusy && asked.names === ids.join())
  return { folders: threads.filter(t => !t.meta.isOwnThread && !leads.has(t.meta.lead)).map(t => t.meta.cwd), isUnknown: !isAnswered || ids.filter(isHeld).length > threads.length }
}

const asFolder = cwd => String(cwd || '').startsWith('file:') ? fileURLToPath(cwd) : cwd
// A login shell wraps the command in most rows
const commandOf = command => !Array.isArray(command) ? String(command ?? '') : command.length === 3 && /^-l?c$/.test(command[1]) ? command[2] : command.join(' ')
const textOf = content => Array.isArray(content) ? content.map(b => b?.text || '').join('\n') : ''
// The command a call wants to run outside the sandbox, or nothing when it does not ask
function readEscalation(text) {
  // A script that only patches runs no command, whatever its patch text says
  if (/\bapply_patch\b/.test(text) && !/\bexec_command\b/.test(text)) return null
  // Quotes escaped inside a script's own string are a patch's text, not the call's setting
  if (!/sandbox_permissions["']?\s*:\s*["']require_escalated["']/.test(text)) return null
  const quoted = /"?\b(?:cmd|command)"?\s*:\s*("(?:\\.|[^"\\])*")/.exec(text)?.[1]
  try { return { command: JSON.parse(quoted) } } catch { return { command: '' } }
}
// Why a turn failed, from the error on its last line; errors on the way are not logged, and one the person stopped has none
function readFailure({ error, reason }) {
  if (!error) return reason === 'budget_limited' ? 'limit' : ''
  if (/usage_limit|spend_limit|session_budget/.test(JSON.stringify(error.codex_error_info ?? ''))) return 'limit'
  return /model_not_found/.test(JSON.stringify([error.codex_error_info, error.message])) ? 'model' : 'error'
}
const endTurn = ({ payload, timestamp }) => ({ type: 'system', subtype: 'turn_duration', timestamp, stopped: readFailure(payload), isCancelled: payload.type === 'turn_aborted' && !readFailure(payload) })
// The latest reset among the limits that are used up
const readResetsAt = (limits, at) => Math.max(0, ...[limits.primary, limits.secondary].filter(w => w?.used_percent >= 100).map(w => w.resets_at * 1000).filter(ms => isPlausibleReset(ms, at)))
const parse = text => { try { return JSON.parse(text) } catch { return {} } }
// Waiting on a teammate and briefing one are not commands
const STEPS = { spawn_agent: { name: 'Agent', kind: 'team', text: 'Briefing a teammate' }, wait_agent: { name: 'TaskOutput', kind: 'team', text: 'Waiting for the team' } }
const diffLines = (diff, mark) => String(diff || '').split('\n').filter(l => l[0] === mark).map(l => l.slice(1)).join('\n')

// One per log: it remembers the model and folder that later lines leave out
export function createReader() {
  // Only a chat set to ask the person can be waiting on them
  let model = '', effort = '', folder = '', isAskingPerson = true
  const questions = new Set()
  let resetsAt = 0
  // Every turn this can read ends items; one that ended without any, or a line of an unknown kind, is another format
  let hasItem = false, isStrange = false
  // Read from the middle of a log, the start of the turn may be in the part left out
  let isTurnUnseen = false
  function toRows(row) {
    const isItem = row.type === 'response_item' || (row.type === 'event_msg' && row.payload?.type === 'item_completed')
    if (['task_started', 'task_complete', 'turn_aborted'].includes(row.payload?.type) && row.type === 'event_msg') {
      const wasUnseen = isTurnUnseen
      isTurnUnseen = false
      // Its items were not seen, so this end says nothing about the format
      if (wasUnseen && row.payload.type !== 'task_started') return [endTurn(row)]
    }
    if (!isTurnUnseen || !isItem) return toEvents(row)
    isTurnUnseen = false
    return [{ type: 'system', subtype: 'turn_start', timestamp: row.timestamp }, ...toEvents(row)]
  }
  function toEvents(row) {
    if (!KNOWN_LINES.has(row.type)) isStrange = true
    const p = row.payload || {}, timestamp = row.timestamp
    const said = (content, extra = {}) => ({ type: 'assistant', timestamp, cwd: folder, effort, message: { model, content, ...extra } })
    const at = ms => ms ? new Date(ms).toISOString() : timestamp
    // A command or an edit is logged once, when it has ended: its call and its result come together
    const pair = (id, name, input, output, isError, item) => [
      { ...said([{ type: 'tool_use', id, name, input }]), timestamp: at(item.started_at_ms), cwd: asFolder(p.item.cwd) || folder },
      { type: 'user', timestamp: at(item.completed_at_ms), cwd: asFolder(p.item.cwd) || folder, message: { content: [{ type: 'tool_result', tool_use_id: id, content: output, is_error: isError }] } },
    ]
    if (row.type === 'turn_context') {
      model = p.model || model; effort = p.effort || ''; folder = asFolder(p.cwd) || folder
      isAskingPerson = (p.approvals_reviewer || 'user') === 'user' && p.approval_policy !== 'never'
      return [said([])]
    }
    if (row.type === 'response_item') {
      // Commands run inside a script or a call that is logged before they are, so it stands for them meanwhile
      if (p.type === 'function_call' && p.name === 'request_user_input') {
        questions.add(p.call_id)
        return [said([{ type: 'tool_use', id: p.call_id, name: 'AskUserQuestion', input: parse(p.arguments) }])]
      }
      if (p.type === 'function_call' && p.name === 'update_plan') return [{ type: 'plan', timestamp, items: parse(p.arguments)?.plan }]
      if (p.type === 'custom_tool_call' || p.type === 'function_call') {
        const escalation = isAskingPerson && p.name !== 'apply_patch' && readEscalation(String(p.input ?? p.arguments ?? ''))
        const step = STEPS[p.name] || { name: 'Bash', kind: 'terminal', text: p.name === 'exec' ? 'Running a script' : 'Running a command' }
        // More rights for one command, which Paseo does not pass on
        const isWidened = /\bwith_additional_permissions\b/.test(String(p.input ?? p.arguments ?? ''))
        return [{ type: 'step-started', timestamp, id: p.call_id, ...step, ...(escalation && { isEscalated: true, command: escalation.command }), ...(isWidened && { isWidened }) }]
      }
      if (p.type !== 'custom_tool_call_output' && p.type !== 'function_call_output') return []
      if (!questions.delete(p.call_id)) return [{ type: 'step-ended', timestamp, id: p.call_id }]
      return [{ type: 'user', timestamp, message: { content: [{ type: 'tool_result', tool_use_id: p.call_id, content: '' }] } }]
    }
    if (row.type !== 'event_msg') return []
    if (p.type === 'task_started') return [{ type: 'system', subtype: 'turn_start', timestamp }]
    isStrange ||= p.type === 'task_complete' && !hasItem
    if (p.type === 'task_complete' || p.type === 'turn_aborted') return [{ ...endTurn(row), resetsAt }]
    if (p.type === 'token_count') {
      if (p.rate_limits) resetsAt = readResetsAt(p.rate_limits, Date.parse(timestamp))
      const last = p.info?.last_token_usage, total = p.info?.total_token_usage
      if (!last) return []
      const cached = last.cached_input_tokens || 0
      // Repeated lines carry the same total, so they count once; input here includes what was cached
      return [said([], { id: `codex:${total?.total_tokens}`, usage: { input_tokens: Math.max(0, (last.input_tokens || 0) - cached), cache_read_input_tokens: cached, output_tokens: last.output_tokens || 0 } })]
    }
    const item = p.type === 'item_completed' && p.item
    if (!item) return []
    hasItem = true
    if (item.type === 'UserMessage') return [{ type: 'user', timestamp, origin: { kind: 'human' }, message: { content: textOf(item.content) } }]
    // A question it goes on without, which no later answer takes back
    if (item.type === 'AgentMessage' && item.delivery === 'async' && item.questions?.length) return [{ type: 'asked-meanwhile', timestamp, text: textOf(item.content) }]
    if (item.type === 'AgentMessage') return [said([{ type: 'text', text: textOf(item.content) }], item.phase === 'final_answer' ? { stop_reason: 'end_turn' } : {})]
    if (item.type === 'CommandExecution') {
      const isError = item.exit_code !== 0, output = String(item.aggregated_output || '')
      // A refused command has no exit code, and must not read as a failed check
      return pair(item.id, 'Bash', { command: commandOf(item.command) }, isError && Number.isInteger(item.exit_code) ? `Exit code ${item.exit_code}\n${output}` : output, isError, p)
    }
    if (item.type === 'FileChange') return Object.entries(item.changes || {}).flatMap(([file, change], i) => {
      const isNew = change?.type === 'add'
      const input = isNew ? { file_path: file, content: change.content } : { file_path: file, old_string: diffLines(change?.unified_diff, '-'), new_string: diffLines(change?.unified_diff, '+') }
      return pair(`${item.id}:${i}`, isNew ? 'Write' : 'Edit', input, '', item.status !== 'completed', p)
    })
    return []
  }
  toRows.isUnreadable = () => isStrange && !hasItem
  toRows.startMidway = () => { isTurnUnseen = true }
  return toRows
}
