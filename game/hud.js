// The text around the 3D view: name tags, the side card, the team list and the header.
import * as THREE from 'three'
import { screenHeight } from './screen.js'
import {
  $,
  set,
  office,
  workers,
  LABEL,
  ago,
  canChat,
  openChat,
  watched,
  send,
  sendOnce,
  sent,
  statusOf,
  isTaken,
  sayAsk,
  placeLine,
  isShellBusy,
  labelOf,
  toolName,
  doubtLine,
  unreadLabel,
  maybeLine,
  orderChildren,
  findShown,
  hasModifier,
  stripControls,
  sayCheckout,
  sayStopped,
  isHalted,
  lookOf,
  count,
} from './state.js'
import { camera, renderer, frameAll, focusOn } from './view.js'
import { openReader, closeReader } from './reader.js'
import { closeRecap } from './recap.js'
import { flipChoice, sayChoice } from './choices.js'
import { drawProgress, drawSteps, shortStep } from './progress.js'
import { sayHeld, sayCold } from './spend.js'
import { drawCardResume } from './resume.js'
import { drawTuning, watchCard, isRestarting } from './tuning.js'
import { drawHiring, sayRuns } from './hiring.js'

// The side card gets its own drawing at the sharpness of the display, not a stretched copy of the small one
export const cardScreen = { ctx: $('#screen').getContext('2d'), w: 640, h: 384, t: {} }
export function sharpenCard() {
  const c = $('#screen'), px = Math.max(640, Math.round(c.clientWidth * devicePixelRatio * 1.25)), scale = px / 640
  // As tall as what is on it, so a short edit does not push the rest of the card away
  const p = office.data.people.find(p => p.id === office.openId), tall = p ? screenHeight(p) : cardScreen.h
  if (c.width !== px || cardScreen.h !== tall) { c.width = px; c.height = Math.round(tall * scale); cardScreen.h = tall; cardScreen.key = null }
  cardScreen.ctx.setTransform(scale, 0, 0, scale, 0, 0)
}

const isProdWrite = p => p.now?.kind === 'prod' && p.now.isWrite
const SHELL = 'Background command still running'
const sayFullAge = ms => { const m = Math.floor(ms / 60000); return m < 1 ? '' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' }
// What waits for you comes first, so it is never hidden behind a retry
const isRetrying = p => !!p.retry && !p.isUnreadable && !p.stopped && !p.isMaybeWaiting && p.status !== 'waiting' && p.blocker?.kind !== 'you' && !watched(office.data.needs).some(n => n.person === p.id)
export function sayRetry(p, isShort) {
  if (!isRetrying(p)) return ''
  const { at, attempt, max, isOffline } = p.retry, age = sayFullAge(office.data.now - at), text = age ? `Retrying · ${age}` : 'Retrying'
  return isShort ? text : isOffline ? `No network. ${text}` : `The API request failed. ${text}${attempt && max ? ` (try ${attempt} of ${max})` : ''}`
}
// Only from a full minute on, so a short command reads as it always did
export function findLongRun(p) {
  if (p.isUnreadable || p.isMaybeWaiting || p.stopped || isProdWrite(p) || isRetrying(p)) return null
  const run = isShellBusy(p) ? p.shell : p.status === 'working' && (p.now?.peek?.isShell || p.tool === 'codex' && p.now?.kind === 'terminal') ? p.now : null
  const age = run ? sayFullAge(office.data.now - run.at) : ''
  return age ? { text: run.text, at: run.at, age } : null
}
export function says(p, isTimed = true) {
  const doubt = doubtLine(p)
  return p.isUnreadable ? doubt : [doing(p, isTimed && findLongRun(p)), doubt].filter(Boolean).join(' · ')
}
function doing(p, run) {
  if (isProdWrite(p)) return '⚠ Looks like a write on PROD'
  if (p.isMaybeWaiting && p.status !== 'waiting') return maybeLine(p)
  if (p.stopped) return sayStopped(p)
  const retry = sayRetry(p); if (retry) return retry
  if (isShellBusy(p)) return !run ? SHELL : run.text ? `In the background: ${run.text} · ${run.age}` : `${SHELL} · ${run.age}`
  if (p.status === 'working') return run ? `${run.text} · ${run.age}` : p.now?.text || 'Working'
  if (p.status === 'waiting') return p.now?.text || 'Waiting for your answer'
  if (p.status === 'thinking') return p.lastAction ? 'Just did: ' + p.lastAction.text : 'Reading the task'
  if (p.status === 'done') return 'Report handed in'
  return p.lastAction?.kind === 'error' ? p.lastAction.text : RESTING
}
const RESTING = 'Ready for the next task'
const JOBS = { 'qa-tester': 'QA', 'Team lead': 'lead' }
const jobOf = role => JOBS[role] || role.replace(/^.*:/, '').replace(/-/g, ' ')
const since = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' }
const sayAge = (at, now) => now - at < 60000 ? 'just now' : `${since(now - at)} ago`
const WHY = {
  pipe: what => `Ran ${what}, but a pipe hid the result`,
  loop: what => `Ran ${what}, but a loop or condition hid the result`,
  after: what => `Ran ${what}, but a later command hid the result`,
  script: what => `Ran ${what} among other commands, so its result isn't clear`,
  mixed: what => `Ran ${what} with other commands. One failed, can't tell which`,
  tried: what => `Ran ${what}, but the same command also changed files`,
  empty: what => `Ran ${what}, but it may have run no tests`,
  folder: what => `Ran ${what}, but can't tell in which folder`,
  background: what => `Started ${what} in the background, no result yet`,
  stopped: what => `${what} stopped before it gave a result`,
  write: what => `Ran ${what}, but files may have changed since`,
}
// Whether a check ran after the last edit, in words that only say what the log shows
export function proofLine(p, now) {
  const proof = p.proof; if (!proof) return ''
  if (proof.state === 'passed') return 'Checked ' + sayAge(proof.checkedAt, now)
  if (proof.state === 'unknown') return proof.what && WHY[proof.reason]?.(proof.what) || "Can't tell if this was checked"
  if (proof.state === 'none' && proof.reason === 'ci') return 'No check seen, only looked at CI'
  return { failed: 'Check failed', stale: 'Edited since the last check', none: 'No check seen' }[proof.state]
}
const SKIPPED = { off: 'it is turned off', 'no-git': 'not a git repository', 'not-installed': 'Codex is not installed', 'not-signed-in': 'Codex is not signed in', 'no-tokens': 'no tokens left', 'model-refused': 'the model was refused', 'too-long': 'it took too long', failed: 'it failed' }
// What Codex's last review said; no answer is never called running
function reviewLine(r, now) {
  if (!r) return ''
  if (r.state === 'asked') return `Codex review, round ${r.round}: no answer yet · ${since(now - r.at)}`
  if (r.state === 'approved') return r.isEdited ? 'Edited since Codex approved' : `Codex approved in round ${r.round} · ${sayAge(r.at, now)}`
  if (r.state === 'changes') return `Codex asked for ${r.count === 1 ? '1 change' : `${r.count || ''} changes`.trim()} in round ${r.round}`
  if (r.state === 'unclear') return 'Codex answered without a clear verdict'
  return ['No Codex review', SKIPPED[r.reason]].filter(Boolean).join(': ') + (r.round > 1 ? `, round ${r.round}` : '')
}
// The review line borrows the colours of the check line
const toneOf = r => r?.state === 'changes' || r?.isEdited && r.state === 'approved' ? 'stale' : r?.state === 'approved' ? 'passed' : 'none'
function drawReview(p, now) {
  const line = $('#card .review'), text = reviewLine(p.review, now)
  line.hidden = !text; line.dataset.state = toneOf(p.review); set(line, text)
}
// A failed check is only worth a sign once the agent has stopped
const hasStoppedOnFailure = p => p.proof?.state === 'failed' && p.status !== 'working' && p.status !== 'thinking'
function drawSpend(p, now) {
  for (const [sel, text] of [['.context', sayHeld(p)], ['.cold', sayCold(p.cold, now)]]) { const line = $('#card ' + sel); line.hidden = !text; set(line, text) }
}
const short = path => path.split('/').slice(-3).join('/')
function fileRow(f) {
  const li = document.createElement('li'), name = document.createElement('span'); name.textContent = short(f.path); li.title = f.path; li.append(name)
  if (f.via === 'shell') { const how = document.createElement('small'); how.textContent = 'by a command'; li.append(how) }
  return li
}
const FIRST = 5
// Rebuilt only when the list changes, so the folded part stays as you left it
function drawFiles(p) {
  const box = $('#card .files'), files = p.files || [], total = Math.max(p.fileCount || 0, files.length), key = p.id + total + JSON.stringify(files.map(f => f.path))
  box.hidden = !total; if (box.dataset.key === key) return
  const isOpen = box.dataset.person === p.id && !!box.querySelector('details')?.open; box.dataset.key = key; box.dataset.person = p.id
  const head = document.createElement('h3'), list = rows => { const ul = document.createElement('ul'); ul.append(...rows.map(fileRow)); return ul }
  head.textContent = total === 1 ? '1 file changed' : `${total} files changed`; box.replaceChildren(head, list(files.slice(0, FIRST)))
  if (total <= FIRST) return
  const more = document.createElement('details'), title = document.createElement('summary'); more.open = isOpen
  title.textContent = `${total - Math.min(FIRST, files.length)} more`; more.append(title, list(files.slice(FIRST)))
  if (total > files.length) { const rest = document.createElement('small'); rest.textContent = `${total - files.length} older not listed`; more.append(rest) }
  box.append(more)
}
function drawProof(p, data) {
  const line = $('#card .proof'), text = proofLine(p, data.now), ask = $('#card .check'), key = 'check:' + p.id, stamp = p.proof?.editedAt || 0, status = statusOf(key, stamp)
  line.hidden = !text && !p.canAskCheck; line.dataset.state = p.proof?.state || ''; set(line.children[0], text); line.children[0].title = p.proof?.command || ''
  ask.hidden = !!toolName(p) || (!p.canAskCheck && !status); ask.disabled = office.isStale || isTaken(status)
  set(ask, sayAsk(status, 'Ask it to check'))
  ask.onclick = () => { if (sendOnce(key, { askCheck: p.id }, stamp)) detail() }
}
// What you asked last and what came of it, so nobody has to ask the chat where it was
function drawRecall(p, now) {
  const box = $('#card .recall'), { asked = [], answered } = p.recall || {}
  // A single request under way is already the task and the step on the card; what it came to is the news
  const isOver = !!answered && !p.stopped && !p.isShellRunning && !p.isUnreadable
  box.hidden = !asked.length; $('#card').classList.toggle('recalled', isOver && p.status === 'idle')
  const lines = [...asked.map(a => ['You asked', a]), ...answered ? [[`${toolName(p) || 'Claude'} answered`, answered]] : []]
  const key = JSON.stringify([p.id, lines])
  if (box.dataset.key !== key) {
    box.dataset.key = key
    box.replaceChildren(...lines.map(([, { text }]) => { const line = document.createElement('p'), who = document.createElement('small'); line.dir = 'auto'; line.append(who, stripControls(text)); return line }))
  }
  lines.forEach(([who, { at }], i) => set(box.children[i].firstChild, `${who} ${sayAge(at, now)}`))
  return isOver
}
// The first click says where the changes go, and only the second one sends
let codexAsked = ''
function drawCodex(p) {
  const line = $('#card .second'), [ask, back] = line.querySelectorAll('button'), key = 'codex:' + p.id, stamp = p.changedAt || 0, entry = sent.get(key)
  // A click is spent once the office no longer offers it, so a new offer starts afresh
  if (entry?.isSpent && p.canAskCodex) sent.delete(key); else if (entry && !p.canAskCodex) entry.isSpent = true
  const status = statusOf(key, stamp)
  line.hidden = !p.canAskCodex && !status
  if (codexAsked === key && (line.hidden || isTaken(status))) codexAsked = ''
  const isAsking = codexAsked === key
  ask.disabled = office.isStale || isTaken(status); back.hidden = !isAsking; line.classList.toggle('asking', isAsking)
  set(line.children[0], isAsking ? 'Codex reads the changes of this chat. This sends them to OpenAI.' : '')
  set(ask, isAsking ? 'Send to OpenAI' : sayAsk(status, 'Ask Codex'))
  ask.onclick = e => {
    // The second click of a double click is not a yes
    if (!isAsking) { if (e.detail < 2) codexAsked = key } else if (e.detail < 2 && sendOnce(key, { askCodex: p.id }, stamp)) codexAsked = ''
    detail(); line.scrollIntoView({ block: 'nearest' })
  }
  // A held key repeats its click, and that is not a second yes
  ask.onkeydown = e => { if (e.repeat || hasModifier(e)) e.preventDefault() }
  back.onclick = () => { codexAsked = ''; detail(); ask.focus() }
}
// Written once for each reading, not on every frame
export function postSign(w, p, d) { const sign = w.tag.children[1], trouble = signFor(p, d), text = trouble || workLine(p); w.tag.dataset.blocker = p.isUnreadable ? 'unread' : isHalted(p) ? 'stopped' : isMaybe(p) ? 'maybe' : p.blocker?.kind || (!text ? '' : !trouble ? 'work' : isShellBusy(p) ? 'shell' : 'check'); sign.hidden = !text; set(sign, text)
  const bar = w.tag.children[2]; if (shortStep(p)) drawSteps(bar, p); else bar.hidden = true
}
// What somebody busy is on: the job a teammate was given, or the step a lead is at
function workLine(p) {
  const retry = sayRetry(p, true); if (retry) return retry
  if (p.status !== 'working' && p.status !== 'thinking') return ''
  const run = findLongRun(p); if (run) return `${run.age} · ${run.text}`
  const hasJob = !p.lead && p.task && p.task !== 'No task description'
  return [shortStep(p), (hasJob ? p.task : p.steps?.text || p.now?.text || p.lastAction?.text) || ''].filter(Boolean).join(' · ')
}
const isMaybe = p => !!p.isMaybeWaiting && p.blocker?.kind !== 'you'
// The few words over somebody who is not moving
function signFor(p, d) {
  if (p.isUnreadable) return unreadLabel(p)
  if (isHalted(p)) return sayStopped(p)
  if (isMaybe(p)) return 'May be waiting'
  if (isRetrying(p)) return ''
  const b = p.blocker, run = !b && isShellBusy(p) && findLongRun(p); if (run) return `Command still running · ${run.age}`
  if (!b) return isShellBusy(p) ? SHELL : hasStoppedOnFailure(p) ? 'Check failed' : ''
  if (b.kind === 'you') return 'Needs you'
  if (b.kind === 'stuck') return 'Stuck ' + since(d.now - b.since)
  const on = (b.on || []).map(id => d.people.find(q => q.id === id)).filter(Boolean)
  return on.length ? `Waiting for ${jobOf(on[0].role)}${on.length > 1 ? ' +' + (on.length - 1) : ''}` : 'Waiting'
}
// The stuck text already carries its age; the command named is the helpers' longest one
function sayBlocker(b, d) {
  const run = d.people.filter(q => b.on?.includes(q.id)).map(findLongRun).filter(r => r?.text).sort((x, y) => x.at - y.at)[0]
  return (b.kind === 'stuck' ? b.text : `${b.text} · ${since(d.now - b.since)}`) + (run ? `. Running: ${run.text.replace(/^Running /, '')} · ${run.age}` : '')
}
const spent = p => p.cost || p.tokens && `${count(p.tokens.input + p.tokens.cached)} tokens in, ${count(p.tokens.output)} out`
export function drawAlerts() {
  const { choices } = office.data, isOn = choices?.on.notify, box = $('#alerts'); box.hidden = isOn === undefined
  if (box.hidden) return set($('#why'), '')
  box.setAttribute('aria-checked', isOn); box.disabled = office.isStale || !choices.canChange
  set($('#why'), choices.canChange ? sayChoice('notify') : "Alerts can't be changed: check the settings file")
}
// Not disabled while on its way, so the keyboard focus stays on it
$('#alerts').onclick = () => { if (flipChoice('notify')) drawAlerts() }
// Returns what the wall board shows above the pull requests
export function writeHeader(d) {
  const n = s => s === 'waiting' && d.needs ? new Set(watched(d.needs).map(x => x.person)).size : d.people.filter(p => p.status === s && !isShellBusy(p) && !p.isUnreadable && !p.stopped).length
  for (const k of ['working', 'thinking', 'waiting', 'idle', 'done']) { const c = $(`#chips [data-status=${k}]`); c.hidden = !n(k); set(c, `${n(k)} ${k === 'waiting' && n(k) > 1 ? 'need you' : LABEL[k].toLowerCase()}`) }
  const shells = d.people.filter(isShellBusy).length, chip = $('#chips [data-status=shell]'); chip.hidden = !shells; set(chip, `${shells} ${shells > 1 ? 'commands' : 'command'} still running`)
  // One who is listed as needing you is counted there only
  const told = new Set(watched(d.needs).filter(x => x.kind === 'stopped').map(x => x.person))
  const halted = d.people.filter(p => p.stopped && !told.has(p.id)).length, stop = $('#chips [data-status=stopped]'); stop.hidden = !halted; set(stop, `${halted} stopped`)
  const title = d.selected === 'all' && !d.isHidden ? 'Everyone in the office' : d.sessions.find(s => s.id === d.selected)?.name || (d.isHidden ? d.selected === 'all' ? 'All chats are hidden' : 'This chat is hidden' : 'This chat has ended')
  const counts = [`${d.people.length} in`, `${n('working') + n('thinking')} busy`, n('waiting') && `${n('waiting')} ${n('waiting') > 1 ? 'need' : 'needs'} you`, d.left && `${d.left} went home`].filter(Boolean).join(' · ')
  set($('#title'), title); set($('#counts'), d.left ? `${d.left} went home` : '')
  const pick = $('#pick'), opts = [['all', 'Everyone (all live chats)'], ...d.sessions.map(s => [s.id, `${s.name} (${s.project})`])]
  if (d.selected !== 'all' && !d.sessions.some(s => s.id === d.selected)) opts.push([d.selected, d.isHidden ? 'Hidden chat' : 'Ended chat'])
  const key = JSON.stringify(opts)
  if (pick.dataset.key !== key) { pick.dataset.key = key; pick.replaceChildren(...opts.map(([v, t]) => new Option(t, v))) }
  if (document.activeElement !== pick) pick.value = d.selected
  drawTeam(d); drawAlerts()
  return { title, counts }
}
function drawCheckout(line, checkout, place) {
  const text = sayCheckout(checkout, place); line.hidden = !text; set(line, text)
}
// Whoever needs you, then whoever is busy, then whoever is on a break
const rank = p => p.status === 'waiting' || p.blocker?.kind === 'you' ? 0 : p.stopped ? .5 : p.status === 'working' || p.status === 'thinking' || isShellBusy(p) ? 1 : 2
// The team list: one group for each session when there are several, then whoever went home
function drawTeam(d) {
  const list = $('#list'), rowsById = new Map([...list.children].map(e => [e.dataset.id, e])), teams = new Map(), home = []
  const rowOf = id => {
    let li = rowsById.get(id); rowsById.delete(id)
    if (!li) { li = document.createElement('button'); li.dataset.id = id; li.innerHTML = '<b></b><em></em><i></i><div></div><span></span><small></small>' }
    return li
  }
  for (const p of d.people) {
    const li = rowOf(p.id); li.onclick = () => show(p.id)
    const team = p.session || ''; if (!teams.has(team)) teams.set(team, []); teams.get(team).push([p, li])
    const [name, role, where, task, step, proof] = li.children
    li.disabled = false; li.dataset.status = lookOf(p); set(name, p.name); set(role, [toolName(p), p.role, labelOf(p)].filter(Boolean).join(' · ')); drawCheckout(where, p.checkout); set(task, p.task); set(step, says(p))
    proof.dataset.state = p.proof?.state || ''; set(proof, proofLine(p, d.now)); proof.hidden = !p.proof
  }
  for (const h of d.home || []) {
    // With something to read, the card offers that and the chat
    const li = rowOf(h.id), isChat = canChat(h.agentId) && !h.answer; li.onclick = () => isChat ? openChat(h.agentId) : show(h.id); li.disabled = false; home.push(li)
    const [name, role, where, task, step, link] = li.children
    li.dataset.status = 'done'; set(name, h.name); set(role, `Went home · ${ago(d.now - h.at)} ago`); drawCheckout(where, h.checkout); set(task, h.task); set(step, h.last)
    link.dataset.state = 'chat'; set(link, isChat ? 'Open chat' : 'Show details'); link.hidden = false
  }
  const want = [], urgency = rows => Math.min(...rows.map(([p]) => rank(p)))
  for (const [team, rows] of [...teams].sort((a, b) => urgency(a[1]) - urgency(b[1]))) {
    if (teams.size > 1) {
      const id = 'team:' + team, head = rowsById.get(id) || Object.assign(document.createElement('h4'), { className: 'team' }); rowsById.delete(id); head.dataset.id = id
      set(head, d.sessions.find(s => s.id === team)?.name || 'Other'); want.push(head)
    }
    want.push(...rows.sort((a, b) => rank(a[0]) - rank(b[0])).map(([, li]) => li))
  }
  want.push(...home)
  orderChildren(list, want)
}
const spot = new THREE.Vector3(), CROWD = 14
function placeTag(el, pos, up) {
  const v = spot.set(pos.x, up, pos.z).project(camera), r = renderer.domElement
  const isOut = Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05
  el.style.visibility = isOut ? 'hidden' : ''
  if (isOut) return null
  const w = el.offsetWidth, x = (v.x + 1) / 2 * r.clientWidth
  return { el, x: Math.max(w / 2 + 4, Math.min(r.clientWidth - w / 2 - 4, x)), y: (1 - v.y) / 2 * r.clientHeight, w, h: el.offsetHeight }
}
// Between two pixels of the display a name would be blurred
const onPixel = n => Math.round(n * devicePixelRatio) / devicePixelRatio
// How far each tag was moved off its person, so one being pointed at stays where it is
const moved = new WeakMap()
// Front tags keep their place; the ones behind move up until nothing overlaps.
function spreadTags(list) {
  const put = [], head = $('#head').getBoundingClientRect(), overlapping = a => put.find(b => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 3 && a.y > b.y - b.h - 3 && a.y - a.h < b.y + 3)
  const isUnderHead = a => a.x - a.w / 2 < head.right && a.y - a.h < head.bottom
  const isHeld = a => a.el.matches(':hover, :focus-visible') ? 1 : 0
  const panels = [$('#side'), $('#card'), $('#reader')].map(e => e.getBoundingClientRect()).filter(r => r.width)
  const isUnderPanel = a => panels.some(r => a.x + a.w / 2 > r.left && a.x - a.w / 2 < r.right && a.y > r.top && a.y - a.h < r.bottom)
  // A tag being pointed at is placed first, where it was, so it does not slide away from the pointer
  for (const a of list.filter(Boolean).sort((p, q) => isHeld(q) - isHeld(p) || q.y - p.y)) {
    const from = a.y
    if (isHeld(a)) a.y += moved.get(a.el) || 0
    for (let i = 0, hit; i < 12 && (hit = overlapping(a)); i++) a.y = hit.y - hit.h - 4
    // One that would end up behind the header goes just below it instead
    if (isUnderHead(a)) { a.y = head.bottom + a.h + 4; for (let i = 0, hit; i < 12 && (hit = overlapping(a)); i++) a.y = hit.y + a.h + 4 }
    moved.set(a.el, a.y - from); put.push(a); a.el.style.transform = `translate(${onPixel(a.x - a.w / 2)}px,${onPixel(a.y - a.h)}px)`; a.el.style.zIndex = Math.round(a.y) + 100
    // The panel is see-through enough to show a name behind it
    if (isUnderPanel(a)) a.el.style.visibility = 'hidden'
  }
}
export function tags(youTag, you, barista) {
  const list = [], isCrowd = workers.size > CROWD
  for (const w of workers.values()) {
    const p = w.p; w.tag.dataset.status = isProdWrite(p) || p.blocker?.kind === 'you' && !isHalted(p) ? 'waiting' : lookOf(p); set(w.tag.children[0], p.name)
    // In a crowd only leads and whoever is in trouble keep their name; the others are a dot until pointed at
    w.tag.classList.toggle('tiny', isCrowd && !p.lead && w.tag.dataset.status !== 'waiting' && !p.stopped && p.blocker?.kind !== 'stuck' && w.id !== office.openId)
    list.push(placeTag(w.tag, w.body.pos, 1.95))
  }
  spreadTags([...list, placeTag(barista.tag, barista.body.pos, 1.95), placeTag(youTag, you, 1.9)])
}
let opener = null
// The card keeps the focus where it is for the list, which steps through cards from its rows
export function show(id, isKeepFocus) {
  office.wanted = null
  if (!findShown(id)) {
    if (office.data.selected === 'all') return note('Not in the office any more')
    // They may be in another chat, so everyone is read and the card opens with that reading
    office.wanted = id; return send({ session: 'all' })
  }
  closeReader(); closeRecap()
  if (!office.openId) opener = document.activeElement
  office.openId = id; focusOn(id); $('#card').hidden = false; $('#card').scrollTop = 0; document.body.classList.add('carded'); detail()
  if (!isKeepFocus) $('#card .close').focus({ preventScroll: true })
}
// Opens the card asked for above once everyone has been read
export function showWanted() { const id = office.wanted; if (id && office.data.selected === 'all') show(id) }
// Once you do something else the card must not open and take the focus
for (const type of ['click', 'keydown']) addEventListener(type, () => { office.wanted = null }, true)
let noteShown = 0
export function note(text) { set($('#note'), text); clearTimeout(noteShown); noteShown = setTimeout(() => set($('#note'), ''), 5000) }
export function closeCard() {
  if (!office.openId) return
  const isHeld = $('#card').contains(document.activeElement)
  office.openId = null; watchCard(''); $('#card').hidden = true; document.body.classList.remove('carded')
  if (isHeld && opener?.isConnected) opener.focus({ preventScroll: true })
  if (office.room) frameAll()
}
// Somebody who went home has a task, a last step, a place and maybe a review, and nothing that is happening now
function drawAway(p, data) {
  $('#card .progress').hidden = true; set($('#card h2'), p.name); set($('#card em'), 'Went home'); set($('#card .role'), placeLine(p.place)); set($('#card .task'), p.task); set($('#card .doing'), p.last); set($('#card .facts'), `went home ${ago(data.now - p.at)} ago`)
  for (const sel of [
    '.blocked',
    '.proof',
    '.second',
    '.resume',
    '.tuning',
    '.hiring',
  ]) $('#card ' + sel).hidden = true
  drawCheckout($('#card .branch'), p.checkout, p.place); drawSpend(p, data.now)
  drawRecall(p, data.now); drawReview(p, data.now); drawFiles({ id: p.id }); $('#card ol').replaceChildren()
}
export function detail() {
  const data = office.data, p = findShown(office.openId); if (!p) return isRestarting(office.openId) ? undefined : closeCard()
  $('#card').classList.toggle('away', !!p.isAway); watchCard(p.isAway ? '' : p.id)
  $('#card .chat').hidden = !canChat(p.agentId); $('#card .chat').onclick = () => openChat(p.agentId)
  const read = $('#card .peruse'); read.hidden = !p.answer; read.disabled = office.isStale; read.onclick = () => openReader({ person: p.id, ...p }, read)
  // A chat started outside Paseo has no button here, so the card says where to answer
  const outside = $('#card .outside'), where = p.place?.app && placeLine(p.place); outside.hidden = !p.lead || !!p.agentId || p.tool === 'other' || p.place?.app === 'Paseo'
  set(outside, where ? `Runs outside Paseo, in ${where}. Answer it there.` : 'Runs outside Paseo. Answer it where it runs.')
  if (p.isAway) { $('#card').dataset.status = 'done'; return drawAway(p, data) }
  const isTuned = drawTuning(p)
  // The monitor would say the work is finished
  $('#card').classList.toggle('halted', !!p.stopped); $('#card').dataset.status = lookOf(p); set($('#card h2'), p.name); set($('#card em'), labelOf(p)); set($('#card .role'), [toolName(p), p.role, !isTuned && (p.lead ? p.model.replace(/^claude-/, '') : sayRuns(p)), placeLine(p.place)].filter(Boolean).join(' · ')); set($('#card .task'), p.task); drawCheckout($('#card .branch'), p.checkout, p.place)
  drawHiring(p)
  const isOver = drawRecall(p, data.now), saying = says(p)
  drawProgress($('#card .progress'), p); set($('#card .doing'), isOver && saying === RESTING ? '' : saying); set($('#card .facts'), [p.lead ? p.cost : spent(p), p.busyMs && `${ago(p.busyMs)} working`, p.tool !== 'other' && `${p.tools} actions`, `here for ${ago(data.now - p.startedAt)}`, p.now && `this step ${ago(data.now - p.now.at)}`].filter(Boolean).join(' · '))
  const blocked = $('#card .blocked'); blocked.hidden = !p.blocker; if (p.blocker) set(blocked, sayBlocker(p.blocker, data))
  drawProof(p, data); drawReview(p, data.now); drawCodex(p); drawCardResume(p.id, detail); drawFiles(p)
  drawSpend(p, data.now)
  $('#card ol').replaceChildren(...p.log.slice().reverse().map(e => {
    const li = document.createElement('li'), s = document.createElement('span'), m = document.createElement('small')
    li.dataset.kind = e.kind; li.className = e.state || ''; s.textContent = e.text; li.title = new Date(e.at).toLocaleTimeString([], { hour12: false })
    m.textContent = e.state === 'running' ? 'now' : e.state === 'failed' ? 'failed' : e.kind === 'prod' || e.kind === 'staging' ? `${e.kind} ${e.isWrite ? 'write' : 'read'}` : e.took > 999 ? ago(e.took) : ''; li.append(s, m); return li
  }))
}
// Only your own pick is kept for next time
$('#pick').onchange = e => { office.wanted = null; send({ session: e.target.value }); if (!office.isDemo) send({ remember: { session: e.target.value } }); if (!e.target.matches(':focus-visible')) e.target.blur() }
$('#card .close').onclick = closeCard
$('#fit').onclick = () => office.room && frameAll()

