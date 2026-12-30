// The Worktrees tab: what removing each one would lose. Read only when asked for, and the office never removes anything.
import { $, set, office, canChat, openChat, openUrl, isGithub, send, sent, sendOnce, settle, statusOf, findShown, showLabel, stripControls, sayCount, SAID } from './state.js'
import { el, row, press, age, copy, isSettling, drawPanel } from './inbox.js'
import { show } from './hud.js'
import { showcaseTrees } from './demo.mjs'

const VERDICTS = { nothing: 'Nothing to lose', work: 'Has work', unknown: "Can't tell", use: 'In use', main: 'Main folder' }
const DOUBTS = {
  git: 'git could not read it', slow: 'git took too long', missing: 'the folder is gone', locked: 'it is locked', detached: 'it has commits that may be on no branch',
  operation: 'a rebase or merge is not finished', shallow: 'only part of the history is here', partial: 'only some files are downloaded', submodule: 'it has submodules',
  'hidden-edits': 'git is set to hide some edits', nested: 'another repository is inside', 'no-remote': 'there is no remote to compare with', ignored: 'it has ignored files that may matter',
  chats: "the office can't tell if a chat is using it", path: 'its path has unusual characters',
}
// Those you can act on come first
const rankTree = r => r.verdict === 'nothing' ? ['copy', 'paseo', 'none'].indexOf(r.remove) : ['work', 'unknown', 'use', 'main'].indexOf(r.verdict) + 3

let reading = null, isReading = false, isKeepingOrder = false, changedId = ''
// The commands handed out for this reading
const commands = new Map()
const isTreesShown = () => office.isSeen && !office.openId && $('#tabs [data-tab=worktrees]').getAttribute('aria-selected') === 'true'
const announce = text => set($('#told'), text)

function forgetCommands() {
  commands.clear()
  for (const key of sent.keys()) if (key.startsWith('remove:')) sent.delete(key)
}
export const hasTrees = () => isReading || !!reading && !reading.error
export function resetTrees() { reading = null; isReading = false; changedId = ''; forgetCommands() }
export const readTreesState = () => [reading, isReading, changedId, [...commands]]

// A reading made because a row changed keeps the rows in their places
export function readTrees(isFresh, isKeeping = false) {
  isKeepingOrder = isKeeping; if (!isKeeping) changedId = ''
  if (office.isDemo) return takeTrees(showcaseTrees(Date.now() - 1000))
  isReading = true; send({ readWorktrees: isFresh })
}
export function takeTrees(next) {
  isReading = false; forgetCommands()
  if (next.error) { reading = next; return announce('Could not read the worktrees') }
  const before = isKeepingOrder ? reading?.rows?.map(r => r.id) || [] : []
  const findPlace = r => before.includes(r.id) ? before.indexOf(r.id) : before.length
  reading = { ...next, rows: [...next.rows].sort((a, b) => before.length ? findPlace(a) - findPlace(b) : rankTree(a) - rankTree(b)) }
  announce(sayCount(next.rows.length, 'worktree') + ' read')
}
export function takeCommand({ id, status, command }) {
  const key = 'remove:' + id; if (statusOf(key) !== 'sending') return
  if (status === 'changed') {
    settle(key, status); changedId = id; announce('It changed since it was read')
    if (isTreesShown()) readTrees(true, true)
    return drawPanel()
  }
  // A command that would not read as it runs is not offered
  if (status !== 'ready' || !command || stripControls(command) !== command) { settle(key, 'failed'); announce('Could not make the command'); return drawPanel() }
  settle(key, status); const made = { command, isCopied: false }; commands.set(id, made); drawPanel()
  if (!isTreesShown()) return
  // Without a click of its own the browser may refuse, and the button then copies
  Promise.resolve().then(() => navigator.clipboard.writeText(command)).then(() => { made.isCopied = true; announce('Command copied'); drawPanel() }, () => announce('The command is shown. Press Copy'))
}

const startSentence = text => text.charAt(0).toUpperCase() + text.slice(1)
function sayWork({ changed, unpushed, stashes, env, ignored }) {
  return [changed && sayCount(changed, 'changed file'), unpushed && sayCount(unpushed, 'commit on no remote', 'commits on no remote'), stashes && sayCount(stashes, 'stash', 'stashes'),
    env && (env === 1 ? 'a .env file' : env + ' .env files'), ignored && sayCount(ignored, 'ignored file')].filter(Boolean).join(', ')
}
function sayVerdict(r) {
  if (r.verdict === 'work') return [sayWork(r.work), r.work.unpushed > 0 && 'The commits stay on the branch'].filter(Boolean).join('. ')
  if (r.verdict === 'unknown') return startSentence(r.doubts.map(d => d === 'ignored' && r.work.ignored ? `it has ${sayCount(r.work.ignored, 'ignored file')} that may matter` : DOUBTS[d] || 'something could not be checked').join(', '))
  return r.verdict === 'nothing' ? 'The branch stays' : ''
}
const makeLink = (role, text, label, onClick) => {
  const b = press('go', text, e => isSettling(e) || onClick()); b.dataset.role = role; b.setAttribute('aria-label', label); return b
}
// Whoever is there, each a way to their chat or desk, and the pull request
function drawChats(r) {
  const line = el('span', 'who')
  line.append(...r.chats.map((c, i) => {
    // An agent known only through Paseo has a chat and no desk
    const name = stripControls(c.name), isChat = canChat(c.agentId), isHere = !!c.person && !!findShown(c.person)
    if (!isChat && !isHere) return el('span', 'ctx', name)
    return makeLink('chat' + i, name, `${isChat ? 'Open chat' : showLabel(c.person)}: ${name}`, () => isChat ? openChat(c.agentId) : show(c.person))
  }))
  if (r.hiddenChats) line.append(el('span', 'ctx', sayCount(r.hiddenChats, 'chat') + ' not shown here'))
  return line
}
function drawPull(pr) {
  if (!pr) return null
  const text = `PR #${pr.number}, ${pr.state}`, line = el('span', 'who')
  line.append(isGithub(pr.url) ? makeLink('pr', text, 'Open pull request: ' + text, () => openUrl(pr.url)) : el('span', 'ctx', text))
  return line
}
function sayNote(r, made, status) {
  if (changedId === r.id) return isReading ? 'It changed since it was read. Reading again…' : status === 'changed' ? 'It changed since it was read. Press Check again' : 'It had changed, so this is a new reading'
  if (made) return 'Run it in a terminal yourself. The office never runs it.'
  return status === 'demo' ? SAID.demo : status === 'failed' ? 'Could not make the command. Try again' : ''
}
function drawRemoval(r) {
  if (r.remove === 'paseo') return [el('span', 'hint', 'Archive it in Paseo')]
  if (r.remove !== 'copy') return []
  const key = 'remove:' + r.id, status = statusOf(key), made = commands.get(r.id), code = made && el('code', '', made.command)
  const label = made ? made.isCopied ? 'Copied' : 'Copy' : status === 'sending' ? 'Reading it again…' : 'Copy remove command'
  const b = press('check', label, async e => {
    if (isSettling(e)) return
    if (!made) { if (sendOnce(key, { removeCommand: r.id })) drawPanel(); return }
    if (await copy(b, made.command, code)) { made.isCopied = true; announce('Command copied'); drawPanel() }
  })
  // Not disabled while on its way, so the keyboard focus stays on it
  b.dataset.role = 'remove'; b.setAttribute('aria-disabled', !made && (office.isStale || status === 'sending'))
  // The command goes under the button, so the button stays under the pointer
  return [b, code]
}
function drawTree(r) {
  const folder = stripControls(r.folder), branch = stripControls(r.branch), detail = sayVerdict(r), made = commands.get(r.id), note = sayNote(r, made, statusOf('remove:' + r.id))
  const name = el('b', '', folder), meta = [el('em', 'v-' + r.verdict, VERDICTS[r.verdict]), name]; name.title = folder
  const box = row(null, meta, branch && el('span', 'branch', 'Branch ' + branch), detail && el('span', 'what', detail), drawChats(r), drawPull(r.pr), ...drawRemoval(r), note && el('span', 'state', note))
  box.classList.add('full', 'tree'); box.dataset.id = r.id; box.tabIndex = 0
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', [folder, branch && 'branch ' + branch, VERDICTS[r.verdict], detail].filter(Boolean).join(', '))
  return box
}

export function drawTreeRows() {
  const again = press('act', isReading ? 'Reading…' : 'Check again', () => { if (!isReading) { readTrees(true); drawPanel() } }), bar = el('div', 'bar')
  again.dataset.role = 'again'; again.disabled = office.isStale; again.setAttribute('aria-disabled', isReading); bar.append(el('h2', '', 'Worktrees'), again)
  if (!reading) return [bar, el('p', 'empty', isReading ? 'Reading the worktrees…' : 'Not read yet')]
  if (reading.error) return [bar, el('p', 'empty', 'Could not read the worktrees: ' + stripControls(reading.error))]
  const { at, left, rows } = reading, when = el('p', 'read'), projects = new Map()
  for (const r of rows) projects.set(r.project, [...projects.get(r.project) || [], r])
  when.append(age(at, 'Read ', ' ago'), '. A terminal or dev server without a chat is not seen as "in use".', left ? ` ${sayCount(left, 'worktree is', 'worktrees are')} not listed.` : '')
  if (!rows.length) return [bar, when, el('p', 'empty', 'No worktrees found in the projects your agents work in')]
  return [bar, when, ...[...projects].flatMap(([project, list]) => [el('h3', 'project', stripControls(project)), ...list.map(drawTree)])]
}
