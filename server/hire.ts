// @ts-nocheck
// Tells a helper's lead which model and effort to start the next helpers of that role with, on a click.
// A running or finished helper keeps its own: neither tool can change it.
import { CLAUDE_EFFORTS, CLAUDE_MODELS, sayHire } from '../shared/hiring.ts'
import { deliver, findLiveAgent, sendOnce } from './answer.ts'
import { codexAnswers } from './attention.ts'
import { loadKept, saveKept } from './keep.ts'
import { officeState } from './office.ts'

const ROLE = /^[\w:.-]{1,80}$/
const CODEX_MODEL = /^[\w.:/-]{1,80}$/, CODEX_EFFORT = /^[a-z]{1,20}$/
const KEPT = 7 * 24 * 60 * 60_000
// What each lead was last told, by role
const told = new Map([...loadKept('hires')].filter(([, one]) => Date.now() - one.at < KEPT))
const keyOf = p => `${p.session}:${p.hire.role}`

// What the log says of a helper: its role, why the next one can't be chosen (if so), and its model in words
export function describeHelper(meta, tool, model) {
  const type = String(meta.agentType || '')
  // Codex says "agent" for a teammate with no role
  const role = ROLE.test(type) && !(tool === 'codex' && type === 'agent') ? type : ''
  const block = meta.isFork || type === 'fork' ? 'fork' : meta.parentAgentId || meta.spawnDepth > 1 ? 'nested' : ''
  return { role, block, model }
}

export function offerHire(p, record) {
  const { role, block, model } = p.hire
  const state = block || (!record ? 'outside' : p.tool === 'codex' && !codexAnswers.isOn ? 'codex' : 'ready')
  const last = told.get(keyOf(p))
  return { role, model, state, asked: last?.model || last?.effort || last?.isUnsure ? { model: last.model, effort: last.effort, isUnsure: !!last.isUnsure } : null }
}

// Claude takes fixed names; Codex what Paseo lists, or a plain id when the list can't be read
async function isOffered(paseo, provider, isCodex, model, effort) {
  if (!isCodex) return (!model || CLAUDE_MODELS.includes(model)) && (!effort || CLAUDE_EFFORTS.includes(effort))
  if ((model && !CODEX_MODEL.test(model)) || (effort && !CODEX_EFFORT.test(effort))) return false
  let listed
  try { listed = (await paseo.providers.listModels(provider)).models } catch { /* judged by its shape above */ }
  if (!listed?.length) return true
  const found = listed.filter(m => m.isSelectable !== false && (!model || m.id === model))
  return !!found.length && (!effort || found.some(m => m.thinkingOptions?.some(e => e.id === effort)))
}

export function hire({ person, model, effort }, paseo) {
  const { people } = officeState('all'), p = people.find(x => x.id === person)
  if (!p?.hire) return Promise.resolve({ status: 'gone' })
  if (p.hire.state !== 'ready') return Promise.resolve({ status: 'refused' })
  const key = keyOf(p)
  return sendOnce(`hire:${key}`, 'again', async () => {
    const last = told.get(key)
    // Handing the choice back means something only after an ask
    if (!model && !effort && !last?.model && !last?.effort && !last?.isUnsure) return 'refused'
    if (last?.model === model && last?.effort === effort && !last.isUnsure) return 'again'
    const agent = await findLiveAgent(paseo, p.agentId)
    if (!agent) return 'refused'
    // A message now would be read as the answer it waits for
    if (agent.pendingPermissions?.length || people.some(x => x.id === p.session && x.status === 'waiting')) return 'asking'
    const isBusy = /^(running|initializing)$/.test(agent.status)
    if (!isBusy && agent.status !== 'idle') return 'refused'
    const isCodex = p.tool === 'codex'
    if (!await isOffered(paseo, agent.current?.()?.provider || p.tool, isCodex, model, effort)) return 'refused'
    const status = await deliver(() => agent.send(sayHire({ role: p.hire.role, model, effort, isCodex }), { activeTurnBehavior: 'queue' }))
    told.set(key, { model, effort, at: Date.now(), isUnsure: status === 'unsure' })
    saveKept('hires', told)
    return status === 'sent' && isBusy ? 'waiting' : status
  })
}
