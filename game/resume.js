// Continue on a stopped chat: the button or the reason there is none, on its row and card, and one bar for several
import { $, set, office, SAID, sendOnce, statusOf, isTaken, watched, hasModifier, stripControls } from './state.js'
import { el, press, isSettling } from './inbox.js'

const WHY = { early: 'Continue it after that, or open the chat to go on sooner.', sent: 'Already asked to continue. Open the chat if nothing happens.', codex: "Codex chats can't be continued from here yet. Open the chat.", terminal: 'Continue it in its terminal.' }
const RESULTS = { ...SAID, gone: 'It already went on', busy: 'It is working again', asking: 'It waits for your OK. Open the chat', queued: 'A message is already waiting in the chat', refused: 'Open the chat to continue it', unsure: 'It may have arrived. Open the chat', again: WHY.sent, early: 'The usage limit has not reset yet' }
const keyFor = id => 'resume:' + id
const sendResume = id => sendOnce(keyFor(id), { resume: id })

// The date is said only when the limit does not reset today
function sayReset(at) {
  if (!at) return ''
  const when = new Date(at), time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const day = when.toDateString() === new Date(office.data.now).toDateString() ? '' : ' on ' + when.toLocaleDateString([], { month: 'short', day: 'numeric' })
  return `The limit resets at ${time}${day}.`
}
// What one stop offers: the button and what became of a click, or only the reason there is no button
function readResume({ id, resume: { state, at } }) {
  if (state !== 'ready') return { isReady: false, words: [WHY[state], sayReset(at)].filter(Boolean).reverse().join(' ') }
  const status = statusOf(keyFor(id))
  return { isReady: true, words: RESULTS[status] || '', isOff: office.isStale || isTaken(status) }
}

// A click writes into the chat, so both Continue buttons say what it sends
function describeContinue(go) {
  go.title = 'Sends "Continue where you stopped." to this chat'; go.setAttribute('aria-description', go.title)
}

export function drawResume(need, redraw) {
  const { isReady, words, isOff } = readResume(need), note = words && el('span', isReady ? 'state' : 'where', words)
  if (!isReady) return [note]
  if (note) note.setAttribute('role', 'status')
  const box = el('span', 'opts'), go = press('', 'Continue', e => { if (!isSettling(e) && sendResume(need.id)) redraw() })
  go.disabled = isOff; go.dataset.role = 'resume'; describeContinue(go); box.append(go)
  return [box, note]
}
export function drawCardResume(person, redraw) {
  const need = office.data.needs?.find(n => n.kind === 'stopped' && n.person === person && n.resume), line = $('#card .resume')
  line.hidden = !need; if (!need) return
  const [says, go] = line.children, { isReady, words, isOff } = readResume(need)
  set(says, words); describeContinue(go); go.hidden = !isReady; go.disabled = !!isOff; go.onclick = () => { if (sendResume(need.id)) redraw() }
}

// The ids named at the first click; only those are sent at the second
let asked = '', bar
export const getResumeAsked = () => asked
export const resetResume = () => { asked = '' }
// Made once, so the keyboard focus and the described sentence stay across redraws
function makeBar() {
  const box = el('div', 'second go-all'), says = el('span'), back = press('drop', 'Not now'), go = press('check', '')
  says.id = 'resume-says'; says.setAttribute('role', 'status'); back.dataset.role = 'resume-back'; go.dataset.role = 'resume-all'
  // A held key repeats its click, and that is not a second yes
  go.onkeydown = e => { if (e.repeat || hasModifier(e)) e.preventDefault() }
  box.append(says, back, go)
  return box
}
export function drawResumeBar(needs, redraw) {
  const ready = watched(needs).filter(n => n.resume?.state === 'ready' && !statusOf(keyFor(n.id)))
  const ids = ready.map(n => n.id).sort().join()
  // Another set than the one named starts over
  if (asked !== ids || ready.length < 2) asked = ''
  if (ready.length < 2) return []
  bar ||= makeBar()
  const [says, back, go] = bar.children, isAsking = !!asked
  set(says, isAsking ? `This sends "Continue where you stopped." to: ${ready.map(n => stripControls(n.session)).join(', ')}.` : '')
  set(go, isAsking ? `Continue ${ready.length} chats` : `Continue all (${ready.length})`); go.disabled = office.isStale; back.hidden = !isAsking
  if (isAsking) go.setAttribute('aria-describedby', says.id); else go.removeAttribute('aria-describedby')
  go.onclick = e => {
    // The second click of a double click is not a yes
    if (isSettling(e) || e.detail >= 2) return
    if (!isAsking) { asked = ids; return redraw() }
    asked = ''; ready.forEach(n => sendResume(n.id)); redraw()
    // The bar is gone, so the focus moves to the first chat it named
    $(`#items [data-id="${CSS.escape(ready[0].id)}"]`)?.focus()
  }
  back.onclick = () => { asked = ''; redraw(); go.focus() }
  return [bar]
}
