// @ts-nocheck
// What happened in the last minutes and where everybody is now, from the office's own reading.
import { hasBusyMate, stopOf } from './attention.ts'
import { jobNeedsOf, officeReading, teamTallies } from './office.ts'
import { filesOf } from './proof.ts'
import { opened, tallies } from './scan.ts'
import { base, clip, mask, plainWords, sentencesOf } from './text.ts'
import { follow } from './transcript.ts'

const MINUTES = 10
const NAMES_SHOWN = 3
const HELPERS_SHOWN = 8
const SAID_SHOWN = 4
const STEP = /^[\s*_#-]*step \d/i
const CHAT_ORDER = { you: 0, stopped: 1, working: 2, waiting: 2, finished: 3, resting: 4, unknown: 5 }
const HELPER_ORDER = { you: 0, stopped: 1, working: 2, waiting: 2, unknown: 3, finished: 4 }

const say = (text, max) => clip(mask(text), max)
const isAtWork = p => /^(working|thinking|waiting)$/.test(p.status)
// Left without its end on record, and with a log that stops in the middle, it was cut off
const isFinished = p => !stopOf(p) && !p.t.wasInterrupted && (p.status === 'done' && !p.isCutOff || p.t.isEnded || p.t.isDone)
const isUnread = p => !!(p.isUnreadable || p.doubt)
const sortBy = order => (a, b) => order[a.state] - order[b.state] || b.since - a.since || a.id.localeCompare(b.id)
const listAsks = (needs, id) => needs.filter(n => n.person === id && n.kind !== 'stopped' && !n.isOld)
// An announced or listed step stays on a person after the turn; only one at work is doing it
const findDoing = (p, steps) => say(p.now?.text || steps?.text || '', 140)
const readSteps = (p, now) => p.t?.steps?.read(now, /^(idle|done)$/.test(p.status) && !p.blocker && !p.isShellRunning) || null
const describe = (p, state, doing, since, steps) => ({ id: p.id, name: p.name, task: say(p.task, 80), state, doing, since, steps })

function readHelper(p, needs, now) {
  const [need] = listAsks(needs, p.id), steps = readSteps(p, now), shown = (state, doing, since) => describe(p, state, doing, since, steps)
  if (need) return shown('you', say(need.text, 140), need.at)
  if (isUnread(p)) return shown('unknown', '', p.updatedAt || 0)
  if (isAtWork(p)) return stopOf(p) ? shown('stopped', '', p.t.stoppedAt) : shown('working', findDoing(p, steps), p.now?.at || p.startedAt || 0)
  // Its end is its last log line, never the time its file changed
  const end = stopOf(p) ? p.t.stoppedAt : p.t.rowAt
  return end >= now - MINUTES * 60_000 ? shown(isFinished(p) ? 'finished' : 'stopped', '', end) : null
}

// One who left the office is read like one who is in it; nothing older than the window is opened
function readLeft({ jsonl, meta, stat }, nameOf, since) {
  if (stat.mtimeMs < since) return null
  const one = { id: base(jsonl).slice(0, -6), name: nameOf(''), task: meta.description || 'No task description', status: 'done', isCutOff: !meta.finished, updatedAt: stat.mtimeMs }
  try {
    const t = follow(jsonl, true)
    return { ...one, name: nameOf(t.model), t, isUnreadable: t.isUnreadable }
  } catch (error) {
    console.warn(`AI Office: a teammate could not be read for the recap. ${error?.code || error?.name}`)
    return { ...one, isUnreadable: true }
  }
}

function listHelpers(room, needs, now) {
  if (!room) return []
  const here = room.people.filter(p => !p.lead), seen = new Set(here.map(p => p.t.file))
  const left = room.crew.filter(c => !seen.has(c.jsonl)).map(c => readLeft(c, room.left.get(c.jsonl), now - MINUTES * 60_000)).filter(Boolean)
  return [...here, ...left].map(p => readHelper(p, needs, now)).filter(Boolean).sort(sortBy(HELPER_ORDER))
}

function listFiles(team, cwd, since) {
  const newest = team.flatMap(tally => filesOf(tally, cwd, Infinity).files).filter(f => f.at >= since).sort((a, b) => b.at - a.at || a.path.localeCompare(b.path))
  const paths = [...new Set(newest.map(f => f.path))]
  return paths.length ? [{ kind: 'files', at: newest[0].at, names: [...new Set(paths.map(base))].slice(0, NAMES_SHOWN), total: paths.length }] : []
}

// One whose result can't be told says nothing about what got done
function listChecks(team, since) {
  const runs = team.flatMap(tally => [...tally.checks.values()]).filter(c => c.at >= since)
    .sort((a, b) => b.at - a.at || a.command.localeCompare(b.command))
  // A failure stays listed until the same command passes, whatever else passed after it
  const failed = runs.find(c => c.result === 'failed' && !runs.some(r => r.id === c.id && r.result === 'passed' && r.at > c.at))
  return [failed, runs.find(c => c.result === 'passed')].filter(Boolean).map(c => ({ kind: 'check', at: c.at, command: say(c.command, 140), result: c.result }))
}

function listPulls(session, prs, since) {
  const urls = opened.get(session)?.urls
  return prs.filter(pr => urls?.has(pr.url)).flatMap(pr => {
    const at = pr.state === 'merged' && pr.endedAt >= since ? pr.endedAt : urls.get(pr.url)
    return at >= since ? [{ kind: 'pr', at, number: pr.number, title: say(pr.title, 140), url: pr.url, state: pr.state }] : []
  })
}

// Its messages in its own words; an announced step is already shown as one, and a question as what it asks
function listSaid(lead, doing, since) {
  if (lead.isUnreadable) return []
  return (lead.t?.spoken || []).filter(m => m.at >= since && !STEP.test(m.text)).flatMap(({ text, at }) => {
    const [first] = sentencesOf(plainWords(text).trim()), words = first && say(first.text.replace(/^([-*•]|\d+[.)])\s+/, ''), 200)
    return words && !(doing && words.includes(doing)) ? [{ text: words, at }] : []
  }).slice(-SAID_SHOWN).reverse()
}

function listDid(lead, room, prs, since) {
  if (!room) return []
  const team = [tallies.get(room.file), ...teamTallies(room.s, room.file)].filter(t => t?.isRead)
  return [...listFiles(team, room.s.cwd, since), ...listChecks(team, since), ...listPulls(lead.id, prs, since)]
    .sort((a, b) => b.at - a.at)
}

function readState(lead, { room, needs, now }) {
  const since = now - MINUTES * 60_000, team = room?.people || [lead], jobs = jobNeedsOf(lead.id)
  const need = [...team.flatMap(p => listAsks(needs, p.id)), ...needs.filter(n => jobs.includes(n.id))][0]
  const steps = readSteps(lead, now), asked = lead.recall?.asked.at(-1), last = lead.t?.rowAt || lead.updatedAt || 0
  if (need) return ['you', say(need.text, 140), need.at]
  if (isUnread(lead)) return ['unknown', '', lead.updatedAt || 0]
  const isBusyTeam = hasBusyMate(lead.session, team)
  if ((lead.stopped && !isBusyTeam) || lead.lastAction?.kind === 'error') return ['stopped', '', lead.t?.stoppedAt || lead.lastAction?.at || last]
  if (lead.blocker?.kind === 'agent') return ['waiting', findDoing(lead, steps), lead.blocker.since]
  if (isAtWork(lead) || lead.isShellRunning) return ['working', findDoing(lead, steps), asked?.at || lead.now?.at || lead.startedAt || 0]
  if (team.some(p => !p.lead && isAtWork(p) && !stopOf(p))) return ['waiting', '', last]
  const final = lead.t?.final
  return final?.text && final.at >= since ? ['finished', '', final.at] : ['resting', '', last]
}

export function readRecap(session): any {
  const { state, people, rooms } = officeReading(session || 'all')
  const { now, needs, prs } = state, since = now - MINUTES * 60_000
  let quiet = 0
  const chats = people.filter(p => p.lead).flatMap(lead => {
    const room = rooms.find(r => r.lead.id === lead.id), helpers = listHelpers(room, needs, now)
    const did = listDid(lead, room, prs, since)
    const [status, doing, at] = readState(lead, { room, needs, now }), said = listSaid(lead, doing, since)
    // A chat that worked in these minutes is shown, even with nothing to list
    const isQuiet = !((lead.t ? lead.t.lastAt : lead.updatedAt) >= since)
    if (status === 'resting' && !did.length && !said.length && !helpers.length && isQuiet) { quiet++; return [] }
    const asked = lead.recall?.asked.at(-1)
    return [{
      ...describe(lead, status, doing, at, readSteps(lead, now)), tool: lead.tool || 'claude', provider: lead.provider || '', agentId: lead.agentId || '',
      asked: asked ? { text: say(asked.text, 160), at: asked.at } : null, said, did,
      helpers: helpers.slice(0, HELPERS_SHOWN), moreHelpers: Math.max(0, helpers.length - HELPERS_SHOWN),
    }]
  })
  return { now, minutes: MINUTES, quiet, chats: chats.sort(sortBy(CHAT_ORDER)) }
}
