// The one panel: what needs you first, then pull requests, warnings, today and the team.
import { $, set, office, names, canChat, openChat, openUrl, isGithub, byTurn, TURN, isDone, watched, send, sent, sendOnce, statusOf, isTaken, SAID, sayAsk, isSheet, placeLine, toolName, waited, showLabel, hasModifier, findShown, isElsewhere } from './state.js'
import { show, closeCard } from './hud.js'
import { drawDecision, drawUnsure, isOffered, watchDecisions } from './decide.js'
import { focusOn, reframe } from './view.js'
import { readButton, closeReader } from './reader.js'
import { closeRecap, resetRecap } from './recap.js'
import { drawChoices } from './choices.js'
import { drawShowRows, offerShow, sayHidden, passFocus } from './shows.js'
import { drawResume, drawResumeBar, getResumeAsked, resetResume } from './resume.js'
import { readTrees, drawTreeRows, readTreesState, resetTrees, hasTrees } from './worktrees.js'
import { drawSpent, readSpentState, DEMO_SPENT } from './spent.js'

const ASKS = { question: 'Question', plan: 'Plan to approve', permission: 'Permission', reply: 'Reply', background: 'Background agent', stopped: 'Stopped' }
// A dismissal reads differently from an answer
const DISMISSED = { sent: 'Dismissed', gone: 'Already gone', refused: 'This one cannot be dismissed' }
const LOOKED = { sent: 'Looked at', gone: 'Already gone', refused: 'Open the chat instead' }
// A click this soon after the rows moved was aimed at whatever was there before
export const SETTLE = 500
let movedAt = -Infinity
export const isSettling = e => e.detail > 0 && performance.now() - movedAt < SETTLE
const WARNS = { 'same-file': 'Same file', 'prod-write': 'Prod write', stuck: 'Stuck', failing: 'Failing', 'other-branch': 'Other branch', tokens: 'Tokens' }
// Listed for the record: never counted, never red, and after the rest
const isQuiet = w => w.kind === 'other-branch'
const EMPTY = { needs: 'Nothing needs you', prs: 'No pull requests yet. Those your agents open show up here, read with the GitHub CLI (gh auth login).', warnings: 'No warnings', today: 'Reading the day…' }
const DEMO_DAY = 'Merged today\n- #106 Update the docs\n\nWaiting on you\n- Keep the old value, or take the new one?\n\nStill running\n- Build the cart API'
const FOUND = { ok: 'OK', problem: 'Problem', off: 'Off', unknown: 'Not known' }
const DEMO_SETUP = [{ id: 'claude', state: 'ok', title: 'Claude Code', found: '2 chats open, both read', fix: '' }, { id: 'github', state: 'problem', title: 'GitHub', found: 'gh is not signed in', fix: 'Run gh auth login in a terminal.' }]
let startDemo = () => {}
export const onDemo = start => { startDemo = start }
// A newer version is one quiet line in the head panel, hidden by Not now until the page is opened again
let skipped = ''
// Each way of installing gets a new version differently
const WAYS = {
  git: '', list: "Paseo's list offers a version after Paseo has approved it. If this finds nothing new, it is not there yet.",
  folder: 'This office runs from a folder on your computer. Get the new version there, for example with git pull, then reload the plugin in Paseo.',
  unknown: "If you installed it from GitHub or Paseo's list, run this. From Paseo's list a version can come later.",
}
const EITHER = 'paseo plugin update ai-office || paseo plugin update agent-office'
export function drawUpdate(update) {
  const box = $('#update'), latest = update?.latest || ''
  box.hidden = !latest || latest === skipped; set(box.querySelector('span'), latest && `Version ${latest} is out${update.way === 'list' ? ' on GitHub' : ''}`)
  if (!latest) return
  const way = update.way === 'folder' || update.command && WAYS[update.way] !== undefined ? update.way : 'unknown', command = way === 'folder' ? '' : way === 'unknown' ? EITHER : update.command
  set($('#update .about'), WAYS[way]); $('#update .about').hidden = !WAYS[way]
  for (const sel of ['.run', 'code', '.take']) $('#update ' + sel).hidden = !command
  if ($('#update code').textContent !== command) { set($('#update code'), command); set($('#update .take'), 'Copy') }
}
function setHowOpen(isOn) { $('#update .cmd').hidden = !isOn; $('#update .how').setAttribute('aria-expanded', isOn) }
$('#update .how').onclick = () => setHowOpen($('#update .cmd').hidden)
$('#update .later').onclick = () => { skipped = office.data.update.latest; setHowOpen(false); drawUpdate(office.data.update) }
$('#update .take').onclick = e => copy(e.target, $('#update code').textContent, $('#update code'))
// What the last reading could not see, said until it can be read again
const UNREAD = { claude: "Can't tell which Claude Code chats are open, so some may be missing.", codex: "Can't tell which Codex chats are open, so some may be missing.", settings: "Your settings file can't be read: every switch is off and hidden chats show." }
export function drawNotRead(d) {
  const box = $('#notread'), says = (d.unread || []).map(k => UNREAD[k]).join(' '), isHeld = box.contains(document.activeElement)
  box.hidden = !says; set(box.querySelector('span'), says)
  if (isHeld && !says) $('#open-setup').focus()
}
$('#notread button').onclick = () => showTab('setup')
// Merged and closed pull requests pile up, so only the latest of them are listed
const PAST = 10
// What to do when there is nobody to show
export const emptyOffice = d => d.isHidden ? sayHidden(d) : !d.people.length && !d.home?.length && d.unread?.some(k => k !== 'settings') ? "Nobody found, but the office can't see every open chat." : !d.sessions.length ? 'No Claude Code or Codex chats yet. Run claude or codex in any project and your team walks in.' : !d.people.length && !d.home?.length ? 'This chat has ended. Pick another one at the top left.' : ''

// Words typed but not sent yet, kept while the rows are rebuilt
const drafts = new Map()
let tab = 'needs', isOpen = null, isOthersOpen = null, isAwayOpen = null, isOlderOpen = false, isReadyOpen = true, drawn = '', drawnTab = '', report = null, setup = null, at = -1, seenAt = 0
// A sandboxed frame may refuse storage, then the marker lasts as long as the page
try { seenAt = Number(localStorage.getItem('seenAt')) || 0 } catch { /* no storage */ }
function markSeen() { if (!office.data || office.isDemo) return; seenAt = office.data.now; try { localStorage.setItem('seenAt', seenAt) } catch { /* no storage */ } }
addEventListener('blur', markSeen); document.addEventListener('visibilitychange', () => document.hidden && markSeen())

export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const items = d => ({ needs: d.needs || [], prs: [...(d.prs || [])].sort(byTurn), warnings: d.warnings || [] })

export function row(onClick, meta, ...parts) {
  const b = el(onClick ? 'button' : 'div', 'item'), head = el('span', 'meta'); head.append(...meta.filter(Boolean)); b.append(head, ...parts.filter(Boolean)); if (onClick) b.onclick = e => isSettling(e) || onClick(e)
  return b
}
// The time is filled in on every reading, so the rows are only rebuilt when their words change
export const age = (since, lead = '', tail = '') => { const t = el('time'); t.dataset.since = since; t.dataset.lead = lead; t.dataset.tail = tail; return t }
export function fillAge(t, now) { const w = waited(now - t.dataset.since); set(t, t.dataset.lead + (t.dataset.tail && w === 'now' ? 'just now' : w + t.dataset.tail)) }
const isNew = since => seenAt > 0 && since > seenAt
const go = text => el('span', 'go', text)

export const press = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onClick; return b }
// The buttons or the reply box for a question the panel may answer
function controls(n) {
  if (n.resume) return drawResume(n, draw)
  if (n.answer === 'none' || !n.answer) return [choices(n)]
  if (n.answer === 'decide') return drawDecision(n)
  const key = 'need:' + n.id, status = statusOf(key), isDone = isTaken(status), answer = message => { if (sendOnce(key, { answer: { id: n.id, ...message } })) draw() }
  const note = status && el('span', 'state', SAID[status]); if (note) note.setAttribute('role', 'status')
  if (n.answer === 'options') {
    const box = el('span', 'opts'); box.append(...n.options.map((label, i) => {
      const b = press('', label, e => isSettling(e) || answer({ option: i })), about = n.descriptions?.[i]; b.disabled = isDone || office.isStale; b.dataset.role = 'option' + i
      if (about) b.append(el('small', '', about))
      return b
    }))
    return [box, note]
  }
  // Not a form: the panel's sandbox never submits one
  const line = el('span', 'reply'), input = el('input'), submit = () => { const text = input.value.trim(); if (text) answer({ text }) }, go = press('', 'Send', e => isSettling(e) || submit())
  input.maxLength = 2000; input.placeholder = 'Reply'; input.setAttribute('aria-label', 'Reply to ' + (n.isOther ? n.session : n.who)); input.value = drafts.get(n.id) || ''; input.dataset.role = 'input'; go.dataset.role = 'send'
  input.disabled = isDone; go.disabled = isDone || office.isStale; input.oninput = () => drafts.set(n.id, input.value)
  input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && !e.repeat && !hasModifier(e)) { e.preventDefault(); submit() } }
  line.append(input, go); return [line, note]
}
// Choices that cannot be picked here are only words
const choices = n => n.options.length > 0 && el('span', 'choices', 'Choices: ' + n.options.join(' · '))
function dismissal(n, label = 'Dismiss', said = DISMISSED) {
  if (!n.canDismiss) return []
  const key = 'dismiss:' + n.id, status = statusOf(key), b = press('drop', label, e => { if (!isSettling(e) && sendOnce(key, { dismiss: n.id })) draw() })
  b.disabled = office.isStale || isTaken(status); b.dataset.role = 'dismiss'
  const note = status && el('span', 'state', said[status] || SAID[status]); if (note) note.setAttribute('role', 'status')
  return [b, note]
}
const isPlain = n => (n.answer === 'none' || !n.answer) && !n.canDismiss && !n.resume
// A row with controls cannot be one big button, so it carries its own link
function linkedRow(meta, parts, open, label, buttons) {
  const link = open && press('go', label, e => isSettling(e) || open()), actions = el('span', 'actions'); actions.append(...[link, ...buttons].filter(Boolean))
  const box = row(null, meta, ...parts, actions)
  if (link) link.dataset.role = 'open'
  box.tabIndex = -1; box.classList.add('full'); return box
}
const answerRow = (n, meta, parts, open, label) => linkedRow(meta, [...parts, ...controls(n)], open, label, dismissal(n))
const offer = n => n.isOffer && el('em', 'quiet', 'Offer')
const tool = n => toolName(n) && el('em', 'quiet', toolName(n))
// A chat outside Paseo asks a question the office can show but not answer
const isAskedElsewhere = n => n.tool !== 'other' && /^(question|reply)$/.test(n.kind) && n.answer === 'none' && !n.agentId && !!n.place
const hint = n => isAskedElsewhere(n) && el('span', 'hint', 'Answer it where it runs')
// Where a chat runs, for one that cannot be opened from here
const where = n => !n.agentId && n.place && el('span', 'where', placeLine(n.place))
// Beside a command shown whole, a shortened wording of it would only mislead
const wording = (n, context) => n.answer === 'decide' && isOffered(n) ? [el('span', 'what', 'Wants to run this command')] : [el('span', 'what', n.text), context && el('span', 'ctx', context)]
const tagKind = (n, cls) => el('em', n.kind === 'stopped' ? 'stop' : cls, ASKS[n.kind])
function needRow(n) {
  // A background job has no desk, so without a chat it is only read
  const isChat = canChat(n.agentId), open = isChat ? () => openChat(n.agentId) : n.kind === 'background' ? null : () => show(n.person), label = isChat ? 'Open chat' : showLabel(n.person)
  const meta = [tagKind(n, 'ask'), tool(n), offer(n), el('b', '', n.who), el('i', '', n.session), isNew(n.at) && el('mark', '', 'New'), age(n.at)]
  const parts = [...wording(n, n.context), where(n), hint(n), drawUnsure(n)]
  const b = isPlain(n) ? row(open, meta, ...parts, choices(n), open && go(label)) : answerRow(n, meta, parts, open, label)
  b.dataset.person = n.person; b.dataset.id = n.id; return b
}
// A chat the office does not show has no desk to go to, so without a chat to open it is only read
function otherRow(n) {
  const isChat = canChat(n.agentId), open = isChat ? () => openChat(n.agentId) : null
  const meta = [tagKind(n, 'quiet'), tool(n), offer(n), el('b', '', n.session), isNew(n.at) && el('mark', '', 'New'), age(n.at, 'waiting ')]
  const parts = [...wording(n, n.kind === 'background' && n.context), where(n), hint(n), drawUnsure(n)]
  const b = isPlain(n) ? row(open, meta, ...parts, choices(n), isChat && go('Open chat')) : answerRow(n, meta, parts, open, 'Open chat')
  b.classList.add('other'); b.dataset.id = n.id; return b
}
// A finished turn nobody has looked at: quieter than a need, and never counted with them
function readyRow(r) {
  const isChat = canChat(r.agentId), open = () => isChat ? openChat(r.agentId) : show(r.person)
  const meta = [el('em', 'quiet', 'Ready'), tool(r), el('b', '', r.who), el('i', '', r.session), isNew(r.at) && el('mark', '', 'New'), age(r.at)]
  const b = linkedRow(meta, [el('span', 'what', r.text), where(r)], open, isChat ? 'Open chat' : showLabel(r.person), [r.answer && readButton(r), ...dismissal({ ...r, canDismiss: true }, 'Looked at', LOOKED)])
  b.classList.add('other'); b.dataset.id = r.id; return b
}
const rowFor = n => n.isReady ? readyRow(n) : n.isOther ? otherRow(n) : needRow(n)
// A heading that folds the rows under it away
export function fold(label, list, isShown, flip, make = rowFor) {
  if (!list.length) return []
  const head = el('button', 'group', label); head.append(el('span', '', String(list.length)))
  head.setAttribute('aria-expanded', isShown); head.dataset.role = 'fold:' + label; head.onclick = () => { flip(); draw() }
  return [head, ...isShown ? list.map(make) : []]
}
// Somebody with no sessions can look around first
export const offerDemo = () => !office.data.sessions.length && !office.data.isHidden && !office.isDemo ? [press('act', 'See a demo', () => startDemo())] : []
// Before any reading there is still the demo to look around in
export function offerUnreadDemo() {
  if (drawn === 'unread') return
  drawn = 'unread'; $('#items').replaceChildren(el('p', 'empty'), press('act', 'See a demo', () => startDemo()))
}
// An empty office may be an empty one or a broken one, so both ways out are offered
export function offerHelp() {
  if (!emptyOffice(office.data)) return []
  const show = offerShow(); return show.length ? show : [...offerDemo(), press('act', 'Check setup', () => showTab('setup'))]
}
function needRows(all) {
  const done = (office.data.ready || []).map(r => ({ ...r, isReady: true })).sort((a, b) => a.at - b.at)
  const fresh = done.filter(r => !r.isOld), away = fresh.filter(r => isElsewhere(r.person))
  const mine = watched(all), others = [...all.filter(n => n.isOther && !n.isOld), ...away], older = [...all.filter(n => n.isOld), ...done.filter(r => r.isOld)], rows = mine.length ? mine.map(needRow) : [el('p', 'empty', emptyOffice(office.data) || EMPTY.needs)]
  rows.push(...offerHelp())
  const isShown = isOthersOpen ?? others.length <= 3
  return [...drawResumeBar(all, draw), ...rows, ...fold('Ready to look at', fresh.filter(r => !away.includes(r)), isReadyOpen, () => { isReadyOpen = !isReadyOpen }), ...fold('Other chats', others, isShown, () => { isOthersOpen = !isShown }), ...fold('Older', older, isOlderOpen, () => { isOlderOpen = !isOlderOpen })]
}
const sizeOf = p => p.additions !== undefined && `+${p.additions} -${p.deletions || 0}, ${p.changedFiles || 0} ${p.changedFiles === 1 ? 'file' : 'files'}`
// The other open pull requests that change the same files, with up to three of their names
function sameLine({ number, files, total }) {
  const shown = files.slice(0, 3).map(f => f.split('/').pop())
  return `Same files as #${number}: ${shown.join(', ')}${total > shown.length ? ` and ${total - shown.length} more` : ''}`
}
const FIXES = { checks: 'Ask to fix the checks', conflicts: 'Ask to fix the conflicts' }
// What is shown is what GitHub said last, so the row says when that was
function unanswered(p) {
  const line = el('span', 'same', 'GitHub did not answer. '); if (p.readAt) line.append(age(p.readAt, 'Last read ', ' ago'))
  return line
}
// Once sent the reading offers no fix, so the reason asked about is taken from what was sent
function fixAsk(p) {
  const key = 'fix:' + p.url, stamp = `${p.fix || sent.get(key)?.stamp.split(' ')[0]} ${p.updatedAt}`
  return { key, stamp, status: statusOf(key, stamp) }
}
// Asks the chat that opened it; after a later change it can be asked again
function fixButton(p) {
  const { key, stamp, status } = fixAsk(p)
  const b = press('check', sayAsk(status, FIXES[p.fix]), e => { if (!isSettling(e) && sendOnce(key, { askFix: p.url }, stamp)) draw() })
  b.disabled = office.isStale || !p.fix || isTaken(status); b.dataset.role = 'fix'
  return b
}
function prRow(p) {
  const [whose, color] = (!isDone(p) && TURN[p.turn]) || ['', ''], who = whose && el('em', 'turn', whose)
  if (who) who.style.background = color
  const next = isDone(p) ? p.state === 'merged' ? 'Merged' : 'Closed' : p.next || (p.state === 'draft' ? 'Draft' : 'Open')
  const open = isGithub(p.url) ? () => openUrl(p.url) : null, meta = [el('b', '', '#' + p.number), who, p.updatedAt && age(p.updatedAt)]
  const closed = p.isChatClosed && el('span', 'size', 'Chat closed'), canFix = !isDone(p) && !p.isChatClosed && (p.fix || fixAsk(p).status)
  const parts = [el('span', 'what', next), el('span', 'ctx', p.title), closed, sizeOf(p) && el('span', 'size', sizeOf(p)), ...isDone(p) ? [] : (p.sameFiles || []).map(s => el('span', 'same', sameLine(s))), p.isStale && unanswered(p)]
  const b = canFix ? linkedRow(meta, parts, open, 'Open pull request', [fixButton(p)]) : row(open, meta, ...parts)
  if (isDone(p)) b.classList.add('past')
  b.dataset.id = p.url; return b
}
function warningRow(w) {
  // Somebody in view is the better one to show
  const person = w.people.find(findShown) || w.people[0], act = isGithub(w.url) ? () => openUrl(w.url) : person ? () => show(person) : null, who = names(w.people)
  const b = row(act, [el('em', isQuiet(w) ? 'quiet' : 'warn', WARNS[w.kind]), who && el('b', '', who), isNew(w.at) && el('mark', '', 'New'), age(w.at)], el('span', 'what', w.text), act && go(isGithub(w.url) ? 'Open pull request' : showLabel(person)))
  if (isQuiet(w)) b.classList.add('hush')
  return b
}
function warningRows(all) {
  const ranked = [...all].sort((a, b) => isQuiet(a) - isQuiet(b)), away = ranked.filter(w => w.people.length && w.people.every(isElsewhere)), isShown = isAwayOpen ?? away.length <= 3
  return [...ranked.filter(w => !away.includes(w)).map(warningRow), ...fold('Other chats', away, isShown, () => { isAwayOpen = !isShown }, warningRow)]
}
const ask = () => { report = office.isDemo ? { text: DEMO_DAY, spent: { ...DEMO_SPENT, at: office.data?.now } } : null; if (!office.isDemo) send({ summary: true }) }
// Says whether it was copied; when not, the text is left selected
export async function copy(button, text, shown) {
  try { await navigator.clipboard.writeText(text) } catch {
    // Frames without clipboard access still allow the old way
    const held = document.activeElement, box = el('textarea'); box.value = text; document.body.append(box); box.select(); const isCopied = document.execCommand('copy'); box.remove(); held?.focus({ preventScroll: true })
    if (!isCopied) { getSelection().selectAllChildren(shown); set(button, 'Press ⌘C'); return false }
  }
  set(button, 'Copied'); return true
}
const askSetup = () => { set($('#told'), ''); setup = office.isDemo ? { rows: DEMO_SETUP } : null; if (!office.isDemo) send({ setup: true }) }
// One line in every state, so nothing below jumps when the answer arrives
function drawSetupLine(rows) {
  if (!setup || setup.error) return el('p', 'setup-line', setup ? '' : 'Checking setup…')
  const bad = setup.rows.filter(r => r.state === 'problem'), list = bad.length ? bad : setup.rows.filter(r => r.state === 'unknown')
  if (!list.length) return el('p', 'setup-line', 'Setup check: all fine')
  const first = rows[setup.rows.indexOf(list[0])]; first.tabIndex = -1
  const line = press('setup-line', `Setup check: ${list.length} ${bad.length ? 'to fix' : 'could not be checked'}: ${list.map(r => r.title).join(', ')}`, () => { first.scrollIntoView({ block: 'nearest' }); first.focus() }); line.title = line.textContent; line.dataset.role = 'setup-line'
  return line
}
// What the office found on this machine, one row for each thing it needs
function setupRows() {
  const again = press('act', 'Check again', () => { askSetup(); draw() }), bar = el('div', 'bar'); bar.append(el('h2', '', 'Check setup'), again); again.dataset.role = 'again'
  const found = (setup?.rows || []).map(r => {
    const b = row(null, [el('em', r.state, FOUND[r.state]), el('b', '', r.title)], el('span', 'what', r.found), r.fix && el('span', 'ctx', r.fix))
    b.classList.add('full', 'setup'); return b
  })
  const top = [drawSetupLine(found), ...drawChoices(), ...drawShowRows(), bar]
  if (!setup) return [...top, el('p', 'empty', 'Checking…')]
  if (setup.error) return [...top, el('p', 'empty', 'Could not check: ' + setup.error)]
  return [...top, ...found]
}
function prRows(prs) {
  const done = prs.filter(isDone), rows = prs.slice(0, prs.length - Math.max(0, done.length - PAST)).map(prRow)
  return done.length > PAST ? [...rows, el('p', 'empty', `${done.length - PAST} older not shown`)] : rows
}
// Without gh an empty list would read as none opened
function unreadRow(count) {
  const check = press('act', 'Check setup', () => showTab('setup')), words = `${count} pull request${count === 1 ? '' : 's'} can't be read. The GitHub CLI (gh) may be missing, signed out, or without access to ${count === 1 ? 'it' : 'them'}.`
  const actions = el('span', 'actions'); actions.append(check)
  const b = row(null, [], el('span', 'what', words), actions); b.classList.add('full'); check.dataset.role = 'again'
  return b
}
function todayRows() {
  if (!report) return [el('p', 'empty', EMPTY.today)]
  if (report.error) { const again = el('button', 'act', 'Try again'); again.disabled = office.isStale; again.onclick = () => { ask(); draw() }; return [el('p', 'empty', 'Could not read the day: ' + report.error), again] }
  const bar = el('div', 'bar'), take = el('button', 'act', 'Copy'), again = el('button', 'act', 'Refresh'); take.onclick = () => copy(take, report.text, $('#side pre')); take.dataset.role = 'copy'; again.dataset.role = 'again'; again.disabled = office.isStale; again.onclick = () => send({ summary: true }); bar.append(take, again)
  return [...drawSpent(report.spent), bar, el('pre', '', report.text)]
}

function drawFold(open) {
  const fold = $('#fold'), says = open ? 'Minimize' : 'Open the panel'; fold.title = says; fold.setAttribute('aria-label', says); fold.setAttribute('aria-expanded', open)
  // A tab without a count goes with the panel, so the keyboard moves on to the button
  const held = document.activeElement; $('#side').classList.toggle('folded', !open); if (held?.closest('#side') && !held.offsetParent) fold.focus()
}
function draw() {
  const d = office.data; if (!d) return
  // The list view is the team, and on a small screen it takes the room the panel would open into
  const team = $('#tabs [data-tab=team]'); team.hidden = office.isList; if (office.isList && tab === 'team') tab = 'needs'
  const all = items(d), open = isOpen ?? (!isSheet() || !office.isList && (watched(all.needs).length > 0 || !d.people.length))
  const counts = { needs: watched(all.needs).length, prs: all.prs.filter(p => !isDone(p)).length, warnings: all.warnings.filter(w => !isQuiet(w)).length }
  for (const b of $('#tabs').children) { const t = b.dataset.tab, n = b.querySelector('span'); b.setAttribute('aria-selected', open && t === tab); if (n) { n.hidden = !counts[t]; set(n, String(counts[t])) } }
  const isToggled = $('#body').hidden === open, isSameTab = tab === drawnTab; $('#body').hidden = !open; drawFold(open)
  $('#list').hidden = tab !== 'team'; const box = $('#items'); box.hidden = tab === 'team'
  const list = all[tab], unread = tab === 'prs' && d.prsUnread, key = JSON.stringify([tab, list, unread, tab === 'worktrees' && readTreesState(), tab === 'today' && readSpentState(), tab === 'setup' && d.choices, d.shows, tab === 'needs' && d.ready, report, setup, seenAt, d.selected, d.people.map(p => p.id), isOthersOpen, isAwayOpen, isOlderOpen, isReadyOpen, d.canOpen, office.isDemo, office.isList, office.isStale, (d.home || []).map(h => h.id), [...sent], getResumeAsked(), emptyOffice(d), list && names(all.warnings.flatMap(w => w.people))])
  if (tab !== 'team' && key !== drawn) {
    // Coming from another tab is not the rows moving under the pointer
    const isGuarded = tab === 'needs' || tab === drawnTab && (tab === 'prs' || tab === 'worktrees' || tab === 'today')
    drawn = key; drawnTab = tab; const active = box.contains(document.activeElement) ? document.activeElement : null, held = active?.closest('[data-id]'), at = held ? -1 : [...box.children].indexOf(active)
    const caret = active?.tagName === 'INPUT' ? [active.selectionStart, active.selectionEnd] : null
    const tops = () => new Map([...box.querySelectorAll('.item[data-id]')].map(e => [e.dataset.id, e.offsetTop])), before = tops()
    box.replaceChildren(...tab === 'today' ? todayRows() : tab === 'setup' ? setupRows() : tab === 'worktrees' ? drawTreeRows() : tab === 'needs' ? needRows(list) : unread ? [unreadRow(unread), ...prRows(list)] : list.length ? tab === 'prs' ? prRows(list) : warningRows(list) : [el('p', 'empty', EMPTY[tab])])
    if (isGuarded && before.size && [...tops()].some(([id, y]) => before.get(id) !== y)) movedAt = performance.now()
    if (active && !held && active.dataset.role) box.querySelector(`[data-role="${active.dataset.role}"]`)?.focus()
    else if (at >= 0) box.children[at]?.focus()
    const again = held && box.querySelector(`[data-id="${CSS.escape(held.dataset.id)}"]`), target = again && (active.dataset.role && again.querySelector(`[data-role="${active.dataset.role}"]:not(:disabled)`) || again)
    target?.focus(); if (caret && target?.tagName === 'INPUT') target.setSelectionRange(...caret)
    // A row that left passes the keyboard to the row now at its place, never to a button, so a second Enter answers nothing
    const home = $(`#tabs [data-tab=${tab}]`)
    if (home && held && !again && isSameTab && before.has(held.dataset.id)) { const left = box.querySelectorAll('.item[data-id]'), next = left[Math.min([...before.keys()].indexOf(held.dataset.id), left.length - 1)] || home; if (next.tagName === 'DIV') next.tabIndex = -1; next.focus() }
    passFocus(active, box)
  }
  for (const t of box.querySelectorAll('time')) fillAge(t, d.now)
  watchDecisions()
  if (isToggled) reframe()
}
export const drawPanel = draw
export function showTab(name) {
  closeReader(); closeRecap()
  if (name === 'today' && (tab !== 'today' || !report)) ask(); if (name === 'setup') askSetup()
  // Read when the tab comes into view, not when it is already there
  if (name === 'worktrees' && (tab !== name || $('#body').hidden || !hasTrees())) readTrees(false)
  tab = name; isOpen = true; closeCard(); draw()
}
export function hidePanel() { isOpen = false; draw() }
// Minimized last time; whatever you opened or closed since then wins
export function startFolded() { isOpen ??= false }
// Only the button is kept for next time, and a demo keeps nothing
$('#fold').onclick = () => { const isFolded = !$('#body').hidden; if (isFolded) hidePanel(); else showTab(tab); if (!office.isDemo) send({ remember: { isFolded } }) }
// Nothing typed, sent or summarized crosses between a demo and the real office
export function resetPanel() { closeReader(); resetRecap(); sent.clear(); drafts.clear(); resetResume(); resetTrees(); report = setup = null; if (tab === 'today') ask(); if (tab === 'setup') askSetup(); if (tab === 'worktrees' && !$('#body').hidden) readTrees(false) }
export function takeReport(r) { report = r; draw() }
// Said here, not by the line: a redraw would say it again
export function takeSetup(r) { setup = r; draw(); const line = tab === 'setup' && $('#items .setup-line'); if (line) set($('#told'), line.textContent) }
$('#open-setup').onclick = () => showTab('setup')
let atId = ''
export function nextNeed() {
  showTab('needs'); const rows = [...$('#items').querySelectorAll('.item[data-person]')]; if (!rows.length) return
  const was = rows.findIndex(r => r.dataset.id === atId)
  // When the last one visited has left, the one now at its place is next
  at = (was < 0 ? Math.max(at, 0) : was + 1) % rows.length; atId = rows[at].dataset.id; rows[at].focus(); focusOn(rows[at].dataset.person)
}
for (const b of $('#tabs').children) b.onclick = () => b.getAttribute('aria-selected') === 'true' ? hidePanel() : showTab(b.dataset.tab)
addEventListener('resize', draw)
