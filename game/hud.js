// The text around the 3D view: name tags, the side card, the team list and the header.
import * as THREE from 'three'
import { fit } from './screen.js'
import { $, set, office, workers, LABEL, ago, canChat, openChat, watched } from './state.js'
import { camera, renderer, frameAll, focusOn } from './view.js'

// The side card gets its own drawing at the sharpness of the display, not a stretched copy of the small one
export const cardScreen = { ctx: $('#screen').getContext('2d'), w: 640, h: 384, t: {} }
export function sharpenCard() {
  const c = $('#screen'), px = Math.max(640, Math.round(c.clientWidth * devicePixelRatio * 1.25)), scale = px / 640
  if (c.width !== px) { c.width = px; c.height = Math.round(384 * scale); cardScreen.key = null }
  cardScreen.ctx.setTransform(scale, 0, 0, scale, 0, 0)
}

const isProdWrite = p => p.now?.kind === 'prod' && p.now.isWrite
function says(p) {
  if (isProdWrite(p)) return '⚠ Looks like a write on PROD'
  if (p.status === 'working') return p.now?.text || 'Working'
  if (p.status === 'waiting') return p.now?.text || 'Waiting for your answer'
  if (p.status === 'thinking') return p.lastAction ? 'Just did: ' + p.lastAction.text : 'Reading the brief'
  return p.status === 'done' ? 'Report handed in' : 'Ready for the next task'
}
const JOBS = { 'qa-tester': 'QA', 'Team lead': 'lead' }
const jobOf = role => JOBS[role] || role.replace(/^.*:/, '').replace(/-/g, ' ')
const since = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' }
// Written once for each reading, not on every frame
export function postSign(w, p, d) { const sign = w.tag.children[1], text = signFor(p, d); w.tag.dataset.blocker = p.blocker?.kind || ''; sign.hidden = !text; set(sign, text) }
// The few words over somebody who is not moving
function signFor(p, d) {
  const b = p.blocker; if (!b) return ''
  if (b.kind === 'you') return 'Needs you'
  if (b.kind === 'stuck') return 'Stuck ' + since(d.now - b.since)
  const on = (b.on || []).map(id => d.people.find(q => q.id === id)).filter(Boolean)
  return on.length ? `Waiting for ${jobOf(on[0].role)}${on.length > 1 ? ' +' + (on.length - 1) : ''}` : 'Waiting'
}
const count = n => n < 1000 ? String(n) : n < 1e6 ? Math.round(n / 1000) + 'k' : (n / 1e6).toFixed(1) + 'M'
const spent = p => p.cost || p.tokens && `${count(p.tokens.input + p.tokens.cached)} tokens in, ${count(p.tokens.output)} out`
// Returns what the wall board shows above the pull requests
export function writeHeader(d) {
  const n = s => s === 'waiting' && d.needs ? watched(d.needs).length : d.people.filter(p => p.status === s).length
  for (const k of ['working', 'thinking', 'waiting', 'idle', 'done']) { const c = $(`#chips [data-status=${k}]`); c.hidden = !n(k); set(c, `${n(k)} ${k === 'waiting' && n(k) > 1 ? 'need you' : LABEL[k].toLowerCase()}`) }
  const title = d.selected === 'all' ? 'Everyone in the office' : d.sessions.find(s => s.id === d.selected)?.name || 'This session has ended'
  const counts = [`${d.people.length} in`, `${n('working') + n('thinking')} busy`, n('waiting') && `${n('waiting')} ${n('waiting') > 1 ? 'need' : 'needs'} you`, d.left && `${d.left} went home`].filter(Boolean).join(' · ')
  set($('#title'), title); set($('#counts'), d.left ? `${d.left} finished and went home` : '')
  const pick = $('#pick'), opts = [['all', 'Everyone (all live sessions)'], ...d.sessions.map(s => [s.id, `${s.name} (${s.project})`])], key = JSON.stringify(opts)
  if (pick.dataset.key !== key) { pick.dataset.key = key; pick.replaceChildren(...opts.map(([v, t]) => new Option(t, v))) }
  if (document.activeElement !== pick) pick.value = d.selected
  const list = $('#list'), rowsById = new Map([...list.children].map(e => [e.dataset.id, e]))
  for (const p of d.people) {
    let li = rowsById.get(p.id); rowsById.delete(p.id)
    if (!li) { li = document.createElement('button'); li.dataset.id = p.id; li.innerHTML = '<b></b><em></em><div></div><span></span>'; li.onclick = () => show(p.id); list.append(li) }
    li.dataset.status = p.status; set(li.children[0], p.name); set(li.children[1], `${p.role} · ${LABEL[p.status]}`); set(li.children[2], p.task); set(li.children[3], says(p))
  }
  for (const li of rowsById.values()) li.remove()
  return { title, counts }
}
const spot = new THREE.Vector3()
function placeTag(el, pos, up) {
  const v = spot.set(pos.x, up, pos.z).project(camera), r = renderer.domElement
  const isOut = Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05
  el.style.visibility = isOut ? 'hidden' : ''
  if (isOut) return null
  const w = el.offsetWidth, x = (v.x + 1) / 2 * r.clientWidth
  return { el, x: Math.max(w / 2 + 4, Math.min(r.clientWidth - w / 2 - 4, x)), y: (1 - v.y) / 2 * r.clientHeight, w, h: el.offsetHeight }
}
// Front tags keep their place; the ones behind move up until nothing overlaps.
function spreadTags(list) {
  const put = []
  for (const a of list.filter(Boolean).sort((p, q) => q.y - p.y)) {
    for (let i = 0; i < 12; i++) {
      const hit = put.find(b => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 3 && a.y > b.y - b.h - 3 && a.y - a.h < b.y + 3)
      if (!hit) break
      a.y = hit.y - hit.h - 4
    }
    put.push(a); a.el.style.transform = `translate(${a.x - a.w / 2}px,${a.y - a.h}px)`; a.el.style.zIndex = Math.round(a.y) + 100
  }
}
export function tags(youTag, you, barista) {
  const list = []
  for (const w of workers.values()) {
    const p = w.p; w.tag.dataset.status = isProdWrite(p) || p.blocker?.kind === 'you' ? 'waiting' : p.status; set(w.tag.children[0], p.name)
    list.push(placeTag(w.tag, w.body.pos, 1.95))
  }
  spreadTags([...list, placeTag(barista.tag, barista.body.pos, 1.95), placeTag(youTag, you, 1.9)])
}
export function show(id) { office.openId = id; focusOn(id); $('#card').hidden = false; $('#card ol').scrollTop = 0; document.body.classList.add('carded'); detail() }
export function closeCard() { if (!office.openId) return; office.openId = null; $('#card').hidden = true; document.body.classList.remove('carded'); if (office.room) frameAll() }
export function detail() {
  const data = office.data, p = data.people.find(p => p.id === office.openId); if (!p) return closeCard()
  $('#card').dataset.status = p.status; set($('#card h2'), p.name); set($('#card em'), LABEL[p.status]); set($('#card .role'), [p.role, p.model.replace(/^claude-/, '')].filter(Boolean).join(' · ')); set($('#card .task'), p.task)
  set($('#card .doing'), says(p)); set($('#card .facts'), [spent(p), p.busyMs && `${ago(p.busyMs)} working`, `${p.tools} actions`, `here for ${ago(data.now - p.startedAt)}`, p.now && `this step ${ago(data.now - p.now.at)}`].filter(Boolean).join(' · '))
  const blocked = $('#card .blocked'); blocked.hidden = !p.blocker; if (p.blocker) set(blocked, /\d/.test(p.blocker.text) ? p.blocker.text : `${p.blocker.text} · ${since(data.now - p.blocker.since)}`)
  $('#card .chat').hidden = !canChat(p.agentId); $('#card .chat').onclick = () => openChat(p.agentId)
  $('#card ol').replaceChildren(...p.log.slice().reverse().map(e => {
    const li = document.createElement('li'), s = document.createElement('span'), m = document.createElement('small')
    li.dataset.kind = e.kind; li.className = e.state || ''; s.textContent = e.text; li.title = new Date(e.at).toLocaleTimeString([], { hour12: false })
    m.textContent = e.state === 'running' ? 'now' : e.state === 'failed' ? 'failed' : e.kind === 'prod' || e.kind === 'staging' ? `${e.kind} ${e.isWrite ? 'write' : 'read'}` : e.took > 999 ? ago(e.took) : ''; li.append(s, m); return li
  }))
}
$('#pick').onchange = e => { parent.postMessage({ session: e.target.value }, '*'); e.target.blur() }
$('#card .close').onclick = closeCard
$('#fit').onclick = () => office.room && frameAll()

