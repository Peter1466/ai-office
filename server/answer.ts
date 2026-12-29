// @ts-nocheck
// The only things the panel may send to an agent, each on a click and each checked again against Paseo first.
import { loadKept, saveKept } from './keep.ts'
import { jobNeedsOf, officeState } from './office.ts'
import { clip, mask, plainWords } from './text.ts'

const RUN_CHECKS = "Run this project's checks on the final version and show the output. Don't change anything else."
// Waits for a running turn to end, so nothing is ever interrupted
const QUEUED = { activeTurnBehavior: 'queue' }
// What was sent is remembered this long, far beyond the life of any question or edit
const KEPT = 7 * 24 * 60 * 60_000
const DISMISSED_KEPT = 365 * 24 * 60 * 60_000
function pruneOld(map, now, kept = KEPT) {
  for (const [key, at] of map) if (now - at > kept) map.delete(key)
  return map
}
const going = new Set(), answered = new Map()
// Once a send has left, an error no longer says it did not arrive, so it is never offered again
const isSpent = status => status === 'sent' || status === 'unsure'
async function deliver(send) {
  try { await send(); return 'sent' } catch { return 'unsure' }
}
const asked = pruneOld(loadKept('asked'), Date.now())

const dismissed = pruneOld(loadKept('dismissed'), Date.now(), DISMISSED_KEPT)
export const isDismissed = need => dismissed.has(need.id)

const editKey = p => `${p.id}:${p.proof?.editedAt}`
export const hasAskedCheck = p => asked.has(editKey(p))

async function findLiveAgent(paseo, id) {
  const agent = paseo.agents.ref(id)
  await agent.refresh()
  return agent.status && !agent.archivedAt ? agent : null
}

// The key is held while the first click is under way, so two quick ones send once
async function sendOnce(key, whenBusy, send) {
  if (going.has(key)) return { status: whenBusy }
  going.add(key)
  try { return { status: await send() } } catch { return { status: 'failed' } } finally { going.delete(key) }
}

// Codex names the call in "itemId" and keys the answer by header. Paseo sends the first option when nothing
// matches, so both must be exactly what was shown
const callOf = (need, request) => need.tool === 'codex' ? request.metadata?.itemId : request.metadata?.toolUseId
async function sendOption(agent, need, option) {
  const isCodex = need.tool === 'codex', label = need.options[option]
  if (label === undefined) return 'refused'
  const matches = (agent.pendingPermissions || []).filter(request => {
    const questions = request.input?.questions, q = questions?.[0]
    if (request.kind !== 'question' || questions?.length !== 1 || q.multiSelect || mask(plainWords(q.question)) !== need.text) return false
    // The label sent is the permission's own, and it must read as the one that was clicked
    const real = q.options?.[option]?.label
    if (isCodex && (!q.header || clip(mask(q.header), 300) !== need.context)) return false
    return !!real && clip(mask(real), 120) === label
  })
  if (!matches.length) return 'gone'
  // Two questions can read the same, so the call that asked decides; words alone only when there is no doubt
  const call = need.id.split(':').at(-1), isUnnamed = !isCodex && matches.length === 1 && !matches[0].metadata?.toolUseId
  const request = matches.find(r => callOf(need, r) === call) || (isUnnamed ? matches[0] : null)
  if (!request) return 'refused'
  const [q] = request.input.questions
  return deliver(() => agent.respondToPermission({ requestId: request.id, response: { behavior: 'allow', updatedInput: { answers: { [isCodex ? q.header : q.question]: q.options[option].label } } } }))
}
async function sendText(agent, text) {
  if (/^(running|initializing)$/.test(agent.status) || agent.pendingPermissions?.length) return 'busy'
  if (agent.status !== 'idle') return 'refused'
  return deliver(() => agent.send(text, QUEUED))
}

export function answer({ needId, option, text }: { needId: string, option?: number, text?: string }, paseo: any) {
  return sendOnce(needId, 'gone', async () => {
    if (answered.has(needId)) return 'gone'
    const need = officeState('all').needs.find(n => n.id === needId)
    if (!need) return 'gone'
    const reply = String(text ?? '').trim()
    if (need.answer === 'none' || need.isOther || (need.answer === 'options' ? option === undefined : !reply || reply.length > 2000)) return 'refused'
    const agent = await findLiveAgent(paseo, need.agentId)
    if (!agent) return 'refused'
    const status = need.answer === 'options' ? await sendOption(agent, need, option) : await sendText(agent, reply)
    if (isSpent(status)) pruneOld(answered, Date.now()).set(needId, Date.now())
    return status
  })
}

export async function askCheck({ person }, paseo) {
  // Read as its own session, where a lead who went home is still found
  const p = officeState(person).people.find(x => x.id === person)
  if (!p?.canAskCheck) return { status: p && p.status !== 'idle' ? 'busy' : 'refused' }
  return sendOnce(editKey(p), 'refused', async () => {
    const agent = await findLiveAgent(paseo, p.agentId)
    if (!agent) return 'refused'
    const status = await sendText(agent, RUN_CHECKS)
    if (isSpent(status)) { pruneOld(asked, Date.now()).set(editKey(p), Date.now()); saveKept('asked', asked) }
    return status
  })
}

// Clears a need from the list; a newer question has its own id, so it shows again
export function dismiss({ needId }: { needId: string }): { status: "sent" | "gone" | "refused" } {
  const need = officeState('all').needs.find(n => n.id === needId)
  if (!need) return { status: 'gone' }
  if (!need.canDismiss) return { status: 'refused' }
  const now = Date.now()
  pruneOld(dismissed, now, DISMISSED_KEPT)
  // Its chat may be a background job, which asks the same once the chat has ended
  for (const id of [needId, ...jobNeedsOf(need.person)]) dismissed.set(id, now)
  saveKept('dismissed', dismissed)
  return { status: 'sent' }
}
