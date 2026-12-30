// @ts-nocheck
// Lays one finished answer out for reading: an intro and sections of plain blocks, with no markup left in them.
import { BOLD, mask, maskCells, readHead } from './text.ts'

const LONGEST = 40_000, MOST_SECTIONS = 40, MOST_BLOCKS = 200, MOST_ROWS = 50, MOST_COLUMNS = 8

const LINK = /`[^`\n]+`|!?\[([^\]\n]{0,1000})\]\([^)\s]{0,2000}(?:[ \t]+"[^"\n]{0,200}")?\)/g
const CODE = /(?<!`)`+([^`\n]+)`+/g
const UNDERLINED = /(?<![\w_])__(?=\S)([^\n]{0,1000}?\S)__(?![\w_])/g
const dropMarks = s => s.replace(/(?<![\w/*\\])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w/*])/g, '$1').replace(/(?<![\w/\\])_(?=[^\s_])([^_\n]*[^\s_])_(?![\w/])/g, '$1').replace(/\\([*_`#|~])/g, '$1')

// Cuts text at each match, calling onMatch for what matched and onRest for what stands between
function splitBy(text, matches, onMatch, onRest) {
  let from = 0
  for (const m of matches) {
    if (m.index < from) continue
    if (m.index > from) onRest(text.slice(from, m.index), from)
    onMatch(m); from = m.index + m[0].length
  }
  if (from < text.length) onRest(text.slice(from), from)
}

function readSpans(raw) {
  // Links keep their words only
  const text = raw.replace(LINK, (all, label) => label === undefined ? all : label), spans = []
  const add = (text, style) => {
    if (!text) return
    if (spans.at(-1)?.style === style) spans.at(-1).text += text; else spans.push({ text, style })
  }
  const addPlain = (part, style) => splitBy(part, part.matchAll(CODE), m => add(m[1], 'code'), rest => add(dropMarks(rest), style))
  // Marks inside code are not marks
  const seen = text.replace(CODE, (all, inner) => all.replace(inner, () => 'x'.repeat(inner.length)))
  const bold = [...seen.matchAll(BOLD), ...seen.matchAll(UNDERLINED)].sort((a, b) => a.index - b.index)
  splitBy(text, bold, m => addPlain(text.slice(m.index + 2, m.index + m[0].length - 2), 'strong'), rest => addPlain(rest, 'plain'))
  // A secret that only shows once the marks are gone takes the marks with it
  const whole = joinSpans(spans), masked = mask(whole)
  return masked === whole ? spans.map(s => ({ ...s, text: mask(s.text) })) : [{ text: masked, style: 'plain' }]
}
const joinSpans = spans => spans.map(s => s.text).join('')
const readPlain = text => joinSpans(readSpans(text)).trim()

// The lines of the answer, each code block as one piece; a block never closed goes on to the end
function splitCode(text) {
  const parts = []
  let open = null
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[ \t]{0,3}(?:>[ \t]?)+/, ''), isQuoted = line !== raw
    if (open && open.isQuoted && !isQuoted) open = null
    if (open) {
      const inner = open.isQuoted ? line : raw, end = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(inner)?.[1]
      if (end && end[0] === open.mark[0] && end.length >= open.mark.length) open = null
      else open.lines.push(inner.startsWith(open.indent) ? inner.slice(open.indent.length) : inner.trimStart())
      continue
    }
    const start = /^([ \t]*)(`{3,}|~{3,})([^`\n]*)$/.exec(line)
    if (!start) { parts.push(line); continue }
    open = { indent: start[1], mark: start[2], isQuoted, lines: [], language: start[3].trim().split(/\s/)[0].slice(0, 30) }
    parts.push(open)
  }
  return parts
}

const readHash = line => /^[ \t]{0,3}#{1,6}[ \t]+(\S.*)$/.exec(line)?.[1].trimEnd().replace(/[ \t]#+$/, '')
const readBold = line => /^(?:\*\*([^*]{1,200})\*\*|__([^_]{1,200})__):?$/.exec(line.trim())?.slice(1).find(Boolean)?.trim().replace(/:$/, '')
const readItem = line => { const m = /^([ \t]*)([-*+•]|\d{1,4}[.)])[ \t]+(\S.*)$/.exec(line); return m && { indent: m[1].replace(/\t/g, '    ').length, number: /^\d/.test(m[2]) ? parseInt(m[2], 10) : null, mark: m[2], text: m[3] } }
const isLine = line => /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)
const readCells = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/)
const isTableRule = line => typeof line === 'string' && line.includes('|') && readCells(line).every(c => /^[ \t]*:?-+:?[ \t]*$/.test(c))
const isTable = (line, next) => typeof line === 'string' && line.includes('|') && isTableRule(next) && readCells(line).length === readCells(next).length

function readTable(lines) {
  const [top, ...rows] = lines.map(l => readCells(l).map(readPlain)), head = readHead(top)
  const fit = cells => [...cells, ...Array(top.length).fill('')].slice(0, Math.min(top.length, MOST_COLUMNS)).map(c => c.trim())
  const isCut = top.length > MOST_COLUMNS || rows.length > MOST_ROWS || rows.some(r => r.length > top.length)
  return { isCut, block: { kind: 'table', head: fit(maskCells(top, null, true)), rows: rows.slice(0, MOST_ROWS).map(r => fit(maskCells(r, head))) } }
}

// A nested item stays with the one above it, on a line of its own
function readList(parts, from) {
  const first = readItem(parts[from]), items = []
  let i = from
  for (; i < parts.length; i++) {
    const line = parts[i]
    if (typeof line !== 'string') break
    if (!line.trim()) {
      const next = typeof parts[i + 1] === 'string' && !isLine(parts[i + 1]) && readItem(parts[i + 1])
      if (next && (next.indent > first.indent + 1 || (next.number === null) === (first.number === null))) continue
      break
    }
    if (isLine(line) || readHash(line) || isTable(line, parts[i + 1])) break
    const item = readItem(line)
    if (item && items.length && item.indent > first.indent + 1) items.at(-1).push(`${item.number === null ? '–' : item.mark} ${item.text}`)
    else if (item && (item.number === null) === (first.number === null)) items.push([item.text])
    else if (item) break
    else if (readBold(line) && !/^[ \t]/.test(line)) break
    else items.at(-1).push(line.trim())
  }
  return { next: i, block: { kind: 'list', isOrdered: first.number !== null, start: first.number ?? 1, items: items.map(lines => readSpans(lines.join('\n'))) } }
}

export function layOut(raw) {
  // Hidden in the whole text first, as a cut or a split could take a secret from its name
  const whole = mask(String(raw ?? '').replace(/\r\n?/g, '\n')).trim(), intro = [], sections = []
  let isCut = whole.length > LONGEST, count = 0, isFull = false
  const parts = splitCode(whole.slice(0, LONGEST).replace(/[\uD800-\uDBFF]$/, ''))
  const isHashed = parts.some(p => typeof p === 'string' && readHash(p))
  const readTitle = line => isHashed ? readHash(line) : readBold(line)
  const add = block => { if (count++ < MOST_BLOCKS) (sections.at(-1)?.blocks || intro).push(block); else isFull = true }
  let i = 0
  while (i < parts.length && !isFull) {
    const part = parts[i]
    if (typeof part !== 'string') { add({ kind: 'code', language: part.language, text: mask(part.lines.join('\n')) }); i++; continue }
    if (!part.trim() || isLine(part)) { i++; continue }
    const title = readTitle(part)
    if (title) {
      if (sections.length === MOST_SECTIONS) { isFull = true; break }
      sections.push({ title: readPlain(title) || title, blocks: [] }); i++; continue
    }
    if (isTable(part, parts[i + 1])) {
      let end = i + 2
      while (typeof parts[end] === 'string' && parts[end].includes('|')) end++
      const table = readTable([part, ...parts.slice(i + 2, end)])
      isCut ||= table.isCut; add(table.block); i = end; continue
    }
    if (readItem(part)) { const list = readList(parts, i); add(list.block); i = list.next; continue }
    const lines = []
    do lines.push(parts[i++].trim())
    while (typeof parts[i] === 'string' && parts[i].trim() && !isLine(parts[i]) && !readTitle(parts[i]) && !readItem(parts[i]) && !isTable(parts[i], parts[i + 1]))
    add({ kind: 'text', spans: readSpans(lines.join('\n')) })
  }
  return { isCut: isCut || isFull, intro, sections }
}
