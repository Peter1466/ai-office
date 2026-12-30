// Allow once or deny one waiting shell command. A wrong Allow is the worst thing this page can do.
import { office, send, sent, sendOnce, settle, statusOf, isTaken, stripControls, hasModifier, SAID } from './state.js'
import { el, press, isSettling, drawPanel, SETTLE } from './inbox.js'
import { note } from './hud.js'

// Anything unseen or that reorders a line, and spaces a shell reads differently; new lines and tabs are shown as they are
const UNSEEN = /(?![\n\t ])[\p{Cc}\p{Cf}\p{Z}\u115f\u1160\u3164\uffa0]/u
// Shown whole and as it runs, or not offered at all
export const isOffered = ({ permission }) => !!permission?.command && !!permission.seal && !UNSEEN.test(permission.command + permission.folder)

const WORDS = {
  sending: SAID.sending, gone: SAID.gone, failed: SAID.failed, demo: SAID.demo, changed: 'It changed. Reading it again…',
  refused: "The office can't answer this one. Open the chat", unsure: "Sent, but the office can't tell if it arrived. Look in the chat",
}
// Somebody may have answered in the chat at the same moment, so the press is named and its effect is not claimed
const sayDecision = ({ status, pressed }) => status === 'sent' ? `Answered. You pressed ${pressed}` : WORDS[status] || ''
const listDecisions = n => [...sent].filter(([key]) => key.startsWith(`decide:${n.id}:`))
// After an unsure answer the request comes back without buttons, and the row still says why
export const drawUnsure = n => n.answer !== 'decide' && listDecisions(n).some(([, entry]) => entry.status === 'unsure') && el('span', 'state', WORDS.unsure)
function drawSaid({ status, pressed }) {
  if (status !== 'sent') return el('span', 'state', sayDecision({ status }))
  const line = el('span', 'state', 'Answered. '); line.append(el('small', '', `You pressed ${pressed}`)); return line
}

export function takeDecision(key, status) {
  settle(key, status)
  const entry = sent.get(key), said = entry && sayDecision(entry)
  // The row may be gone with the next reading, so the answer is also said at the top
  if (said) note(said)
}

// Where each button was last seen, and since when it has rested there
const rested = new Map()
let watching = 0
const placeOf = b => { const { x, y, width, height } = b.getBoundingClientRect(); return [x, y, width, height].map(Math.round).join() + b.disabled }
function watchButtons() {
  const here = new Set()
  for (const b of document.querySelectorAll('#items [data-guard]')) {
    const id = b.dataset.guard, at = placeOf(b); here.add(id)
    if (rested.get(id)?.at !== at) rested.set(id, { at, since: performance.now() })
  }
  for (const id of rested.keys()) if (!here.has(id)) rested.delete(id)
  watching = here.size ? requestAnimationFrame(watchButtons) : 0
}
export function watchDecisions() { if (!watching) watching = requestAnimationFrame(watchButtons) }
// A view that comes back into sight counts as new
document.addEventListener('visibilitychange', () => rested.clear())
// Whether it has been in this place long enough for the click to be meant for it
function isRested(b) {
  const seen = rested.get(b.dataset.guard)
  return !!seen && seen.at === placeOf(b) && performance.now() - seen.since >= SETTLE
}

function decide(n, key, pressed, decision, isConfirmed) {
  const { seal, isRisky } = n.permission
  if (!sendOnce(key, { decide: { id: n.id, seal, decision, isConfirmed } })) return
  sent.get(key).pressed = pressed
  // A demo has no server to ask for the second click
  if (office.isDemo && isRisky && decision === 'allow' && !isConfirmed) settle(key, 'confirm')
  drawPanel()
}
// data-role carries the seal, so the focus never moves on to a button for another command
function makeButton(n, key, role, text, about, decision, isConfirmed = false) {
  const b = press(role, text, e => { if (!isSettling(e) && isRested(b)) decide(n, key, text, decision, isConfirmed) })
  b.dataset.role = b.dataset.guard = `${role}:${n.id}:${n.permission.seal}`; b.setAttribute('aria-describedby', about)
  // Neither a held key nor a shortcut presses it
  b.onkeydown = e => { if (e.repeat || hasModifier(e)) e.preventDefault() }
  return b
}

let drawnCommands = 0
export function drawDecision(n) {
  if (!isOffered(n)) return [el('span', 'hint', "The office can't show this command whole. Answer it in the chat.")]
  const { command, folder, says, isBackground, isOutsideSandbox, seal } = n.permission
  const key = `decide:${n.id}:${seal}`, status = statusOf(key), about = 'command' + ++drawnCommands
  const box = el('span', 'decide'), code = el('code', 'command', command); code.id = about
  const facts = [folder && 'In ' + folder, isBackground && 'Runs in the background', isOutsideSandbox && (n.tool === 'codex' ? 'May run outside the sandbox' : 'Outside the sandbox')]
  box.append(code, ...facts.map((text, i) => text && el('span', i ? 'fact loud' : 'fact', text)).filter(Boolean))
  if (says) box.append(el('span', 'fact says', 'It says: ' + stripControls(says)))
  const allow = makeButton(n, key, 'allow', 'Allow once', about, 'allow'), deny = makeButton(n, key, 'deny', 'Deny', about, 'deny'), buttons = el('span', 'opts')
  deny.disabled = office.isStale || isTaken(status); allow.disabled = deny.disabled || status === 'confirm'
  buttons.append(allow, deny); box.append(buttons)
  // The second button sits lower and at the other side, so it is never where Allow was
  if (status === 'confirm') {
    const again = el('span', 'risky'), anyway = makeButton(n, key, 'anyway', 'Allow it anyway', about, 'allow', true); anyway.disabled = office.isStale
    again.append(el('b', '', "This can't be undone easily."), anyway); box.append(again)
  }
  const isChanged = listDecisions(n).some(([other, entry]) => other !== key && entry.status === 'changed')
  if (status && status !== 'confirm') box.append(drawSaid(sent.get(key)))
  else if (isChanged) box.append(el('span', 'state', 'It changed since you read it. Read it again.'))
  return [box]
}
