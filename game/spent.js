// Who used the most tokens in the last 5 hours, above the day on Today
import { count, sayCount, showLabel, findShown, isElsewhere, toolName } from './state.js'
import { el, row, age, fold } from './inbox.js'
import { show } from './hud.js'
import { sayShare } from './spend.js'

let isOpen = true
export const readSpentState = () => isOpen
export const DEMO_SPENT = { tools: [{ tool: 'claude', tokens: 48000000, isAtLeast: false, more: { chats: 0, tokens: 0 }, hidden: { chats: 0, tokens: 0 }, chats: [
  { id: '', name: 'Build the cart API', isClosed: false, tokens: 36000000, byHelpers: 27000000, helpers: 3, most: { task: 'Write the cart tests', tokens: 12100000 } },
  { id: '', name: 'Update the docs', isClosed: true, tokens: 12000000, byHelpers: 0, helpers: 0, most: null },
] }] }

const nameTool = tool => toolName(tool) || 'Claude Code'
// A whole is 100% here: helpers or one chat can be all of it
const sayPart = (part, whole) => part === whole ? '100%' : sayShare(part, whole)
function sayHelpers({ tokens, byHelpers, helpers, most }) {
  if (!helpers) return ''
  const share = `${sayPart(byHelpers, tokens)} by ${sayCount(helpers, 'helper')}`
  if (!most) return share
  return helpers === 1 ? [share, most.task].filter(Boolean).join(': ') : `${share}. The most: ${[most.task, count(most.tokens)].filter(Boolean).join(', ')}`
}
function chatRow(chat, tool) {
  const { id, name, isClosed, tokens } = chat, canShow = !!id && (!!findShown(id) || !isClosed && isElsewhere(id)), helpers = sayHelpers(chat)
  const meta = [toolName(tool) && el('em', 'quiet', toolName(tool)), isClosed && el('em', 'quiet', 'Closed'), el('b', '', name)]
  const b = row(canShow ? () => show(id) : null, meta, el('span', 'what', `${count(tokens)} tokens, ${sayPart(tokens, tool.tokens)} of ${nameTool(tool)}`), helpers && el('span', 'ctx', helpers), canShow && el('span', 'go', showLabel(id)))
  if (canShow) b.dataset.id = id
  return b
}
function sumLine(tool) {
  const { tokens, isAtLeast, more, hidden } = tool
  const all = isAtLeast && !tokens ? 'Could not count the tokens.' : `${isAtLeast ? 'At least ' : ''}${count(tokens)} tokens in all.`
  return el('p', 'sum', [`${nameTool(tool)}: ${all}`, more.chats && `${sayCount(more.chats, 'more chat')}: ${count(more.tokens)}.`, hidden.chats && `${sayCount(hidden.chats, 'chat')} not shown here: ${count(hidden.tokens)}.`].filter(Boolean).join(' '))
}
// Nothing from a server that does not count yet, and null when its count failed
export function drawSpent(spent) {
  if (spent === undefined) return []
  if (!spent?.tools.length) return [el('p', 'empty', spent ? 'No tokens used in the last 5 hours' : 'Could not count the tokens')]
  const chats = spent.tools.flatMap(tool => tool.chats.map(chat => chatRow(chat, tool))), when = el('p', 'sum')
  when.append(age(spent.at, 'Counted ', ' ago'), '. This includes what was read again from the cache. Your limit may count tokens differently.')
  const [head, ...rows] = fold('Most tokens, last 5 hours', [...chats, ...spent.tools.map(sumLine), when], isOpen, () => { isOpen = !isOpen }, e => e)
  // The heading counts chats, not the lines under them
  const number = head.querySelector('span'); if (chats.length) number.textContent = chats.length; else number.remove()
  return [head, ...rows]
}
