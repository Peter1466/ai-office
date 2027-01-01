// @ts-nocheck
// What needs the person, why somebody is not moving, and what looks wrong.
import path from 'node:path'
import { locate, readCheckout } from './checkout.ts'
import { isAnswered, readPermission } from './decide.ts'
import { opened, RECENT } from './scan.ts'
import { settings } from './settings.ts'
import { base, clip, findQuestion, mask, plainWords } from './text.ts'
import { sumRecent } from './usage.ts'
import { count as formatTokens } from '../shared/count.ts'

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

// Why somebody's last turn did not finish; while a lead is still at it, the next try may go through
export const stopOf = p => p.t.current() || (p.lead && p.status !== 'idle') ? '' : p.t.stopped
const STOPS = { limit: 'Stopped at a usage limit', error: 'Stopped before it was done', login: 'Claude could not sign in. Run claude auth login in a terminal, or fix your API key, then continue.', model: 'That model is not available. Pick another in the chat, then send your request again.' }
// A chat opened again starts with old turns, which only Paseo could say were not seen
export const isFromBefore = (at, { record, tool, startedAt }) => !record && tool !== 'codex' && at < startedAt
// Whether somebody on a chat's team is still at it, however quiet their log
export const hasBusyMate = (session, people) => people.some(m => !m.lead && m.session === session && (/^(working|thinking|waiting)$/.test(m.status) || m.doubt === 'failed'))

// people is one session's: the lead first, then the team
export function needsOf({ session, record, name, people, now, requests = [], readAt = 0 }) {
  const needs = [], isCodex = session.tool === 'codex'
  // Only a chat Paseo holds can be answered from the panel
  const add = (p, kind, id, at, text, context = '', options = [], answer = 'none', descriptions = [], permission = null) => {
    // These hold no step up, so they can grow old and be cleared
    const canDismiss = kind === 'reply' || kind === 'stopped'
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
    else add(people[0], 'permission', 'held', since, 'This chat is waiting for you')
  }
  const lead = people[0]
  if (lead && !needs.some(n => n.person === lead.id)) {
    const q = lead.t.question(isTurnOver(lead, session))
    if (q) { const { question, context } = findQuestion(q.text) || { question: q.text, context: '' }; add(lead, 'reply', q.at, q.at, plainWords(question), plainWords(context), [], settings().replies && lead.status === 'idle' ? 'text' : 'none') }
  }
  // The end of a teammate wakes the lead, who may go on
  const why = lead && stopOf(lead)
  if (why && !hasBusyMate(session.sessionId, people) && !isFromBefore(lead.t.stoppedAt, { ...session, record })) add(lead, 'stopped', `stopped:${lead.t.stoppedAt}`, lead.t.stoppedAt, STOPS[why])
  return needs
}

const listed = names => names.length > 2 ? `${names.length} agents` : names.join(' and ')

export function blockerOf(p, { session, record, people }, needs, now) {
  if (isOver(p)) return null
  const need = needs.find(n => n.person === p.id && n.kind !== 'stopped')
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

// Its chat may not be in view, so a warning names both
const nameIn = p => p.chat ? `${p.name} in ${clip(p.chat, 40)}` : p.name
const nameBranch = root => { const { branch, folder } = readCheckout(root) || {}; return branch ? `on ${clip(branch, 60)}` : `in ${clip(folder || base(root), 60)}` }
// Who changed each file, by where it really is; with one writer there is nothing to compare
function groupWrites(writes) {
  const files = new Map()
  if (new Set(writes.map(w => w.p)).size < 2) return files
  for (const { p, at, file: written } of writes) {
    const place = path.isAbsolute(written) ? locate(path.dirname(written)) : { root: '' }, file = place.folder ? path.join(place.folder, path.basename(written)) : written
    const { by = new Map() } = files.get(file) || {}
    by.set(p, Math.max(at, by.get(p) || 0))
    files.set(file, { ...place, by })
  }
  return files
}
// Two chats at work on the same file of one repository, each in a worktree of its own; one line for each pair of people
function listOtherBranches(files) {
  const paths = new Map(), pairs = new Map()
  for (const [file, { root, commonDir, by }] of files) {
    if (!root) continue
    const key = `${commonDir}\n${path.relative(root, file)}`
    paths.set(key, [...(paths.get(key) || []), ...[...by].map(([p, at]) => ({ p, at, file, root }))])
  }
  for (const same of paths.values()) for (const [i, a] of same.entries()) for (const b of same.slice(i + 1)) {
    if (a.root === b.root || a.p.session === b.p.session) continue
    const [one, two] = [a, b].sort((x, y) => x.p.id.localeCompare(y.p.id)), id = `other-branch:${one.p.id}:${two.p.id}`
    pairs.set(id, [...(pairs.get(id) || []), { one, two, at: Math.max(a.at, b.at) }])
  }
  return [...pairs].map(([id, found]) => {
    const [{ one, two, at }] = found.sort((x, y) => y.at - x.at || x.one.file.localeCompare(y.one.file))
    const more = found.length > 1 ? ` and ${found.length - 1} more` : ''
    return { id, kind: 'other-branch', text: `${nameIn(one.p)} ${nameBranch(one.root)} and ${nameIn(two.p)} ${nameBranch(two.root)} both changed ${base(one.file)}${more}`, people: [one.p.id, two.p.id], at }
  })
}

// When each chat went over the line, so its warning keeps one age while the use goes on
const overSince = new Map()
function warnTokens(lead, now) {
  const line = settings().tokenAlert * 1e6, used = sumRecent(opened.get(lead.id)?.team || [], now - RECENT)
  const total = used.reduce((a, b) => a + b, 0), helpers = used.slice(1).filter(n => n > 0)
  if (!line || total < line) { overSince.delete(lead.id); return [] }
  if (!overSince.has(lead.id)) overSince.set(lead.id, now)
  const share = Math.round(helpers.reduce((a, b) => a + b, 0) / total * 100)
  const by = helpers.length ? `, ${share}% by ${helpers.length} helper${helpers.length > 1 ? 's' : ''}` : ''
  return [{ id: `tokens:${lead.id}`, kind: 'tokens', used: formatTokens(total), text: `${clip(lead.chat || lead.name, 40)} used ${formatTokens(total)} tokens in the last 30 minutes${by}`, people: [lead.id], at: overSince.get(lead.id) }]
}

// Writes and risky calls come from the background reading of each person's transcript
export function warningsOf(people, tallyOf, now) {
  const warnings: any[] = [], writes = []
  for (const p of people) {
    const tally = tallyOf(p)
    if (p.lead) warnings.push(...warnTokens(p, now))
    // A handover is not a clash: both writers have to be at work, not idle or waiting for the other
    if (['working', 'thinking', 'waiting'].includes(p.status) && p.blocker?.kind !== 'agent') for (const [file, at] of tally?.writes || []) if (now - at <= RECENT) writes.push({ p, at, file })
    const done = (tally?.prod || []).map(x => x.at).filter(at => now - at <= RECENT)
    const open = [...(tally?.risky?.values() || [])].filter(at => now - at <= RECENT && !isOver(p))
    const count = done.length > 1 ? ` (${done.length} times)` : ''
    if (done.length || open.length) warnings.push({ id: `prod:${p.id}`, kind: 'prod-write', text: `Looks like a write on production by ${nameIn(p)}${count}`, people: [p.id], at: Math.max(...done, ...open) })
    if (p.blocker?.kind === 'stuck') {
      const slow = pendingOf(p).find(d => d.at === p.blocker.since)
      warnings.push({ id: `stuck:${p.id}`, kind: 'stuck', text: `${nameIn(p)} has been on one step for ${p.blocker.text.slice(6)}: ${slow?.text || ''}`, people: [p.id], at: p.blocker.since })
    }
    if (p.lead && p.status === 'idle' && p.proof?.state === 'failed')
      warnings.push({ id: `failing:${p.id}`, kind: 'failing', text: `${nameIn(p)} stopped with a failed check: ${p.proof.command}`, people: [p.id], at: p.proof.checkedAt, checkedAt: p.proof.checkedAt })
  }
  const files = groupWrites(writes)
  for (const [file, { by }] of files) {
    if (by.size < 2) continue
    const all = [...by.keys()]
    warnings.push({ id: `same-file:${file}`, kind: 'same-file', text: `${all.map(nameIn).join(' and ')} both changed ${base(file)}`, people: all.map(p => p.id), at: Math.max(...by.values()) })
  }
  warnings.push(...listOtherBranches(files))
  return warnings.map(w => ({ ...w, text: clip(mask(w.text), 400) }))
}
