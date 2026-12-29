// @ts-nocheck
// Paseo writes down no approval a Codex chat waits on, so the running daemon is asked, never holding up a reading.
const EVERY = 3000, HUNG = 10_000

let paseo = null
const looked = new Map()
export function watchPaseo(handle) { paseo = handle }

// The requests Paseo held for this agent when last asked, or nothing when it has not said since "since"
export function readPending(agentId, since) {
  if (!looked.has(agentId)) looked.set(agentId, { at: 0, isBusy: false, answer: null })
  const seen = looked.get(agentId)
  // A lookup that never returns is given up, so it cannot end the checks for this chat
  if (paseo && Date.now() - seen.at >= (seen.isBusy ? HUNG : EVERY)) {
    if (seen.isBusy) seen.answer = null
    const at = seen.at = Date.now()
    seen.isBusy = true
    const look = async () => {
      const agent = paseo.agents.ref(agentId)
      await agent.refresh()
      return { at, requests: agent.pendingPermissions || [] }
    }
    // A given up lookup that returns late changes nothing
    const settle = answer => { if (seen.at === at) { seen.answer = answer; seen.isBusy = false } }
    look().then(settle, () => settle(null))
  }
  // An answer from before the step began says nothing about it, and a lookup that hangs ends the trust in the last one
  return seen.answer && seen.answer.at >= since && !(seen.isBusy && Date.now() - seen.at > HUNG) ? seen.answer.requests : undefined
}
