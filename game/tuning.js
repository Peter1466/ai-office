// The model and effort of a chat on its card: what is set now, a list to change it, and what became of a change
import { LARGE_CHAT } from '../shared/large'
import { $, set, office, send, sent, count, stripControls } from './state.js'

const box = $('#card .tuning'), [cost, unfit, said] = box.querySelectorAll('p')
const picks = { model: box.querySelector('[data-kind=model]'), effort: box.querySelector('[data-kind=effort]') }
const keyOf = (person, kind) => `tune:${person}:${kind}`
let watching = '', tuning = null, result = null

// The panel reads the models only for the card that is open
export function watchCard(id) {
  if (office.isDemo || watching === id) return
  watching = id; tuning = result = null; send({ card: id })
}
export const takeTuning = got => { if (got.person === watching) tuning = got }
export function takeTuned(got) {
  sent.delete(keyOf(got.person, got.kind))
  if (got.person === watching) result = got
}

const nameOf = (list, id) => stripControls(list.find(one => one.id === id)?.label || id)
const isChanging = kind => sent.has(keyOf(watching, kind))
function sayResult({ offer }, p) {
  if (isChanging('model') || isChanging('effort')) return 'Changing…'
  if (!result) return ''
  if (result.status !== 'done') return result.reason ? 'Not changed: ' + stripControls(result.reason) : 'Could not change it. Try again'
  const now = result.kind === 'model' ? nameOf(offer.models, offer.model) : nameOf(offer.efforts, offer.effort)
  return `${result.kind === 'model' ? 'Model' : 'Effort'} is now ${now}.${p.status === 'idle' || p.status === 'done' ? '' : ' A turn that is running may finish on the old one.'}`
}

const makeOption = one => Object.assign(document.createElement('option'), { value: one.id, textContent: stripControls(one.label) })
// Made anew only when the list is another one, so a redraw never closes it while it is open
function fill(pick, list) {
  const key = JSON.stringify(list); if (pick.dataset.key === key) return
  const old = list.filter(one => one.isOld), group = document.createElement('optgroup')
  group.label = 'Older models'; group.append(...old.map(makeOption))
  pick.dataset.key = key; pick.replaceChildren(...list.filter(one => !one.isOld).map(makeOption), ...old.length ? [group] : [])
}
function drawPick(kind, list, id) {
  const pick = picks[kind]; pick.parentElement.hidden = !list.length; fill(pick, list)
  // Until Paseo has answered, the list keeps what was clicked
  if (!isChanging(kind) && pick.value !== id) pick.value = id
  pick.disabled = office.isStale || kind === 'effort' && isChanging('model')
}
// Whether the card shows the controls, and so needs no model in its text
export function drawTuning(p) {
  const offer = !office.isDemo && tuning?.person === p.id && tuning.offer
  box.hidden = !offer; if (!offer) return false
  drawPick('model', offer.models, offer.model); drawPick('effort', offer.efforts, offer.effort)
  const isLarge = p.context?.used >= LARGE_CHAT && !p.cold
  cost.hidden = !isLarge; set(cost, isLarge ? `Changing the model or effort can make the next message read about ${count(p.context.used)} tokens again.` : '')
  unfit.hidden = !offer.isUnfit; set(unfit, offer.isUnfit ? `${nameOf(offer.models, offer.model)} doesn't offer ${nameOf(offer.efforts, offer.effort)}. Pick another effort.` : '')
  set(said, sayResult(tuning, p)); return true
}
for (const [kind, pick] of Object.entries(picks)) pick.onchange = () => {
  if (office.isStale || !tuning) return
  sent.set(keyOf(watching, kind), { status: 'sending', stamp: 0 }); result = null
  send({ tune: { person: watching, kind, id: pick.value } }); drawTuning(office.data.people.find(p => p.id === watching) || {})
}
