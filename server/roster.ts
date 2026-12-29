// @ts-nocheck
// Every agent Paseo holds, asked as one list for the whole office and never holding up a reading.
import { isWatched } from './github.ts'

const WHEN_OPEN = 3000, OTHERWISE = 10_000, HUNG = 10_000
const PAGE = 200

let paseo = null, state = { askedAt: 0, isBusy: false, answer: null }
// No handle forgets what the last one said
export function watchPaseo(handle) {
  paseo = handle
  if (!handle) state = { askedAt: 0, isBusy: false, answer: null }
}

async function listAgents(handle) {
  const agents = []
  let cursor
  do {
    const { entries, pageInfo } = await handle.agents.list({ page: { limit: PAGE, ...(cursor && { cursor }) } })
    agents.push(...entries.map(e => e.agent))
    cursor = pageInfo?.hasMore ? pageInfo.nextCursor : null
  } while (cursor)
  return agents.filter(a => a.status !== 'closed' && !a.archivedAt)
}

// The last answer and when it was asked for, or nothing when Paseo has not said
export function readRoster(now) {
  const seen = state, isHung = seen.isBusy && now - seen.askedAt > HUNG
  // A look that hangs ends the trust in the last one, and another is sent
  if (isHung) seen.answer = null
  if (paseo && (!seen.isBusy || isHung) && now - seen.askedAt >= (isWatched() ? WHEN_OPEN : OTHERWISE)) {
    seen.askedAt = now; seen.isBusy = true
    const isLatest = () => seen.askedAt === now
    listAgents(paseo)
      .then(agents => { if (isLatest()) seen.answer = { at: now, agents } }, () => { if (isLatest()) seen.answer = null })
      .finally(() => { if (isLatest()) seen.isBusy = false })
  }
  return seen.answer || undefined
}
