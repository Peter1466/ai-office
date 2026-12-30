// On a helper's card: what the next helpers of its role are started with, asked for through the lead on a click
import { nameEffort, sayHire } from '../shared/hiring'
import { $, set, office, send, sendOnce, sent, statusOf, isTaken, stripControls, hasModifier, SAID } from './state.js'
import { fill, isPickingKey } from './tuning.js'

const box = $('#card .hiring'), [plain, preview, keeps, said] = box.querySelectorAll('p'), [title, controls] = [box.querySelector('b'), box.querySelector('div')], button = box.querySelector('button')
const picks = { model: box.querySelector('[data-kind=model]'), effort: box.querySelector('[data-kind=effort]') }
const BLOCKED = {
  fork: "A copy of the lead always runs on the lead's model.", nested: "Another helper started this one, so its model can't be chosen here.",
  outside: 'Its lead runs outside Paseo. Tell it there which model to use.', codex: 'Tell its lead in the chat which model to use.',
}
const OUTCOMES = {
  waiting: 'Sent. The lead was working, so it reads this after that turn.', asking: 'The lead is waiting for your answer. Answer it first.',
  again: 'You already asked for that.', refused: "That can't be sent now.", gone: 'This helper is no longer here.', unsure: "It may have arrived. Check the lead's chat",
}
const LEFT = { id: '', label: 'Lead decides' }
// picked stays null until the lists are touched, so they follow what was asked; a card opened again says only what was asked
let offer = null, picked = null, held = ''

export function forgetHiring() {
  if (sent.get(`hire:${held}`)?.status !== 'sending') sent.delete(`hire:${held}`)
  offer = picked = null; held = ''
}
export function takeHiring({ hire }) { offer = hire }

export const sayRuns = p => [p.hire?.model || p.model.replace(/^claude-/, ''), p.effort && `${nameEffort({ id: p.effort })} effort`].filter(Boolean).join(' · ')

const keyOfPicks = one => `${one.model}|${one.effort}`
const nameModel = id => offer?.models.find(m => m.id === id)?.label || nameEffort({ id })
const nameAsk = ({ model, effort }) => stripControls([model && nameModel(model), effort && nameEffort({ id: effort })].filter(Boolean).join(', '))

function sayAsked(asked) {
  if (!asked.model && !asked.effort) return 'You may have let the lead decide again. Check its chat.'
  return `${asked.isUnsure ? 'You may have asked for' : 'You asked for'}: ${nameAsk(asked)}`
}
function sayStatus(status, { model, effort }) {
  if (status === 'sent') return model || effort ? `Sent. New ones should use ${nameAsk({ model, effort })}.` : 'Sent. The lead decides again.'
  return OUTCOMES[status] || SAID[status] || ''
}

// Only what the lists offer can be picked: an effort the model lacks falls back to the lead
function readPicks(asked, lists) {
  const want = picked || asked || { model: '', effort: '' }
  const model = lists.models.some(m => m.id === want.model) ? want.model : ''
  const efforts = lists.models.find(m => m.id === model)?.efforts || lists.efforts
  return { model, effort: efforts.some(e => e.id === want.effort) ? want.effort : '', efforts }
}

export function drawHiring(p) {
  const hire = !p.lead && p.hire; box.hidden = !hire || office.isDemo; if (box.hidden) return
  held = p.id
  const lists = hire.state === 'ready' && offer, asked = hire.asked
  plain.hidden = !BLOCKED[hire.state]; set(plain, BLOCKED[hire.state] || '')
  title.hidden = controls.hidden = keeps.hidden = !lists
  const now = lists && readPicks(asked, lists), stamp = now ? keyOfPicks(now) : '', key = `hire:${p.id}`
  const isAsked = !!now && !!asked && !asked.isUnsure && stamp === keyOfPicks(asked)
  const status = now ? statusOf(key, stamp) : ''
  set(said, status ? sayStatus(status, now) : asked && hire.state === 'ready' ? sayAsked(asked) : '')
  preview.hidden = true
  if (!lists) return
  set(title, `Next ${stripControls(hire.role.split(':').at(-1)) || 'helper'}`)
  for (const [kind, list] of [['model', lists.models], ['effort', now.efforts]]) {
    const pick = picks[kind]; fill(pick, [LEFT, ...list])
    if (pick.value !== now[kind]) pick.value = now[kind]
    // Turning off the one in use would throw the keyboard focus away
    pick.disabled = office.isStale && document.activeElement !== pick
  }
  const isNew = !isAsked && (asked ? !!picked || stamp === keyOfPicks(asked) : !!picked && stamp !== '|')
  // An answer says only whose card it is for, so one is under way at a time
  const canSend = isNew && !office.isStale && !isTaken(status) && sent.get(key)?.status !== 'sending'
  preview.hidden = !isNew; set(preview, isNew ? `This sends to the lead, and uses some tokens: "${sayHire({ role: hire.role, model: now.model, effort: now.effort, isCodex: p.tool === 'codex' })}"` : '')
  button.disabled = !canSend && document.activeElement !== button; button.setAttribute('aria-disabled', !canSend)
  button.onclick = () => {
    if (canSend && sendOnce(key, { hire: { person: p.id, model: now.model, effort: now.effort } }, stamp)) drawHiring(p)
  }
}
for (const [kind, pick] of Object.entries(picks)) {
  pick.onchange = () => {
    const p = office.data.people.find(p => p.id === held); if (!p) return
    picked = { ...readPicks(p.hire.asked, offer), [kind]: pick.value }
    drawHiring(p)
  }
  pick.onkeydown = e => { if (isPickingKey(e)) e.preventDefault() }
}
// A held key repeats its click, and that is not a second yes
button.onkeydown = e => { if (e.repeat || hasModifier(e)) e.preventDefault() }
