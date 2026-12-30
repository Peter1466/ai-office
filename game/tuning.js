// The model and effort of a chat on its card: what is set now, a list to change it, and what became of a change
import { LARGE_CHAT } from '../shared/large'
import { $, set, office, send, sent, count, stripControls, hasModifier } from './state.js'
import { forgetHiring, takeHiring } from './hiring.js'

const box = $('#card .tuning'), [cost, unfit, said] = box.querySelectorAll('p')
const picks = { model: box.querySelector('[data-kind=model]'), effort: box.querySelector('[data-kind=effort]') }
const keyOf = (person, kind) => `tune:${person}:${kind}`
let watching = '', tuning = null, result = null

// The panel reads the models only for the card that is open
export function watchCard(id) {
  if (office.isDemo || watching === id) return
  watching = id; tuning = result = null; forgetHiring(); changedAt = -Infinity; send({ card: id })
}
// What was said about a change is over once Paseo reports another value later, such as one picked in the chat itself
const SETTLED = 2000
export function takeTuning(got) {
  if (got.person !== watching) return
  if (got.hire !== undefined) return takeHiring(got)
  tuning = got; if (result && Date.now() - result.at > SETTLED) result = null
}
const isResting = p => p.status === 'idle' || p.status === 'done'
// Only the result of the last click of its kind counts
export function takeTuned(got) {
  const key = keyOf(got.person, got.kind), asked = sent.get(key); if (asked?.stamp !== got.turn) return
  sent.delete(key); changedAt = Date.now(); if (got.person !== watching) return
  const p = office.data.people.find(p => p.id === watching)
  result = { ...got, id: asked.id, at: Date.now(), isMidTurn: !!p && !isResting(p) }
}

const nameOf = (list, id) => stripControls(list.find(one => one.id === id)?.label || id)
const isChanging = kind => sent.has(keyOf(watching, kind))
// To apply some changes Paseo starts Claude anew, and for a moment the chat is in no reading
const RESTART = 10000
let changedAt = -Infinity
export const isRestarting = id => watching === id && (isChanging('model') || isChanging('effort') || Date.now() - changedAt < RESTART)
function sayResult({ offer }, p) {
  if (isChanging('model') || isChanging('effort')) return 'Changing…'
  if (!result) return ''
  if (result.status !== 'done') return result.reason ? 'Not changed: ' + stripControls(result.reason) : 'Could not change it. Try again'
  // A turn that starts later runs on what was picked
  if (isResting(p)) result.isMidTurn = false
  const [word, list, id] = result.kind === 'model' ? ['Model', offer.models, offer.model] : ['Effort', offer.efforts, offer.effort]
  if (id !== result.id) return `${word} is ${nameOf(list, id)}, not the one you picked.`
  return `${word} is now ${nameOf(list, id)}.${result.isMidTurn ? ' A turn that is running may finish on the old one.' : ''}`
}

const makeOption = one => Object.assign(document.createElement('option'), { value: one.id, textContent: stripControls(one.label) })
// Made anew only when the list is another one, so a redraw never closes it while it is open
export function fill(pick, list) {
  const key = JSON.stringify(list); if (pick.dataset.key === key) return
  const old = list.filter(one => one.isOld), group = document.createElement('optgroup')
  group.label = 'Older models'; group.append(...old.map(makeOption))
  pick.dataset.key = key; pick.replaceChildren(...list.filter(one => !one.isOld).map(makeOption), ...old.length ? [group] : [])
}
const isOff = kind => office.isStale || kind === 'effort' && isChanging('model')
function drawPick(kind, list, id) {
  const pick = picks[kind]; pick.parentElement.hidden = !list.length; fill(pick, list)
  // Until Paseo has answered, the list keeps what was clicked
  if (!isChanging(kind) && pick.value !== id) pick.value = id
  // Turning off the one in use would throw the keyboard focus away; a pick is refused below instead
  pick.disabled = isOff(kind) && document.activeElement !== pick
}
// Whether the card shows the controls, and so needs no model in its text
export function drawTuning(p) {
  const offer = !office.isDemo && p.lead && p.agentId && tuning?.person === p.id && tuning.offer
  box.hidden = !offer; if (!offer) return false
  drawPick('model', offer.models, offer.model); drawPick('effort', offer.efforts, offer.effort)
  const isLarge = p.context?.used >= LARGE_CHAT && !p.cold
  cost.hidden = !isLarge; set(cost, isLarge ? `Changing the model or effort can make the next message read about ${count(p.context.used)} tokens again.` : '')
  unfit.hidden = !offer.isUnfit; set(unfit, offer.isUnfit ? `${nameOf(offer.models, offer.model)} doesn't offer ${nameOf(offer.efforts, offer.effort)}. Pick another effort.` : '')
  said.classList.toggle('failed', !!result && result.status !== 'done'); set(said, sayResult(tuning, p)); return true
}
// Counts on after a reload, so an answer to the page before is not taken for a new one
let turn = Date.now()
function choose(kind, id) {
  const p = office.data.people.find(p => p.id === watching); if (!p || !tuning) return
  if (isOff(kind)) result = { status: 'refused' }
  else { result = null; sent.set(keyOf(watching, kind), { status: 'sending', stamp: ++turn, id }); send({ tune: { person: watching, kind, id, turn } }) }
  drawTuning(p)
}
const isMac = /Mac/.test(navigator.platform)
// On a closed list a letter picks at once, and off a Mac so do the arrows: a stray key must not change a chat. Space opens the list
export const isPickingKey = e => !hasModifier(e) && (e.key.length === 1 && e.key !== ' ' || !isMac && /^(Arrow|Page|Home|End)/.test(e.key))
for (const [kind, pick] of Object.entries(picks)) {
  pick.onchange = () => choose(kind, pick.value)
  pick.onkeydown = e => { if (isPickingKey(e)) e.preventDefault() }
}
