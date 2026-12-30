// @ts-nocheck
// Which open chats the "show" setting leaves out, and adding or removing one chat's own name on a click.
import { listOpenChats, listShownBy, nick } from './office.ts'
import { OTHER, titleOf } from './others.ts'
import { carryShownChats } from './scan.ts'
import { fingerprintShow, mentions, settings, writeShow } from './settings.ts'
import { base, mask } from './text.ts'

// texts is what "show" is matched against; names is what can be added to it, the Paseo title first
const makeChat = (id, agentId, texts, names, name, cwd) => ({ id, agentId, texts, names: names.map(n => String(n || '').trim()).filter(Boolean), name, project: cwd ? mask(base(cwd)) : '' })
// Until Codex names a chat its name is what was typed first, which changes and is not for the settings file
const listAddable = s => [s.title, s.isUntitled ? s.cwd && base(s.cwd) : s.name]

function describeChats({ records, live, agents }) {
  return [
    ...live.map(s => makeChat(s.sessionId, records.get(s.sessionId)?.id || '', listShownBy(s), listAddable(s), nick(s.name, s.title), s.cwd)),
    ...agents.map(a => makeChat(OTHER + a.id, a.id, [titleOf(a)], [a.title], nick(titleOf(a)), a.cwd)),
  ]
}

const isMatched = (chat, entry) => chat.texts.some(text => mentions(text, entry))
const isListed = (chat, show) => !show.some(Boolean) || show.some(entry => isMatched(chat, entry))

// What one click on a chat would do to "show", and how many other chats it takes along
function planShow(chat, chats, show) {
  const rest = show.filter(entry => entry && !isMatched(chat, entry)), others = chats.filter(c => c !== chat)
  if (!isListed(chat, show)) {
    const hidden = others.filter(c => !isListed(c, show))
    // The sort keeps the order of a tie, so the title wins it
    const [pick] = chat.names.map(entry => ({ entry, others: hidden.filter(c => isMatched(c, entry)).length })).sort((a, b) => a.others - b.others)
    return { isOn: false, canChange: !!pick, others: pick?.others || 0, change: now => [...now, pick.entry] }
  }
  // Only entries that are this chat's own name are taken out, and an empty list would show everybody
  const isOwn = show.filter(entry => isMatched(chat, entry)).every(entry => chat.names.some(n => n.toLowerCase() === entry.toLowerCase()))
  const canChange = show.some(Boolean) && rest.length > 0 && isOwn
  return { isOn: true, canChange, others: canChange ? others.filter(c => isListed(c, show) && !isListed(c, rest)).length : 0, change: now => now.filter(entry => !isMatched(chat, entry)) }
}

export function listShows(open, session, agentId) {
  const { show } = settings()
  if (!show.some(Boolean)) return []
  const chats = describeChats(open)
  return chats.flatMap(chat => {
    const { isOn, canChange, others } = planShow(chat, chats, show)
    if (isOn && !canChange) return []
    return [{ id: chat.id, name: chat.name, project: chat.project, isOn, isHere: chat.id === session || (!!agentId && chat.agentId === agentId), others, canChange }]
  })
}

export function showChat({ id, isOn, others }: { id: string, isOn: boolean, others: number }): { status: "sent" | "gone" | "refused" | "changed" | "failed" } {
  const chats = describeChats(listOpenChats()), chat = chats.find(c => c.id === id)
  if (!chat) return { status: 'gone' }
  const plan = planShow(chat, chats, settings().show)
  if (plan.isOn === isOn) return { status: 'sent' }
  if (!plan.canChange) return { status: 'refused' }
  // A chat that opened meanwhile may match too, so more than the page said is asked again
  if (plan.others > others) return { status: 'changed' }
  const before = fingerprintShow(), status = writeShow(plan.change)
  if (status === 'sent' && isOn) carryShownChats(before)
  return { status }
}
