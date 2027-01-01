// The plain list view: everyone in view as rows, the most urgent first, without the 3D office.
import { $, set, office, watched, canChat, openChat, send, isShellBusy, labelOf, sent, toolName, waited, orderChildren, doubtLine, hasModifier, sayStopped, sayCheckout, nameCheckout, sayCount } from './state.js'
import { show, closeCard, says, sayRetry, findLongRun, proofLine } from './hud.js'
import { drawSteps, sayLeft, sayStep } from './progress.js'
import { emptyOffice, offerHelp } from './inbox.js'
import { passFocus } from './shows.js'
import { saySpend } from './spend.js'

const NEW = '\u0000new'
// The order shown, the last word on each row, and the chat view they were made for
let shown = [], view = ''
const kept = new Map(), made = new Map()
const groups = $('#groups'), find = $('#find')

let changed = () => {}
export const onView = run => { changed = run }
export function setList(wanted) {
  const isList = wanted || !!office.blind
  if (isList === office.isList) return
  office.isList = isList; document.body.classList.toggle('listed', isList); $('#rows').hidden = !isList
  set($('#switch'), isList ? 'Office' : 'List'); $('#switch').title = isList ? 'Back to the 3D office (V)' : 'Plain list view (V)'
  changed(isList)
}
// Your own choice, which is kept for next time; a demo keeps nothing
export function chooseView(isList) { if (office.blind) return; office.isViewKnown = true; setList(isList); if (!office.isDemo) send({ remember: { isList } }) }
$('#switch').onclick = () => chooseView(!office.isList)

// What one person is doing, how urgent that is, and since when
function readRow(p, d) {
  const need = watched(d.needs).filter(n => n.person === p.id).sort((a, b) => a.at - b.at)[0], ready = (d.ready || []).find(r => r.person === p.id && !r.isOld)
  const idle = p.lastAction?.at ?? p.startedAt
  const [rank, status, state, since, text = says(p, false)] = need?.kind === 'stopped' ? [0, 'stopped', sayStopped(p) || 'Stopped', need.at, need.text]
    : need || p.status === 'waiting' || p.blocker?.kind === 'you' ? [0, 'waiting', 'Needs you', need?.at ?? p.blocker?.since ?? p.now?.at ?? idle, need?.text]
    : p.stopped ? [2, 'stopped', sayStopped(p), idle, '']
    : ready ? [1, 'ready', 'Ready to look at', ready.at, ready.text]
    : p.blocker?.kind === 'stuck' ? [2, 'stuck', 'Stuck', p.blocker.since]
    : p.status === 'working' || p.status === 'thinking' || isShellBusy(p) ? [3, isShellBusy(p) ? 'shell' : p.status, labelOf(p), (isShellBusy(p) ? p.shell?.at : null) ?? p.now?.at ?? idle]
    : [4, p.status, labelOf(p), idle]
  // Busy rows sort by when they started, so a new step does not reshuffle them
  return {
    id: p.id,
    name: p.name,
    role: [toolName(p), p.role].filter(Boolean).join(' · '),
    task: p.task,
    running: sayRetry(p) || findLongRun(p)?.text,
    agentId: p.agentId,
    checkout: p.checkout,
    doubt: doubtLine(p),
    proof: rank === 1 || rank === 4 ? proofLine(p, d.now) : '',
    rank,
    status,
    state,
    since,
    order: rank === 3 ? p.startedAt : since,
    text,
    who: p,
    step: sayStep(p),
    left: sayLeft(p),
    files: p.files,
    recall: p.recall,
    spend: saySpend(p),
  }
}
const readHome = h => ({ id: h.id, name: h.name, role: '', task: h.task, agentId: h.agentId, checkout: h.checkout, rank: 5, status: 'done', state: 'Went home', since: h.at, order: h.at, text: h.last, isAway: true, recall: h.recall, files: h.files, spend: saySpend(h) })
const byUrgency = (a, b) => a.rank - b.rank || a.order - b.order || String(a.id).localeCompare(String(b.id))
const firstOf = rows => [...rows].sort(byUrgency)[0]

// Groups by project; inside one, a block for each chat: the lead, the team, then whoever went home
function readGroups(d) {
  const blocks = new Map(); let lead = ''
  const add = (id, row, isLead) => { if (!blocks.has(id)) blocks.set(id, []); blocks.get(id).push({ ...row, isMate: !isLead }) }
  for (const p of d.people) { if (p.lead) lead = p.id; add(p.lead ? p.id : p.session || lead, readRow(p, d), p.lead) }
  const here = new Set(d.people.map(p => p.id))
  for (const h of d.home || []) if (!here.has(h.id)) add(h.id, readHome(h), true)
  const projects = new Map()
  for (const [id, rows] of blocks) {
    const project = d.sessions.find(s => s.id === id)?.project || (d.sessions.length === 1 ? d.sessions[0].project : '') || 'No project'
    rows.sort((a, b) => !!a.isAway - !!b.isAway || a.isMate - b.isMate || byUrgency(a, b))
    if (!projects.has(project)) projects.set(project, [])
    projects.get(project).push(rows)
  }
  const sortBlocks = list => list.sort((a, b) => byUrgency(firstOf(a), firstOf(b)))
  return [...projects].map(([key, list]) => ({ key, rows: sortBlocks(list).flat().map(r => ({ ...r, project: key })) }))
    .sort((a, b) => byUrgency(firstOf(a.rows), firstOf(b.rows)))
}

const buttonOf = e => e?.closest?.('#groups button[data-id]')
// Rows stay where they are while the pointer or the focus is on them
const isHeld = () => document.hasFocus() && groups.contains(document.activeElement) || matchMedia('(hover: hover)').matches && groups.matches(':hover')
const idsOf = list => list.flatMap(g => g.ids)
// New rows go to the end of their group, or to the very end when that would push the row you are on
function addRows(model) {
  const on = [buttonOf(document.activeElement), $('#groups button:hover')].map(b => b && shown.findIndex(g => g.ids.includes(b.dataset.id))).filter(i => i !== null && i >= 0)
  const from = on.length ? Math.max(...on) : shown.length - 1, have = new Set(idsOf(shown))
  for (const g of model) for (const r of g.rows) {
    if (have.has(r.id)) continue
    const at = shown.findIndex(s => s.key === g.key), key = at >= 0 && at < from ? NEW : g.key
    let to = shown.find(s => s.key === key); if (!to) shown.push(to = { key, ids: [] })
    to.ids.push(r.id)
  }
}

const tell = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value) }
const spoken = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'under a minute' : m < 60 ? sayCount(m, 'minute') : m < 2880 ? sayCount(Math.floor(m / 60), 'hour') : sayCount(Math.floor(m / 1440), 'day') }
function rowElement(id) {
  let li = made.get(id); if (li) return li
  li = document.createElement('li'); li.innerHTML = '<button type="button"><span><em></em><b></b><i></i><span class="at"></span><time></time></span><span class="does"></span><span class="steps" hidden></span><span class="spend" hidden></span></button>'
  const b = li.firstChild; b.dataset.id = id; b.onclick = () => { if (!kept.get(id)?.isGone) { show(id); markOpen() } }
  made.set(id, li); return li
}
function drawRow(r, now) {
  const li = rowElement(r.id), b = li.firstChild, [top, does, bar, spend] = b.children, [state, name, role, at, time] = top.children
  li.className = r.isMate ? 'mate' : ''; b.dataset.status = r.isGone ? 'gone' : r.status
  set(state, r.isGone ? 'Gone' : r.state); set(name, r.name); set(role, r.role); set(at, nameCheckout(r.checkout)); at.title = sayCheckout(r.checkout); set(time, r.isGone ? '' : waited(now - r.since))
  // A doubt comes before the task, so a narrow row never cuts it off
  set(does, (r.doubt ? [r.doubt, r.task] : [[r.step, r.left].filter(Boolean).join(', '), r.proof, r.task, r.text]).filter(Boolean).join(' · ')); does.title = does.textContent
  tell(b, 'aria-label', [r.name, (r.isGone ? 'gone' : r.state.toLowerCase()), !r.isGone && spoken(now - r.since), !r.isGone && r.running, r.step, r.left, r.proof, r.task, r.doubt, sayCheckout(r.checkout), r.spend].filter(Boolean).join(', '))
  // This line makes a row taller, so it comes and goes only while nobody is on the rows
  if (!isHeld()) spend.hidden = !r.spend
  set(spend, r.spend || ''); spend.title = spend.textContent
  if (r.step && !r.isGone && !r.isAway) drawSteps(bar, r.who); else bar.hidden = true
  tell(b, 'aria-disabled', String(!!r.isGone)); tell(b, 'aria-current', String(office.openId === r.id))
  return li
}
function drawGroup(g, rows, now) {
  let box = made.get('group:' + g.key)
  if (!box) { box = document.createElement('section'); box.append(document.createElement('h2'), document.createElement('ul')); made.set('group:' + g.key, box) }
  set(box.firstChild, g.key === NEW ? 'New' : g.key)
  orderChildren(box.lastChild, rows.map(r => drawRow(r, now)))
  return box
}

const matches = (r, words) => [r.name, r.task, r.project, r.state, r.checkout?.branch, r.checkout?.isLinked && r.checkout.folder, ...(r.files || []).map(f => words.includes('/') ? f.path : f.path.split(/[\\/]/).pop()), ...(r.recall?.asked || []).map(a => a.text)].filter(Boolean).join(' ').toLowerCase().includes(words)
let filtered = ''
// Hides what the filter leaves out; rows you are on stay shown or hidden until the words change
function applyFilter(isFrozen) {
  const words = find.value.trim().toLowerCase(), isKept = isFrozen && words === filtered; let count = 0; filtered = words
  for (const box of groups.children) {
    let seen = 0
    for (const li of box.lastChild.children) {
      if (!isKept || !li.dataset.isDrawn) { li.hidden = !!words && !matches(kept.get(li.firstChild.dataset.id), words); li.dataset.isDrawn = '1' }
      seen += !li.hidden
    }
    box.hidden = !seen; count += seen
  }
  return { words, count }
}
function drawNobody(d, rows, found) {
  const text = !rows.length ? emptyOffice(d) || 'Nobody is here' : found.words && !found.count ? 'Nobody matches the filter. Press Esc to clear it.' : rows.every(r => r.isAway) ? 'Everyone has gone home.' : ''
  const box = $('#nobody'), key = text + d.sessions.length + !!d.isHidden + office.isDemo + (d.isHidden ? JSON.stringify([d.shows, [...sent], office.isStale]) : '')
  if (box.dataset.key === key) return
  const held = box.contains(document.activeElement) ? document.activeElement : null
  box.dataset.key = key; box.replaceChildren()
  if (text) box.append(Object.assign(document.createElement('p'), { className: 'empty', textContent: text }), ...rows.length ? [] : offerHelp())
  passFocus(held, box)
}

export function drawList() {
  const d = office.data; if (!office.isList || !d) return
  const model = readGroups(d), rows = new Map(model.flatMap(g => g.rows).map(r => [r.id, r]))
  const isFrozen = view === d.selected && isHeld(); view = d.selected
  if (isFrozen) addRows(model)
  else { shown = model.map(g => ({ key: g.key, ids: g.rows.map(r => r.id) })); kept.clear() }
  for (const [id, r] of rows) kept.set(id, r)
  const ids = new Set(idsOf(shown))
  for (const [key] of made) if (!key.startsWith('group:') && !ids.has(key)) made.delete(key)
  orderChildren(groups, shown.map(g => drawGroup(g, g.ids.map(id => rows.get(id) || Object.assign(kept.get(id), { isGone: true })), d.now)))
  $('#sort').hidden = idsOf(shown).join() === idsOf(model.map(g => ({ ids: g.rows.map(r => r.id) }))).join()
  drawNobody(d, [...rows.values()], applyFilter(isFrozen))
}

const visible = () => [...groups.querySelectorAll('li:not([hidden]) > button')].filter(b => b.offsetParent)
const go = b => { b?.focus(); b?.scrollIntoView({ block: 'nearest' }) }
export function focusList() { const all = visible(); go(all.find(b => b.getAttribute('aria-current') === 'true') || all[0]) }
function markOpen() { for (const b of groups.querySelectorAll('button')) tell(b, 'aria-current', String(office.openId === b.dataset.id)) }
function step(by) {
  const all = visible(); if (!all.length) return
  const from = all.findIndex(b => b === document.activeElement || !groups.contains(document.activeElement) && b.dataset.id === office.openId)
  const b = all[from < 0 ? 0 : Math.max(0, Math.min(all.length - 1, from + by))]
  go(b)
  if (office.openId && b.getAttribute('aria-disabled') !== 'true') { show(b.dataset.id, true); markOpen() }
}
// Says whether the key was the list's own, so nothing else acts on it
export function takeListKey(e, k) {
  if (k === 'j' || k === 'k') { step(k === 'j' ? 1 : -1); return true }
  if (k === '/') { find.focus(); find.select(); return true }
  const b = buttonOf(e.target), r = b && kept.get(b.dataset.id)
  // Space and Enter are taken on a row only, so other buttons keep working
  if (!r || k !== 'enter' && k !== ' ') return false
  if (e.repeat || r.isGone) return true
  if (k === 'enter' && canChat(r.agentId)) openChat(r.agentId)
  else if (office.openId === r.id && k === ' ') closeCard()
  else show(r.id, k === ' ')
  markOpen(); return true
}
// Esc leaves the filter first; says whether there was one to leave
export function clearFilter() {
  const isIn = document.activeElement === find; if (!find.value && !isIn) return false
  find.value = ''; find.blur(); set($('#found'), ''); drawList(); return true
}
find.oninput = () => {
  const { words, count } = applyFilter(); set($('#found'), words ? `${count} shown` : '')
  drawList()
}
find.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && !e.repeat && !hasModifier(e)) { e.preventDefault(); go(visible()[0]) } }
$('#sort').onclick = () => { view = ''; drawList(); go(visible()[0]) }
$('#card .close').addEventListener('click', markOpen)

// Where the list starts and ends on a narrow screen depends on how tall the panels around it are
function fitList() {
  const root = document.documentElement.style
  // The card must never cover a row; the header may wait, so rows do not move down under you
  root.setProperty('--side', Math.max($('#side').offsetHeight, $('#card').offsetHeight) + 'px')
  if (!isHeld()) root.setProperty('--head', $('#head').offsetHeight + 'px')
  if (office.openId) $('#groups [aria-current=true]')?.scrollIntoView({ block: 'nearest' })
}
// Measured a moment later: a size changed while sizes are being reported makes the browser complain
const sizes = new ResizeObserver(() => setTimeout(fitList))
for (const sel of ['#head', '#side', '#card']) sizes.observe($(sel))
// Leaving the rows lets the header's height in; the focus has moved only a moment later
for (const type of ['pointerleave', 'focusout']) groups.addEventListener(type, () => setTimeout(fitList))
