// @ts-nocheck
// What a whole chat used, its helpers included, and whether its next message reads the conversation again.

import { LARGE_CHAT } from '../shared/large.ts'
const HOUR = 60 * 60_000

// Forked helpers start their log with the lead's message that called them, so messages with such a call are kept by id
export const isHelperCall = name => name === 'Agent' || name === 'Task'

// How long the provider keeps what was read, as the reply itself says: 0 when it names no time, the time before when it kept nothing new
export function readCacheTime(usage, was = 0) {
  const kept = usage.cache_creation
  if (!kept) return 0
  return kept.ephemeral_1h_input_tokens ? HOUR : kept.ephemeral_5m_input_tokens ? HOUR / 12 : was
}

const sum = numbers => numbers.reduce((a, b) => a + b, 0)
// Fresh input, what came from the cache, and the output
export const splitUse = u => [(u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.cache_read_input_tokens || 0, u.output_tokens || 0]
export function sumUse(lead, mates, isAtLeast) {
  const seen = new Set()
  const [own, ...others] = [lead, ...mates].map(tally => {
    const copied = [...tally.calls].filter(([id]) => seen.has(id) || !seen.add(id)).map(([, counts]) => sum(counts))
    return sum(Object.values(tally.tokens)) - sum(copied)
  })
  const byHelpers = sum(others), tokens = own + byHelpers
  // A log with lines but no counts is one just begun, or in a shape not known
  const isUncounted = [lead, ...mates].some(t => t.offset && !t.ids.size)
  return tokens ? { tokens, byHelpers, helpers: others.filter(Boolean).length, isAtLeast: isAtLeast || isUncounted } : null
}

// What each log of a chat used after "since", lead first; a copied message counts once, as above
export function sumRecent(team, since) {
  const seen = new Set(), oldest = Math.floor(since / 60_000)
  return team.map(tally => {
    let used = 0
    for (const [minute, n] of tally.spend) if (minute > oldest) used += n
    for (const [id, counts] of tally.calls) if (seen.has(id)) { if (tally.calledAt.get(id) > oldest) used -= sum(counts) } else seen.add(id)
    return used
  })
}

export function readCold({ context, reply }, now) {
  const isCold = reply.cacheTime > 0 && now - reply.at > reply.cacheTime && context.used > LARGE_CHAT
  return isCold ? { since: reply.at, tokens: context.used } : null
}
