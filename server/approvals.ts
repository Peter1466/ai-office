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
  if (paseo && !seen.isBusy && Date.now() - seen.at >= EVERY) {
    const at = seen.at = Date.now()
    seen.isBusy = true
    const look = async () => {
      const agent = paseo.agents.ref(agentId)
      await agent.refresh()
      seen.answer = { at, requests: agent.pendingPermissions || [] }
    }
    look().catch(() => { seen.answer = null }).finally(() => { seen.isBusy = false })
  }
  // An answer from before the step began says nothing about it, and a lookup that hangs ends the trust in the last one
  return seen.answer && seen.answer.at >= since && !(seen.isBusy && Date.now() - seen.at > HUNG) ? seen.answer.requests : undefined
}
