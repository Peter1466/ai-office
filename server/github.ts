// @ts-nocheck
// Asks GitHub about pull requests through gh, read-only, and says what happens next to each.
import path from 'node:path'
import { run } from './run.ts'
import { save, views } from './scan.ts'
import { isMergedByOthers } from './settings.ts'
import { mask } from './text.ts'

const GH_AT_ONCE = 3
let asking = 0
const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
function checksOf(all = []) {
  // A cancelled run was usually replaced by a newer one, so on its own it says nothing
  const rollup = all.filter(c => c.conclusion !== 'CANCELLED')
  if (rollup.some(c => FAILED.has(c.conclusion || c.state))) return 'fail'
  if (rollup.some(c => c.status ? c.status !== 'COMPLETED' : c.state === 'PENDING' || c.state === 'EXPECTED')) return 'running'
  return rollup.length ? 'pass' : 'none'
}
const BOT = /\[bot\]$|^(copilot|claude|coderabbitai|github-actions)\b/i
const nameOf = r => r?.login || r?.slug || r?.name || ''
const step = (turn, next, reviewers) => ({ turn, next, ...(reviewers?.length && { reviewers }) })
const READY = 'Ready to merge', ASK_TO_MERGE = 'Ready to merge: ask a reviewer to merge it'
// Where the person cannot merge, an approved PR waits on somebody else
const readyStep = url => isMergedByOthers(url) ? step('reviewer', ASK_TO_MERGE) : step('you', READY)
// Applied again on the way out, so an edit of the settings shows without asking GitHub again
const withMerger = pr => pr && (pr.next === READY || pr.next === ASK_TO_MERGE) ? { ...pr, ...readyStep(pr.url) } : pr

export function nextStep(pr, requested = [], commented = [], { isConflicting, blockers = [], isUnanswered } = {}) {
  if (pr.state === 'merged') return step('nobody', 'Merged')
  if (pr.state === 'closed') return step('nobody', 'Closed')
  if (pr.checks === 'fail') return step('agent', 'Fix the failing checks', requested)
  if (isConflicting) return step('agent', 'Resolve the merge conflicts', requested)
  // Asking again the people who wanted changes means the changes are in and the move is theirs
  if (pr.review === 'changes') return requested.length && !blockers.length ? step('reviewer', `Waiting on ${requested.join(', ')} to review again`, requested) : step('agent', 'Address the requested changes')
  if (pr.state === 'draft') return step('you', 'Mark it ready', requested)
  if (pr.checks === 'running') return step('ci', 'Waiting for CI', requested)
  if (pr.review === 'approved') return readyStep(pr.url)
  if (isUnanswered && !requested.length) return step('agent', 'Answer the review comments')
  const waiting = requested.length ? requested : commented
  return waiting.length ? step('reviewer', `Waiting on ${waiting.join(', ')}`, waiting) : step('you', 'Ask someone to review it')
}

// Without required reviews GitHub leaves the decision empty, so the latest review of each person decides
const decisionOf = (decision, states) => decision === 'APPROVED' ? 'approved' : decision === 'CHANGES_REQUESTED' ? 'changes'
  : decision ? 'waiting' : states.includes('CHANGES_REQUESTED') ? 'changes' : states.includes('APPROVED') ? 'approved' : 'waiting'

export function readPr(url, v) {
  const reviews = (v.latestReviews || []).map(r => ({ ...r, name: nameOf(r.author) })).filter(r => r.name && !BOT.test(r.name) && r.name !== v.author?.login)
  const pr = {
    number: v.number, title: mask(v.title), url,
    state: v.state === 'MERGED' ? 'merged' : v.state === 'CLOSED' ? 'closed' : v.isDraft ? 'draft' : 'open',
    checks: checksOf(v.statusCheckRollup || []),
    review: decisionOf(v.reviewDecision, reviews.map(r => r.state)),
  }
  const requested = (v.reviewRequests || []).map(nameOf).filter(n => n && !BOT.test(n))
  const commented = reviews.filter(r => r.state === 'COMMENTED')
  const pushed = Math.max(0, ...(v.commits || []).map(c => Date.parse(c.committedDate) || 0))
  const step = nextStep(pr, requested, commented.map(r => r.name), {
    isConflicting: v.mergeable === 'CONFLICTING',
    blockers: reviews.filter(r => r.state === 'CHANGES_REQUESTED' && !requested.includes(r.name)),
    isUnanswered: !!pushed && commented.some(r => Date.parse(r.submittedAt) > pushed),
  })
  // paths, head, isConflicting and isMergeUnknown stay on the server
  const size = { head: v.headRefOid, isConflicting: v.mergeable === 'CONFLICTING', isMergeUnknown: v.mergeable === 'UNKNOWN', additions: v.additions, deletions: v.deletions, changedFiles: v.changedFiles, paths: (v.files || []).map(f => f.path) }
  return { ...pr, ...step, ...size, updatedAt: Date.parse(v.updatedAt) || undefined, endedAt: Date.parse(v.mergedAt || v.closedAt) || undefined }
}

function gh(args, cwd, done) {
  run('gh', args, { cwd, timeout: 15000, maxBuffer: 8 * 1024 * 1024 }, (error, out) => {
    try { done(error ? null : JSON.parse(out)) } catch { done(null) }
  })
}
const FIELDS = 'number,title,state,isDraft,reviewDecision,statusCheckRollup,reviewRequests,latestReviews,author,updatedAt,mergedAt,closedAt,mergeable,commits,additions,deletions,changedFiles,files,headRefOid'
const DAY = 24 * 3600_000
// A panel asks every second and the button every ten, so this long without the panel means it is closed
const PANEL_GONE = 15_000
let watchedAt = 0
export const noteWatched = () => { watchedAt = Date.now() }
export const isWatched = () => Date.now() - watchedAt < PANEL_GONE
// A merged one is never asked about again after a day; a closed one can be reopened, so it is, now and then
export function refreshAfter(pr, isSeen) {
  if (pr?.state === 'merged' || pr?.state === 'closed') return Date.now() - (pr.endedAt || 0) < DAY ? 1800_000 : pr.state === 'merged' ? Infinity : DAY / 4
  return isSeen ? 60_000 : 300_000
}
const isUnmerged = pr => pr.state === 'open' || pr.state === 'draft'
// What the chat that opened it can be asked to fix, the same order as the next step
export const fixOf = pr => !isUnmerged(pr) ? null : pr.checks === 'fail' ? 'checks' : pr.isConflicting ? 'conflicts' : null
// GitHub is still working out whether it conflicts, so this reading cannot say a conflict is gone
export const isMergeUnsettled = pr => !!pr?.isMergeUnknown && isUnmerged(pr) && pr.checks !== 'fail'
const repoOf = pr => pr.url.split('/pull/')[0]
// The other open pull requests of one repository that change a file this one changes
export function sameFilesOf(pr, all) {
  if (!isUnmerged(pr)) return []
  const mine = new Set(pr.paths)
  return all.filter(o => o.url !== pr.url && isUnmerged(o) && repoOf(o) === repoOf(pr)).flatMap(o => {
    const shared = (o.paths || []).filter(p => mine.has(p))
    return shared.length ? [{ number: o.number, files: shared.slice(0, 3).map(p => mask(path.basename(p))), total: shared.length }] : []
  })
}
// Whether one of a closed chat still belongs on the list: while it is open, and for the rest of the day it ended
export function isCurrent(url, now) {
  const pr = views.get(url)?.pr
  return !pr || isUnmerged(pr) || pr.endedAt >= new Date(now).setHours(0, 0, 0, 0)
}
// The pull request that ends in this commit, the open one first and then the newest; only what was already read
export function findPrByHead(head) {
  const found = [...views.values()].map(v => v.pr).filter(pr => head && pr?.head === head)
  const [pr] = found.sort((a, b) => isUnmerged(b) - isUnmerged(a) || b.number - a.number || a.url.localeCompare(b.url))
  return pr ? { number: pr.number, url: pr.url, state: pr.state } : null
}
// Whether GitHub has been heard from about this one, well or badly
export const isSettled = url => !!views.get(url)?.pr || !!views.get(url)?.isSettled
// gh failed or is missing and nothing was ever read, which is not the same as there being nothing
export const isUnreadable = url => !!views.get(url)?.isFailed
function viewPr(url, done) {
  try { gh(['pr', 'view', url, '--json', FIELDS], undefined, v => { try { done(v && readPr(url, v)) } catch { done(null) } }) } catch { done(null) }
}
// A known conflict stands until GitHub says otherwise
function keepPr(view, pr) {
  view.isStale = !pr
  if (!pr) return
  if (isMergeUnsettled(pr) && view.pr?.isConflicting) return
  view.readAt = Date.now()
  if (JSON.stringify(pr) !== JSON.stringify(view.pr)) { view.pr = pr; save() }
}
// Asks GitHub now about one already listed, for a click; nothing when it could not be read
export const rereadPr = url => new Promise(resolve => viewPr(url, pr => { keepPr(views.get(url), pr); resolve(pr) }))
// Answers from the last reading, and asks GitHub again in the background when that is old; a failure keeps what was known
export function prState(url) {
  if (!views.has(url)) views.set(url, { pr: null, askedAt: 0, isBusy: false })
  const view = views.get(url)
  if (!view.isBusy && asking < GH_AT_ONCE && Date.now() - view.askedAt > refreshAfter(view.pr, isWatched())) {
    view.isBusy = true; view.askedAt = Date.now(); asking++
    viewPr(url, pr => { view.isBusy = false; view.isSettled = true; view.isFailed = !pr && !view.pr; asking--; keepPr(view, pr) })
  }
  return view.pr && { ...withMerger(view.pr), readAt: view.readAt || 0, isStale: !!view.isStale }
}
