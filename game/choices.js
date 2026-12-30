// The switches of the settings file, as the office shows and flips them.
import { office, sent, sendOnce, statusOf, SAID } from './state.js'
import { el, press, drawPanel } from './inbox.js'

// In the order shown: what helps everyone first, what costs or risks something last
const CHOICES = [
  ['progress', 'Progress bars', 'New chats say which step they are on.'],
  ['notify', 'Notifications', 'When an agent is stuck, stops with a failed check, or a chat outside Paseo needs you.'],
  ['replies', 'Reply from the office', "Type an answer to a chat's question here."],
  ['explain', 'Short, visual explanations', 'New chats explain with small steps and tables.'],
  ['decide', 'Allow or deny commands here', 'See a waiting command and answer it once, without opening the chat.'],
  ['workflow', 'Team workflow', 'New Claude chats plan, build and review bigger tasks as a team. Uses more tokens.'],
  ['codexReview', 'Codex reviews bigger tasks', 'Sends your code to OpenAI.', 'workflow'],
  ['checkUpdates', 'Look for new versions', 'Asks GitHub once a day.'],
]
const WHY = { refused: 'Could not change the settings file', failed: SAID.failed, demo: SAID.demo }
const keyOf = name => 'choice:' + name
// Why the last click did not change the switch
export function sayChoice(name) {
  const key = keyOf(name), isOn = office.data.choices.on[name]
  // A click is spent once the reading shows another state
  if (sent.has(key) && sent.get(key).stamp !== isOn) sent.delete(key)
  return WHY[statusOf(key, isOn)] || ''
}
export function flipChoice(name) {
  const key = keyOf(name), isOn = office.data.choices.on[name]
  if (statusOf(key, isOn) === 'refused') sent.delete(key)
  return sendOnce(key, { choose: { name, isOn: !isOn } }, isOn)
}

// A name, a few words under it and a switch; the chats list under the gear looks the same
export function drawSwitchRow({ label, about, said, isOn, onFlip }) {
  const box = el('div', 'item choice'), words = el('span', 'words'), flip = press('alerts', '', onFlip)
  words.append(label, about); if (said) words.append(said)
  flip.setAttribute('role', 'switch'); flip.setAttribute('aria-checked', isOn); flip.setAttribute('aria-labelledby', label.id); flip.setAttribute('aria-describedby', about.id)
  box.append(words, flip); return { box, flip }
}
function choiceRow([name, title, text, needed]) {
  const { canChange, on } = office.data.choices, isHeld = !!needed && !on[needed] && !on[name], why = sayChoice(name)
  const label = el('b', '', title), about = el('span', 'ctx', isHeld ? `${text} Needs ${CHOICES.find(c => c[0] === needed)[1]}.` : text)
  label.id = 'choice-' + name; about.id = 'about-' + name
  const said = why && el('span', 'state', why); if (said) said.setAttribute('role', 'status')
  const { box, flip } = drawSwitchRow({ label, about, said, isOn: on[name], onFlip: () => { if (flipChoice(name)) drawPanel() } })
  flip.dataset.role = 'choice:' + name; flip.disabled = office.isStale || !canChange || isHeld
  return box
}
export function drawChoices() {
  const { choices } = office.data; if (!choices) return []
  const bar = el('div', 'bar'); bar.append(el('h2', '', 'Settings'))
  const known = CHOICES.filter(([name]) => choices.on[name] !== undefined); if (!known.length) return []
  return [bar, !choices.canChange && el('p', 'empty', "These can't be changed here: check the settings file."), ...known.map(choiceRow)].filter(Boolean)
}
