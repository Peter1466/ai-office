// @ts-nocheck
// Follows one live transcript: what somebody is doing now, and whether they are waiting to hear back.
import fs from 'node:fs'
import { createReader, isCodexLog } from './codex.ts'
import { describeTool, peekAt } from './describe.ts'
import { readReset } from './reset.ts'
import { Steps } from './steps.ts'
import { clip, findQuestion, isCommandRow, isUserQueued, isUserRow, mask, readAsk, resultText, screenLines, plainWords } from './text.ts'

const FIRST_READ = 1024 * 1024
// How many such parts are searched back for what a long log says earlier
const BACK_PARTS = 16
const LOG_SIZE = 40
const MINUTE = 60_000
// Bash is stopped or moved to the background after 10 minutes at most, so 15 is never an honest run
const SHELL_LIMIT = 15 * MINUTE
const TOOL_LIMIT = 10 * MINUTE
// A retry with nothing after it for this long may be a dead chat, which the stuck and stopped rules tell
const RETRY_HOLDS = 15 * MINUTE
// These take as long as the work or the person they wait for
const OPEN_ENDED = new Set(['Agent', 'Task', 'TaskOutput', 'Monitor', 'AskUserQuestion', 'ExitPlanMode', 'Workflow'])
// Rows Claude keeps beside the chat; a new one can start with dozens, so they say nothing about the format
export const BOOKKEEPING = new Set(['agent-name', 'agent-setting', 'ai-title', 'api-request', 'api-request-blob', 'api-request-route', 'api-request-shape', 'artifact-autoreact-ledger',
  'artifact-comment-monitor', 'atis-latch', 'attachment', 'continued-in', 'cost-state', 'custom-title', 'file-history-delta', 'file-history-snapshot', 'frame-link', 'isolation-latch',
  'last-prompt', 'mode', 'permission-mode', 'pr-link', 'progress', 'queue-operation', 'relocated', 'session-owner', 'summary', 'system', 'tools-used'])
const UNREAD_ROWS = 20
// Claude writes this row only once its retries are over; a rate limit that is "API Error" is the provider's own trouble
const readFailure = ({ error, message }) => error === 'authentication_failed' ? 'login' : error === 'model_not_found' ? 'model' : error === 'billing_error' || (error === 'rate_limit' && !/^API Error/.test(resultText(message.content))) ? 'limit' : 'error'
// The answer ends before its end, and nothing goes on by itself
const CUT_OFF = new Set(['max_tokens', 'model_context_window_exceeded', 'refusal'])
const isTalk = row => ((row.type === 'user' || row.type === 'assistant') && row.message?.content != null) || row.type === 'call-started'
// A shell command that ran and failed says its exit code; a refusal or a permission notice does not

function limitOf(name, input = {}) {
  if (OPEN_ENDED.has(name) || input.run_in_background) return Infinity
  return name === 'Bash' ? Math.max(SHELL_LIMIT, (Number(input.timeout) || 0) + 5 * MINUTE) : TOOL_LIMIT
}

// The last line before end that pick makes something of
function findBack(fd, end, pick) {
  let carry = Buffer.alloc(0)
  for (let to = end, left = BACK_PARTS; to > 0 && left; left--) {
    const from = Math.max(0, to - FIRST_READ), part = Buffer.alloc(to - from)
    fs.readSync(fd, part, 0, part.length, from)
    const data = Buffer.concat([part, carry]), cut = from ? data.indexOf(10) + 1 : 0
    to = from
    if (from && !cut) { carry = data; continue }
    const lines = data.subarray(cut).toString('utf8').split('\n')
    for (let i = lines.length - 1; i >= 0; i--) { const found = pick(lines[i]); if (found) return found }
    carry = data.subarray(0, cut)
  }
}

// Shorter answers are read where they are
const WORTH_READING = 600
const findLong = row => row.type === 'assistant' && Array.isArray(row.message?.content) && !row.message.model?.startsWith('<') ? row.message.content.findLast(b => b.type === 'text' && b.text.trim().length >= WORTH_READING) : null

// "yes" or "go on" says little, so the last longer request is kept beside it
const SHORT_ASK = 25
const isEnough = asks => asks.at(-1)?.text.length >= SHORT_ASK
const SPOKEN_KEPT = 8
const keepAsks = asks => isEnough(asks) ? asks.slice(-1) : [asks.findLast(a => a.text.length >= SHORT_ASK), asks.at(-1)].filter(Boolean)
const askOf = row => row.type === 'user' && (isUserRow(row) || isCommandRow(row)) ? readAsk(row.message.content) : row.type === 'attachment' && row.attachment?.type === 'queued_command' && isUserQueued(row.attachment) ? readAsk(row.attachment.prompt) : ''

export class Transcript {
  constructor(file) {
    this.file = file; this.reset()
  }
  // Also used when the log was cut short or swapped for another: nothing read before still holds
  reset() {
    this.offset = -1; this.rest = Buffer.alloc(0)
    this.pending = new Map(); this.seen = new Set(); this.log = []
    this.last = null; this.model = ''; this.effort = ''; this.tools = 0
    // The folder of the latest row, which for a teammate can be a worktree of their own
    this.cwd = ''
    // said is the latest text of this turn; ask is a question from an earlier turn that nobody answered
    this.said = null; this.ask = null; this.isEnded = false; this.lastAt = 0
    // The newest messages of its own, of any turn, for a recap
    this.spoken = []
    // The last finished answer, which only the person's next message ends
    this.final = null
    // The last one worth opening in the reader, also from the middle of the work; it stays until a newer long one
    this.long = null; this.searchFrom = 0
    // The last request of the person, and the longer one before it when it is only a word or two
    this.asks = []; this.askFrom = 0
    this.steps = new Steps()
    // Why the last turn did not finish: "error", "limit", "login" or "model", and since when
    this.stopped = ''; this.stoppedAt = 0
    // When the usage limit it stopped at resets; 0 when the log does not say
    this.resetsAt = 0
    // The last thing done since the person wrote, which is what a turn without a written answer leaves
    this.workedAt = 0
    // Codex logs no busy flag, so its turns are followed here
    this.isBusy = false; this.isDone = false; this.rowAt = 0
    // Somebody stopped it, and nothing was asked of it since
    this.wasInterrupted = false
    // The API did not answer the latest requests: since the first retry, until anything else is logged
    this.retry = null
    this.strangeRows = 0
    this.translate = isCodexLog(this.file) ? createReader() : null
  }
  refresh(isSidechainFile) {
    let stat
    try { stat = fs.statSync(this.file) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      this.isGone = true
      return this
    }
    this.isGone = false
    this.mtime = stat.mtimeMs; this.born = stat.birthtimeMs
    let skipPartial = false
    if (this.offset >= 0 && (stat.size < this.offset || stat.ino !== this.ino)) this.reset()
    this.ino = stat.ino
    if (this.offset < 0) {
      this.offset = Math.max(0, stat.size - FIRST_READ); this.rest = Buffer.alloc(0)
      skipPartial = this.offset > 0
    }
    if (stat.size === this.offset) return this
    const buf = Buffer.alloc(Math.min(stat.size - this.offset, FIRST_READ))
    const fd = fs.openSync(this.file, 'r')
    // The unfinished line, joined only once its end is read
    let held = [this.rest]
    try {
      let got
      // Piece by piece, so a log that grew a lot is never held whole
      do {
        got = fs.readSync(fd, buf, 0, Math.min(buf.length, stat.size - this.offset), this.offset)
        let context
        if (skipPartial && this.translate) context = findBack(fd, this.offset + buf.indexOf(10) + 1, line => line.includes('"type":"turn_context"') && line)
        if (skipPartial) this.searchFrom = this.askFrom = this.offset + buf.indexOf(10) + 1
        this.offset += got
        const piece = buf.subarray(skipPartial ? buf.subarray(0, got).indexOf(10) + 1 : 0, got), end = piece.lastIndexOf(10)
        if (skipPartial && this.translate) { this.readLine(context, isSidechainFile); this.translate.startMidway() }
        skipPartial = false
        if (end < 0) { held.push(Buffer.from(piece)); continue }
        const whole = Buffer.concat([...held, piece.subarray(0, end)])
        held = [Buffer.from(piece.subarray(end + 1))]
        for (const line of whole.toString('utf8').split('\n')) this.readLine(line, isSidechainFile)
      } while (got && this.offset < stat.size)
    } finally { fs.closeSync(fd); this.rest = Buffer.concat(held) }
    return this
  }
  // The last long answer, looked for once in the part of the log that the first reading skipped
  findLong() {
    const end = this.searchFrom; this.searchFrom = 0
    if (this.long || !end) return this.long
    const translate = this.translate && createReader()
    const pick = line => {
      if (line.length < WORTH_READING || !line.includes(translate ? 'AgentMessage' : '"type":"assistant"')) return null
      try {
        const row = JSON.parse(line), found = (translate ? translate(row) : [row]).filter(one => !one.isSidechain).map(findLong).findLast(Boolean)
        return found && { text: found.text, at: Date.parse(row.timestamp) || this.mtime }
      } catch { return null }
    }
    try { const fd = fs.openSync(this.file, 'r'); try { this.long = findBack(fd, end, pick) || null } finally { fs.closeSync(fd) } } catch { /* gone since the reading */ }
    return this.long
  }
  // The same for the last request; on the way back the first long enough one ends the search
  findAsks() {
    const end = this.askFrom; this.askFrom = 0
    if (isEnough(this.asks) || this.asks.length > 1 || !end) return this.asks
    const translate = this.translate && createReader(), found = []
    const pick = line => {
      if (!line.includes(translate ? 'UserMessage' : '"type":"user"') && !line.includes('"queued_command"')) return false
      try {
        const row = JSON.parse(line), at = Date.parse(row.timestamp) || this.mtime
        for (const one of translate ? translate(row) : [row]) { const text = !one.isSidechain && askOf(one); if (text) found.unshift({ text, at }) }
      } catch { /* not JSON, or not as expected */ }
      return found.some(a => a.text.length >= SHORT_ASK)
    }
    try { const fd = fs.openSync(this.file, 'r'); try { findBack(fd, end, pick) } finally { fs.closeSync(fd) } } catch { /* gone since the reading */ }
    return this.asks = keepAsks([...found, ...this.asks])
  }
  // A row in a shape this does not know is skipped, never fatal
  readLine(line, isSidechainFile) {
    try {
      const row = this.parseRow(line)
      this.rowAt = Date.parse(row.timestamp) || this.rowAt
      for (const one of this.translate ? this.translate(row) : [row]) if (!one.isSidechain || isSidechainFile) this.take(one)
    } catch { /* not JSON, or not as expected */ }
  }
  // Counts what could be a message and is not one in a shape known here, since the last that was. A tool's result says nothing of the agent's own rows
  parseRow(line) {
    let row
    try { row = JSON.parse(line) } catch (error) { this.strangeRows += line.trim() ? 1 : 0; throw error }
    if (isTalk(row)) { if (row.type !== 'user' || isUserRow(row)) this.strangeRows = 0 }
    else if (!BOOKKEEPING.has(row?.type)) this.strangeRows++
    return row
  }
  // A turn the process was killed in is never ended in the log, and the chat opened again is not in it
  dropTurnBefore(at) {
    if (this.rowAt >= at || !(this.isBusy || this.pending.size)) return this
    this.isBusy = false; this.pending.clear(); this.said = null; this.workedAt = 0
    return this
  }
  note(entry) { this.log.push(entry); if (this.log.length > LOG_SIZE) this.log.shift() }
  startTool(id, name, input, at) {
    if (!id || this.seen.has(id)) return
    this.seen.add(id); this.tools++
    if (name === 'TodoWrite') this.steps.take(input?.todos, at); else if (name === 'TaskUpdate') this.steps.changeTask(input, at)
    this.said = null; this.isEnded = false; this.isDone = false
    const doing = { ...describeTool(name, input), at, id, state: 'running', peek: peekAt(name, input), name, input, limit: limitOf(name, input) }
    this.pending.set(id, doing); this.last = doing; this.note(doing)
  }
  // A new prompt ends the turn before it: what was asked there stays open until the person writes
  startTurn(isFromUser) {
    if (isFromUser) { if (this.isEnded || this.isDone) this.steps.startOver(); else this.steps.pause() }
    // A command such as /usage, or a notification, goes on with nothing, so a stop stays
    if (isFromUser) { this.ask = this.final = null; this.workedAt = 0; this.stopped = '' }
    else if (this.said && findQuestion(this.said.text)) this.ask = this.said
    this.said = null; this.isEnded = false; this.wasInterrupted = false
  }
  // The same stop again, with nothing done in between, is still that stop. An answer from before is not what this turn came to
  stop(why, at, resetsAt = 0) { if (this.stopped !== why) this.stoppedAt = at; this.stopped = why; this.resetsAt = why === 'limit' ? resetsAt : 0; this.said = this.final = null; this.isEnded = false }
  // What a turn that is over came to, in words or without any
  get outcome() { return this.final || (this.workedAt && !this.stopped ? this.said || { text: '', at: this.workedAt } : null) }
  question(isTurnOver) { return isTurnOver && this.said && findQuestion(this.said.text) ? this.said : this.ask }
  readRetry(now) {
    if (!this.retry || now - this.retry.seenAt > RETRY_HOLDS) return null
    const { seenAt, ...shown } = this.retry
    return shown
  }
  take(row) {
    const at = Date.parse(row.timestamp) || Date.now(), asked = askOf(row)
    if (row.type === 'user' || row.type === 'assistant' || row.subtype === 'turn_duration') this.retry = null
    // Only numbers and the flag are kept: the error itself may hold a request id or a URL
    if (row.type === 'system' && row.subtype === 'api_error') return this.retry = { at: this.retry?.at ?? at, seenAt: at, attempt: Number(row.retryAttempt) || 0, max: Number(row.maxRetries) || 0, isOffline: row.error?.isNetworkDown === true }
    if (asked) this.asks = keepAsks([...this.asks, { text: asked, at }])
    if (row.cwd && typeof row.cwd === 'string') this.cwd = row.cwd
    // Shown as what is happening, but not a step of its own: the commands inside are counted
    if (row.type === 'step-started') {
      this.isBusy = true; this.said = null; this.isEnded = false; this.isDone = false
      const { id, kind, text, name, isEscalated, isWidened, command } = row, peek = command ? peekAt('Bash', { command }) : undefined
      return this.pending.set(id, { kind, text, at, id, state: 'running', peek, name, input: {}, limit: OPEN_ENDED.has(name) ? Infinity : SHELL_LIMIT, isEscalated, isWidened })
    }
    if (row.type === 'plan') return this.steps.take(row.items, at)
    if (row.type === 'step-ended') return this.pending.delete(row.id)
    if (row.type === 'asked-meanwhile') { this.ask = { text: row.text, at }; return this.note({ kind: 'say', text: clip(mask(plainWords(row.text)), 400), at }) }
    if (row.type === 'system' && row.subtype === 'turn_start') { this.isBusy = true; this.isDone = false; this.stopped = ''; return this.pending.clear() }
    if (row.type === 'call-started') return this.startTool(row.toolUseId, row.name, row.input, at)
    if (row.type === 'attachment' && row.attachment?.type === 'queued_command') return this.startTurn(isUserQueued(row.attachment))
    const content = row.message?.content
    if (row.type === 'assistant' && Array.isArray(content)) {
      this.lastAt = at
      // Claude writes some answers itself, such as after a stop, and those are nobody's work
      const isOwn = !row.message.model?.startsWith('<')
      if (content.length && isOwn) { this.workedAt = at; this.stopped = '' }
      if (row.message.model && isOwn) { this.model = row.message.model; this.effort = String(row.effort || '') }
      for (const b of content) {
        if (b.type === 'tool_use') this.startTool(b.id, b.name, b.input, at)
        else if (b.type === 'text' && b.text.trim()) {
          this.note({ kind: 'say', text: clip(mask(plainWords(b.text)), 400), at })
          if (!isOwn) continue
          this.steps.announce(b.text, at)
          this.spoken = [...this.spoken, { text: b.text.slice(0, 1000), at }].slice(-SPOKEN_KEPT)
          this.said = { text: b.text, at }; this.isEnded = row.message.stop_reason === 'end_turn'
          if (this.isEnded) this.final = this.said
          if (b === findLong(row)) this.long = this.said
        }
      }
      if (row.isApiErrorMessage || CUT_OFF.has(row.message.stop_reason)) this.stop(readFailure(row), at, readReset(resultText(content), at))
    } else if (row.type === 'user') {
      this.lastAt = at
      const results = Array.isArray(content) ? content.filter(b => b.type === 'tool_result') : []
      for (const b of results) {
        const doing = this.pending.get(b.tool_use_id)
        if (doing) {
          doing.state = b.is_error ? 'failed' : 'ok'; doing.took = at - doing.at
          if (/^(AskUserQuestion|ExitPlanMode)$/.test(doing.name)) this.steps.pause()
          const made = doing.name === 'TaskCreate' && !b.is_error && (row.toolUseResult?.task?.id ?? /#(\d+)/.exec(resultText(b.content))?.[1])
          if (made) this.steps.addTask(made, doing.input, at)
          if (doing.peek) doing.peek.out = screenLines(resultText(b.content), 9, doing.peek.isShell)
        }
        this.pending.delete(b.tool_use_id)
      }
      if (results.length) return
      const isFromUser = isUserRow(row)
      this.startTurn(isFromUser)
      if (isFromUser || typeof content === 'string') this.pending.clear()
      this.wasInterrupted = resultText(content).startsWith('[Request interrupted')
    } else if (row.type === 'system' && row.subtype === 'turn_duration') {
      this.isBusy = false; this.isDone = true; this.pending.clear()
      if (row.stopped) this.stop(row.stopped, at, row.resetsAt)
      // The person ended it, so it came to nothing they do not know
      if (row.isCancelled) { this.said = null; this.workedAt = 0 }
    }
  }
  current() { return [...this.pending.values()].at(-1) }
  get isUnreadable() { return this.translate ? this.translate.isUnreadable() : this.strangeRows >= UNREAD_ROWS }
}

const transcripts = new Map()
// Whether the last look found no file there
export const isLogGone = file => !!transcripts.get(file)?.isGone
export function follow(file, isSide) {
  if (!transcripts.has(file)) transcripts.set(file, new Transcript(file))
  return transcripts.get(file).refresh(isSide)
}
