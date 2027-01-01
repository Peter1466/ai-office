// @ts-nocheck
// What a transcript shows about the work: the files it changed, and whether a check ran after the last edit.
import fs from 'node:fs'
import { EXTENSION, SOURCE, checkOf, hasFailure, ranNothing, readWrites } from './describe.ts'
import { HOME, REVIEWS, TEMP, basename, dirname, isAbsolute, join, relative, resolve, tidy } from './paths.ts'
import { settings } from './settings.ts'
import { mask, resultText } from './text.ts'

const FILES_SHOWN = 30
const CHECKS_KEPT = 200
// An agent's own state and scratch files are not the project's
const PRIVATE_FOLDERS = /\/(\.git|\.omc)\/|\/claude-\d+\/|\/\.claude\/(projects|jobs)\//
const isPrivate = file => PRIVATE_FOLDERS.test(file) || file.startsWith(tidy(REVIEWS) + '/')
const DOCS = /\.(md|mdx|markdown|txt|rst|adoc)$|(^|\/)(LICENSE|CHANGELOG|NOTICE|README)$/i
const BUILD_TEXT = /(^|\/)(CMakeLists|(requirements|constraints)[\w.-]*)\.txt$|(^|\/)requirements\/[^/]+\.txt$/i
const TEMPORARY = /^(\/private)?\/(tmp|var\/folders|dev)(\/|$)|\$\{?\w*(TMP|TEMP|SCRATCH)/i
const SCRATCH = /^(\/private)?\/(tmp|var\/folders)(\/|$)/
const isTemporary = file => TEMPORARY.test(file) || file.startsWith(TEMP + '/')
const isDoc = file => DOCS.test(file) && !BUILD_TEXT.test(file)

const roots = new Map()
// The repository a folder belongs to, or nothing
function findRoot(dir) {
  if (!roots.has(dir)) roots.set(dir, fs.existsSync(join(dir, '.git')) ? dir : dirname(dir) === dir || dirname(dir) === '.' ? '' : findRoot(dirname(dir)))
  return roots.get(dir)
}
// A check speaks for an edit made in the same repository, or under the folder it ran in
function isCovering(folder, edit) {
  if (folder === undefined) return true
  if (!folder) return false
  return edit.root ? findRoot(folder) === edit.root : edit.file.startsWith(folder + '/')
}

export function takeEdit(tally, edited, at, via) {
  const file = tidy(edited)
  if (typeof file !== 'string' || !file || isPrivate(file)) return
  // Re-adding keeps the map in order of the last change
  tally.files.delete(file)
  tally.files.set(file, { at, via })
  if (!isDoc(file)) tally.edit = { at, file, root: findRoot(dirname(file)) }
}
const expandHome = file => tidy(file).replace(/^~(?=\/|$)/, HOME)
// Remembers a write nothing names for sure, so an older answer is not shown as still true
function markUnseen(tally, file, at, isAny = false) {
  const root = isAny ? '' : findRoot(dirname(file))
  tally.blind.set(isAny ? '*' : root || file, { at, file, root, isAny })
}
function takeWrite(tally, { folder, file }, cwd, at) {
  if (TEMPORARY.test(file) || isPrivate(file)) return
  const from = folder === null ? cwd : folder && resolve(cwd || '/', expandHome(folder))
  const isSpelled = file && !file.includes('$')
  if (!from && !(isSpelled && isAbsolute(expandHome(file)))) return markUnseen(tally, '', at, true)
  // A trailing separator stands for some file in that folder
  const to = isSpelled ? resolve(from || '/', expandHome(file)) : from + '/'
  if (!isTemporary(to) && !isPrivate(to) && !isDoc(to)) markUnseen(tally, isSpelled ? to : join(to, '*'), at)
}

// Whether the command names this file, or rewrites code it does not name in the folder that holds it
function isOwnWrite(script, file) {
  return !!script?.targets.some(({ folder, file: spelled }) => {
    const from = folder === null ? script.cwd : folder && resolve(script.cwd || '/', expandHome(folder)), to = expandHome(spelled)
    if (to.includes('$') || (!from && !isAbsolute(to))) return false
    const target = resolve(from || '/', to.replace(/\.\.\.$/, '')), glob = target.search(/[*?{[]/)
    if (file === target) return true
    const within = glob >= 0 ? dirname(target.slice(0, glob) + '_') : !to || to.endsWith('...') || to.endsWith('/') ? target : ''
    return !!within && SOURCE.test(file) && file.startsWith(within + '/')
  })
}

// A shell result lists what changed while it ran; "shared" says others were at work too, so it is nobody's
export function takeShellEdits(tally, block, outcome, at) {
  const id = block.tool_use_id, script = tally.scripts.get(id), diff = outcome?.bashEditDiff
  tally.scripts.delete(id)
  // A call that was refused never ran, so it wrote nothing
  if (block.is_error && !outcome?.interrupted && !/^Exit code \d/.test(resultText(block.content))) return
  if (script?.isCiLook) tally.ciAt = script.startedAt
  const files = Array.isArray(diff?.files) ? diff.files.map(f => f?.filePath).filter(f => typeof f === 'string').map(tidy) : []
  // Strictly later than the script's own check, even when both rows share a millisecond
  const ended = Math.max(at, (script?.startedAt ?? 0) + 1)
  // A script that edits and then checks has checked its own edit, unless it could write again afterwards
  const from = script?.canWriteAfter ? ended : tally.checking.get(id)?.startedAt ?? at
  const own = diff?.shared ? [] : files.filter(f => isOwnWrite(script, f))
  own.forEach(f => takeEdit(tally, f, from, 'shell'))
  for (const f of files) if (!own.includes(f) && !isPrivate(f) && !isDoc(f) && !isTemporary(f)) markUnseen(tally, f, from)
  if (!diff?.shared && files.length) return
  for (const write of script?.writes || []) takeWrite(tally, write, script.cwd, write.isAfter || !script.hasCheck ? ended : script.startedAt)
}

export function startScript(tally, id, command, at, folderOfRow) {
  if (!id || typeof command !== 'string') return
  const cwd = tidy(folderOfRow)
  const extra = settings().checks, wrote = readWrites(command, extra), check = checkOf(command, extra)
  tally.scripts.set(id, { ...wrote, targets: readWrites(command, extra, EXTENSION).writes, startedAt: at, cwd })
  if (!check) return
  const { folder, ...kept } = check, to = folder && expandHome(folder)
  // Rows without a folder of their own leave it unknown, which covers everything
  tally.checking.set(id, { ...kept, startedAt: at, folder: folder === null ? cwd : to && resolve(cwd || '/', to) })
}

// The latest answer per folder and command; an unreadable one is remembered apart, so it is not mistaken for no check at all
function record(tally, check, result, at, reason = '') {
  const { command, what, id, startedAt, folder } = check, key = `${folder}\n${id}`
  // A folder the script does not spell out could be any repository
  const map = result && folder !== '' ? tally.checks : tally.unsure
  map.delete(key)
  map.set(key, map === tally.checks ? { command, what, id, startedAt, folder, at, result } : { command, what, startedAt, folder, id, reason: result ? 'folder' : reason })
  if (map.size > CHECKS_KEPT) map.delete(map.keys().next().value)
}
const IN_BACKGROUND = /^Command (running in |was [\w ]{0,40})background\b/
// "timeout" ended it, which is no answer
const isTimeout = output => /^Exit code 124\b/.test(output)
// A result the log does not show for sure is left out, so it can never read as passed
function judge(check, isError, output, outcome) {
  if (outcome?.interrupted || (isError && !/^Exit code \d/.test(output))) return undefined
  // A visible exit status of zero is the answer, whatever words the output holds
  if (!isError && check.isPassShown) return ranNothing(output) ? null : 'passed'
  if (hasFailure(output) || (isError && check.isFailShown && !isTimeout(output))) return check.isTried ? null : 'failed'
  return null
}
// Why the result of a check can't be told
function explain(check, isError, output) {
  if (check.isTried && (hasFailure(output) || (isError && check.isFailShown))) return 'tried'
  return check.hiddenBy || (isTimeout(output) ? 'stopped' : isError ? 'mixed' : 'empty')
}
// Takes a tool result, or the text of a background task's notification
export function settle(tally, block, at, outcome) {
  if (typeof block === 'string') {
    const id = /<tool-use-id>([\w-]+)<\/tool-use-id>/.exec(block)?.[1], check = tally.checking.get(id)
    if (!check) return
    const isStopped = /\bexit code 124\b/.test(block), status = isStopped ? 'stopped' : /<status>(\w+)<\/status>/.exec(block)?.[1]
    record(tally, check, status === 'completed' && check.isPassShown ? 'passed' : status === 'failed' && check.isFailShown ? 'failed' : null, at, check.hiddenBy || (status === 'failed' ? 'mixed' : 'stopped'))
    tally.checking.delete(id)
    return
  }
  const id = block.tool_use_id, check = tally.checking.get(id)
  if (!check) return
  const output = resultText(block.content)
  // Sent to the background: the answer comes later. Some rows say so only in words
  if (outcome?.backgroundTaskId || IN_BACKGROUND.test(output)) return record(tally, check, null, at, 'background')
  // A call that was refused or stopped checked nothing, not even unreadably
  const result = judge(check, block.is_error, output, outcome)
  if (result !== undefined) record(tally, check, result, at, explain(check, block.is_error, output))
  tally.checking.delete(id)
}

// Scratch copies are not work to show, unless the chat itself runs in that folder
function isScratch(file, folder) {
  if (!SCRATCH.test(file) && !file.startsWith(TEMP + '/')) return false
  return !(folder && !/^(\/private)?\/(tmp|var\/folders)\/?$/.test(folder) && file.startsWith(folder + '/'))
}
// A path inside its repository, led by the repository's name when it is not the chat's own
function showPath(file, folder) {
  const root = findRoot(dirname(file))
  if (root) return join(root === (findRoot(folder) || folder) ? '' : basename(root), relative(root, file))
  if (folder && file.startsWith(folder + '/')) return relative(folder, file)
  return file.startsWith(HOME + '/') ? '~' + file.slice(HOME.length) : file
}
export function filesOf(tally, cwd = '', most = FILES_SHOWN) {
  const folder = tidy(cwd)
  const newest = [...tally.files].reverse().filter(([file]) => !isScratch(file, folder))
  return {
    fileCount: newest.length,
    files: newest.slice(0, most).map(([file, { at, via }]) => ({ path: mask(showPath(file, folder)), at, via })),
  }
}

// The last change of any kind, documents and writes it could not confirm included
export function lastChangeOf(tally, cwd = '') {
  const folder = tidy(cwd), seen = [...tally.files].filter(([file]) => !isScratch(file, folder)).map(([, edit]) => edit.at)
  return Math.max(0, ...seen, ...[...tally.blind.values()].map(b => b.at))
}

// The newest answer of each command in each folder
function listLatest(checks) {
  const latest = new Map()
  for (const c of checks.sort((a, b) => a.startedAt - b.startedAt)) latest.set(`${c.folder}\n${c.id}`, c)
  return [...latest.values()].reverse()
}
function hasUnseenWrite(tally, check) {
  return [...tally.blind.values()].some(b => b.at > check.startedAt && (b.isAny || isCovering(check.folder, b) || (!b.root && check.folder?.startsWith(dirname(b.file) + '/'))))
}

// "team" holds the session's teammates: a check of theirs that passed after the edit proves it too
export function proofOf(tally, team = []) {
  const { edit } = tally
  if (!edit) return null
  const covering = map => [...map.values()].filter(c => isCovering(c.folder, edit))
  const all = listLatest([...covering(tally.checks), ...team.flatMap(t => covering(t.checks).filter(c => c.result === 'passed'))])
  const listUnsure = t => [...t.unsure.values()].filter(c => c.startedAt >= edit.at && (c.folder === '' || isCovering(c.folder, edit)))
  const unsure = listUnsure(tally)
  const isRunAgain = c => unsure.some(u => u.id === c.id && u.folder === c.folder && u.startedAt > c.startedAt)
  const since = all.filter(c => c.startedAt >= edit.at), failures = since.filter(c => c.result === 'failed')
  // One check that failed is not undone by another, or a narrower one, that passed
  const failed = failures.find(c => !isRunAgain(c))
  // Something checked since the edit but its end cannot be read: say nothing rather than guess
  const sayUnknown = ({ command, what }, reason) => ({ state: 'unknown', command, what, reason, checkedAt: 0, editedAt: edit.at })
  const newest = list => list.reduce((a, b) => (b.startedAt > a.startedAt ? b : a))
  if (!failed && (failures.length || (!since.length && unsure.length))) return sayUnknown(newest(unsure), newest(unsure).reason)
  const check = failed || since[0] || all[0]
  const theirs = check ? [] : team.flatMap(listUnsure)
  if (theirs.length) return sayUnknown(newest(theirs), newest(theirs).reason)
  if (!check) return { state: 'none', command: '', what: '', reason: tally.ciAt >= edit.at ? 'ci' : '', checkedAt: 0, editedAt: edit.at }
  const state = check.startedAt < edit.at ? 'stale' : check.result
  if (state !== 'stale' && hasUnseenWrite(tally, since[0])) return sayUnknown(since[0], 'write')
  return { state, command: check.command, what: check.what, reason: '', checkedAt: check.at, editedAt: edit.at }
}
