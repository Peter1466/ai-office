// @ts-nocheck
// Read-only view of live Claude Code sessions, built from ~/.claude session files.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { hasAskedCheck, isDismissed } from './answer.ts'
import { blockerOf, isHeld, needsOf, warningsOf, OLD_AFTER } from './attention.ts'
import { isSettled, isUnreadable, prState, sameFilesOf } from './github.ts'
import { filesOf, proofOf } from './proof.ts'
import { placeOf } from './place.ts'
import { isAwaiting, openedBy, tallies } from './scan.ts'
import { isShownName, isStandingTeam, nicknameOf } from './settings.ts'
import { writeSummary } from './summary.ts'
import { newVersion } from './update.ts'
import { follow } from './transcript.ts'
import { base, clip, mask } from './text.ts'

export { describeTool } from './describe.ts'
export { readPr } from './github.ts'
export { isPrCreate } from './scan.ts'

const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
const PASEO = process.env.PASEO_HOME || path.join(os.homedir(), '.paseo')
const STAYS_AFTER_DONE = 3 * 60_000
const QUIET_MEANS_GONE = 15 * 60_000
// A call nobody answered for this long was lost with its agent, unless the session is waiting on the person
const CALL_IS_LOST = 3 * 60 * 60_000
// The roles this repo ships in .claude/agents
const TEAM_ROLES = new Set(['architect', 'executor', 'designer', 'test-engineer', 'code-reviewer', 'security-reviewer'])
const LOG_SIZE = 40
// A background command left running this long no longer keeps its lead at a desk
const SHELL_HOLDS = 24 * 60 * 60_000
// Questions that hold a chat come first, then replies, then offers, then the old ones
const rankOf = n => n.isOld ? 3 : !n.canDismiss ? 0 : n.isOffer ? 2 : 1
// A standing team keeps the desks of its oh-my-claudecode and shipped roles between tasks
const isStandingMember = (session, meta) => isStandingTeam(session) && (/^oh-my-claudecode:/.test(meta.agentType || '') || TEAM_ROLES.has(meta.agentType))

// People are named after their job and model: "Lead · Opus 5.6", "Sonnet Builder", "Sonnet QA 2".
const JOBS = {
  executor: 'Builder', 'test-engineer': 'QA', 'qa-tester': 'QA', verifier: 'Verifier', 'code-reviewer': 'Code Reviewer',
  'security-reviewer': 'Security', critic: 'Critic', architect: 'Architect', planner: 'Planner', Plan: 'Planner', analyst: 'Analyst',
  explore: 'Researcher', Explore: 'Researcher', 'document-specialist': 'Researcher', 'web-fetch': 'Web Reader', debugger: 'Debugger',
  tracer: 'Investigator', scientist: 'Data Scientist', designer: 'Designer', writer: 'Writer', 'git-master': 'Git Expert',
  'code-simplifier': 'Simplifier', fork: 'Lead Copy', 'general-purpose': 'Helper', claude: 'Helper', agent: 'Helper',
}
const jobOf = type => JOBS[type] || type.split(/[-_]/).map(w => w && w[0].toUpperCase() + w.slice(1)).join(' ')
// "claude-opus-5-6" reads "Opus 5.6"; the family alone reads "Opus".
function modelName(id = '', isShort = false) {
  const [family = '', ...rest] = id.replace(/^claude-/, '').replace(/\[.*$/, '').split('-')
  const version = rest.filter(n => /^\d{1,2}$/.test(n)).join('.')
  return family && [family[0].toUpperCase() + family.slice(1), !isShort && version].filter(Boolean).join(' ')
}

const isShown = s => isShownName(s.name)
const nick = name => { const n = String(name ?? '').trim(); return mask(nicknameOf(n) || n) || 'Untitled session' }

// Registry and teammate records are asked for every second and seldom change, so they are parsed only when they do
const records = new Map()
function readJson(file) {
  const { mtimeMs, size } = fs.statSync(file), known = records.get(file)
  if (known?.mtimeMs === mtimeMs && known.size === size) return known.data
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  records.set(file, { mtimeMs, size, data })
  return data
}

const isAlive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

function liveSessions() {
  const dir = path.join(CLAUDE, 'sessions'), out = []
  let files = []
  try { files = fs.readdirSync(dir) } catch { /* no registry yet */ }
  for (const f of files) {
    if (!f.endsWith('.json')) continue
    try {
      const s = readJson(path.join(dir, f))
      if (s.sessionId && isAlive(s.pid)) out.push(s)
    } catch { /* being rewritten */ }
  }
  return out.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))
}

const sessionFiles = new Map()
function sessionFile(id) {
  if (sessionFiles.has(id)) return sessionFiles.get(id)
  const root = path.join(CLAUDE, 'projects')
  for (const p of fs.readdirSync(root)) {
    const f = path.join(root, p, id + '.jsonl')
    if (fs.existsSync(f)) { sessionFiles.set(id, f); return f }
  }
}

const bare = doing => { if (!doing) return null; const { name, input, limit, ...shown } = doing; return shown }
const person = (t, extra) => ({
  now: bare(t.current()), lastAction: bare(t.last), log: t.log.slice(-LOG_SIZE).map(e => { const { peek, name, input, limit, ...shown } = e; return shown }), model: t.model, tools: t.tools,
  startedAt: t.born, updatedAt: t.mtime, t, ...extra,
})

// A lead with nothing running and nothing to show goes home, like anybody else
function isResting(p, { want, people, flagged, tally, now }) {
  if (!p.lead || p.session === want || p.status !== 'idle' || p.isShellRunning || p.t.current()) return false
  // Until its log is read, whether its last check failed is not known
  // A failed check, like a production write, is a warning and so is flagged
  if (!tally?.isRead || p.blocker || flagged.has(p.id)) return false
  return now - p.t.mtime > STAYS_AFTER_DONE && !people.some(m => !m.lead && m.session === p.session && /^(working|thinking|waiting)$/.test(m.status))
}

function leadOf(s, file, number) {
  const t = follow(file, false), now = t.current()
  // "shell": the turn is over, but a command it started in the background still runs
  const isShell = s.status === 'shell', isShellOver = isShell && Date.now() - (s.statusUpdatedAt || t.mtime) > SHELL_HOLDS
  const status = now?.asks || /wait|input|permission/i.test(s.status || '') ? 'waiting'
    : s.status === 'busy' ? (now ? 'working' : 'thinking') : 'idle'
  return person(t, {
    id: s.sessionId, session: s.sessionId, lead: true, name: ['Lead' + number, modelName(t.model)].filter(Boolean).join(' · '), role: 'Team lead',
    task: nick(s.name), status, startedAt: s.startedAt || t.born || 0, project: s.cwd ? base(s.cwd) : '',
    isShellRunning: isShell && !isShellOver, isShellOver,
  })
}

function teamOf(s, file, isWaiting) {
  const dir = path.join(file.slice(0, -6), 'subagents'), here = []
  let metas = []
  try { metas = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.meta.json')) } catch { return { here } }
  const crew = metas.map(f => {
    const full = path.join(dir, f), jsonl = full.replace(/\.meta\.json$/, '.jsonl')
    try { return { jsonl, meta: readJson(full), stat: fs.statSync(jsonl) } } catch { return null }
  }).filter(Boolean).sort((a, b) => a.stat.birthtimeMs - b.stat.birthtimeMs)
  const now = Date.now(), typeOf = meta => (meta.agentType || 'agent').split(':').at(-1), hired = new Map(), desks = new Map()
  // A call still pending means the step is running or held, so it outlasts a quiet log
  const isQuietTooLong = (quiet, isPending) => quiet > (!isPending ? QUIET_MEANS_GONE : isWaiting ? Infinity : CALL_IS_LOST)
  const isOver = ({ meta, stat, jsonl }) => meta.finished || stat.mtimeMs < s.startedAt
    || (now - stat.mtimeMs > QUIET_MEANS_GONE && isQuietTooLong(now - stat.mtimeMs, !!follow(jsonl, true).current()))
  // A standing job is held by whoever is on it now, or else by the last one who was
  for (const c of crew) if (isStandingMember(s.sessionId, c.meta)) { const job = jobOf(typeOf(c.meta)); desks.set(job, [...(desks.get(job) || []), c]) }
  for (const [job, all] of desks) {
    const busy = all.filter(c => !isOver(c)), holders = busy.length ? busy : all.slice(-1); hired.set(job, holders.length)
    holders.forEach(({ jsonl, meta, stat }, i) => {
      const t = follow(jsonl, true), doing = t.current(), isResting = isOver({ meta, stat, jsonl })
      // A teammate left idle goes home, and walks back in under the same id when the job has work
      if (isResting && !doing && now - stat.mtimeMs > STAYS_AFTER_DONE) return
      here.push(person(t, {
        id: `${s.sessionId}:${job}:${i}`, session: s.sessionId, lead: false, name: [modelName(t.model || meta.model, true), job, i > 0 && i + 1].filter(Boolean).join(' '), role: mask(typeOf(meta)),
        task: mask(isResting ? `Last job: ${meta.description || 'none'}` : meta.description || 'No task description'),
        status: isResting ? 'idle' : doing?.asks ? 'waiting' : doing ? 'working' : 'thinking', ...(isResting && { now: null }),
      }))
    })
  }
  crew.filter(c => !isStandingMember(s.sessionId, c.meta)).forEach(({ jsonl, meta, stat }) => {
    const type = typeOf(meta), job = jobOf(type), nth = (hired.get(job) || 0) + 1
    hired.set(job, nth)
    const quiet = Date.now() - stat.mtimeMs
    const isFromEarlierRun = stat.mtimeMs < s.startedAt
    if (isFromEarlierRun || (meta.finished && quiet > STAYS_AFTER_DONE)) return
    const t = follow(jsonl, true), now = t.current()
    if (!meta.finished && isQuietTooLong(quiet, !!now)) return
    here.push(person(t, {
      id: base(jsonl).slice(0, -6), session: s.sessionId, lead: false,
      name: [modelName(t.model || meta.model, true), job, nth > 1 && nth].filter(Boolean).join(' '),
      role: mask(meta.name && meta.name !== type ? `${type} · ${meta.name}` : type), task: mask(meta.description || 'No task description'),
      status: meta.finished ? 'done' : now?.asks ? 'waiting' : now ? 'working' : 'thinking',
    }))
  })
  return { here }
}

// Paseo keeps one record per agent; the newest one that resumed a session speaks for it
function paseoRecords() {
  const root = path.join(PASEO, 'agents'), bySession = new Map()
  let folders = []
  try { folders = fs.readdirSync(root) } catch { return bySession }
  for (const folder of folders) {
    let files = []
    try { files = fs.readdirSync(path.join(root, folder)) } catch { continue }
    for (const f of files) {
      if (!f.endsWith('.json')) continue
      try {
        const r = readJson(path.join(root, folder, f)), id = r.persistence?.sessionId
        if (id && !r.archivedAt && !(bySession.get(id)?.updatedAt > r.updatedAt)) bySession.set(id, r)
      } catch { /* being rewritten */ }
    }
  }
  return bySession
}

// Newest first
function pullRequests(sessions) {
  const urls = new Map()
  for (const s of sessions) {
    try { const file = sessionFile(s.sessionId); if (file) for (const [url, at] of openedBy(s.sessionId, file).urls) urls.set(url, at) } catch { /* never break the office */ }
  }
  const listed = [...urls].sort((a, b) => b[1] - a[1]).map(([url]) => url)
  const prs = listed.map(prState).filter(Boolean)
  return { prs: prs.map(({ paths, ...pr }) => ({ ...pr, sameFiles: sameFilesOf({ ...pr, paths }, prs) })), isReading: !listed.every(isSettled), isUnread: listed.some(isUnreadable) }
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
function jobNeeds(live, asking, now) {
  return blockedJobs()
    .filter(({ job }) => !live.some(s => isJobOf(job, s.sessionId) && (asking.has(s.sessionId) || !/^(idle|shell)$/.test(s.status))))
    .map(({ key, needId, attach, text, at, job }) => ({
      id: needId, person: key, agentId: '', who: 'Background job', session: nick(job.name), kind: 'background',
      text, context: attach, options: [], descriptions: [], at, answer: 'none',
      isOther: true, isOffer: false, isOld: now - at > OLD_AFTER, canDismiss: true, place: job.cwd ? { app: '', folder: mask(path.basename(job.cwd)) } : null,
    }))
}

const fileOf = p => tallies.get(p.t.file)
// Every teammate the session has had, at a desk or not
const teamTallies = file => {
  const dir = path.join(file.slice(0, -6), 'subagents') + path.sep
  return [...tallies].filter(([f, t]) => t.isRead && f.startsWith(dir)).map(([, t]) => t)
}

// The reading, and whether the first pass over the logs or GitHub is still under way
function readOffice(want) {
  const live = liveSessions(), sessions = live.filter(isShown), now = Date.now()
  const chosen = want === 'all' ? sessions : sessions.filter(s => s.sessionId === want)
  const records = paseoRecords(), people = [], needs = [], asking = new Set()
  // Remembered before the dismissed ones go, so a job does not bring a dismissed question back
  const unanswered = found => { found.forEach(n => asking.add(n.person)); return found.filter(n => !isDismissed(n)) }
  let isScanning = false
  for (const s of chosen) {
    try {
      const file = sessionFile(s.sessionId)
      if (!file) continue
      const record = records.get(s.sessionId), team = teamOf(s, file, isHeld(s, record))
      const mine = [leadOf(s, file, chosen.length > 1 ? ` ${chosen.indexOf(s) + 1}` : ''), ...team.here]
      const room = { session: s, record, name: nick(s.name), people: mine }
      const place = record ? null : placeOf(s)
      const asked = unanswered(needsOf({ ...room, now })).map(n => ({ ...n, place }))
      // An old reply raises no sign and keeps nobody at a desk
      const fresh = asked.filter(n => !n.isOld)
      for (const p of mine) {
        const tally = fileOf(p)
        p.agentId = record?.id || ''
        p.place = place
        p.blocker = blockerOf(p, room, fresh, now)
        if (tally?.isRead) {
          // Only a terminal chat says "shell"; for the others the log tells
          p.isShellRunning ||= p.lead && p.status === 'idle' && !p.isShellOver && isAwaiting(tally, Math.max(p.startedAt, now - SHELL_HOLDS))
          p.tokens = { ...tally.tokens }; p.busyMs = tally.busy
          Object.assign(p, filesOf(tally, s.cwd))
          p.proof = proofOf(tally, p.lead ? teamTallies(file) : [])
          p.context = tally.context.used || tally.context.compactions ? { ...tally.context } : null
        }
        p.canAskCheck = p.lead && !!record && s.status === 'idle' && /^(stale|none|failed|unknown)$/.test(p.proof?.state || '') && !hasAskedCheck(p)
      }
      const cost = record?.sessionMetrics?.find(m => m.label === 'Cost')?.value
      if (cost) mine[0].cost = String(cost)
      // Its files are read in the background, for the pull requests it opened
      isScanning ||= !openedBy(s.sessionId, file).isRead
      people.push(...mine); needs.push(...asked.map(n => ({ ...n, isOther: false })))
    } catch { /* one unreadable session must not empty the office */ }
  }
  // Every other live chat can still be waiting on the person: its lead only, from the tail of its log
  for (const s of live) {
    if (chosen.includes(s)) continue
    try {
      const file = sessionFile(s.sessionId)
      if (!file) continue
      const record = records.get(s.sessionId), found = unanswered(needsOf({ session: s, record, name: nick(s.name), people: [leadOf(s, file, '')], now }))
      needs.push(...found.map(n => ({ ...n, place: record ? null : placeOf(s), isOther: !isShown(s), ...(!isShown(s) && { answer: 'none' }) })))
    } catch { /* never break the office */ }
  }
  needs.push(...jobNeeds(live, asking, now).filter(n => !isDismissed(n)))
  const { prs, isReading, isUnread } = pullRequests(chosen)
  const warnings = warningsOf(people, fileOf, now)
  const flagged = new Set([...needs.filter(n => !n.isOld), ...warnings].flatMap(x => x.people || x.person))
  const gone = new Set(people.filter(p => isResting(p, { want, people, flagged, tally: fileOf(p), now })))
  const home = [...gone].map(p => ({ id: p.id, name: p.name, task: p.task, agentId: p.agentId, at: p.t.mtime, last: p.lastAction?.text || '', place: p.place }))
  const isOwn = n => n.person === want || n.person.startsWith(want + ':')
  const state = {
    now, selected: want, left: home.length, home,
    // Alive but left out by the "show" setting, which must not read as ended
    isHidden: want === 'all' ? !sessions.length && live.length > 0 : !chosen.length && live.some(s => s.sessionId === want), prs, update: newVersion(),
    // The chat being looked at comes first. Longest stuck first among those holding a chat, newest first among the rest
    needs: needs.sort((a, b) => !!a.isOther - !!b.isOther || !!a.isOld - !!b.isOld || isOwn(b) - isOwn(a) || rankOf(a) - rankOf(b) || (rankOf(a) ? b.at - a.at : a.at - b.at)), warnings: warnings.sort((a, b) => b.at - a.at),
    // Somebody waiting on the person is shown as that and nothing else, with the question as the step
    people: people.filter(p => !gone.has(p)).map(({ t, isShellOver, ...p }) => {
      const need = p.blocker?.kind === 'you' && needs.find(n => n.person === p.id)
      return need ? { ...p, status: 'waiting', now: p.now || { kind: 'ask', text: need.text, at: need.at } } : p
    }),
    sessions: sessions.map(s => ({ id: s.sessionId, name: nick(s.name), project: s.cwd ? base(s.cwd) : '', status: s.status })),
  }
  return { state, isScanning, isReading: isScanning || isReading, isUnread }
}
export const officeReading = readOffice

export const officeState = want => readOffice(want).state

export const officeSummary = session => {
  const { state, isReading, isUnread } = readOffice(session || 'all')
  return { text: writeSummary(state, { isReading, isUnread }) }
}

// Paseo stores the Claude session behind each of its agents in the agent's own record.
export function sessionOfAgent(agentId) {
  if (!/^[\w-]+$/.test(agentId)) return ''
  const root = path.join(PASEO, 'agents')
  try {
    for (const p of fs.readdirSync(root)) {
      const f = path.join(root, p, agentId + '.json')
      if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')).persistence?.sessionId || ''
    }
  } catch { /* record is being rewritten */ }
  return ''
}
