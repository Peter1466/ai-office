// @ts-nocheck
// The agents that leave no log the office reads, made into people from what Paseo says about them.
import { base, clip, mask, plainWords } from './text.ts'

export const OTHER = 'paseo:'
// Read from their own logs
const LOGGED = new Set(['claude', 'codex'])
const LABELS = { opencode: 'OpenCode', copilot: 'Copilot', pi: 'Pi', omp: 'Oh My Pi' }
const KINDS = { question: 'question', plan: 'plan' }
const STOPPED = 'Stopped with an error'

export const isOtherProvider = provider => !!provider && !LOGGED.has(provider)
const labelOf = provider => mask(LABELS[provider] || provider[0].toUpperCase() + provider.slice(1).replace(/[-_]+/g, ' '))

// A provider built on Claude or Codex writes their logs, and already has a desk
export function listOthers(agents, live) {
  const read = new Set(live.map(s => s.sessionId))
  return agents.filter(a => isOtherProvider(a.provider) && !read.has(a.persistence?.sessionId) && !read.has(a.runtimeInfo?.sessionId))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id))
}

export const titleOf = agent => agent.title || base(agent.cwd || '') || labelOf(agent.provider)

// One agent as a person, and what it waits on; "task" is its chat's name as the office shows it
export function makeOther(agent, { number, task, now }) {
  const id = OTHER + agent.id, provider = labelOf(agent.provider), name = `Lead${number} · ${provider}`
  const at = Date.parse(agent.updatedAt) || now, isFailed = agent.status === 'error'
  const needs = (agent.pendingPermissions || []).map(request => {
    const command = request.input?.command
    return {
      tool: 'other', provider, id: `${id}:${request.id}`, person: id, agentId: agent.id, who: name, session: task, kind: KINDS[request.kind] || 'permission',
      text: clip(mask(plainWords(request.description || request.title) || 'Is waiting for your OK'), 300), context: typeof command === 'string' ? clip(mask(command), 300) : '',
      options: [], descriptions: [], at: Date.parse(agent.attentionTimestamp) || at, answer: 'none', isOffer: false, isOld: false, canDismiss: false, place: null,
    }
  })
  const status = needs.length ? 'waiting' : /^(running|initializing)$/.test(agent.status) ? 'working' : 'idle'
  const person = {
    id, session: id, lead: true, tool: 'other', provider, name, role: 'Team lead', task: isFailed ? `${STOPPED}: ${task}` : task, status,
    now: null, lastAction: isFailed ? { kind: 'error', text: STOPPED, at } : null, log: [], model: mask(agent.model || ''), tools: 0,
    startedAt: Date.parse(agent.createdAt) || at, updatedAt: at, agentId: agent.id, place: null,
    blocker: needs.length ? { kind: 'you', text: 'Needs you', since: needs[0].at } : null,
  }
  return { person, needs, at, isFailed }
}
