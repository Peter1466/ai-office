// The reader: one finished answer, laid out for reading in place of the panel or the card it was opened from.
import { $, set, office, send, canChat, openChat } from './state.js'
import { el, press, fillAge } from './inbox.js'
import { showcaseAnswer } from './demo.mjs'
import { closeRecap } from './recap.js'

const box = $('#reader'), text = $('#reader .text'), LINE = 48
// The answer asked for, and what to give the focus back to
let shown = null, opener = null
const isShown = (person, id) => shown?.person === person && shown.id === id
// The last long answer of somebody's chat, as long as the office shows that chat
const findLatest = person => office.data.answers?.find(a => a.person === person)

// The button on a row of the panel
export function readButton({ person, who, agentId, answer }) {
  const b = press('peruse', 'Read', () => openReader({ person, name: who, agentId, answer }, b)); b.disabled = office.isStale; b.dataset.role = 'read'; return b
}
export function openReader({ person, name, agentId, answer: { id, at } }, from) {
  closeRecap(); opened.add(id); offerLast(); shown = { person, id, at, agentId }; opener = { button: from, row: from.closest('[data-id]')?.dataset.id }
  set(box.querySelector('h2'), name); say('Getting the answer…')
  box.hidden = false; document.body.classList.add('reading'); drawReader(); $('#reader .close').focus({ preventScroll: true })
  if (office.isDemo) takeRead({ person, id, status: 'ready', at, ...showcaseAnswer })
  else send({ readAnswer: { person, id } })
}
// Asked for with the pill over a chat
export function openAnswer({ person, id }) {
  const found = findLatest(person); if (found?.answer.id === id) openReader(found, $('#last'))
}
// A new long answer in view is offered at the top until it was opened, for an hour at most
const opened = new Set(), HOUR = 3600000
export function offerLast() {
  const { answers = [], selected, now } = office.data, b = $('#last')
  const found = answers.find(({ person, answer }) => (selected === 'all' || person === selected) && now - answer.at < HOUR && !opened.has(answer.id))
  b.hidden = !found; if (!found) return
  set(b, `Read the answer from ${found.name}`); b.disabled = office.isStale; b.onclick = () => openReader(found, b)
}
export function closeReader() {
  if (!shown) return
  const isHeld = box.contains(document.activeElement) || document.activeElement === document.body
  shown = null; box.hidden = true; document.body.classList.remove('reading'); text.replaceChildren()
  if (isHeld) giveFocusBack()
}
// The rows may have been drawn again meanwhile, or the row may be gone
function giveFocusBack() {
  const row = opener.row && `#items [data-id="${CSS.escape(opener.row)}"]`
  const ways = [opener.button, ...row ? [$(row + ' [data-role=read]'), $(row)] : [], $('#card .close'), $('#fold'), $('#switch')]
  for (const way of ways) { way?.focus({ preventScroll: true }); if (way && document.activeElement === way) return }
}
const say = words => text.replaceChildren(el('p', 'says', words))

// What the panel sent back; a late one, for an answer no longer open, is dropped
export function takeRead({ person, id, status, at, isCut, intro, sections }) {
  if (!isShown(person, id)) return
  shown.isEmpty = status !== 'ready'
  if (shown.isEmpty) { drawReader(); return say(status === 'gone' ? 'The chat has moved on, so this answer is no longer here.' : 'Could not get this answer. Close this and try again.') }
  shown.at = at
  const lead = el('div', 'intro'), parts = sections.map(drawSection); lead.append(...intro.flatMap(drawBlock))
  text.replaceChildren(...[intro.length > 0 && lead, sections.filter(s => s.blocks.length).length > 1 && drawAll(), ...parts, isCut && drawCut()].filter(Boolean))
  // A title with nothing of its own under it, as at the very top, only leads to the next
  const first = listParts()[0]; if (first) fold(first, true)
  text.scrollTop = 0; reachWide(); drawReader()
}
const REST = 'Open the chat for the rest'
const drawCut = () => canChat(shown.agentId) ? press('go cut', REST, () => openChat(shown.agentId)) : el('p', 'cut', REST)

const headOf = part => part.querySelector('button'), isOpen = part => headOf(part).getAttribute('aria-expanded') === 'true'
const listParts = () => [...text.querySelectorAll('section:has(h3 > button)')]
function fold(part, isOn) { headOf(part).setAttribute('aria-expanded', isOn); part.lastChild.hidden = !isOn }
function drawSection({ title, blocks }, i) {
  if (!blocks.length) { const part = el('section'), head = el('h3', 'bare', title); head.dir = 'auto'; part.append(head); return part }
  const part = el('section'), head = el('h3'), body = el('div'), b = press('', title, () => { fold(part, !isOpen(part)); sayAll(); reachWide() })
  b.dir = 'auto'; body.id = 'part-' + i; b.setAttribute('aria-controls', body.id); head.append(b); body.append(...blocks.flatMap(drawBlock)); part.append(head, body); fold(part, false)
  return part
}
function drawAll() {
  return press('all', 'Show all', () => { const isOn = !listParts().every(isOpen); for (const part of listParts()) fold(part, isOn); sayAll(); reachWide() })
}
function sayAll() { const all = text.querySelector('.all'); if (all) set(all, listParts().every(isOpen) ? 'Hide all' : 'Show all') }

// The words come from a session, so they only ever become text; each block reads in its own direction
function drawSpan({ text, style }) {
  if (style === 'plain') return document.createTextNode(text)
  const e = el(style === 'code' ? 'code' : 'b', '', text); if (style === 'code') e.dir = 'ltr'
  return e
}
// Cuts a line at a pattern and keeps the style of every piece; nothing is cut inside code when isCodeKept
function cut(spans, pattern, isCodeKept) {
  const parts = [[]]
  for (const { text, style } of spans) (isCodeKept && style === 'code' ? [text] : text.split(pattern)).forEach((piece, i) => { if (i) parts.push([]); if (piece) parts.at(-1).push({ text: piece, style }) })
  return parts
}
const ARROW = / +(?:→|->|=>) +/, join = spans => spans.map(s => s.text).join('').trim()
// Few and short parts, and none with a sentence ending inside it: an arrow in ordinary writing stays writing
const isFlow = parts => parts.length >= 3 && parts.length <= 8 && parts.every(part => { const words = join(part); return words && [...words].length <= 60 && !/[.!?؟]\s|\n/.test(words) })
// Steps joined by arrows, as a row of boxes; each arrow stays with the box it leads to
function drawFlow(spans) {
  const parts = cut(spans, ARROW, true); if (!isFlow(parts)) return null
  const row = el('div', 'flow'); row.dir = 'auto'; row.setAttribute('role', 'list')
  row.append(...parts.map((part, i) => {
    const step = el('span', 'step'), box = el('span'), arrow = i > 0 && el('i', '', '→'); step.setAttribute('role', 'listitem'); box.append(...part.map(drawSpan)); if (arrow) arrow.setAttribute('aria-hidden', 'true')
    step.append(...[arrow, box].filter(Boolean)); return step
  }))
  return row
}
// The lines between two flows stay one paragraph
function drawText({ spans }) {
  const out = []; let plain = []
  const flush = () => { if (join(plain)) out.push(drawLine('p', plain)); plain = [] }
  for (const line of cut(spans, '\n')) { const flow = drawFlow(line); if (flow) { flush(); out.push(flow) } else plain.push(...plain.length ? [{ text: '\n', style: 'plain' }] : [], ...line) }
  flush(); return out
}
function drawItem(spans) { const flow = drawFlow(spans); if (!flow) return drawLine('li', spans); const li = el('li', 'flows'); li.dir = 'auto'; flow.removeAttribute('dir'); li.append(flow); return li }
function drawLine(tag, spans) { const e = el(tag); e.dir = 'auto'; e.append(...spans.map(drawSpan)); return e }
function drawCells(tag, cells) { const row = el('tr'); row.append(...cells.map(words => el(tag, '', words))); return row }
// The whole table follows its first words, so the columns run the way they are read
function drawTable({ head, rows }) {
  const wrap = el('div', 'wide'), table = el('table'), top = el('thead'), body = el('tbody'); table.dir = 'auto'
  top.append(drawCells('th', head)); body.append(...rows.map(cells => drawCells('td', cells))); table.append(top, body); wrap.append(table); return wrap
}
function drawCode(block) { const pre = el('pre', 'wide'); pre.dir = 'ltr'; pre.append(el('code', '', block.text)); return pre }
function drawList({ isOrdered, items, start = 1 }) {
  const list = el(isOrdered ? 'ol' : 'ul'); if (isOrdered) { list.start = start; list.style.counterReset = `step ${start - 1}` }
  list.setAttribute('role', 'list'); list.append(...items.map(drawItem)); return list
}
const DRAW = { text: drawText, list: drawList, code: drawCode, table: drawTable }
const drawBlock = block => DRAW[block.kind](block)
// Only a box that really scrolls sideways is a stop for the keyboard
function reachWide() {
  for (const wide of text.querySelectorAll('.wide')) {
    if (wide.scrollWidth > wide.clientWidth) { wide.tabIndex = 0; wide.setAttribute('role', 'group'); wide.setAttribute('aria-label', wide.tagName === 'PRE' ? 'Code, scrolls sideways' : 'Table, scrolls sideways') }
    else for (const name of ['tabindex', 'role', 'aria-label']) wide.removeAttribute(name)
  }
}

// On every reading: the text stays as it is, only what is around it may change
export function drawReader() {
  if (!shown) return
  const latest = findLatest(shown.person), chat = $('#reader .chat'), time = $('#reader time')
  if (time.dataset.since !== String(shown.at)) time.dataset.since = shown.at
  fillAge(time, office.data.now)
  chat.hidden = !latest || !canChat(shown.agentId)
  const isMoved = !shown.isEmpty && !!latest && latest.answer.id !== shown.id, line = $('#reader .moved'); if (line.hidden === isMoved) line.hidden = !isMoved
}
const SCROLL = { arrowdown: () => LINE, arrowup: () => -LINE, pagedown: at => page(at), pageup: at => -page(at), home: at => -at.scrollHeight, end: at => at.scrollHeight }
const page = at => at.clientHeight - LINE
export function scrollByKey(e, k, at) {
  // Space presses a button that has the focus
  const by = k === ' ' ? e.target.tagName !== 'BUTTON' && (e.shiftKey ? -page(at) : page(at)) : SCROLL[k]?.(at)
  if (by) { e.preventDefault(); at.scrollBy(0, by) }
}
// Says whether the key was the reader's, so nobody walks and no panel opens behind it
export function takeReaderKey(e, k) {
  if (!shown || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' && k !== 'escape') return false
  if (k === 'escape') { closeReader(); return true }
  scrollByKey(e, k, text)
  return k !== 'v'
}
$('#reader .close').onclick = closeReader
$('#reader .moved button').onclick = () => { const latest = findLatest(shown.person); if (latest) openReader(latest, opener.button) }
$('#reader .chat').onclick = () => openChat(shown.agentId)
addEventListener('resize', () => shown && reachWide())
