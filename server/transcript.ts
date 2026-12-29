// @ts-nocheck
// Follows one live transcript: what somebody is doing now, and whether they are waiting to hear back.
import fs from 'node:fs'
import { describeTool, peekAt } from './describe.ts'
import { clip, findQuestion, isUserQueued, isUserRow, mask, resultText, screenLines } from './text.ts'

const FIRST_READ = 1024 * 1024
const LOG_SIZE = 40
const MINUTE = 60_000
// Bash is stopped or moved to the background after 10 minutes at most, so 15 is never an honest run
const SHELL_LIMIT = 15 * MINUTE
const TOOL_LIMIT = 10 * MINUTE
// These take as long as the work or the person they wait for
const OPEN_ENDED = new Set(['Agent', 'Task', 'TaskOutput', 'Monitor', 'AskUserQuestion', 'ExitPlanMode', 'Workflow'])
// Refused or cancelled calls say nothing about whether the work itself is failing
const REFUSED = /^(<tool_use_error>|Cancelled)|requires? approval|requested permissions|permission (for|to)|denied by|user (doesn't want|answered)/i
// A shell command that ran and failed says its exit code; a refusal or a permission notice does not
const isFailure = (name, text, decision) => decision !== 'reject' && (name === 'Bash' ? /^Exit code \d|timed out/.test(text) : !REFUSED.test(text))

function limitOf(name, input = {}) {
  if (OPEN_ENDED.has(name) || input.run_in_background) return Infinity
  return name === 'Bash' ? Math.max(SHELL_LIMIT, (Number(input.timeout) || 0) + 5 * MINUTE) : TOOL_LIMIT
}

export class Transcript {
  constructor(file) {
    this.file = file; this.reset()
  }
  // Also used when the log was cut short or swapped for another: nothing read before still holds
  reset() {
    this.offset = -1; this.rest = Buffer.alloc(0)
    this.pending = new Map(); this.seen = new Set(); this.log = []
    this.last = null; this.model = ''; this.tools = 0
    // said is the latest text of this turn; ask is a question from an earlier turn that nobody answered
    this.said = null; this.ask = null; this.isEnded = false; this.streak = 0; this.streakAt = 0; this.lastAt = 0
  }
  refresh(isSidechainFile) {
    let stat
    try { stat = fs.statSync(this.file) } catch { return this }
    this.mtime = stat.mtimeMs; this.born = stat.birthtimeMs
    let skipPartial = false
    if (this.offset >= 0 && (stat.size < this.offset || stat.ino !== this.ino)) this.reset()
    this.ino = stat.ino
    if (this.offset < 0) {
      this.offset = Math.max(0, stat.size - FIRST_READ); this.rest = Buffer.alloc(0)
      skipPartial = this.offset > 0
    }
    if (stat.size === this.offset) return this
    const buf = Buffer.alloc(stat.size - this.offset)
    const fd = fs.openSync(this.file, 'r')
    let got
    try { got = fs.readSync(fd, buf, 0, buf.length, this.offset) } finally { fs.closeSync(fd) }
    this.offset += got
    let data = Buffer.concat([this.rest, buf.subarray(0, got)])
    if (skipPartial) data = data.subarray(data.indexOf(10) + 1)
    const end = data.lastIndexOf(10)
    this.rest = Buffer.from(data.subarray(end + 1))
    if (end < 0) return this
    for (const line of data.subarray(0, end).toString('utf8').split('\n')) {
      // A row in a shape this does not know is skipped, never fatal
      try {
        const row = JSON.parse(line)
        if (!row.isSidechain || isSidechainFile) this.take(row)
      } catch { /* not JSON, or not as expected */ }
    }
    return this
  }
  note(entry) { this.log.push(entry); if (this.log.length > LOG_SIZE) this.log.shift() }
  startTool(id, name, input, at) {
    if (!id || this.seen.has(id)) return
    this.seen.add(id); this.tools++
    this.said = null; this.isEnded = false
    const doing = { ...describeTool(name, input), at, id, state: 'running', peek: peekAt(name, input), name, input, limit: limitOf(name, input) }
    this.pending.set(id, doing); this.last = doing; this.note(doing)
  }
  // A new prompt ends the turn before it: what was asked there stays open until the person writes
  startTurn(isFromUser) {
    if (isFromUser) this.ask = null
    else if (this.said && findQuestion(this.said.text)) this.ask = this.said
    this.said = null; this.isEnded = false
  }
  question(isTurnOver) { return isTurnOver && this.said && findQuestion(this.said.text) ? this.said : this.ask }
  take(row) {
    const at = Date.parse(row.timestamp) || Date.now()
    if (row.type === 'call-started') return this.startTool(row.toolUseId, row.name, row.input, at)
    if (row.type === 'attachment' && row.attachment?.type === 'queued_command') return this.startTurn(isUserQueued(row.attachment))
    const content = row.message?.content
    if (row.type === 'assistant' && Array.isArray(content)) {
      this.lastAt = at
      if (row.message.model && !row.message.model.startsWith('<')) this.model = row.message.model
      for (const b of content) {
        if (b.type === 'tool_use') this.startTool(b.id, b.name, b.input, at)
        else if (b.type === 'text' && b.text.trim()) {
          this.note({ kind: 'say', text: clip(mask(b.text), 400), at })
          this.said = { text: b.text, at }; this.isEnded = row.message.stop_reason === 'end_turn'
        }
      }
    } else if (row.type === 'user') {
      this.lastAt = at
      const results = Array.isArray(content) ? content.filter(b => b.type === 'tool_result') : []
      for (const b of results) {
        const doing = this.pending.get(b.tool_use_id)
        if (doing) {
          doing.state = b.is_error ? 'failed' : 'ok'; doing.took = at - doing.at
          if (doing.peek) doing.peek.out = screenLines(resultText(b.content), 9, doing.peek.isShell)
          if (!b.is_error) this.streak = 0
          else if (isFailure(doing.name, resultText(b.content), row.permissionDecision?.decision)) { this.streak++; this.streakAt = at }
        }
        this.pending.delete(b.tool_use_id)
      }
      if (results.length) return
      const isFromUser = isUserRow(row)
      this.startTurn(isFromUser)
      if (isFromUser || typeof content === 'string') this.pending.clear()
    } else if (row.type === 'system' && row.subtype === 'turn_duration') this.pending.clear()
  }
  current() { return [...this.pending.values()].at(-1) }
}

const transcripts = new Map()
export function follow(file, isSide) {
  if (!transcripts.has(file)) transcripts.set(file, new Transcript(file))
  return transcripts.get(file).refresh(isSide)
}
