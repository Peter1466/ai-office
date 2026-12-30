// @ts-nocheck
// What deleting each worktree would lose. It only reads, and whatever could not be read makes the verdict "unknown".
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { findRepo } from './checkout.ts'
import { forgetHolders, readStrays } from './codex.ts'
import { askGit } from './git.ts'
import { findPrByHead } from './github.ts'
import { listWorkplaces, PASEO } from './office.ts'
import { listAgents, listWorkspaces } from './roster.ts'
import { isShownName } from './settings.ts'
import { base, mask } from './text.ts'

const MOST_LISTED = 100, READING_LIMIT = 8000, KEPT_FOR = 30_000, PASEO_LIMIT = 3000, CODEX_LIMIT = 1500
const HOOK_LIMIT = 4500, HOOK_GIT_LIMIT = 4000, HOOK_PASEO_LIMIT = 1500
const NO_WORK = { changed: 0, unpushed: 0, stashes: 0, env: 0, ignored: 0 }
// How many folders are looked into before others get a turn
const STEP = 500
// More than this would not fit in one command
const MOST_COMMITS = 300
const ENV_MOST_BYTES = 1024 * 1024
// Made again by the tools that made them; anything else ignored may be somebody's work
const KNOWN_FOLDERS = new Set(['node_modules', '__pycache__', '.next', '.turbo', '.pytest_cache', '.mypy_cache', '.ruff_cache'])
const KNOWN_FILE = /^\.DS_Store$|\.pyc$|\.tsbuildinfo$/
const OPERATIONS = ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'sequencer']
// Control and invisible characters, and what stands for bytes that are no text
const ODD = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\uFFFD]/u
const OID = /^[0-9a-f]{40,64}$/

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const fail = doubt => Object.assign(new Error('not read'), { doubt })
const splitNul = out => {
  if (out && !out.endsWith('\0')) throw fail('git')
  return out.split('\0').slice(0, -1)
}
async function settleWithin(limit, promise) {
  let timer
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(reject, limit, fail('slow')) })]) } finally { clearTimeout(timer) }
}

// One folder can be spelled many ways (links, letter case), so folders are told apart by what the disk calls them
function idOf(folder) {
  const stat = fs.statSync(folder, { bigint: true, throwIfNoEntry: false })
  return stat ? `${stat.dev}:${stat.ino}` : ''
}
// The folder and all above it, innermost first; one that is gone counts as its nearest parent
function listAbove(folder) {
  let at = path.resolve(folder)
  while (!fs.statSync(at, { throwIfNoEntry: false }) && path.dirname(at) !== at) at = path.dirname(at)
  const ids = []
  for (at = fs.realpathSync.native(at); ; at = path.dirname(at)) {
    ids.push(idOf(at))
    if (path.dirname(at) === at) return ids
  }
}
const isInside = (folder, disk) => !!disk && listAbove(folder).includes(disk)

function makeTree(folder, isMain) {
  const disk = idOf(folder)
  return { path: folder, id: createHash('sha256').update(folder).digest('hex').slice(0, 16), disk, above: disk ? listAbove(folder) : [], head: '', branch: '', isMain, isLocked: false }
}

function parseTrees(out) {
  const trees = []
  for (const line of splitNul(out)) {
    if (!line) continue
    const [, word, value = ''] = /^(\S+)(?: ([\s\S]*))?$/.exec(line) || [], tree = trees.at(-1)
    if (word === 'worktree' && value) trees.push(makeTree(value, !trees.length))
    else if (!tree) throw fail('git')
    else if (word === 'HEAD') tree.head = value
    else if (word === 'branch') tree.branch = value.replace(/^refs\/heads\//, '')
    else if (word === 'locked') tree.isLocked = true
    else if (!/^(detached|bare|prunable)$/.test(word)) throw fail('git')
  }
  if (!trees.length) throw fail('git')
  return trees
}
const readTrees = async ask => parseTrees(await ask(['worktree', 'list', '--porcelain', '-z']))

// How many stashes were made on each branch; one that does not say its branch could be anybody's
async function countStashes(ask) {
  const lines = (await ask(['reflog', 'show', '--no-show-signature', '--format=%gs', 'refs/stash', '--'])).split('\n').filter(Boolean), counts = new Map()
  if (!lines.length) throw fail('git')
  for (const line of lines) {
    const branch = /^(?:WIP on|On) ([^:]+): /.exec(line)?.[1]
    if (!branch) throw fail('git')
    counts.set(branch, (counts.get(branch) || 0) + 1)
  }
  return counts
}

// What all worktrees of one repository share
async function readRepo({ root, commonDir, isLinked }, until) {
  const ask = args => askGit(root, args, { until }), project = base(base(commonDir).startsWith('.') ? path.dirname(commonDir) : commonDir)
  const repo = { root, commonDir, isLinked, project, stashes: new Map(), hasRemote: false, doubts: [] }
  try { repo.trees = await readTrees(ask) } catch (error) {
    // The one folder that is known keeps its row, which says why there are no others
    return { ...repo, isUnread: true, doubts: [error.doubt || 'git'], trees: [makeTree(root, !isLinked)] }
  }
  try {
    const refs = (await ask(['for-each-ref', '--format=%(refname)', 'refs/stash', 'refs/remotes'])).split('\n')
    repo.hasRemote = refs.some(ref => ref.startsWith('refs/remotes/'))
    if (refs.includes('refs/stash')) repo.stashes = await countStashes(ask)
  } catch (error) { repo.doubts.push(error.doubt || 'git') }
  return repo
}

async function readFilters(ask) {
  const keys = splitNul(await ask(['config', '--null', '--name-only', '--get-regexp', String.raw`^(filter\..*\.(clean|smudge|process)|extensions\.partialclone|remote\..*\.promisor)$`], { isNoneFine: true }))
  const names = keys.map(key => /^filter\.([\s\S]*)\.(?:clean|smudge|process)$/.exec(key)?.[1])
  return { filters: [...new Set(names.filter(name => name !== undefined))], isPartial: names.includes(undefined) }
}

// Whether git, asked in this folder, speaks of this worktree and no other
async function readPlace(folder, commonDir, ask) {
  const lines = (await ask(['rev-parse', '--path-format=absolute', '--show-toplevel', '--absolute-git-dir', '--git-common-dir', '--is-shallow-repository'])).split('\n')
  const [top, gitDir, common, shallow, rest] = lines, disk = idOf(folder)
  if (lines.length !== 5 || rest || !disk || idOf(top) !== disk || idOf(common) !== idOf(commonDir) || !/^(true|false)$/.test(shallow)) throw fail('git')
  return { gitDir, isShallow: shallow === 'true' }
}

function parseStatus(out) {
  const status = { head: '', branch: '', changed: 0, ignored: [] }
  for (const line of splitNul(out)) {
    if (line.startsWith('# branch.oid ')) status.head = line.slice(13)
    else if (line.startsWith('# branch.head ')) status.branch = line.slice(14)
    else if (/^[1u?] /.test(line)) status.changed++
    else if (line.startsWith('! ')) status.ignored.push(line.slice(2))
    else if (!line.startsWith('# ')) throw fail('git')
  }
  if (!OID.test(status.head) || !status.branch) throw fail('git')
  return status
}
async function readStatus(folder, commonDir, ask) {
  const [{ filters, isPartial }, place] = await Promise.all([readFilters(ask), readPlace(folder, commonDir, ask)])
  const out = await ask(['status', '--porcelain=v2', '--branch', '-z', '--no-renames', '--no-ahead-behind', '--untracked-files=all', '--ignored=matching', '--ignore-submodules=all'], { filters })
  return { ...parseStatus(out), ...place, isPartial, filters }
}

const isEnvFile = file => base(file).startsWith('.env') && !file.endsWith('/')
const isKnown = file => KNOWN_FOLDERS.has(base(file)) || (!file.endsWith('/') && KNOWN_FILE.test(base(file)))
const isUnderWay = (gitDir, names) => { const found = new Set(fs.readdirSync(gitDir)); return names.some(name => found.has(name)) }

async function readFiles(ask) {
  const files = { folders: new Set(), hasHidden: false, hasSubmodule: false }
  for (const line of splitNul(await ask(['ls-files', '-v', '--stage', '-z']))) {
    const [, flag, mode, file] = /^(\S) (\d{6}) [0-9a-f]+ \d\t([\s\S]+)$/.exec(line) || []
    if (!file) throw fail('git')
    files.hasHidden ||= flag !== 'H'
    files.hasSubmodule ||= mode === '160000'
    files.folders.add(path.posix.dirname(file))
  }
  return files
}
// A filter can leave text out of the commit that the file on disk still has; Git LFS keeps all of it
async function hasFilteredFiles(filters, ask) {
  const own = filters.filter(name => name !== 'lfs')
  // Such a name can't be looked for, so it counts as used
  if (own.some(name => !/^[\w-]+$/.test(name))) return true
  const found = await Promise.all(own.map(name => ask(['ls-files', '-z', '--', `:(attr:filter=${name})`])))
  return found.some(Boolean)
}
// Packages of an ignored node_modules, where somebody may have cloned one to work on; links lead elsewhere and stay
async function listPackages(root, ignored) {
  const listFolders = async folder => (await fs.promises.readdir(path.join(root, folder), { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => path.posix.join(folder, entry.name))
  const found = (await Promise.all(ignored.filter(file => file.endsWith('/') && base(file) === 'node_modules').map(listFolders))).flat()
  return [...found, ...(await Promise.all(found.filter(folder => base(folder).startsWith('@')).map(listFolders))).flat()]
}
// git status says nothing of a repository somebody made inside a folder with tracked files
async function hasInnerRepo(root, folders, until) {
  const all = new Set()
  for (let folder of folders) for (; folder !== '.' && !all.has(folder); folder = path.posix.dirname(folder)) all.add(folder)
  let looked = 0
  for (const folder of all) {
    if (folder.includes('\uFFFD')) throw fail('git')
    if (fs.statSync(path.join(root, folder, '.git'), { throwIfNoEntry: false })) return true
    if (++looked % STEP === 0) await new Promise(setImmediate)
    if (performance.now() > until) throw fail('slow')
  }
  return false
}

// Commits made here off any branch, which only this worktree's own log or refs still name
async function hasStrayCommits(branch, ask) {
  const readLog = async (ref, format) => (await ask(['reflog', 'show', '--no-show-signature', `--format=${format}`, ref, '--'])).split('\n').filter(Boolean)
  const [here, there, own] = await Promise.all([readLog('HEAD', '%H %gs'), readLog(`refs/heads/${branch}`, '%H'), ask(['for-each-ref', '--format=%(refname)', 'refs/worktree'])])
  if (own) return true
  if (!here.length) throw fail('git')
  // The newest line is first, so a rebase ended at a step with no newer step; the steps before it are replaced by that end
  const isStep = line => /^\S+ rebase/.test(line), kept = here.filter((line, i) => !isStep(line) || (i > 0 && !isStep(here[i - 1])))
  const onBranch = new Set(there), made = [...new Set(kept.map(line => line.split(' ')[0]))].filter(oid => !onBranch.has(oid))
  if (made.length > MOST_COMMITS || !made.every(oid => OID.test(oid))) throw fail('git')
  return made.length > 0 && !!(await ask(['rev-list', '--max-count=1', ...made, '--not', '--branches', '--remotes', '--tags']))
}

const hasTreeInside = (tree, trees) => trees.some(t => t.disk !== tree.disk && t.above.includes(tree.disk))

// Ignored files are only a doubt
const hasWork = ({ changed, unpushed, stashes, env }) => changed + unpushed + stashes + env > 0

// Everything a deletion would lose, and every reason this may not be all of it
async function inspect(tree, repo, trees, until) {
  const work = { ...NO_WORK, stashes: repo.stashes.get(tree.branch) || 0 }, doubts = new Set(repo.doubts)
  const attempt = async read => { try { return await read() } catch (error) { doubts.add(error.doubt || 'git') } }
  const ask = (args, options) => askGit(tree.path, args, { until, ...options })
  if (ODD.test(tree.path)) doubts.add('path')
  if (tree.isLocked) doubts.add('locked')
  if (!tree.branch) doubts.add('detached')
  if (!tree.disk) { doubts.add('missing'); return { work, doubts, head: tree.head } }
  await attempt(() => { if (isInside(repo.commonDir, tree.disk) || hasTreeInside(tree, trees)) doubts.add('nested') })
  const [status, files] = await Promise.all([attempt(() => readStatus(tree.path, repo.commonDir, ask)), attempt(() => readFiles(ask))])
  if (files?.hasHidden) doubts.add('hidden-edits')
  if (files?.hasSubmodule) doubts.add('submodule')
  if (!status) return { work, doubts, head: tree.head }
  if (status.isShallow) doubts.add('shallow')
  if (status.isPartial) doubts.add('partial')
  if (!repo.hasRemote) doubts.add('no-remote')
  // Switched to another branch while this was read
  if (tree.branch && status.branch !== tree.branch) doubts.add('git')
  work.changed = status.changed
  work.env = status.ignored.filter(isEnvFile).length
  work.ignored = status.ignored.filter(file => !isEnvFile(file) && !isKnown(file)).length
  if (work.ignored) doubts.add('ignored')
  await attempt(async () => { if (await hasFilteredFiles(status.filters, ask)) doubts.add('hidden-edits') })
  await attempt(async () => {
    if (isUnderWay(status.gitDir, [...OPERATIONS, 'index.lock'])) doubts.add('operation')
    if (files && await hasInnerRepo(tree.path, [...files.folders, ...status.ignored.map(file => path.posix.dirname(file)), ...await listPackages(tree.path, status.ignored)], until)) doubts.add('nested')
    // A pull request that ends in this commit has all of them, also after a squash
    if (!repo.hasRemote || status.isShallow || findPrByHead(status.head)) return
    const count = await ask(['rev-list', '--count', status.head, '--not', '--remotes'])
    if (!/^\d+\n$/.test(count)) throw fail('git')
    work.unpushed = Number(count)
  })
  // Asked last, of the few that would otherwise be called safe
  if (!hasWork(work) && !doubts.size) await attempt(async () => { if (await hasStrayCommits(tree.branch, ask)) doubts.add('detached') })
  return { work, doubts, head: status.head }
}

// Quoted for a shell, or nothing when that can't be done safely
export function quotePath(file, platform = process.platform) {
  if (ODD.test(file)) return ''
  if (platform === 'win32') return /^[\p{L}\p{N} _.()+@~\-/\\:]+$/u.test(file) && !file.endsWith('\\') ? `"${file}"` : ''
  return file.includes('\\') ? '' : `'${file.replaceAll("'", String.raw`'\''`)}'`
}
function makeCommand(main, tree) {
  const [from, to] = [main, tree].map(file => quotePath(file)), command = from && to && `git -C ${from} worktree remove ${to}`
  // A path that reads like a secret is not sent to the page
  return command && mask(command) === command ? command : ''
}

// Whether Paseo made this worktree and archives it itself; undefined when that can't be told
function isPaseoOwned(tree, workspaces) {
  if (!workspaces) return undefined
  const mine = workspaces.filter(w => w.workspaceDirectory && isInside(w.workspaceDirectory, tree.disk)).map(w => w.gitRuntime?.isPaseoOwnedWorktree)
  if (mine.includes(true)) return true
  // One of Paseo's own folders that no workspace speaks for
  return mine.includes(undefined) || (!mine.length && isInside(tree.path, idOf(path.join(PASEO, 'worktrees')))) ? undefined : false
}
function offerRemoval(tree, repo, { workspaces }) {
  const isOwned = isPaseoOwned(tree, workspaces)
  if (isOwned !== false) return { remove: isOwned ? 'paseo' : 'none', command: '' }
  const command = makeCommand(repo.trees[0].path, tree.path)
  return { remove: command ? 'copy' : 'none', command }
}

// Everybody whose innermost worktree is this one; a team in the same place as its lead is one chat
function listChats(tree, trees, places) {
  const disks = new Set(trees.map(t => t.disk).filter(Boolean))
  const here = places.filter(p => p.above.some(above => tree.disk && above.find(disk => disks.has(disk)) === tree.disk))
  const leads = new Set(here.filter(p => p.person === p.chat).map(p => p.chat)), shown = here.filter(p => p.person === p.chat || !leads.has(p.chat))
  return { chats: shown.filter(p => !p.isHidden).map(({ person, name, agentId }) => ({ person, name, agentId })), hiddenChats: shown.filter(p => p.isHidden).length }
}

async function readRow(tree, repo, trees, found, until) {
  const chats = listChats(tree, trees, found.places)
  const make = (verdict, { work, doubts, head } = { work: NO_WORK, doubts: [], head: tree.head }, offer = { remove: 'none', command: '' }) => ({
    row: { id: tree.id, project: mask(repo.project), folder: mask(base(tree.path)), branch: mask(tree.branch), ...chats, pr: findPrByHead(head), verdict, work, doubts: [...doubts], remove: offer.remove }, command: offer.command,
  })
  if (repo.isUnread) return make('unknown', { work: NO_WORK, doubts: repo.doubts, head: '' })
  if (tree.isMain) return make('main')
  if (chats.chats.length || chats.hiddenChats) return make('use')
  const seen = await inspect(tree, repo, trees, until)
  if (found.isUnsure) seen.doubts.add('chats')
  if (hasWork(seen.work)) return make('work', seen)
  return seen.doubts.size ? make('unknown', seen) : make('nothing', seen, offerRemoval(tree, repo, found))
}

// Who works where, and what Paseo holds; lsof is asked anew, as a Codex chat may have been opened since
async function readPlaces(paseo) {
  const ask = list => settleWithin(PASEO_LIMIT, list()).catch(() => null)
  forgetHolders()
  const waitForCodex = async () => { for (const from = performance.now(); process.platform !== 'win32' && readStrays().isUnknown && performance.now() - from < CODEX_LIMIT;) await sleep(50) }
  const [agents, workspaces] = await Promise.all([ask(async () => listAgents(paseo, { includeBackground: true })), ask(async () => listWorkspaces(paseo)), waitForCodex()])
  let { places, isUnsure } = listWorkplaces(agents || [])
  const locate = folder => { try { return [listAbove(folder)] } catch { isUnsure = true; return [] } }
  places = places.map(p => ({ ...p, above: p.folders.flatMap(locate) }))
  return { places, workspaces, isUnsure: isUnsure || !agents }
}

// The projects of the chats, and of open Paseo workspaces whose chats are over
function listRepos({ places, workspaces }) {
  const open = (workspaces || []).filter(w => !w.archivingAt && w.workspaceDirectory && [w.name, base(w.workspaceDirectory)].some(isShownName)).map(w => w.workspaceDirectory)
  const repos = new Map()
  for (const folder of [...places.filter(p => !p.isHidden).flatMap(p => p.folders), ...open]) {
    try {
      const repo = findRepo(folder), disk = repo && idOf(repo.commonDir)
      if (disk && !repos.has(disk)) repos.set(disk, repo)
    } catch { /* not a repository git could read either */ }
  }
  return [...repos.values()]
}

// The worktrees of the last reading by id, which is all a click can name
let listed = new Map(), kept = null, reading = null
async function readAll(paseo) {
  const until = performance.now() + READING_LIMIT, found = await readPlaces(paseo)
  const repos = await Promise.all(listRepos(found).map(repo => readRepo(repo, until))), trees = repos.flatMap(repo => repo.trees)
  const all = repos.flatMap(repo => repo.trees.map(tree => ({ repo, tree }))), chosen = all.slice(0, MOST_LISTED)
  const rows = await Promise.all(chosen.map(({ repo, tree }) => readRow(tree, repo, trees, found, until)))
  listed = new Map(chosen.map(({ repo, tree }) => [tree.id, repo]))
  kept = { readAt: performance.now(), reply: { at: Date.now(), left: all.length - chosen.length, rows: rows.map(r => r.row) } }
  return kept.reply
}
// Callers who ask while a reading runs share it
export async function readWorktrees(paseo, isFresh) {
  if (!reading && !isFresh && kept && performance.now() - kept.readAt < KEPT_FOR) return kept.reply
  reading ||= readAll(paseo).finally(() => { reading = null })
  return reading
}

// Read once more on the click: the command is given only if there is still nothing to lose
export async function readRemoveCommand(id, paseo): Promise<{ status: "ready" | "changed" | "failed", command: string }> {
  const known = listed.get(id)
  if (!known) return { status: 'changed', command: '' }
  try {
    const until = performance.now() + READING_LIMIT, found = await readPlaces(paseo), repo = await readRepo(known, until)
    const tree = repo.trees.find(t => t.id === id), { command } = tree ? await readRow(tree, repo, repo.trees, found, until) : { command: '' }
    if (command) return { status: 'ready', command }
    kept = null
    return { status: 'changed', command: '' }
  } catch { return { status: 'failed', command: '' } }
}

const UNCHECKED = { code: 'unchecked', message: 'AI Office could not check for .env files and nested worktrees.' }
// Compared in memory, and a copy that can't be compared is one that differs
function isSameFile(file, other) {
  const [one, two] = [file, other].map(f => fs.statSync(f, { throwIfNoEntry: false }))
  if (!one?.isFile() || !two?.isFile() || one.size !== two.size || one.size > ENV_MOST_BYTES) return false
  return fs.readFileSync(file).equals(fs.readFileSync(other))
}

// A link whose target is gone holds nothing
const isDeadLink = file => !!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() && !fs.statSync(file, { throwIfNoEntry: false })

async function listLosses(workspace, paseo) {
  const until = performance.now() + HOOK_GIT_LIMIT, repo = fs.statSync(workspace.cwd, { throwIfNoEntry: false }) && findRepo(workspace.cwd)
  if (!repo?.isLinked) return []
  // Without an answer the worktree is taken as Paseo's, which deletes it
  const workspaces = await settleWithin(HOOK_PASEO_LIMIT, listWorkspaces(paseo)).catch(() => []), disk = idOf(repo.root)
  if (workspaces.find(w => w.id === workspace.id)?.gitRuntime?.isPaseoOwnedWorktree === false) return []
  // Paseo keeps a folder another workspace still uses
  if (workspaces.some(w => w.id !== workspace.id && !w.archivingAt && w.workspaceDirectory && isInside(w.workspaceDirectory, disk))) return []
  const ask = (args, options) => askGit(repo.root, args, { until, isUrgent: true, ...options })
  const [trees, status] = await Promise.all([readTrees(ask), readStatus(repo.root, repo.commonDir, ask)]), warnings = []
  const changed = status.ignored.filter(isEnvFile).filter(file => {
    if (performance.now() > until) throw fail('slow')
    const here = path.join(repo.root, file)
    return !isDeadLink(here) && !isSameFile(here, path.join(trees[0].path, file))
  }).length
  if (changed) warnings.push({ code: 'env', message: changed === 1 ? 'A .env file here is not the same in the main folder, and archiving deletes it.' : `${changed} .env files here are not the same in the main folder, and archiving deletes them.` })
  if (hasTreeInside({ disk }, trees)) warnings.push({ code: 'nested', message: 'Another worktree is inside this folder, and archiving deletes it too.' })
  if (isUnderWay(status.gitDir, OPERATIONS)) warnings.push({ code: 'operation', message: 'A rebase, merge or similar is not finished here, and archiving ends it.' })
  return warnings
}

// What archiving a workspace would delete that Paseo does not name itself; it never fails, and always answers in time
export async function checkArchive(workspace, paseo) {
  try { return { warnings: await settleWithin(HOOK_LIMIT, listLosses(workspace, paseo)) } } catch { return { warnings: [UNCHECKED] } }
}
