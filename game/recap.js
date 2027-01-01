// The recap: what each chat is on, who is at which step and what got done in the last minutes, in the reader's place.
import { $, set, office, send, openUrl, isGithub, toolName, waited, orderChildren } from './state.js'
import { el, press, fillAge, copy, emptyOffice } from './inbox.js'
import { show } from './hud.js'
import { sayLeft } from './progress.js'
import { closeReader, scrollByKey } from './reader.js'
import { showcaseRecap } from './demo.mjs'

const box = $('#recap'), text = $('#recap .text'), button = $('#recapbtn'), AGAIN = 15000
const STATE = {
  you: ['Needs you', 'waiting'], stopped: ['Stopped', 'stopped'], working: ['Working', 'working'], waiting: ['Waiting for helpers', 'done'],
  finished: ['Finished', 'done'], resting: ['Resting', 'idle'], unknown: ["Can't read", 'idle'],
}
const COUNTS = [[['you'], 'needs you', 'need you'], [['stopped'], 'stopped'], [['working', 'waiting'], 'working'], [['finished'], 'finished'], [['unknown'], "can't be read"]]
const AGED = ['you', 'stopped', 'finished'], UNDER_WAY = ['you', 'stopped', 'working', 'waiting']
const NOW = { you: 'Asks', stopped: 'Last step', working: 'Now', waiting: 'Now' }
const OPENED = { draft: 'Opened draft pull request', open: 'Opened pull request', merged: 'Merged pull request', closed: 'Closed pull request' }
const CHECKED = { passed: 'Check passed:', failed: 'Check failed:' }
// The last answer, the view it is for, when it came and when one was asked for, by the office's clock
let recap = null, view = '', isFailed = false, answeredAt = 0, askedAt = null, isAsked = false, opener = null
const drawn = new Map()

const flat = words => words.replace(/\s+/g, ' ').trim()
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
const listNames = (names, more) => { const all = more > 0 ? [...names, plural(more, 'more file')] : names; return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` }
const sayStepOf = ({ steps, state }) => steps && UNDER_WAY.includes(state) && steps.done < steps.total ? `step ${steps.done + 1} of ${steps.total}` : ''
const sayDid = d => d.kind === 'files' ? `Changed ${listNames(d.names, d.total - d.names.length)}` : d.kind === 'check' ? `${CHECKED[d.result]} ${d.command}` : `${OPENED[d.state]} #${d.number} ${d.title}`
function sayNow(c) {
  if (c.state === 'unknown') return "The office can't read this chat's log"
  if (!NOW[c.state]) return ''
  const words = c.doing || (c.state === 'you' ? '' : c.steps?.text) || ''
  const left = c.state === 'working' && c.steps ? sayLeft({ steps: c.steps, status: 'working' }) : ''
  return [words, left].filter(Boolean).join(', ')
}
const lowerFirst = words => /^[A-Z][a-z]/.test(words) ? words[0].toLowerCase() + words.slice(1) : words
// A helper in one line; the time since it finished is filled in apart, so the line is not redrawn each minute
function sayHelper(h) {
  const state = STATE[h.state][0].toLowerCase()
  return h.state === 'finished' || h.state === 'resting' ? [state] : [state, sayStepOf(h), h.state === 'unknown' ? '' : lowerFirst(h.doing || h.steps?.text || '')].filter(Boolean)
}
const titleOf = p => p.task || p.name
const sayCounts = chats => COUNTS.map(([states, one, many = one]) => { const n = chats.filter(c => states.includes(c.state)).length; return n ? `${n} ${n === 1 ? one : many}` : '' }).filter(Boolean).join(' · ')
const sayQuiet = () => recap.quiet && recap.chats.length ? `Nothing in the last ${recap.minutes} minutes: ${plural(recap.quiet, 'chat')}` : ''
const sayEmpty = () => emptyOffice(office.data) || `Nothing happened in the last ${recap.minutes} minutes`

// The same words as on the page, as plain bullet points
function writeText() {
  const now = office.data.now, ago = at => at ? waited(now - at) === 'now' ? ' just now' : ` ${waited(now - at)} ago` : ''
  const chats = recap.chats.map(c => {
    const now = sayNow(c), head = [STATE[c.state][0], sayStepOf(c)].filter(Boolean).join(', ') + (AGED.includes(c.state) ? ago(c.since) : '')
    const lines = [`${flat(titleOf(c))}${toolName(c) ? ` [${toolName(c)}]` : ''}: ${head}`]
    if (c.asked) lines.push(`- You asked: ${flat(c.asked.text)}`)
    if (now) lines.push(`- ${NOW[c.state] || 'Note'}: ${flat(now)}`)
    if (c.said.length) lines.push('- Said:', ...c.said.map(m => `  - ${flat(m.text)}`))
    if (c.did.length) lines.push('- Done:', ...c.did.map(d => `  - ${flat(sayDid(d))}`))
    if (c.helpers.length) lines.push('- Team:', ...c.helpers.map(h => `  - ${flat(titleOf(h))}: ${flat(sayHelper(h).join(', '))}${h.state === 'finished' ? ago(h.since) : ''}`))
    if (c.moreHelpers) lines.push(`  - and ${c.moreHelpers} more`)
    return lines.join('\n')
  })
  return [`Recap, last ${recap.minutes} minutes`, sayCounts(recap.chats), ...chats.length ? chats.map(c => '\n' + c) : ['', sayEmpty()], ...sayQuiet() ? ['', sayQuiet()] : []].join('\n')
}

const line = (tag, cls, words) => { const e = el(tag, cls, words); e.dir = 'auto'; return e }
const labelled = (cls, label, words) => { const p = line('p', cls); p.append(el('b', '', label), ' ', el('span', '', words)); return p }
const since = at => { const t = el('time'); t.dataset.since = at; t.dataset.lead = ''; t.dataset.tail = ' ago'; return t }
function drawDone(d) {
  const li = line('li', 'r-' + (d.kind === 'check' ? d.result : d.kind))
  if (d.kind !== 'pr' || !isGithub(d.url)) li.append(el('span', '', sayDid(d)))
  else { const b = press('link', `#${d.number} ${d.title}`, () => openUrl(d.url)); b.dataset.role = 'pr' + d.number; li.append(OPENED[d.state] + ' ', b) }
  return li
}
function drawHelper(h) {
  const li = line('li', 'r-' + h.state), name = line('b', '', titleOf(h))
  li.append(name, ': ', el('span', '', sayHelper(h).join(', ')), ...h.state === 'finished' && h.since ? [' ', since(h.since)] : [])
  return li
}
function drawPart(label, rows) { const part = el('div', 'part'), list = el('ul'); list.setAttribute('role', 'list'); list.append(...rows); part.append(el('b', '', label), list); return part }
function drawChat(c) {
  const item = el('article'), head = el('h3'), name = press('person', titleOf(c), () => show(c.id)), state = el('em', 'chip'), step = sayStepOf(c)
  name.dir = 'auto'; name.dataset.role = 'who'; name.title = 'Show in the office'; state.dataset.status = STATE[c.state][1]; state.textContent = [STATE[c.state][0], step].filter(Boolean).join(' · ')
  head.append(name, ...toolName(c) ? [el('small', '', toolName(c))] : [])
  const status = el('p', 'status'); status.append(state, ...AGED.includes(c.state) && c.since ? [since(c.since)] : [])
  const now = sayNow(c)
  item.dataset.state = c.state; item.append(...[head, status,
    c.asked && labelled('asked', 'You asked:', c.asked.text),
    now && labelled('now', NOW[c.state] || 'Note', now),
    c.said.length && drawPart('Said', c.said.map(m => { const li = el('li', 'r-said'); li.append(line('span', '', m.text)); return li })),
    c.did.length && drawPart('Done', c.did.map(drawDone)),
    c.helpers.length && drawPart('Team', [...c.helpers.map(drawHelper), ...c.moreHelpers ? [el('li', 'r-more', `and ${c.moreHelpers} more`)] : []]),
  ].filter(Boolean))
  return item
}
// A chat is only drawn again when something about it changed, so the scroll and the focus stay where they are
function keep(id, key, make) {
  const old = drawn.get(id); if (old?.key === key) return old.node
  const node = make(), role = old?.node.contains(document.activeElement) && document.activeElement.dataset.role
  drawn.set(id, { key, node })
  if (role) { old.node.replaceWith(node); (node.querySelector(`[data-role="${role}"]`) || $('#recap .close')).focus({ preventScroll: true }) }
  return node
}
const note = (id, words) => keep(id, words, () => el('p', id.slice(1), words))
function drawBody() {
  const want = []
  if (isFailed) want.push(keep(':failed', 'failed', () => el('p', 'says', 'Could not make the recap.')), keep(':retry', 'retry', () => { const b = press('act retry', 'Try again', () => ask(true)); b.dataset.role = 'retry'; return b }))
  if (!recap) { if (!isFailed) want.push(note(':says', 'Reading the last 10 minutes…')) }
  else if (!recap.chats.length) want.push(note(':says', sayEmpty()))
  else want.push(...recap.chats.map(c => keep(c.id, JSON.stringify(c), () => drawChat(c))), ...sayQuiet() ? [note(':quiet', sayQuiet())] : [])
  orderChildren(text, want)
}

function ask(isClicked) {
  view = office.data.selected; askedAt = office.data.now; isAsked = !!isClicked
  if (office.isDemo) return takeRecap(showcaseRecap(office.data.now))
  send({ recap: true })
}
// An answer for a view since left is dropped, and the next reading asks again
export function takeRecap(answer) {
  if (!office.data || answer.session !== undefined && answer.session !== office.data.selected) return
  askedAt = null; isAsked = false; answeredAt = office.data.now; isFailed = !!answer.error
  if (!answer.error) { recap = answer; set($('#recap .copy'), 'Copy') }
  draw()
}
function draw() {
  set($('#recap .span'), `last ${recap?.minutes || 10} minutes`)
  set($('#recap .sum'), recap ? sayCounts(recap.chats) : '')
  $('#recap .old').hidden = !office.isStale; $('#recap .copy').disabled = !recap
  const again = $('#recap .again'); again.disabled = office.isStale; set(again, isAsked && recap ? 'Reading…' : 'Refresh')
  drawBody()
  for (const t of text.querySelectorAll('time')) fillAge(t, office.data.now)
}
// On every reading: asks again when the answer is old, without a timer of its own
export function drawRecap() {
  if (box.hidden || !office.data) return
  if (office.data.selected !== view) { recap = null; isFailed = false; ask() }
  else if (office.isSeen && !office.isStale && !office.isDemo && office.data.now - (askedAt ?? answeredAt) > AGAIN) ask()
  draw()
}
function openRecap() {
  if (!office.data) return
  closeReader(); opener = document.activeElement
  // What was read before shows at once only while it is still fresh
  if (office.data.selected !== view || office.data.now - answeredAt > AGAIN) { recap = null; isFailed = false }
  box.hidden = false; document.body.classList.add('reading'); button.setAttribute('aria-expanded', true); set($('#recap .copy'), 'Copy')
  ask(); draw(); $('#recap .close').focus({ preventScroll: true })
}
export function closeRecap() {
  if (box.hidden) return
  const isHeld = box.contains(document.activeElement) || document.activeElement === document.body
  box.hidden = true; document.body.classList.remove('reading'); button.setAttribute('aria-expanded', false)
  if (isHeld) { const back = opener?.isConnected && opener !== document.body ? opener : button; back.focus({ preventScroll: true }) }
}
// What was read of a real office never shows in the demo, nor the other way
export function resetRecap() { closeRecap(); recap = null; view = ''; isFailed = false; askedAt = null }
export const toggleRecap = () => box.hidden ? openRecap() : closeRecap()
// Says whether the key was the recap's, so nobody walks and no panel opens behind it
export function takeRecapKey(e, k) {
  if (box.hidden || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' && k !== 'escape') return false
  if (k === 'escape') { closeRecap(); return true }
  scrollByKey(e, k, text)
  return k !== 'v' && k !== 'r'
}
button.onclick = toggleRecap
$('#recap .close').onclick = closeRecap
$('#recap .again').onclick = () => { ask(true); draw() }
$('#recap .copy').onclick = e => copy(e.target, writeText(), text)
