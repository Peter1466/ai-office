// @ts-nocheck
// What needs the person, why somebody is not moving, and what looks wrong.
import { isAnswered, readPermission } from './decide.ts'
import { RECENT } from './scan.ts'
import { settings } from './settings.ts'
import { base, clip, findQuestion, mask, plainWords } from './text.ts'

const MINUTE = 60_000
// A subagent with no step running and nothing written for this long is not counted as still working
const STILL_THINKING = 2 * MINUTE
export const OLD_AFTER = 24 * 60 * MINUTE
const OFFER = /^(want me to|would you like me to|do you want me to)\b/i
// Nothing is sent to a Codex chat until answering has been tried on a real one
export const codexAnswers = { isOn: false }

// Whether the panel can show a text in full; a cut one must be read in the chat before it is answered
const fits = (text, max) => mask(text).replace(/\s+/g, ' ').trim().length <= max
const pendingOf = p => [...p.t.pending.values()]
const isOver = p => p.status === 'done' || (!p.lead && p.status === 'idle')
const isTurnOver = (p, session) => !p.t.current() && (session.status !== 'busy' || p.t.isEnded)
export const isHeld = (session, record) => /wait|input|permission/i.test(session.status || '') || !!session.waitingFor
  || (!!record?.requiresAttention && record.attentionReason === 'permission')

// people is one session's: the lead first, then the team
export function needsOf({ session, record, name, people, now, requests = [], readAt = 0 }) {
  const needs = [], isCodex = session.tool === 'codex'
  // Only a chat Paseo holds can be answered from the panel
  const add = (p, kind, id, at, text, context = '', options = [], answer = 'none', descriptions = [], permission = null) => {
    // A reply holds nothing up, so it can grow old and be cleared
    const canDismiss = kind === 'reply'
    if (isCodex && !codexAnswers.isOn) answer = 'none'
    needs.push({
      tool: session.tool || 'claude', id: `${p.id}:${id}`, person: p.id, agentId: record?.id || '', who: p.name, session: name, kind,
      text: mask(text), context: clip(mask(context), 300), options: options.map(o => clip(mask(o), 120)), at, permission, answer: permission ? 'decide' : record && fits(text, 1000) && fits(context, 300) ? answer : 'none',
      descriptions: descriptions.map(d => clip(mask(d), 300)),
      canDismiss, isOld: canDismiss && now - at > OLD_AFTER, isOffer: canDismiss && OFFER.test(text),
    })
  }
  const working = people.filter(p => !isOver(p))
  for (const p of working) for (const doing of pendingOf(p)) {
    if (doing.name === 'AskUserQuestion') {
      const all = Array.isArray(doing.input?.questions) ? doing.input.questions : [], q = all[0] || {}, given = Array.isArray(q.options) ? q.options : []
      const options = given.map(o => String(o?.label ?? o ?? ''))
      const descriptions = given.map(o => plainWords(o?.description))
      // A preview is only shown in the chat, and an option without a label cannot be picked here
      const isWhole = given.every(o => o?.label && !o.preview) && options.every(o => fits(o, 120)) && descriptions.every(d => fits(d, 300))
      add(p, 'question', doing.id, doing.at, plainWords(q.question) || 'Has a question for you', all.length > 1 ? `First of ${all.length} questions` : q.header, options,
        all.length === 1 && !q.multiSelect && options.length && isWhole ? 'options' : 'none', descriptions)
    } else if (doing.name === 'ExitPlanMode') add(p, 'plan', doing.id, doing.at, 'Approve the plan?', plainWords(doing.input?.plan))
  }
  // What Paseo says it holds; questions, and a Claude plan, are read from the log
  for (const request of requests) {
    if (request.kind === 'question' || !people.length || isAnswered(record.id, request, readAt)) continue
    if (!isCodex) {
      const id = request.kind === 'tool' && request.metadata?.toolUseId, p = id && working.find(w => w.t.pending.has(id))
      // A step this does not know is left to what the session says of itself
      if (!p) continue
      const doing = p.t.pending.get(id), permission = readPermission(request, { tool: 'claude', agentId: record.id, folder: p.t.cwd, logged: doing.input?.command })
      add(p, 'permission', id, doing.at, `Allow this? ${doing.text}`, (permission && request.description) || doing.peek?.lines?.[0], [], 'none', [], permission)
      continue
    }
    const p = working.find(w => pendingOf(w).some(d => d.isEscalated)) || people[0]
    const command = request.input?.command
    add(p, 'permission', request.id, pendingOf(p).at(-1)?.at || now, request.description || request.title || (command ? `Allow this? ${command}` : 'Codex is waiting for your OK'), command, [], 'none', [],
      readPermission(request, { tool: 'codex', agentId: record.id, isWidened: people.some(w => pendingOf(w).some(d => d.isWidened)) }))
  }
  if (!needs.length && isHeld(session, record) && people.length) {
    const calls = working.flatMap(p => pendingOf(p).filter(d => d.limit !== Infinity || d.input?.run_in_background).map(doing => ({ p, doing })))
    const [first] = calls, since = session.statusUpdatedAt || people[0].t.lastAt || Date.now()
    // With more than one call running there is no telling which of them is being asked about
    if (calls.length === 1) add(first.p, 'permission', first.doing.id, first.doing.at, `Allow this? ${first.doing.text}`, first.doing.peek?.lines?.[0])
    else if (calls.length) add(calls.every(c => c.p === first.p) ? first.p : people[0], 'permission', 'held', since, `Allow one of ${calls.length} steps?`)
    else add(people[0], 'permission', 'held', since, 'This session is waiting for you')
  }
  const lead = people[0]
  if (lead && !needs.some(n => n.person === lead.id)) {
    const q = lead.t.question(isTurnOver(lead, session))
    if (q) { const { question, context } = findQuestion(q.text); add(lead, 'reply', q.at, q.at, plainWords(question), plainWords(context), [], settings().replies && lead.status === 'idle' ? 'text' : 'none') }
  }
  return needs
}

const listed = names => names.length > 2 ? `${names.length} agents` : names.join(' and ')

export function blockerOf(p, { session, record, people }, needs, now) {
  if (isOver(p)) return null
  const need = needs.find(n => n.person === p.id)
  if (need) return { kind: 'you', text: 'Needs you', since: need.at }
  if (p.lead) {
    const workers = people.filter(w => !w.lead && !isOver(w) && (w.status !== 'thinking' || now - w.updatedAt < STILL_THINKING))
    // A lead running a step of its own is busy, not waiting, unless the step is the wait
    const doing = p.t.current()
    if (workers.length && (isTurnOver(p, session) || (doing && /^(Agent|Task|TaskOutput|Monitor)$/.test(doing.name))))
      return { kind: 'agent', text: `Waiting for ${listed(workers.map(w => w.name))}`, since: doing?.at || p.t.lastAt, on: workers.map(w => w.id) }
  }
  if (isHeld(session, record)) return null
  const slow = pendingOf(p).find(d => now - d.at > d.limit)
  return slow ? { kind: 'stuck', text: `Stuck ${Math.floor((now - slow.at) / MINUTE)}m`, since: slow.at } : null
}

// Writes and risky calls come from the background reading of each person's transcript
export function warningsOf(people, tallyOf, now) {
  const warnings: any[] = [], writers = new Map()
  for (const p of people) {
    const tally = tallyOf(p)
    // A handover is not a clash: both writers have to be at work, not idle or waiting for the other
    if (['working', 'thinking', 'waiting'].includes(p.status) && p.blocker?.kind !== 'agent') for (const [file, at] of tally?.writes || []) if (now - at <= RECENT) writers.set(file, [...(writers.get(file) || []), { p, at }])
    const done = (tally?.prod || []).map(x => x.at).filter(at => now - at <= RECENT)
    const open = [...(tally?.risky?.values() || [])].filter(at => now - at <= RECENT && !isOver(p))
    const count = done.length > 1 ? ` (${done.length} times)` : ''
    if (done.length || open.length) warnings.push({ id: `prod:${p.id}`, kind: 'prod-write', text: `Looks like a write on production by ${p.name}${count}`, people: [p.id], at: Math.max(...done, ...open) })
    if (p.blocker?.kind === 'stuck') {
      const slow = pendingOf(p).find(d => d.at === p.blocker.since)
      warnings.push({ id: `stuck:${p.id}`, kind: 'stuck', text: `${p.name} has been on one step for ${p.blocker.text.slice(6)}: ${slow?.text || ''}`, people: [p.id], at: p.blocker.since })
    }
    if (p.lead && p.status === 'idle' && p.proof?.state === 'failed')
      warnings.push({ id: `failing:${p.id}`, kind: 'failing', text: `${p.name} stopped with a failed check: ${p.proof.command}`, people: [p.id], at: p.proof.checkedAt, checkedAt: p.proof.checkedAt })
  }
  for (const [file, all] of writers) {
    if (all.length < 2) continue
    warnings.push({ id: `same-file:${file}`, kind: 'same-file', text: `${all.map(w => w.p.name).join(' and ')} both changed ${base(file)}`, people: all.map(w => w.p.id), at: Math.max(...all.map(w => w.at)) })
  }
  return warnings.map(w => ({ ...w, text: clip(mask(w.text), 200) }))
}
