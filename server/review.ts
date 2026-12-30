// @ts-nocheck
// Codex's last review of a chat, from the folder the chat writes: only fixed words, numbers and times are passed on.
import fs from 'node:fs'
import path from 'node:path'
import { REVIEWS } from './paths.ts'

const REASONS = new Set(['off', 'no-git', 'not-installed', 'not-signed-in', 'no-tokens', 'model-refused', 'too-long', 'failed'])
const LARGEST = 1024 * 1024
const HEAD = 64

// A link or pipe could lead anywhere or never end, so only a plain file of a sane size counts
function statPlain(file) {
  try { const stat = fs.lstatSync(file); return stat.isFile() && stat.size <= LARGEST ? stat : null } catch { return null }
}
function readHead(file) {
  let handle
  try {
    handle = fs.openSync(file, 'r')
    const bytes = Buffer.alloc(HEAD)
    return bytes.toString('utf8', 0, fs.readSync(handle, bytes, 0, HEAD, 0)).split('\n')[0].trim()
  } catch { return '' } finally { if (handle !== undefined) fs.closeSync(handle) }
}

function readTask(dir) {
  const skip = statPlain(path.join(dir, 'skipped.txt'))
  const round = [2, 1].find(n => statPlain(path.join(dir, `${n}.brief.md`))) || 0
  const brief = round ? statPlain(path.join(dir, `${round}.brief.md`)) : null
  const answerFile = path.join(dir, `${round}.answer.md`), found = round ? statPlain(answerFile) : null
  // An answer older than its brief belongs to an earlier one
  const answer = found && found.size && found.mtimeMs >= brief.mtimeMs ? found : null
  const touched = Math.max(brief?.mtimeMs || 0, answer?.mtimeMs || 0, skip?.mtimeMs || 0)
  if (!touched) return null
  const shown = { round: round || 1, count: 0, reason: '', touched, briefAt: brief?.mtimeMs ?? skip.mtimeMs }
  // Each round gets one try, so an answer that comes after giving up does not count
  if (skip && skip.mtimeMs >= (brief?.mtimeMs || 0)) {
    const word = readHead(path.join(dir, 'skipped.txt'))
    return { ...shown, state: 'skipped', reason: REASONS.has(word) ? word : 'failed', at: skip.mtimeMs }
  }
  if (!answer) return { ...shown, state: 'asked', at: brief.mtimeMs }
  const line = readHead(answerFile), count = /^CHANGES (\d{1,4})$/.exec(line)?.[1]
  return { ...shown, state: line === 'APPROVED' ? 'approved' : count ? 'changes' : 'unclear', count: Number(count || 0), at: answer.mtimeMs }
}

// The newest task of this chat; "editedAt" is the last change known of the lead and the team, endless when it can't be known
export function readReview(sessionId, editedAt) {
  if (!/^[\w-]+$/.test(sessionId)) return null
  const dir = path.join(REVIEWS, sessionId)
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return null }
  const newest = entries.filter(e => e.isDirectory()).map(e => readTask(path.join(dir, e.name))).filter(Boolean).sort((a, b) => b.touched - a.touched)[0]
  if (!newest) return null
  const { touched, briefAt, ...review } = newest
  return { ...review, isEdited: editedAt > briefAt }
}
