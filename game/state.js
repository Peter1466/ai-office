// What every part of the game shares, and the few helpers they all use.
export const $ = s => document.querySelector(s), set = (el, t) => { if (el.textContent !== t) el.textContent = t }
export const LABEL = { working: 'Working', thinking: 'Thinking', waiting: 'Needs you', idle: 'On a break', done: 'Finished' }
export const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches
export const ago = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + s % 60 + 's' : Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm' }

// Minutes, then hours, then days: nobody reads 270 hours
export const waited = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 2880 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd' }
// Text from the server is drawn without control characters or ones that reorder a line
export const stripControls = s => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '')
// 999,600 is a million, not a thousand thousands
export const count = n => n < 1000 ? String(n) : n < 999500 ? Math.round(n / 1000) + 'k' : n < 999950000 ? (n / 1e6).toFixed(1) + 'M' : (n / 1e9).toFixed(1) + 'B'
export const sayCount = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
// The branch, and the folder of a linked worktree unless the place beside it already names it
const listCheckout = (checkout, place) => [['branch', checkout?.branch], ['worktree', checkout?.isLinked && checkout.folder !== place?.folder && checkout.folder]]
  .filter(([, name]) => name).map(([word, name]) => [word, stripControls(name)])
export const sayCheckout = (checkout, place) => listCheckout(checkout, place).map(part => part.join(' ')).join(' · ')
// Without the words, where room is short
export const nameCheckout = checkout => listCheckout(checkout).map(([, name]) => name).join(' · ')

// The key by its letter, or by its place on the keyboard when the layout writes another alphabet, such as Arabic
export const keyOf = e => {
  const k = e.key.toLowerCase(); if (k.length !== 1 || k < '\u0080') return k
  return e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.code === 'Slash' ? '/' : k
}
// A key pressed together with one of these is a shortcut of the app around the page, not ours
export const hasModifier = e => e.metaKey || e.ctrlKey || e.altKey
// Only what is out of place moves, and a moved row keeps the keyboard focus
export function orderChildren(box, want) {
  const held = box.contains(document.activeElement) ? document.activeElement : null
  for (const e of [...box.children]) if (!want.includes(e)) e.remove()
  want.forEach((e, i) => { if (box.children[i] !== e) box.insertBefore(e, box.children[i] || null) })
  if (held?.isConnected && document.activeElement !== held) held.focus({ preventScroll: true })
}

// Whose move a pull request is, most urgent first, with the colour that says it
export const TURN = { you: ['You', '#b3341f'], agent: ['Agent', '#187a48'], reviewer: ['Reviewer', '#2c5f9e'], ci: ['CI', '#8f5b00'], nobody: ['', '#64716f'] }
export const isDone = p => p.state === 'merged' || p.state === 'closed'
const turnRank = p => isDone(p) ? 9 : p.turn ? Object.keys(TURN).indexOf(p.turn) : 5
export const byTurn = (a, b) => turnRank(a) - turnRank(b) || b.number - a.number
// The panel around this page checks every request before it opens anything
export const canChat = agentId => !!(office.data?.canOpen && agentId)
export const openChat = agentId => send({ open: agentId })
export const isGithub = url => !!url?.startsWith('https://github.com/')
export const openUrl = url => send({ url })
// Everything asked of the panel goes through here, so a demo sends nothing
let noteShown = 0
export function send(message) {
  if (!office.isDemo) return parent.postMessage(message, '*')
  set($('#demo span'), 'Nothing is sent in a demo'); clearTimeout(noteShown); noteShown = setTimeout(() => set($('#demo span'), 'made-up data'), 4000)
}
// What became of each thing sent on your click, so nothing is sent twice; a new stamp makes it askable again
export const sent = new Map(), SAID = { sending: 'Sending…', sent: 'Sent', gone: 'Already answered', refused: 'Open the chat to answer', failed: 'Could not send. Try again', busy: 'It is working. Try again when it stops', unsure: 'It may have arrived. Open the chat', demo: 'Demo: nothing was sent' }
export const statusOf = (key, stamp = 0) => sent.get(key)?.stamp === stamp ? sent.get(key).status : ''
// What did not reach the chat can be tried again
export const isTaken = status => !!status && !['failed', 'busy', 'asking', 'queued', 'early', 'confirm'].includes(status)
export function sendOnce(key, message, stamp = 0) {
  // Nothing is sent on what may no longer be true
  if (office.isStale || isTaken(statusOf(key, stamp))) return false
  sent.set(key, { status: office.isDemo ? 'demo' : 'sending', stamp }); send(message); return true
}
// What a button that asks an agent's chat for something says
export const sayAsk = (status, label) => status === 'gone' ? 'No longer there' : status === 'refused' ? 'Open the chat to ask' : SAID[status] || label
// Being busy or out of date passes, so its note does not stay
const BUSY_SHOWN = 8000
export function settle(key, status) {
  const entry = sent.get(key); if (!entry) return
  entry.status = status
  // A stop that is over is off the list with the next reading; one that is still there, like a helper, can be tried again
  const isPassing = status === 'busy' || status === 'changed' || /^(resume|hire):/.test(key) && /^(gone|refused)$/.test(status)
  if (isPassing) setTimeout(() => sent.get(key) === entry && sent.delete(key), BUSY_SHOWN)
}
// Needs of the watched teams; other chats and old ones are listed apart and interrupt nobody
export const watched = needs => (needs || []).filter(n => !n.isOther && !n.isOld)
// The app and folder of a chat outside Paseo; either may be unknown
export const placeLine = place => [place?.app, place?.folder].filter(Boolean).join(' · ')
// The turn is over but a command it started in the background is not
export const isShellBusy = p => !!p.isShellRunning && p.status === 'idle'
const STOPPED = { error: 'Stopped: the provider failed', limit: 'Stopped: usage limit', login: 'Stopped: could not sign in', model: 'Stopped: model not available' }
// The last turn did not finish, so it is never shown as finished or on a break
export const sayStopped = p => STOPPED[p.stopped] || ''
// The stop itself is listed as a need, which the reading may also show as waiting
const isAsking = p => (p.status === 'waiting' || p.blocker?.kind === 'you') && !office.data.needs?.some(n => n.person === p.id && n.kind === 'stopped')
// Stopped, and not also asking you something else, which comes first
export const isHalted = p => !!p.stopped && !isAsking(p)
// The state that picks a colour
export const lookOf = p => p.stopped ? 'stopped' : p.status
export const labelOf = p => p.isUnreadable ? unreadLabel(p) : p.stopped ? sayStopped(p) : isShellBusy(p) ? 'Command still running' : LABEL[p.status]
// Named only when it is not Claude, which is what the office is assumed to hold
export const toolName = x => x.tool === 'codex' ? 'Codex' : x.tool === 'other' ? x.provider || 'Other agent' : ''
export const unreadLabel = p => p.doubt === 'missing' ? 'Log not found' : 'Log not readable'
const DOUBTS = { missing: "The office can't find this chat's log", failed: "The office could not read this chat's log", state: "It reports a state the office doesn't know, so this is read from its log", paseo: 'Paseo is not answering, so this may be old' }
// Why what is shown about somebody may not be true, in words; empty when there is no doubt
export const doubtLine = p => {
  const doubt = p.doubt || (p.isUnreadable ? 'format' : '')
  return doubt === 'format' ? `This ${toolName(p) || 'Claude Code'} version writes a log the office can't read yet` : DOUBTS[doubt] || ''
}
// A guess from the log, so it is said as one and never counted as needing you
export const maybeLine = p => `May be waiting for your OK. ${canChat(p.agentId) ? 'Open its chat to check' : 'Check its terminal'}.`
export const names = ids => ids.map(id => office.data.people.find(p => p.id === id)?.name).filter(Boolean).join(', ')

// The latest reading of the office, the room built for it, the game clock and whose card is open
export const office = { data: null, selected: null, room: null, plan: [], shape: '', now: 0, openId: null, isDemo: false, isList: false, isViewKnown: false, blind: '', wanted: null, isStale: false, isSeen: true }
// Whoever a card can be about: somebody at a desk, or a lead who went home and has none
export const findShown = id => { const p = office.data.people.find(p => p.id === id); if (p) return p; const h = office.data.home?.find(h => h.id === id); return h && { ...h, isAway: true } }
// With one chat in view, whoever is neither at a desk nor gone home belongs to another
export const isElsewhere = id => office.data.selected !== 'all' && !findShown(id)
// What the button that leads to a card says, as somebody at home and the list have no desk
export const showLabel = id => office.isList || findShown(id)?.isAway ? 'Show details' : 'Show at desk'
export const workers = new Map(), taken = new Map()
// The same test as in office.html: the panel lies along the bottom instead of down the side
export const isSheet = () => matchMedia('(max-width:640px), (max-width:900px) and (min-height:600px)').matches
