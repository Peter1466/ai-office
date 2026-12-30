// @ts-nocheck
// The only things the panel may send to an agent, each on a click and each checked again against Paseo first.
import { noteDecided, readPermission } from './decide.ts'
import { fixOf, isMergeUnsettled, rereadPr } from './github.ts'
import { loadKept, saveKept } from './keep.ts'
import { jobNeedsOf, officeState } from './office.ts'
import { clip, mask, plainWords } from './text.ts'
import { writeAskSteps } from './workflow.ts'

const RUN_CHECKS = "Run this project's checks on the final version, each one on its own and without a pipe, so its result shows. Show the output. Don't change anything else."
const FIXES = { checks: 'Find out why the checks of this pull request fail, and fix that', conflicts: 'Resolve the merge conflicts of this pull request' }
const PR_LINK = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/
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
export async function deliver(send) {
  try { await send(); return 'sent' } catch { return 'unsure' }
}
const asked = pruneOld(loadKept('asked'), Date.now())
export const hasAsked = key => asked.has(key)

const dismissed = pruneOld(loadKept('dismissed'), Date.now(), DISMISSED_KEPT)
export const isDismissed = need => dismissed.has(need.id)
export const dismissedAt = need => dismissed.get(need.id)

const editKey = p => `${p.id}:${p.proof?.editedAt}`
export const hasAskedCheck = p => asked.has(editKey(p))
const codexKey = p => `codex:${p.id}:${p.changedAt}`
// Askable again once a review ended after the click, or the chat finished its answer without one
export function hasAskedCodex(p) {
  const at = asked.get(codexKey(p))
  const isReviewed = !!p.review && p.review.state !== 'asked' && p.review.at > at
  return !!at && !isReviewed && !(p.t?.final?.at > at)
}
const fixKey = (pr, fix) => `fix:${pr.url}:${pr.head}:${fix}`
export const hasAskedFix = (pr, fix) => asked.has(fixKey(pr, fix))
export function rememberAsked(key) {
  pruneOld(asked, Date.now()).set(key, Date.now())
  saveKept('asked', asked)
}
export function forgetAsked(key) { asked.delete(key); saveKept('asked', asked) }

export async function findLiveAgent(paseo, id) {
  const agent = paseo.agents.ref(id)
  await agent.refresh()
  return agent.status && !agent.archivedAt ? agent : null
}

// The key is held while the first click is under way, so two quick ones send once
export async function sendOnce(key, whenBusy, send) {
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
    if (!/^(options|text)$/.test(need.answer) || need.isOther || (need.answer === 'options' ? option === undefined : !reply || reply.length > 2000)) return 'refused'
    const agent = await findLiveAgent(paseo, need.agentId)
    if (!agent) return 'refused'
    const status = need.answer === 'options' ? await sendOption(agent, need, option) : await sendText(agent, reply)
    if (isSpent(status)) pruneOld(answered, Date.now()).set(needId, Date.now())
    return status
  })
}

const LOOKS = 12, BETWEEN_LOOKS = 250
export async function lookUntil(isSo) {
  for (let i = 0; i < LOOKS; i++) {
    await new Promise(done => setTimeout(done, BETWEEN_LOOKS))
    try { if (await isSo()) return true } catch { /* looked at again */ }
  }
  return false
}
// Whether the request is gone from the chat; the call that answers it never says
const isTaken = (agent, request) => lookUntil(async () => {
  await agent.refresh()
  return agent.pendingPermissions && !agent.pendingPermissions.some(r => r.id === request.id)
})
// Allows or denies this one time; what is sent carries no change to the command and no rule for later ones
const DECISIONS = { allow: { behavior: 'allow' }, deny: { behavior: 'deny', message: 'The user denied this command.' } }
export function decide({ needId, seal, decision, isConfirmed = false }, paseo) {
  return sendOnce(needId, 'gone', async () => {
    const response = Object.hasOwn(DECISIONS, decision) && DECISIONS[decision]
    const need = officeState('all').needs.find(n => n.id === needId)
    if (!need) return 'gone'
    if (!response || need.answer !== 'decide' || need.isOther) return 'refused'
    const agent = await findLiveAgent(paseo, need.agentId)
    if (!agent) return 'refused'
    const { tool, agentId, permission: { folder, command: logged } } = need, call = need.id.slice(need.person.length + 1)
    const found = (agent.pendingPermissions || []).filter(r => (tool === 'codex' ? r.id : r.metadata?.toolUseId) === call)
    if (!found.length) return 'gone'
    // Read anew from what Paseo holds now, with every rule again
    const [request] = found, permission = found.length === 1 ? readPermission(request, { tool, agentId, folder, logged }) : null
    if (!permission) return 'refused'
    if (permission.seal !== seal || permission.seal !== need.permission.seal) return 'changed'
    if (decision === 'allow' && permission.isRisky && isConfirmed !== true) return 'confirm'
    noteDecided(agentId, request, 'unsure')
    const sent = await deliver(() => agent.respondToPermission({ requestId: request.id, response: { ...response } }))
    if (sent !== 'sent' || !await isTaken(agent, request)) return 'unsure'
    noteDecided(agentId, request, 'sent')
    return 'sent'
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
    if (isSpent(status)) rememberAsked(editKey(p))
    return status
  })
}

const sayAskCodex = file => `Ask Codex for a second opinion on the changes of this chat. I agree to send them to OpenAI, this one time. Follow the steps in "${file}". Don't change any code: tell me what it found, and ask me what to fix.`
export async function askCodex({ person }, paseo) {
  // Read as its own session, where a lead who went home is still found
  const p = officeState(person).people.find(x => x.id === person)
  if (!p?.canAskCodex) return { status: p && p.status !== 'idle' ? 'busy' : 'refused' }
  return sendOnce(codexKey(p), 'refused', async () => {
    const agent = await findLiveAgent(paseo, p.agentId)
    if (!agent) return 'refused'
    const status = await sendText(agent, sayAskCodex(writeAskSteps()))
    if (isSpent(status)) rememberAsked(codexKey(p))
    return status
  })
}

// Only ids and our own words reach the chat: the link is rebuilt, and nothing GitHub wrote goes along
export function askFix({ url }, paseo) {
  return sendOnce(url, 'refused', async () => {
    const shown = officeState('all').prs.find(pr => pr.url === url), [, owner, repo, number] = PR_LINK.exec(url) || []
    if (!shown || !number) return 'gone'
    if (!shown.fix) return 'refused'
    const fresh = await rereadPr(url)
    if (!fresh || (shown.fix === 'conflicts' && isMergeUnsettled(fresh))) return 'failed'
    if (fixOf(fresh) !== shown.fix) return 'gone'
    if (hasAskedFix(fresh, shown.fix)) return 'refused'
    // Read as its own session, where a lead who went home is still found
    const p = officeState(shown.fixPerson).people.find(x => x.id === shown.fixPerson)
    const agent = p && await findLiveAgent(paseo, p.agentId)
    if (!agent) return 'refused'
    const status = await sendText(agent, `${FIXES[shown.fix]}: https://github.com/${owner}/${repo}/pull/${number}\nDon't change anything else.`)
    if (isSpent(status)) rememberAsked(fixKey(fresh, shown.fix))
    return status
  })
}

// Clears a need, or marks an answer as looked at; a newer one has its own id, so it shows again
export function dismiss({ needId }: { needId: string }): { status: "sent" | "gone" | "refused" } {
  const state = officeState('all'), ready = state.ready.find(r => r.id === needId)
  const need = ready || state.needs.find(n => n.id === needId)
  if (!need) return { status: 'gone' }
  if (!ready && !need.canDismiss) return { status: 'refused' }
  const now = Date.now()
  pruneOld(dismissed, now, DISMISSED_KEPT)
  // Its chat may be a background job, which asks the same once the chat has ended
  for (const id of [needId, ...(need.kind === 'stopped' ? [] : jobNeedsOf(need.person))]) dismissed.set(id, now)
  saveKept('dismissed', dismissed)
  return { status: 'sent' }
}
