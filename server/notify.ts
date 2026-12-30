// @ts-nocheck
// Tells the person about what Paseo does not announce itself, in words that carry nothing from any chat.
import { loadKept, saveKept } from './keep.ts'
import { officeReading } from './office.ts'
import { settings, writeNotify } from './settings.ts'

const EVERY = 30_000
// Something gone this long is forgotten, and would be news if it came back
const FORGOTTEN = 60 * 60_000
const NEEDS = { question: 'has a question', plan: 'is waiting for plan approval', permission: 'needs a permission', reply: 'is waiting for your reply', background: 'has a background job waiting for you', stopped: 'stopped before it was done' }
const WARNINGS = { stuck: 'An agent has been on one step for a long time', failing: 'An agent stopped with a failed check' }
let timer = null, isPrimed = false, isBusy = false

export function stopNotify() {
  clearInterval(timer)
  timer = null; isPrimed = false
}
export function syncNotify(notifications) {
  if (!settings().notify) return stopNotify()
  if (timer) return
  const pass = () => notifyPass(notifications).catch(() => {})
  timer = setInterval(pass, EVERY)
  timer.unref?.()
  pass()
}

// The panel's switch, in effect at once
export function setAlerts({ isOn }, notifications) {
  const status = writeNotify(isOn)
  syncNotify(notifications)
  return { status, isOn: settings().notify }
}

function listNews({ needs, warnings, people }) {
  const news = needs.filter(n => !n.agentId && !n.isOld).map(n => ({ key: n.id, body: `A ${n.tool === 'codex' ? 'Codex' : 'Claude'} chat ${NEEDS[n.kind]}` }))
  for (const w of warnings) {
    if (!WARNINGS[w.kind]) continue
    const agentId = people.find(p => p.id === w.people[0])?.agentId
    // A later stuck step or a later failed check is news again
    news.push({ key: `${w.id}:${w.kind === 'stuck' ? w.at : w.checkedAt}`, body: WARNINGS[w.kind], ...(agentId && { open: { type: 'agent', agentId } }) })
  }
  return news
}

export async function notifyPass(notifications) {
  if (!settings().notify) return stopNotify()
  if (isBusy) return
  isBusy = true
  try {
    const { state, isScanning } = officeReading('all'), known = loadKept('notified'), now = Date.now()
    try {
      for (const { key, ...item } of listNews(state)) {
        // The first passes only record what is already there, so a reload never floods
        if (!known.has(key) && isPrimed) {
          let sent
          // One that fails is tried again later, without holding up or repeating the others
          try { sent = await notifications.send({ title: 'AI Office', key, ...item }) } catch { continue }
          if (sent?.status === 'rate_limited') continue
        }
        known.set(key, now)
      }
    } finally {
      for (const [key, at] of known) if (now - at > FORGOTTEN) known.delete(key)
      saveKept('notified', known)
      isPrimed ||= !isScanning
    }
  } finally { isBusy = false }
}
