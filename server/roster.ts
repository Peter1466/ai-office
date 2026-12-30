// @ts-nocheck
// Every agent Paseo holds, asked as one list for the whole office and never holding up a reading.
import { isWatched } from './github.ts'

const WHEN_OPEN = 3000, OTHERWISE = 10_000, HUNG = 10_000
// How long the last good answer still lists agents when Paseo stops answering
const LISTED_FOR = 60_000
const PAGE = 200

const newState = () => ({ askedAt: 0, isBusy: false, answer: null, good: null })
let paseo = null, state = newState()
// No handle forgets what the last one said
export function watchPaseo(handle) {
  paseo = handle
  if (!handle) state = newState()
}

async function listPages(ask) {
  const all = []
  let cursor
  do {
    const { entries, pageInfo } = await ask({ page: { limit: PAGE, ...(cursor && { cursor }) } })
    all.push(...entries)
    cursor = pageInfo?.hasMore ? pageInfo.nextCursor : null
  } while (cursor)
  return all
}
export async function listAgents(handle, options = {}) {
  const entries = await listPages(page => handle.agents.list({ ...options, ...page }))
  return entries.map(e => e.agent).filter(a => a.status !== 'closed' && !a.archivedAt)
}
export const listWorkspaces = handle => listPages(page => handle.workspaces.list({ includeBackground: true, ...page }))

// "fresh" is for what an agent may do, nothing once a look hangs or fails; "listed" is only for who has a desk
export function readRoster(now) {
  const seen = state, isHung = seen.isBusy && now - seen.askedAt > HUNG
  // A look that hangs ends the trust in the last one, and another is sent
  if (isHung) seen.answer = null
  if (paseo && (!seen.isBusy || isHung) && now - seen.askedAt >= (isWatched() ? WHEN_OPEN : OTHERWISE)) {
    seen.askedAt = now; seen.isBusy = true
    const isLatest = () => seen.askedAt === now
    listAgents(paseo)
      .then(agents => { if (isLatest()) seen.answer = seen.good = { at: now, agents } }, () => { if (isLatest()) seen.answer = null })
      .finally(() => { if (isLatest()) seen.isBusy = false })
  }
  const kept = seen.good && now - seen.good.at <= LISTED_FOR ? seen.good : undefined
  return { fresh: seen.answer || undefined, listed: seen.answer || kept }
}
