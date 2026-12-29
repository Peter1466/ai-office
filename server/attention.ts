// @ts-nocheck
// What needs the person, why somebody is not moving, and what looks wrong.
import { RECENT } from './scan.ts'
import { base, clip, findQuestion, mask } from './text.ts'

const MINUTE = 60_000
// A subagent with no step running and nothing written for this long is not counted as still working
const STILL_THINKING = 2 * MINUTE
const FAILING_STREAK = 3
const FAILING_STILL = 10 * MINUTE

const pendingOf = p => [...p.t.pending.values()]
const isOver = p => p.status === 'done' || (!p.lead && p.status === 'idle')
const isTurnOver = (p, session) => !p.t.current() && (session.status !== 'busy' || p.t.isEnded)
export const isHeld = (session, record) => /wait|input|permission/i.test(session.status || '') || !!session.waitingFor
  || (!!record?.requiresAttention && record.attentionReason === 'permission')

// people is one session's: the lead first, then the team
export function needsOf({ session, record, name, people }) {
  const needs = []
  const add = (p, kind, id, at, text, context = '', options = []) => needs.push({
    id: `${p.id}:${id}`, person: p.id, agentId: record?.id || '', who: p.name, session: name, kind,
    text: mask(text), context: clip(mask(context), 300), options: options.map(o => clip(mask(o), 120)), at,
  })
  const working = people.filter(p => !isOver(p))
  for (const p of working) for (const doing of pendingOf(p)) {
    if (doing.name === 'AskUserQuestion') {
      const all = doing.input?.questions || [], q = all[0] || {}
      add(p, 'question', doing.id, doing.at, q.question || 'Has a question for you', all.length > 1 ? `First of ${all.length} questions` : q.header, (q.options || []).map(o => o.label || String(o)))
    } else if (doing.name === 'ExitPlanMode') add(p, 'plan', doing.id, doing.at, 'Approve the plan?', doing.input?.plan)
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
    if (q) { const { question, context } = findQuestion(q.text); add(lead, 'reply', q.at, q.at, question, context) }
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
  const warnings = [], writers = new Map()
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
    if (!isOver(p) && p.t.streak >= FAILING_STREAK && now - p.t.streakAt < FAILING_STILL)
      warnings.push({ id: `failing:${p.id}`, kind: 'failing', text: `${p.name}: the last ${p.t.streak} steps failed`, people: [p.id], at: p.t.streakAt })
  }
  for (const [file, all] of writers) {
    if (all.length < 2) continue
    warnings.push({ id: `same-file:${file}`, kind: 'same-file', text: `${all.map(w => w.p.name).join(' and ')} both changed ${base(file)}`, people: all.map(w => w.p.id), at: Math.max(...all.map(w => w.at)) })
  }
  return warnings.map(w => ({ ...w, text: clip(mask(w.text), 200) }))
}

export const cardOf = task => /\bcard\s+(\d+\.\d+)\b/i.exec(task || '')?.[1]
// A PR covers a card only when its title names it, or a sentence of its body opens by declaring it
export function isAboutCard(pr, card) {
  const number = card.replace('.', '\\.')
  const declared = new RegExp(`(^|\\.[ \\t]+)[ \\t#*>-]*(tracker[ \\t]+)?card[ \\t]+${number}([ \\t]+of the\\b|:|[ \\t]*\\(|\\.?[ \\t]*\\r?$)`, 'im')
  return new RegExp(`\\bcard\\s+${number}(?!\\.?\\d)`, 'i').test(pr.title || '') || declared.test(pr.body || '')
}
// Only a builder can duplicate a PR: reviewing or testing a card that has one is the normal thing
export const isBuilding = p => !p.lead && !isOver(p) && /^executor\b/.test(p.role) && !!cardOf(p.task)

export function cardWarnings(builders, prs, ownUrls, now) {
  return builders.flatMap(p => {
    const card = cardOf(p.task), pr = prs.find(pr => !ownUrls.has(pr.url) && isAboutCard(pr, card))
    return pr ? [{ id: `pr-exists:${p.id}:${pr.number}`, kind: 'pr-exists', text: `Card ${card} already has open PR #${pr.number}, and ${p.name} is building it`, people: [p.id], url: pr.url, at: p.startedAt || now }] : []
  })
}
