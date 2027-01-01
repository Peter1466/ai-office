// @ts-nocheck
// Tells a chat that stopped on an error or a usage limit to go on: one fixed sentence, on a click, once for each stop.
import { createHash } from 'node:crypto'
import { deliver, findLiveAgent, forgetAsked, hasAsked, lookUntil, rememberAsked, sendOnce } from './answer.ts'
import { codexAnswers } from './attention.ts'
import { areSessionsUnsure } from './claude.ts'
import { officeState } from './office.ts'

const GO_ON = 'Continue where you stopped.'
const keyOf = need => `resume:${need.id}`

// What a stopped chat offers: the button, or why there is none
export function resumeOf(need, { status }, record, { stopped, resetsAt }, now) {
  // The same model would fail the same way, so there is nothing to send
  if (need.kind !== 'stopped' || stopped === 'model') return null
  const at = resetsAt > now ? resetsAt : 0
  // Closed in Paseo and still running means it was opened somewhere else, where a second one must not join it
  const isElsewhere = !need.agentId || (record?.lastStatus === 'closed' && (status !== 'paused' || areSessionsUnsure()))
  const state = isElsewhere ? 'terminal' : need.tool === 'codex' && !codexAnswers.isOn ? 'codex' : hasAsked(keyOf(need)) ? 'sent' : at ? 'early' : 'ready'
  return { state, at }
}

const REFUSALS = { sent: 'again', early: 'early' }
// Why nothing can be sent right now, from what Paseo says at this moment; empty when it can
async function findHindrance(agent) {
  if (/^(running|initializing)$/.test(agent.status)) return 'busy'
  if (agent.pendingPermissions?.length) return 'asking'
  // Paseo calls a turn that failed "error" and one that was cut short "idle"; one it closed meanwhile it opens again
  if (!/^(idle|error|closed)$/.test(agent.status)) return 'refused'
  return (await agent.queue.list()).items.length ? 'queued' : ''
}

// Opening a closed chat takes Paseo a while, and until that is over the message cannot be taken back either
const START_ROUNDS = 10
async function hasReached(agent, messageId) {
  let isStarting = true
  for (let i = 0; i < START_ROUNDS && isStarting; i++) {
    const isGone = await lookUntil(async () => {
      const held = (await agent.queue.list()).items.find(m => m.id === messageId)
      isStarting = held?.state === 'dispatching'
      return !held
    })
    if (isGone) return true
  }
  return false
}
async function isTakenBack(agent, messageId) {
  try { return (await agent.queue.withdraw(messageId)).withdrawn === true } catch { return false }
}

export function resume({ needId }, paseo) {
  return sendOnce(`resume:${needId}`, 'again', async () => {
    const need = officeState('all').needs.find(n => n.id === needId)
    if (!need?.resume) return 'gone'
    if (need.resume.state !== 'ready') return REFUSALS[need.resume.state] || 'refused'
    const agent = await findLiveAgent(paseo, need.agentId)
    if (!agent) return 'refused'
    const hindrance = await findHindrance(agent)
    if (hindrance) return hindrance
    // Kept before it leaves, so a reload in between cannot send it again; Paseo drops a second one with the same id too
    rememberAsked(keyOf(need))
    const messageId = `ai-office-${createHash('sha256').update(keyOf(need)).digest('hex').slice(0, 32)}`
    if (await deliver(() => agent.send(GO_ON, { activeTurnBehavior: 'queue', messageId })) !== 'sent') return 'unsure'
    // Paseo answers once the message is in its queue; only one that left the queue has reached the chat
    if (await hasReached(agent, messageId)) return 'sent'
    // Left there it would go out with the next thing the person writes; taken back it never arrived, so it can be tried again
    if (!await isTakenBack(agent, messageId)) return 'unsure'
    forgetAsked(keyOf(need))
    return 'failed'
  })
}
