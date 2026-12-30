// The chats the "show" list keeps out: a quiet line in the head panel, and a switch for each under the gear.
import { $, set, office, sent, sendOnce, statusOf, isTaken, stripControls, sayCount, SAID } from './state.js'
import { el, press, drawPanel, showTab } from './inbox.js'
import { drawSwitchRow } from './choices.js'
import { drawList } from './list.js'

const keyFor = id => 'show:' + id
const listShows = () => office.data?.shows || []
const nameOf = row => stripControls(row.name).trim() || 'Unnamed chat'
// The chat picked, or with everyone in view the one beside the office
const findHere = () => { const here = listShows().filter(r => r.isHere); const { selected } = office.data; return here.find(r => r.id === selected) || (selected === 'all' ? here[0] : undefined) }
const sayOthers = row => row.others > 0 ? `Also ${row.isOn ? 'hides' : 'shows'} ${sayCount(row.others, 'other chat')}` : ''
const sayBlocked = row => !office.data.choices?.canChange ? "Can't be changed here: check the settings file" : row.canChange ? '' : 'Give it a title first'
function readStatus(row) {
  const key = keyFor(row.id)
  // A click is spent once the reading shows another state
  if (sent.has(key) && sent.get(key).stamp !== row.isOn) sent.delete(key)
  return statusOf(key, row.isOn)
}
const isGoing = status => status === 'sending' || status === 'sent'
const isHeld = row => !!sayBlocked(row) || office.isStale || isGoing(readStatus(row))
function sayStatus(row) {
  const status = readStatus(row); if (!status) return ''
  if (isGoing(status)) return row.isOn ? 'Hiding…' : 'Showing…'
  if (status === 'changed') return `${sayOthers(row) || 'The chats changed'}${row.others ? ' now' : ''}. Click again to go on`
  return { gone: 'That chat has closed', refused: 'Could not change the settings file', failed: SAID.failed, demo: SAID.demo }[status] || ''
}

// The chat last clicked, whose answer is read out
let spoken = ''
function flipShow(row) {
  if (sayBlocked(row)) return
  const key = keyFor(row.id), status = readStatus(row)
  if (isTaken(status) && status !== 'refused' && status !== 'changed') return
  if (status) sent.delete(key)
  if (!sendOnce(key, { showChat: { id: row.id, isOn: !row.isOn } }, row.isOn)) return
  spoken = row.id; drawShows(); drawPanel(); drawList()
}
// One place that stays put, as the rows are rebuilt and a screen reader would miss a new one
function announce() {
  const row = listShows().find(r => r.id === spoken), said = row ? sayStatus(row) : sent.get(keyFor(spoken))?.status === 'gone' ? 'That chat has closed' : ''
  set($('#showsaid'), said && (row ? `${nameOf(row)}: ${said}` : said))
}

export function drawShows() {
  const here = findHere(), hidden = listShows().filter(r => !r.isOn).length
  const line = $('#shows'), one = $('#shows .one'), many = $('#shows .many'), held = line.contains(document.activeElement) ? document.activeElement : null
  one.hidden = !here; many.hidden = !hidden; line.hidden = !here && !hidden
  if (here) {
    set(one, here.isOn ? 'Hide this chat' : 'Show this chat'); one.classList.toggle('hides', here.isOn); one.title = nameOf(here)
    // Not disabled, so the keyboard focus stays on it
    one.setAttribute('aria-disabled', isHeld(here))
  }
  set(many, `${sayCount(hidden, 'chat')} hidden`)
  set($('#shows span'), here ? sayStatus(here) || sayBlocked(here) || sayOthers(here) : '')
  // A button that went away must not take the keyboard with it
  if (held && (held.hidden || line.hidden)) [one, many, $('#open-setup')].find(b => b.offsetParent)?.focus()
  announce()
}
$('#shows .one').onclick = () => { const here = findHere(); if (here) flipShow(here) }

function openChats() {
  showTab('setup')
  const bar = $('#chats'), body = $('#body'); if (!bar) return
  body.scrollTop += bar.getBoundingClientRect().top - body.getBoundingClientRect().top
  $('#items [data-role=show][aria-checked=false]')?.focus({ preventScroll: true })
}
$('#shows .many').onclick = openChats

// Rows keep the place they were first listed in, so a flipped one does not jump
const order = []
function drawRow(row) {
  const label = el('b', '', nameOf(row)), about = el('span', 'ctx', [stripControls(row.project), sayOthers(row)].filter(Boolean).join(' · ')), why = sayStatus(row) || sayBlocked(row)
  label.id = 'show-' + row.id; about.id = 'about-show-' + row.id
  const { box, flip } = drawSwitchRow({ label, about, said: why && el('span', 'state', why), isOn: row.isOn, onFlip: () => flipShow(row) })
  flip.dataset.role = 'show'; flip.setAttribute('aria-disabled', isHeld(row)); box.dataset.id = keyFor(row.id)
  return box
}
export function drawShowRows() {
  const rows = listShows(); if (!rows.length) return []
  for (const { id } of rows) if (!order.includes(id)) order.push(id)
  const bar = el('div', 'bar'); bar.id = 'chats'; bar.append(el('h2', '', 'Chats'))
  return [bar, el('p', 'read', 'A chat that is on shows in the office. So does any later chat whose name contains its name.'), ...[...rows].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map(drawRow)]
}

// What an office with nobody in it says about hidden chats
export function sayHidden(d) {
  const isAll = d.selected === 'all', what = isAll ? 'Every chat is hidden.' : 'This chat is hidden.'
  const edit = d.choices && !d.choices.canChange ? ` The settings file can't be changed here: edit its "show" list to see ${isAll ? 'them' : 'it'}.` : ''
  return what + edit + (isAll ? '' : ' Choose Everyone at the top left for the other chats.')
}
// The way back from an empty office
export function offerShow() {
  const d = office.data; if (!d.isHidden) return []
  const here = findHere(), isAll = d.selected === 'all'
  if (isAll ? !listShows().some(r => !r.isOn) : !here || here.isOn || sayBlocked(here)) return []
  const said = isAll ? '' : sayStatus(here), isShowing = !isAll && isGoing(readStatus(here))
  const button = press('act', isAll ? 'See hidden chats' : isShowing ? said : 'Show this chat', isAll ? openChats : () => flipShow(here))
  button.dataset.role = 'show-here'; button.setAttribute('aria-disabled', !isAll && isHeld(here))
  return [button, ...said && !isShowing ? [el('p', 'empty', said)] : []]
}
// What held the keyboard is gone after a redraw: the next switch, or the head line, takes it
export function passFocus(held, box) {
  const role = held?.dataset.role; if (role !== 'show' && role !== 'show-here' || box.contains(document.activeElement)) return
  ;[box.querySelector(`[data-role=${role}]`), $('#shows .one'), $('#open-setup')].find(b => b?.offsetParent)?.focus()
}
