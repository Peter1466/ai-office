// The row types and fields a tool writes, compared with those of the last look. A new one is worth a note, never an alarm.
import fs from 'node:fs'
import path from 'node:path'
import { KNOWN_LINES } from '../../server/codex.ts'
import { BOOKKEEPING } from '../../server/transcript.ts'

const KNOWN = new URL('./known.json', import.meta.url)
// Names come from the tool, so only what looks like one is passed on
const isName = name => /^[\w.:-]{1,60}$/.test(name)
const listFiles = (folder, isIt) => { try { return fs.readdirSync(folder, { recursive: true }).filter(isIt).map(f => path.join(folder, f)) } catch { return [] } }
const readRows = file => fs.readFileSync(file, 'utf8').split('\n').flatMap(line => { try { return [JSON.parse(line)] } catch { return [] } })

// Of rows the office reads the fields count too; of the others only their type
function* partsOfClaude(row) {
  const isRead = /^(user|assistant)$/.test(row.type) || (row.type === 'system' && row.subtype === 'compact_boundary')
  yield [[row.type, row.subtype].filter(Boolean).join('.'), isRead && row]
  if (row.message) yield [`${row.type}.message`, row.message]
  if (row.message?.usage) yield ['usage', row.message.usage]
  if (Array.isArray(row.message?.content)) for (const block of row.message.content) yield [`block.${block.type}`, block]
}
function* partsOfCodex({ type, payload = {} }) {
  const isRead = /^(session_meta|turn_context)$/.test(type) || /^(task_started|task_complete|token_count|item_completed|function_call|custom_tool_call|function_call_output|custom_tool_call_output)$/.test(payload.type)
  yield [[type, payload.type].filter(Boolean).join('.'), isRead && payload]
  if (payload.item) yield [`item.${payload.item.type}`, payload.item]
  if (payload.info?.last_token_usage) yield ['usage', payload.info.last_token_usage]
}

export function readShapes(tool, home) {
  const shapes = {}, add = ([kind, fields]) => { if (isName(kind)) shapes[kind] = [...new Set([...(shapes[kind] || []), ...Object.keys(fields || {}).filter(isName)])].sort() }
  const logs = listFiles(tool === 'codex' ? path.join(home, 'codex', 'sessions') : path.join(home, 'claude', 'projects'), f => f.endsWith('.jsonl'))
  for (const row of logs.flatMap(readRows)) for (const part of (tool === 'codex' ? partsOfCodex : partsOfClaude)(row)) add(part)
  if (tool === 'claude') {
    for (const file of listFiles(path.join(home, 'claude', 'sessions'), f => f.endsWith('.json'))) add(['open-chat', JSON.parse(fs.readFileSync(file, 'utf8'))])
    for (const file of listFiles(path.join(home, 'claude', 'projects'), f => f.endsWith('.meta.json'))) add(['helper-record', JSON.parse(fs.readFileSync(file, 'utf8'))])
  }
  return Object.fromEntries(Object.entries(shapes).sort(([a], [b]) => a.localeCompare(b)))
}

// Row types the office's reader has no rule for: enough of them in a row make it say that it can't read the log
const TALK = new Set(['user', 'assistant', 'call-started', 'open-chat', 'helper-record', 'usage'])
export const listUnread = (tool, shapes) => [...new Set(Object.keys(shapes).filter(kind => !/^(block|item)\./.test(kind)).map(kind => kind.split('.')[0]))]
  .filter(type => !TALK.has(type) && !(tool === 'codex' ? KNOWN_LINES : BOOKKEEPING).has(type)).map(type => `the reader has no rule for: ${type}`)

export function compareShapes(was, is) {
  return Object.keys({ ...was, ...is }).sort().flatMap(kind => !was[kind] ? [`new: ${kind}`] : !is[kind] ? [`gone: ${kind}`]
    : [...is[kind].filter(f => !was[kind].includes(f)).map(f => `new: ${kind}.${f}`), ...was[kind].filter(f => !is[kind].includes(f)).map(f => `gone: ${kind}.${f}`)])
}
export const readKnown = () => { try { return JSON.parse(fs.readFileSync(KNOWN, 'utf8')) } catch { return {} } }
export const writeKnown = known => fs.writeFileSync(KNOWN, JSON.stringify(known, null, 1).replace(/\[\n\s+([^\]]*?)\n\s+\]/g, (_, list) => `[${list.replace(/\n\s+/g, ' ')}]`) + '\n')
