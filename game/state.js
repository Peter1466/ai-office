// What every part of the game shares, and the few helpers they all use.
export const $ = s => document.querySelector(s), set = (el, t) => { if (el.textContent !== t) el.textContent = t }
export const LABEL = { working: 'Working', thinking: 'Thinking', waiting: 'Needs you', idle: 'On a break', done: 'Finished' }
export const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches
export const ago = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + s % 60 + 's' : Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm' }

// Whose move a pull request is, most urgent first, with the colour that says it
export const TURN = { you: ['You', '#b3341f'], agent: ['Agent', '#187a48'], reviewer: ['Reviewer', '#2c5f9e'], ci: ['CI', '#8f5b00'], nobody: ['', '#64716f'] }
export const isDone = p => p.state === 'merged' || p.state === 'closed'
const turnRank = p => isDone(p) ? 9 : p.turn ? Object.keys(TURN).indexOf(p.turn) : 5
export const byTurn = (a, b) => turnRank(a) - turnRank(b) || b.number - a.number
// The panel around this page checks every request before it opens anything
export const canChat = agentId => !!(office.data?.canOpen && agentId)
export const openChat = agentId => parent.postMessage({ open: agentId }, '*')
export const isGithub = url => !!url?.startsWith('https://github.com/')
export const openUrl = url => parent.postMessage({ url }, '*')
// Needs of the watched teams; other chats are listed apart and interrupt nobody
export const watched = needs => (needs || []).filter(n => !n.isOther)
export const names = ids => ids.map(id => office.data.people.find(p => p.id === id)?.name).filter(Boolean).join(', ')

// The latest reading of the office, the room built for it, the game clock and whose card is open
export const office = { data: null, selected: null, room: null, rows: 0, now: 0, openId: null }
export const workers = new Map(), taken = new Map()
