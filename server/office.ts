// @ts-nocheck
// Read-only view of live Claude Code sessions, built from ~/.claude session files.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { dismissedAt, hasAskedCheck, hasAskedCodex, hasAskedFix, isDismissed } from './answer.ts'
import { CLAUDE, areSessionsUnsure, listCrew, liveSessions as claudeSessions, readJson, sessionFile } from './claude.ts'
import { readCheckout } from './checkout.ts'
import { areHoldersUnknown, areHoldersUnread, liveSessions as codexSessions, readStrays } from './codex.ts'
import { blockerOf, hasBusyMate, isFromBefore, isHeld, needsOf, stopOf, warningsOf, OLD_AFTER } from './attention.ts'
import { canDecide } from './decide.ts'
import { layOut } from './explain.ts'
import { describeHelper, offerHire } from './hire.ts'
import { fixOf, isCurrent, isSettled, isUnreadable, prState, sameFilesOf } from './github.ts'
import { isOtherProvider, listOthers, makeOther, OTHER, titleOf } from './others.ts'
import { readRoster } from './roster.ts'
import { filesOf, lastChangeOf, proofOf } from './proof.ts'
import { readReview } from './review.ts'
import { resumeOf } from './resume.ts'
import { view } from './keep.ts'
import { PASEO } from './paths.ts'
import { placeOf } from './place.ts'
import { findNewestRun, listMates, opened, openedBy, rememberChats, tallies } from './scan.ts'
import { areSettingsUnread, fingerprintShow, isShownName, isStandingTeam, listChoices, nicknameOf } from './settings.ts'
import { listShows } from './shows.ts'
import { writeSummary } from './summary.ts'
import { newVersion } from './update.ts'
import { readCold } from './usage.ts'
import { follow, isLogGone, Transcript } from './transcript.ts'
import { base, clip, mask, plainWords } from './text.ts'

export { PASEO }
const STAYS_AFTER_DONE = 3 * 60_000
const QUIET_MEANS_GONE = 15 * 60_000
// An answer nobody looked at is listed this long
const READY_KEPT = 7 * OLD_AFTER
// A call nobody answered for this long was lost with its agent, unless the session is waiting on the person
const CALL_IS_LOST = 3 * 60 * 60_000
// The roles this repo ships in .claude/agents
const TEAM_ROLES = new Set(['architect', 'executor', 'designer', 'test-engineer', 'code-reviewer', 'security-reviewer'])
const LOG_SIZE = 40
// A background command left running this long no longer keeps its lead at a desk
const SHELL_HOLDS = 24 * 60 * 60_000
// A turn that is over, running, or waiting for the person; any other word is not known
const STATUS = /^(busy|idle|shell|paused)$|wait|input|permission/i
const readStatus = (word, now) => now?.asks || /wait|input|permission/i.test(word) ? 'waiting' : word === 'busy' ? (now ? 'working' : 'thinking') : now && !STATUS.test(word) ? 'working' : 'idle'
// Questions that hold a chat come first, then replies, then offers, then the old ones
const rankOf = n => n.isOld ? 3 : !n.canDismiss ? 0 : n.isOffer ? 2 : 1
// A standing team keeps the desks of its oh-my-claudecode and shipped roles between tasks
const hasStandingRole = meta => /^oh-my-claudecode:/.test(meta.agentType || '') || TEAM_ROLES.has(meta.agentType)

// People are named after their job and model: "Lead · Opus 5.6", "Sonnet Builder", "Sonnet QA 2".
const JOBS = {
  executor: 'Builder', 'test-engineer': 'QA', 'qa-tester': 'QA', verifier: 'Verifier', 'code-reviewer': 'Code Reviewer',
  'security-reviewer': 'Security', critic: 'Critic', architect: 'Architect', planner: 'Planner', Plan: 'Planner', analyst: 'Analyst',
  explore: 'Researcher', Explore: 'Researcher', 'document-specialist': 'Researcher', 'web-fetch': 'Web Reader', debugger: 'Debugger',
  tracer: 'Investigator', scientist: 'Data Scientist', designer: 'Designer', writer: 'Writer', 'git-master': 'Git Expert',
  'code-simplifier': 'Simplifier', fork: 'Lead Copy', 'general-purpose': 'Helper', claude: 'Helper', agent: 'Helper',
}
const jobOf = type => JOBS[type] || type.split(/[-_]/).map(w => w && w[0].toUpperCase() + w.slice(1)).join(' ')
// A label that is only a secret, or next to nothing, says less than "Helper"
const isTelling = label => label.replace(/•••/g, '').trim().length >= 3
// Cut at a word, so a name never ends in half of one
const cutLabel = (label, space = label.lastIndexOf(' ', 23)) => label.length > 24 ? `${label.slice(0, space > 2 ? space : 23)}…` : label
// "claude-opus-5-6" reads "Opus 5.6"; the family alone reads "Opus"; "gpt-6-astra" reads "GPT-6 Astra".
function modelName(id = '', isShort = false) {
  if (id.startsWith('gpt-')) {
    const [version, ...words] = id.slice(4).replace(/\[.*$/, '').split('-')
    return [`GPT-${version}`, ...(isShort ? [] : words.map(w => w && w[0].toUpperCase() + w.slice(1)))].join(' ')
  }
  const [family = '', ...rest] = id.replace(/^claude-/, '').replace(/\[.*$/, '').split('-')
  const version = rest.filter(n => /^\d{1,2}$/.test(n)).join('.')
  return family && [family[0].toUpperCase() + family.slice(1), !isShort && version].filter(Boolean).join(' ')
}

// A Codex chat was named after its folder before it had a title, and a "show" setting may still say the folder
export const listShownBy = s => [s.name, ...[s.title, s.tool === 'codex' && s.cwd && base(s.cwd)].filter(Boolean)]
export const isShown = s => listShownBy(s).some(isShownName)
export const nick = (name, title) => { const n = String(name ?? '').trim(); return mask(nicknameOf(title) || nicknameOf(n) || readableTitle(title) || n) || 'Untitled session' }
// Paseo names a chat after its first message, cut at 60 letters; such a one says less than the tool's own name
const readableTitle = title => { const t = String(title ?? '').trim(); return t.length < 59 && t }

const warned = new Set()
function warnOnce(key, what, error) {
  // A message can hold the home path and a project's folder, so only its code is logged
  if (!warned.has(key)) console.warn(`AI Office: ${what}. ${error?.code || error?.name}`)
  warned.add(key)
}
const warnCodex = error => warnOnce('codex', 'Codex chats could not be listed', error)
// Nothing of Codex's may empty the office, and one bad log may not hide the other chats
function codexChats() {
  try {
    return codexSessions().map(s => {
      try {
        if (s.error) throw s.error
        const t = follow(s.file, false).dropTurnBefore(s.lockedAt)
        return { ...s, status: t.isBusy ? 'busy' : 'idle' }
      // Thrown again where the chat is read, so it still gets a row
      } catch (error) { return { ...s, status: 'idle', error } }
    })
  } catch (error) { warnCodex(error); return [] }
}
// Started by Paseo or by another chat, which decides itself whether it goes on
const isHelper = r => !!(r.internal || r.background || r.labels?.['paseo.parent-agent-id'])
// Paseo keeps its error also when the chat went on in a terminal; the log knows
function isStoppedInLog(id) {
  try { const file = sessionFile(id, isLogGone); return !!file && !!follow(file, false).stopped } catch { return false }
}
// Paseo closes a chat after an hour without work. One that stopped before it was done is still open to the person
function pausedChats(records, live) {
  const running = new Set(live.map(s => s.sessionId)), now = Date.now()
  const isLeft = r => r.provider === 'claude' && r.lastStatus === 'closed' && r.lastError && !isHelper(r) && !r.isReplaced && now - Date.parse(r.updatedAt) < READY_KEPT
  return [...records].filter(([id, r]) => isLeft(r) && !running.has(id) && isStoppedInLog(id))
    .map(([sessionId, r]) => ({ sessionId, cwd: r.cwd || '', name: r.title || '', startedAt: Date.parse(r.createdAt) || 0, status: 'paused' }))
}
// Both tools' open chats, oldest first; a Codex one is busy while its log has an unfinished turn
const liveSessions = (records = new Map()) => {
  const live = [...claudeSessions(), ...codexChats()]
  return [...live, ...pausedChats(records, live)].map(s => ({ ...s, title: records.get(s.sessionId)?.title || '' })).sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))
}
// Every open chat, and whether its log can be read, for Check setup
export const listChats = () => liveSessions(paseoRecords())
export function checkChat(s) {
  try {
    if (s.error) return 'unreadable'
    const file = logOf(s)
    if (!file) return s.promptedAt ? 'unreadable' : 'unasked'
    const t = follow(file, false)
    return t.isGone || t.isUnreadable ? 'unreadable' : 'read'
  } catch { return 'unreadable' }
}
const logOf = s => s.tool === 'codex' ? s.file : sessionFile(s.sessionId, isLogGone)
// The last folder somebody worked in, or the chat's when that one is in no repository
const checkoutOf = (p, s) => readCheckout(p.t.cwd) || readCheckout(s.cwd)
const crewFiles = s => (s.crew || []).map(c => c.jsonl)

const bare = doing => { if (!doing) return null; const { name, input, limit, ...shown } = doing; return shown }
const person = (t, extra) => ({
  now: bare(t.current()), lastAction: bare(t.last), log: t.log.slice(-LOG_SIZE).map(e => { const { peek, name, input, limit, ...shown } = e; return shown }), model: t.model, tools: t.tools,
  startedAt: t.born, updatedAt: t.mtime, effort: t.effort, t, ...extra,
})

// A lead with nothing running and nothing to show goes home, like anybody else
function isResting(p, { want, people, flagged, tally, now }) {
  // A chat in doubt cannot be called idle
  if (!p.lead || p.session === want || p.status !== 'idle' || p.isShellRunning || p.doubt || p.t.current()) return false
  // Until its log is read, whether its last check failed is not known
  // A failed check, like a production write, is a warning and so is flagged
  if (!tally?.isRead || p.blocker || flagged.has(p.id)) return false
  // One that failed stays a day, to be seen
  return now - p.t.mtime > (p.stopped ? OLD_AFTER : STAYS_AFTER_DONE) && !hasBusyMate(p.session, people)
}

const listLeadFields = (s, number, model) => ({
  id: s.sessionId, session: s.sessionId, lead: true, tool: s.tool || 'claude', name: ['Lead' + number, modelName(model)].filter(Boolean).join(' · '), role: 'Team lead',
  task: nick(s.name, s.title), project: s.cwd ? mask(base(s.cwd)) : '',
})

function leadOf(s, file, number) {
  const t = follow(file, false), word = String(s.status || '')
  // Moved or deleted since it was last read: what was read of it may no longer hold
  if (t.isGone) return makeUnreadLead(s, number, 'missing')
  // "shell": the turn is over, but a command it started in the background still runs
  const isShell = word === 'shell', isShellOver = isShell && Date.now() - (s.statusUpdatedAt || t.mtime) > SHELL_HOLDS
  return person(t, {
    ...listLeadFields(s, number, t.model), status: readStatus(word, t.current()), startedAt: s.startedAt || t.born || 0,
    doubt: t.isUnreadable ? 'format' : STATUS.test(word) ? '' : 'state', isShellRunning: isShell && !isShellOver, isShellOver,
  })
}

// A chat whose log could not be read at all keeps its row, so it never just vanishes
const makeUnreadLead = (s, number, doubt) => person(new Transcript(''), {
  ...listLeadFields(s, number, ''), status: readStatus(String(s.status || 'idle'), undefined), startedAt: s.startedAt || 0, doubt, updatedAt: s.updatedAt || s.startedAt || 0,
})

// A teammate whose log failed says so, with what its file says of its age
const markFailed = (t, stat) => t.isFailed && { status: 'idle', doubt: 'failed', isUnreadable: true, startedAt: stat.birthtimeMs, updatedAt: stat.mtimeMs }

function teamOf(s, file, isWaiting) {
  // Each teammate is read alone, so one bad log does not take the team with it
  const logs = new Map(), readMate = jsonl => {
    if (!logs.has(jsonl)) try { logs.set(jsonl, follow(jsonl, true)) } catch (error) {
      warnOnce(jsonl, 'a teammate could not be read', error)
      logs.set(jsonl, Object.assign(new Transcript(''), { isFailed: true }))
    }
    return logs.get(jsonl)
  }
  // Codex marks no teammate as finished, so its log says when its turn ended
  const crew = s.tool === 'codex' ? s.crew.map(c => ({ ...c, meta: { ...c.meta, finished: readMate(c.jsonl).isDone } })) : listCrew(file), here = []
  // Asked once for the team: each asking looks at the settings file
  const isStanding = isStandingTeam(s.sessionId), isStandingMember = c => isStanding && hasStandingRole(c.meta)
  const now = Date.now(), typeOf = meta => (meta.agentType || 'agent').split(':').at(-1), hired = new Map(), desks = new Map()
  // What those who left were called, for a recap
  const left = new Map()
  // A call still pending means the step is running or held, so it outlasts a quiet log
  const isQuietTooLong = (quiet, isPending) => quiet > (!isPending ? QUIET_MEANS_GONE : isWaiting ? Infinity : CALL_IS_LOST)
  // No file says that a teammate was stopped, only the end of its log
  const isStopped = ({ meta, stat, jsonl }) => !meta.finished && now - stat.mtimeMs <= QUIET_MEANS_GONE && readMate(jsonl).wasInterrupted
  const isOver = ({ meta, stat, jsonl }) => meta.finished || stat.mtimeMs < s.startedAt || isStopped({ meta, stat, jsonl })
    || (now - stat.mtimeMs > QUIET_MEANS_GONE && isQuietTooLong(now - stat.mtimeMs, !!readMate(jsonl).current()))
  // A standing job is held by whoever is on it now, or else by the last one who was
  for (const c of crew) if (isStandingMember(c)) { const job = jobOf(typeOf(c.meta)); desks.set(job, [...(desks.get(job) || []), c]) }
  for (const [job, all] of desks) {
    const busy = all.filter(c => !isOver(c)), holders = busy.length ? busy : all.slice(-1); hired.set(job, holders.length)
    for (const c of all) left.set(c.jsonl, model => [modelName(model || c.meta.model, true), job].filter(Boolean).join(' '))
    holders.forEach(({ jsonl, meta, stat }, i) => {
      const t = readMate(jsonl), doing = t.current(), isResting = isOver({ meta, stat, jsonl })
      // A teammate left idle goes home, and walks back in under the same id when the job has work
      if (isResting && !doing && now - stat.mtimeMs > STAYS_AFTER_DONE) return
      here.push(person(t, {
        id: `${s.sessionId}:${job}:${i}`, session: s.sessionId, lead: false, name: [modelName(t.model || meta.model, true), job, i > 0 && i + 1].filter(Boolean).join(' '), role: mask(typeOf(meta)),
        task: mask(isResting ? `Last job: ${meta.description || 'none'}` : meta.description || 'No task description'),
        status: isResting ? 'idle' : doing?.asks ? 'waiting' : doing ? 'working' : 'thinking', ...(isResting && { now: null }), ...markFailed(t, stat),
        hire: describeHelper(meta, s.tool, modelName(t.model || meta.model)),
      }))
    })
  }
  crew.filter(c => !isStandingMember(c)).forEach(({ jsonl, meta, stat }) => {
    const type = typeOf(meta), job = jobOf(type), nth = (hired.get(job) || 0) + 1
    hired.set(job, nth)
    // A plain helper is named by its task; one task twice is numbered like one job twice
    const said = job === 'Helper' ? clip(mask(meta.description || ''), Infinity) : '', label = isTelling(said) ? cutLabel(said) : ''
    const count = label ? (hired.get(`· ${label}`) || 0) + 1 : nth
    if (label) hired.set(`· ${label}`, count)
    const nameWith = model => [model, label && model && '·', label || job, count > 1 && count].filter(Boolean).join(' ')
    left.set(jsonl, model => nameWith(modelName(model || meta.model, true)))
    const quiet = Date.now() - stat.mtimeMs
    const isFromEarlierRun = stat.mtimeMs < s.startedAt
    if (isFromEarlierRun || (meta.finished && quiet > STAYS_AFTER_DONE) || isStopped({ meta, stat, jsonl })) return
    const t = readMate(jsonl), now = t.current()
    if (!meta.finished && isQuietTooLong(quiet, !!now)) return
    here.push(person(t, {
      id: base(jsonl).slice(0, -6), session: s.sessionId, lead: false,
      name: nameWith(modelName(t.model || meta.model, true)),
      role: mask(meta.name && meta.name !== type ? `${type} · ${meta.name}` : type), task: mask(meta.description || 'No task description'),
      status: meta.finished ? 'done' : now?.asks ? 'waiting' : now ? 'working' : 'thinking', ...markFailed(t, stat),
      hire: describeHelper(meta, s.tool, modelName(t.model || meta.model)),
    }))
  })
  return { here, logs: crew.map(c => c.jsonl), crew, left }
}

// The last long answer; writing in the chat, a shorter one or dismissing its row changes nothing
function findAnswer(p) {
  const long = p.lead && !p.isUnreadable && p.t.findLong()
  return long ? { id: `${p.id}:${long.at}`, at: long.at, text: long.text } : null
}
// From the log alone, so it costs the chat nothing. An answer counts only once its turn is over
function recallOf(p) {
  if (!p.lead || p.isUnreadable) return null
  const asked = p.t.findAsks(), final = p.status === 'idle' ? p.t.final : null
  return asked.length ? { asked, answered: final?.text && final.at >= asked.at(-1).at ? { text: clip(plainWords(final.text), 300), at: final.at } : null } : null
}
const offerAnswer = p => { const found = findAnswer(p); return found && { id: found.id, at: found.at } }

// A finished turn with nothing left running, that raised no need and that nobody has looked at
function listReady(p, { record, name, people, startedAt, hiddenUntil, now }) {
  const final = p.t.outcome, id = `${p.id}:${final?.at}`
  const isDone = p.lead && p.status === 'idle' && !p.t.current() && !p.isShellRunning && !p.blocker && !p.doubt && !hasBusyMate(p.session, people)
  // Until the whole log is read this far, a command started just now is not known
  if (!isDone || !(fileOf(p)?.offset >= p.t.offset) || !final) return []
  // Paseo clears its own mark once the chat has been seen
  if (isFromBefore(final.at, { record, tool: p.tool, startedAt }) || final.at <= hiddenUntil || record?.requiresAttention === false || now - final.at > READY_KEPT || isDismissed({ id })) return []
  return [{ id, person: p.id, tool: p.tool, agentId: p.agentId, who: p.name, session: name, text: clip(mask(plainWords(final.text)), 300) || 'Finished without a written answer', at: final.at, isOld: now - final.at > OLD_AFTER, place: p.place, answer: p.answer }]
}

// Paseo keeps one record per agent; the newest one that resumed a session speaks for it
export function paseoRecords() {
  const root = path.join(PASEO, 'agents'), bySession = new Map(), archived = new Map()
  let folders = []
  try { folders = fs.readdirSync(root) } catch { return bySession }
  for (const folder of folders) {
    let files = []
    try { files = fs.readdirSync(path.join(root, folder)) } catch { continue }
    for (const f of files) {
      if (!f.endsWith('.json')) continue
      try {
        const r = readJson(path.join(root, folder, f)), id = r.persistence?.sessionId
        if (id && r.archivedAt) { if (!(archived.get(id) > r.updatedAt)) archived.set(id, r.updatedAt); continue }
        if (id && !(bySession.get(id)?.updatedAt > r.updatedAt)) bySession.set(id, r)
      } catch { /* being rewritten */ }
    }
  }
  // A newer one was archived, so this older one does not speak for a chat that is closed
  for (const [id, r] of bySession) r.isReplaced = archived.get(id) > r.updatedAt
  return bySession
}

// Offered only when a click could work: an idle Claude chat in Paseo, not yet asked about this commit
function offerFix(pr, opener, records) {
  const fix = fixOf(pr)
  const isAskable = opener && fix && pr.head && opener.tool !== 'codex' && opener.status === 'idle' && records.has(opener.sessionId) && !hasAskedFix(pr, fix)
  return isAskable ? { fix, fixPerson: opener.sessionId } : { fix: null, fixPerson: '' }
}

const MOST_FROM_CLOSED = 30
// Those of shown chats that are closed, newest first. One whose chat was hidden, or may be by now, is left out
function listFromClosed(live, now) {
  const found = new Map(), withheld = new Set(), show = fingerprintShow()
  for (const { urls, chat } of opened.values()) {
    if (chat) for (const [url, at] of urls) if (chat.isShown && chat.show === show) found.set(url, at); else withheld.add(url)
  }
  // An open chat lists its own, or is hidden
  for (const s of live) for (const url of opened.get(s.sessionId)?.urls.keys() || []) withheld.add(url)
  return [...found].filter(([url]) => !withheld.has(url) && isCurrent(url, now)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MOST_FROM_CLOSED)
}

// Newest first
function pullRequests(sessions, records, live, isEverybody) {
  const urls = new Map(), now = Date.now()
  for (const s of sessions) {
    try { const file = logOf(s); if (file) for (const [url, at] of openedBy(s.sessionId, file, crewFiles(s)).urls) urls.set(url, { at, opener: s }) } catch { /* never break the office */ }
  }
  // While a session file is half written, or lsof has not answered, an open chat would read as closed
  if (isEverybody && !areSessionsUnsure() && !areHoldersUnknown()) for (const [url, at] of listFromClosed(live, now)) urls.set(url, { at, opener: null })
  const states = new Map([...urls.keys()].map(url => [url, prState(url)]))
  const listed = [...urls].sort((a, b) => b[1].at - a[1].at).map(([url]) => url)
  const prs = listed.map(url => states.get(url)).filter(Boolean)
  return {
    prs: prs.map(({ paths, head, isConflicting, isMergeUnknown, ...pr }) => ({ ...pr, sameFiles: sameFilesOf({ ...pr, paths }, prs), isChatClosed: !urls.get(pr.url).opener, ...offerFix({ ...pr, head, isConflicting }, urls.get(pr.url).opener, records) })),
    isReading: !listed.every(isSettled), unread: listed.filter(url => urls.get(url).opener && isUnreadable(url)).length,
  }
}

// Background jobs blocked on the person. The id follows the question, as Claude rewrites the time without asking anew
function blockedJobs() {
  const dir = path.join(CLAUDE, 'jobs')
  let ids = []
  try { ids = fs.readdirSync(dir) } catch { /* none yet */ }
  return ids.flatMap(id => {
    try {
      const file = path.join(dir, id, 'state.json'), stat = fs.lstatSync(file)
      // The name becomes part of a command, and a link, pipe or huge file is none of Claude's
      if (!/^[\w-]+$/.test(id) || !stat.isFile() || stat.size > 1024 * 1024) return []
      const job = readJson(file), at = Date.parse(job.updatedAt)
      if (job.state !== 'blocked' || !at) return []
      const text = clip(mask(String(job.needs || 'Is waiting for you')), 300)
      return [{ key: `job:${id}`, needId: `job:${id}:${createHash('sha256').update(text).digest('hex').slice(0, 12)}`, attach: `claude attach ${id}`, text, at, job }]
    } catch { return [] }
  })
}
const isJobOf = (job, session) => job.sessionId === session || job.resumeSessionId === session
export const jobNeedsOf = session => blockedJobs().filter(b => isJobOf(b.job, session)).map(b => b.needId)

// A job in a live chat is left out while the chat works or shows the question itself
function jobNeeds(live, asking, now, hideAnswers) {
  return blockedJobs().flatMap(({ key, needId, attach, text, at, job }) => {
    const chats = live.filter(s => isJobOf(job, s.sessionId)), since = dismissedAt({ id: needId })
    // A dismissed job hides only what its chat had answered by then
    if (since) { for (const s of chats) hideAnswers(s.sessionId, since); return [] }
    if (chats.some(s => asking.has(s.sessionId) || !/^(idle|shell|paused)$/.test(s.status))) return []
    for (const s of chats) hideAnswers(s.sessionId, Infinity)
    return [{
      id: needId, person: key, agentId: '', who: 'Background job', session: nick(job.name), kind: 'background',
      text, context: attach, options: [], descriptions: [], at, answer: 'none',
      isOther: true, isOffer: false, isOld: now - at > OLD_AFTER, canDismiss: true, place: job.cwd ? { app: '', folder: mask(path.basename(job.cwd)) } : null,
    }]
  })
}

// What Paseo holds matters only while a step is unfinished; nothing back means it has not said. A Claude chat says itself that it waits
function readRequests(s, record, people, roster) {
  if (!record || (s.tool !== 'codex' && !canDecide('claude'))) return undefined
  const started = people.flatMap(p => [...p.t.pending.values()].map(d => d.at))
  if (!started.length) return []
  // An answer from before the step began says nothing about it
  return roster?.at >= Math.max(...started) ? roster.agents.find(a => a.id === record.id)?.pendingPermissions : undefined
}
const isEscalated = p => [...p.t.pending.values()].some(d => d.isEscalated)

const fileOf = p => tallies.get(p.t.file)
// Every teammate the session has had, at a desk or not
export const teamTallies = (s, file) => listMates(file, crewFiles(s))

// The last review. Until every teammate's log was read once, nothing says it holds for their changes too
function readTeamReview(s, read, people, logs) {
  const pass = opened.get(s.sessionId), isAllRead = !!pass?.isRead && logs.every(f => tallies.get(f)?.isRead)
  // A log that can't be read could hold any change
  const isUnsure = !!pass?.isUnread || people.some(p => p.isUnreadable || p.t.isUnreadable || p.t.isFailed)
  const review = readReview(s.sessionId, isUnsure ? Infinity : Math.max(0, ...read.map(t => lastChangeOf(t, s.cwd))))
  return review?.state === 'approved' && !isAllRead && !isUnsure ? null : review
}

// Every open chat as of now, for one click on the "show" setting
export function listOpenChats() {
  const records = paseoRecords(), live = liveSessions(records)
  return { records, live, agents: listOthers(readRoster(Date.now()).listed?.agents || [], live) }
}

// A file being rewritten or one slow lsof is over sooner
const UNREAD_AFTER = 10_000
const unreadSince = new Map()
function listUnread(now): ("claude" | "codex" | "settings")[] {
  const failing = Object.entries({ claude: areSessionsUnsure(), codex: areHoldersUnread(), settings: areSettingsUnread() })
  for (const [what, isFailing] of failing) if (!isFailing) unreadSince.delete(what); else if (!unreadSince.has(what)) unreadSince.set(what, now)
  return failing.map(([what]) => what).filter(what => now - unreadSince.get(what) >= UNREAD_AFTER)
}

// The reading, and whether the first pass over the logs or GitHub is still under way
function readOffice(asked, isCounting = false, agentId = '') {
  const records = paseoRecords(), live = liveSessions(records), sessions = live.filter(isShown), now = Date.now()
  const roster = readRoster(now)
  const agents = listOthers(roster.listed?.agents || [], live).map(agent => {
    const raw = titleOf(agent)
    return { agent, task: nick(raw), isListed: isShownName(raw) }
  })
  // Nothing asked means everyone, or one chat if one was picked last: the chat in front, else the one picked, while it is listed.
  // Decided on every reading, as some show up late
  const listedIds = new Map([...sessions.map(s => [s.sessionId, records.get(s.sessionId)?.id]), ...agents.filter(o => o.isListed).map(o => [OTHER + o.agent.id, o.agent.id])])
  const kept = view.get('session') || 'all', inFront = agentId ? [...listedIds].find(([, id]) => id === agentId)?.[0] : listedIds.has(kept) && kept
  const want = asked || (kept !== 'all' && inFront) || 'all'
  const others = agents.map(o => ({ ...o, isHere: o.isListed && (want === 'all' || want === OTHER + o.agent.id) }))
  const chosen = want === 'all' ? sessions : sessions.filter(s => s.sessionId === want)
  // "everyone" is all shown chats, whose signals are listed whatever is in view; "people" is who is in view
  const people = [], everyone = [], needs = [], asking = new Set(), rooms = [], hidden = new Map()
  // A chat's answers up to this time are not listed as ready
  const hideAnswers = (id, until) => hidden.set(id, Math.max(until, hidden.get(id) || 0))
  // Remembered before the dismissed ones go, so a job does not bring a dismissed question back
  const unanswered = found => {
    for (const n of found) if (n.kind !== 'stopped') asking.add(n.person)
    const open = found.filter(n => !isDismissed(n))
    // A question open from before says more than the stop after it
    return open.filter(n => n.kind !== 'stopped' || !open.some(o => o !== n && o.person === n.person))
  }
  let isScanning = false
  const seats = chosen.length + others.filter(o => o.isHere).length
  const numberOf = i => seats > 1 ? ` ${i + 1}` : ''
  // Nothing is read of it: its row says why, and its session file still says when it waits for you
  const readUnread = (s, number, doubt) => {
    const record = records.get(s.sessionId), place = record ? null : placeOf(s)
    const lead = { ...makeUnreadLead(s, number, doubt), agentId: record?.id || '', isUnreadable: true, place, checkout: isCounting ? null : readCheckout(s.cwd) }
    const found = unanswered(needsOf({ session: s, record, name: nick(s.name, s.title), people: [lead], now })).map(n => ({ ...n, place }))
    return { lead: { ...lead, blocker: found.length ? { kind: 'you', text: 'Needs you', since: found[0].at } : null }, found }
  }
  for (const s of sessions) {
    const isInView = chosen.includes(s), number = isInView ? numberOf(chosen.indexOf(s)) : ''
    const addUnread = doubt => {
      const { lead, found } = readUnread(s, number, doubt)
      everyone.push(lead); if (isInView) people.push(lead)
      needs.push(...found.map(n => ({ ...n, isOther: false })))
    }
    try {
      if (s.error) throw s.error
      const file = logOf(s)
      if (!file) {
        // Nothing was asked of it yet, so there is nothing to miss
        if (s.promptedAt || isHeld(s, records.get(s.sessionId))) addUnread('missing')
        continue
      }
      const record = records.get(s.sessionId), team = teamOf(s, file, isHeld(s, record))
      const mine = [leadOf(s, file, number), ...team.here]
      const room = { session: s, record, name: nick(s.name, s.title), people: mine }
      const place = record ? null : placeOf(s)
      const requests = readRequests(s, record, mine, roster.fresh)
      const asked = unanswered(needsOf({ ...room, now, requests, readAt: roster.fresh?.at })).map(n => ({ ...n, place, resume: resumeOf(n, s, record, mine[0].t, now) }))
      // An old reply raises no sign and keeps nobody at a desk
      const fresh = asked.filter(n => !n.isOld)
      for (const p of mine) {
        // Nothing that is counted comes from a whole log, so a count reads none
        const tally = !isCounting && fileOf(p)
        p.agentId = record?.id || ''
        p.tool = s.tool || 'claude'
        p.chat = room.name
        if (p.hire) p.hire = offerHire(p, record)
        // Codex never logs that it waits for an approval, so outside Paseo an unanswered request for one is only a hint
        // In Paseo the daemon knows; where it has not said, the same hint stands
        p.isMaybeWaiting = p.tool === 'codex' && (!record || !requests) && !asked.some(n => n.person === p.id) && isEscalated(p)
        p.isUnreadable = p.t.isUnreadable || /^(missing|failed)$/.test(p.doubt || '')
        p.doubt ||= p.isUnreadable ? 'format' : ''
        p.stopped = stopOf(p)
        p.retry = p.t.readRetry(now)
        p.answer = offerAnswer(p)
        p.recall = isCounting ? null : recallOf(p)
        p.place = place
        p.checkout = isCounting ? null : checkoutOf(p, s)
        p.blocker = blockerOf(p, room, fresh, now)
        if (tally?.isRead) {
          // Only a terminal chat says "shell"; for the others the log tells
          const run = p.lead && p.status === 'idle' && !p.isShellOver ? findNewestRun(tally, Math.max(p.startedAt, now - SHELL_HOLDS)) : undefined
          const step = run && p.t.log.find(e => e.id === run[0])
          p.isShellRunning ||= !!run
          // Only a shell command's step says what runs; a monitor's does not
          p.shell = run ? { text: step?.name === 'Bash' ? step.text : '', at: step?.at ?? run[1].at } : null
          p.tokens = { ...tally.tokens }; p.busyMs = tally.busy
          Object.assign(p, filesOf(tally, s.cwd))
          const mates = p.lead ? teamTallies(s, file) : []
          p.proof = proofOf(tally, mates)
          p.changedAt = Math.max(...[tally, ...mates].map(t => lastChangeOf(t, s.cwd)))
          if (p.lead) p.review = readTeamReview(s, [tally, ...mates], mine, team.logs)
          p.context = tally.context.used || tally.context.compactions ? { ...tally.context } : null
        }
        p.changedAt ||= 0
        p.canAskCheck = p.lead && s.tool !== 'codex' && !!record && s.status === 'idle' && /^(stale|none|failed|unknown)$/.test(p.proof?.state || '') && !hasAskedCheck(p)
        // Something to read, and nobody of the team at work who could change it meanwhile
        const isAtRest = p.lead && s.status === 'idle' && !p.isShellRunning && !team.here.some(m => /^(working|thinking)$/.test(m.status))
        // Until the log is read to its end, a reply just written would look like an old one
        p.cold = isAtRest && !team.here.some(m => m.status === 'waiting') && s.tool !== 'codex' && !p.doubt && tally?.isRead && tally.offset >= p.t.offset ? readCold(tally, now) : null
        p.usage = p.lead && !isCounting && !p.isUnreadable && opened.get(s.sessionId)?.use || null
        p.canAskCodex = isAtRest && s.tool !== 'codex' && !!record && p.changedAt > 0 && !(p.review?.state === 'approved' && !p.review.isEdited) && !hasAskedCodex(p)
      }
      const cost = record?.sessionMetrics?.find(m => m.label === 'Cost')?.value
      if (cost) mine[0].cost = String(cost)
      // Its files are read in the background, for the pull requests it opened
      const isRead = isCounting || openedBy(s.sessionId, file, crewFiles(s)).isRead
      isScanning ||= isInView && !isRead
      everyone.push(...mine); if (isInView) people.push(...mine)
      needs.push(...asked.map(n => ({ ...n, isOther: false })))
      rooms.push({ lead: mine[0], record, name: room.name, people: mine, startedAt: s.startedAt, s, file, crew: team.crew, left: team.left })
      if (asked.some(n => n.person === s.sessionId)) hideAnswers(s.sessionId, Infinity)
    // One unreadable session must not empty the office
    } catch (error) { warnOnce(s.sessionId, 'a chat could not be read', error); addUnread('failed') }
  }
  // A chat that is not shown can still be waiting on the person: its lead only, from the tail of its log
  for (const s of live) {
    if (sessions.includes(s)) continue
    const addHeld = doubt => needs.push(...readUnread(s, '', doubt).found.map(n => ({ ...n, isOther: true })))
    try {
      if (s.error) throw s.error
      const file = logOf(s)
      if (!file) { addHeld('missing'); continue }
      const record = records.get(s.sessionId), people = [leadOf(s, file, '')]
      const found = unanswered(needsOf({ session: s, record, name: nick(s.name, s.title), people, now, requests: readRequests(s, record, people, roster.fresh), readAt: roster.fresh?.at }))
      // Whether its team is still at it is not read, so a stop of its lead says nothing
      needs.push(...found.filter(n => n.kind !== 'stopped').map(n => ({ ...n, place: record ? null : placeOf(s), isOther: true, answer: 'none', permission: null })))
    } catch (error) { warnOnce(s.sessionId, 'a chat could not be read', error); addHeld('failed') }
  }
  // Agents known only through Paseo: a desk when shown, and what they wait on either way
  const seated = [], wentHome = []
  for (const { agent, task, isListed, isHere } of others) {
    const other = makeOther(agent, { number: numberOf(chosen.length + seated.length), task, now })
    other.person.checkout = isCounting ? null : readCheckout(agent.cwd)
    needs.push(...other.needs.map(n => ({ ...n, isOther: !isListed })))
    if (!isHere) continue
    // One that failed stays a day, to be seen
    const isResting = want !== other.person.id && other.person.status === 'idle' && now - other.at > (other.isFailed ? OLD_AFTER : STAYS_AFTER_DONE)
    if (isResting) wentHome.push(other)
    // Without a fresh answer these are what Paseo said last
    else seated.push({ ...other.person, ...(!roster.fresh && { doubt: 'paseo' }) })
  }
  needs.push(...jobNeeds(live, asking, now, hideAnswers))
  // Last, when every need of this reading is known
  const ready = rooms.flatMap(({ lead, ...room }) => listReady(lead, { ...room, hiddenUntil: hidden.get(lead.id) || 0, now })).sort((a, b) => b.at - a.at)
  // Hidden ones too, and on every count: the last name a chat had says whether its pull requests are shown
  rememberChats(live.map(s => ({ id: s.sessionId, isShown: isShown(s) })), now, !areSessionsUnsure() && !areHoldersUnknown())
  // A count is asked all day long, so it never reaches GitHub
  const { prs, isReading, unread } = isCounting ? { prs: [], isReading: false, unread: 0 } : pullRequests(chosen, records, live, want === 'all')
  const warnings = isCounting ? [] : warningsOf(everyone, fileOf, now)
  const flagged = new Set([...needs.filter(n => !n.isOld), ...warnings].flatMap(x => x.people || x.person))
  const gone = new Set(people.filter(p => isResting(p, { want, people, flagged, tally: fileOf(p), now })))
  const homeOf = (p, at) => ({ id: p.id, name: p.name, task: p.task, agentId: p.agentId, at, last: p.lastAction?.text || '', place: p.place, review: p.review || null, checkout: p.checkout, answer: p.answer || null, recall: p.recall || null, files: p.files || [], usage: p.usage || null, cold: p.cold || null, context: p.context || null })
  const home = [...[...gone].map(p => homeOf(p, p.t.mtime)), ...wentHome.map(o => homeOf(o.person, o.at))]
  const listed = others.filter(o => o.isListed)
  const isOwn = n => n.person === want || n.person.startsWith(want + ':')
  const state = {
    now, selected: want, unread: listUnread(now), isList: !!view.get('isList'), isFolded: !!view.get('isFolded'), left: home.length, home, ready,
    answers: everyone.filter(p => p.answer).map(p => ({ person: p.id, name: p.task, agentId: p.agentId, answer: p.answer })).sort((a, b) => b.answer.at - a.answer.at),
    // Alive but left out by the "show" setting, which must not read as ended
    isHidden: want === 'all' ? !sessions.length && !listed.length && live.length + others.length > 0
      : !chosen.length && (live.some(s => s.sessionId === want) || others.some(o => !o.isListed && OTHER + o.agent.id === want)), prs, prsUnread: unread, update: isCounting ? null : newVersion(), choices: listChoices(),
    shows: isCounting ? [] : listShows({ records, live, agents: agents.map(o => o.agent) }, want, agentId),
    // The chat being looked at comes first. Longest stuck first among those holding a chat, newest first among the rest
    needs: needs.sort((a, b) => !!a.isOther - !!b.isOther || !!a.isOld - !!b.isOld || isOwn(b) - isOwn(a) || rankOf(a) - rankOf(b) || (rankOf(a) ? b.at - a.at : a.at - b.at)), warnings: warnings.sort((a, b) => b.at - a.at),
    // Somebody waiting on the person is shown as that and nothing else, with the question as the step
    people: [...people.filter(p => !gone.has(p)), ...seated].map(({ t, isShellOver, chat, ...one }) => {
      const isOver = /^(idle|done)$/.test(one.status) && !one.blocker && !one.isShellRunning, p = { ...one, steps: t?.steps?.read(now, isOver) || null }
      const need = p.blocker?.kind === 'you' && needs.find(n => n.person === p.id)
      if (!need) return p
      // Codex logs the wrapper of a step, which says nothing while the person is asked
      const asking = { kind: 'ask', text: need.text, at: need.at }
      return { ...p, status: 'waiting', now: p.tool === 'codex' ? { ...p.now, ...asking } : p.now || asking }
    }),
    sessions: [...sessions.map(s => ({ id: s.sessionId, name: nick(s.name, s.title), project: s.cwd ? mask(base(s.cwd)) : '' })),
      ...listed.map(o => ({ id: OTHER + o.agent.id, name: o.task, project: o.agent.cwd ? mask(base(o.agent.cwd)) : '' })),
      // Until Paseo has answered, the chat asked for must not read as ended
      ...(!roster.listed && want.startsWith(OTHER) ? [{ id: want, name: 'Chat', project: '' }] : [])],
  }
  // people and rooms keep their logs, for a recap
  return { state, isScanning, isReading: isScanning || isReading, isUnread: unread > 0, people: [...people, ...seated, ...wentHome.map(o => o.person)], rooms }
}
export const officeReading = readOffice

// Where every open chat, its team and Paseo's other agents work, shown or not; isUnsure when somebody's folder can't be told
export function listWorkplaces(agents) {
  const records = paseoRecords(), live = liveSessions(records), strays = readStrays(), places = []
  let isUnsure = areSessionsUnsure() || strays.isUnknown
  const add = (place, folders) => { isUnsure ||= !folders.every(Boolean); places.push({ ...place, folders: folders.filter(Boolean) }) }
  for (const s of live) {
    const record = records.get(s.sessionId), chat = { chat: s.sessionId, person: s.sessionId, name: nick(s.name, s.title), agentId: record?.id || '', isHidden: !isShown(s) }
    isUnsure ||= checkChat(s) === 'unreadable'
    let folder = s.cwd, team = []
    try {
      const file = !s.error && logOf(s)
      if (file) { folder = follow(file, false).cwd || s.cwd; team = teamOf(s, file, isHeld(s, record)).here }
    } catch { isUnsure = true }
    add(chat, [s.cwd, folder])
    for (const p of team) add({ ...chat, person: p.id, name: p.name }, [p.t.cwd])
  }
  const isRead = a => live.some(s => [a.persistence?.sessionId, a.runtimeInfo?.sessionId].includes(s.sessionId) || records.get(s.sessionId)?.id === a.id)
  for (const a of agents.filter(a => !isRead(a))) {
    const raw = titleOf(a)
    add({ chat: a.id, person: isOtherProvider(a.provider) ? OTHER + a.id : '', name: nick(raw), agentId: a.id, isHidden: !isShownName(raw) }, [a.cwd])
  }
  for (const folder of strays.folders) add({ chat: '', person: '', name: '', agentId: '', isHidden: true }, [folder])
  return { places, isUnsure }
}

// One answer laid out for reading, asked for on a click; found again here, so a hidden chat or an older answer gives nothing
export function readAnswer({ person, id }): { status: "ready" | "gone", at: number, isCut: boolean, intro: any[], sections: any[] } {
  const gone = { status: 'gone', at: 0, isCut: false, intro: [], sections: [] }
  const s = liveSessions(paseoRecords()).find(s => s.sessionId === person)
  if (!s || !isShown(s) || s.error) return gone
  const file = logOf(s), lead = file && leadOf(s, file, ''), found = lead && !lead.t.isUnreadable && findAnswer(lead)
  return found?.id === id ? { status: 'ready', at: found.at, ...layOut(found.text) } : gone
}

export const officeState = (want, agentId) => readOffice(want, false, agentId).state
// What the panel's badge shows, over every chat
export function countNeeds() {
  const { needs, answers } = readOffice('all', true).state
  const fresh = needs.filter(n => !n.isOld), others = fresh.filter(n => n.isOther).length
  return { needs: fresh.length - others, others, answers: answers.filter(a => a.agentId).map(a => ({ agentId: a.agentId, person: a.person, id: a.answer.id })) }
}

export const officeSummary = session => {
  const { state, isReading, isUnread } = readOffice(session || 'all')
  // The day of one chat holds its own answers only
  const ready = state.selected === 'all' ? state.ready : state.ready.filter(r => r.person === state.selected)
  return { text: writeSummary({ ...state, ready }, { isReading, isUnread }) }
}
