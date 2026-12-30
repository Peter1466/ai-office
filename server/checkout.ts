// @ts-nocheck
// Which repository, worktree and branch a folder is in, read from git's own files; it starts no program.
import fs from 'node:fs'
import path from 'node:path'
import { base, mask } from './text.ts'

const KEPT_FOR = 3000, MOST_KEPT = 500
const MOST_BYTES = 64 * 1024

// A pipe or a huge file is none of git's, and reading one could hang the office
function readSmall(file) {
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size > MOST_BYTES) throw new Error('not a file of git')
  return fs.readFileSync(file, 'utf8').replace(/\r?\n$/, '')
}

// Two slashes name another computer on Windows, which only looking at the path would contact
export const isNetworkPath = file => /^[\\/]{2}/.test(file)
function readPointer(file, from) {
  const to = readSmall(file).replace(/^gitdir: /, '')
  if (isNetworkPath(to)) throw new Error('git points to another computer')
  return path.resolve(from, to)
}

// The repository a folder is in, or null outside one; throws when git's files can't be read
export function findRepo(folder) {
  if (!folder || !path.isAbsolute(folder)) return null
  for (let root = path.resolve(folder); ; root = path.dirname(root)) {
    const dotGit = path.join(root, '.git'), stat = fs.statSync(dotGit, { throwIfNoEntry: false })
    if (stat) {
      const gitDir = stat.isDirectory() ? dotGit : readPointer(dotGit, root)
      // Only a linked worktree has this file; a submodule has a .git file too, but not this
      const common = path.join(gitDir, 'commondir'), isLinked = !!fs.statSync(common, { throwIfNoEntry: false })
      return { root, gitDir, isLinked, commonDir: isLinked ? readPointer(common, gitDir) : gitDir }
    }
    if (path.dirname(root) === root) return null
  }
}

// Repositories that keep branches in a table name this one in HEAD
const NO_BRANCH = '.invalid'
function read(folder) {
  const repo = findRepo(folder)
  if (!repo) return null
  const branch = /^ref: refs\/heads\/(.+)$/.exec(readSmall(path.join(repo.gitDir, 'HEAD')))?.[1] || ''
  return { branch: branch === NO_BRANCH ? '' : mask(branch), folder: mask(base(repo.root)), isLinked: repo.isLinked }
}

const kept = new Map()
export function readCheckout(folder) {
  const now = Date.now(), known = kept.get(folder)
  if (known && now - known.at < KEPT_FOR) return known.checkout
  if (kept.size >= MOST_KEPT) kept.clear()
  let checkout = null
  try { checkout = read(folder) } catch { /* shown without a branch */ }
  kept.set(folder, { at: now, checkout })
  return checkout
}

// One folder can be reached by two names, such as /tmp and /private/tmp, or RUNNER~1 on Windows; a deleted one is where its parent was
function findRealFolder(folder) {
  try { return fs.realpathSync.native(folder) } catch { const up = path.dirname(folder); return up === folder ? folder : path.join(findRealFolder(up), path.basename(folder)) }
}
// Where a folder really is, and which worktree of which repository that is; it seldom changes, so it is looked up once a minute
const PLACED_FOR = 60_000, MOST_PLACED = 5000
const placed = new Map()
export function locate(folder) {
  const now = Date.now(), known = placed.get(folder)
  if (known && now - known.at < PLACED_FOR) return known.place
  if (placed.size >= MOST_PLACED) placed.clear()
  const place = { folder: isNetworkPath(folder) ? folder : findRealFolder(folder), root: '', commonDir: '' }
  try { const repo = !isNetworkPath(folder) && findRepo(place.folder); if (repo) Object.assign(place, { root: repo.root, commonDir: findRealFolder(repo.commonDir) }) } catch { /* no warning */ }
  placed.set(folder, { at: now, place })
  return place
}
