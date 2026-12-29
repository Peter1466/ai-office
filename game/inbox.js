// The one panel: what needs you first, then pull requests, warnings, today and the team.
import { $, set, office, names, canChat, openChat, openUrl, isGithub, byTurn, TURN, isDone, watched } from './state.js'
import { show, closeCard } from './hud.js'
import { focusOn, reframe } from './view.js'

const ASKS = { question: 'Question', plan: 'Plan to approve', permission: 'Permission', reply: 'Reply' }
const WARNS = { 'same-file': 'Same file', 'pr-exists': 'PR exists', 'prod-write': 'Prod write', stuck: 'Stuck', failing: 'Failing' }
const EMPTY = { needs: 'Nothing needs you', prs: 'No pull requests yet. Those your agents open show up here, read with the GitHub CLI (gh auth login).', warnings: 'No warnings', today: 'Reading the day…' }
// Merged and closed pull requests pile up, so only the latest of them are listed
const PAST = 10
// What to do when there is nobody to show
const emptyOffice = d => !d.sessions.length ? 'No Claude Code sessions yet. Run claude in any project and your team walks in.' : !d.people.length ? 'This session has ended. Pick another one at the top left.' : ''
const isNarrow = () => innerWidth <= 640

let tab = 'needs', isOpen = null, isOthersOpen = null, drawn = '', report = null, at = -1, seenAt = 0
// A sandboxed frame may refuse storage, then the marker lasts as long as the page
try { seenAt = Number(localStorage.getItem('seenAt')) || 0 } catch { /* no storage */ }
function markSeen() { if (!office.data) return; seenAt = office.data.now; try { localStorage.setItem('seenAt', seenAt) } catch { /* no storage */ } }
addEventListener('blur', markSeen); document.addEventListener('visibilitychange', () => document.hidden && markSeen())

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const items = d => ({ needs: d.needs || [], prs: [...(d.prs || [])].sort(byTurn), warnings: d.warnings || [] })

function row(onClick, meta, ...parts) {
  const b = el(onClick ? 'button' : 'div', 'item'), head = el('span', 'meta'); head.append(...meta.filter(Boolean)); b.append(head, ...parts.filter(Boolean)); if (onClick) b.onclick = onClick
  return b
}
// The time is filled in on every reading, so the rows are only rebuilt when their words change
const age = (since, lead = '') => { const t = el('time'); t.dataset.since = since; t.dataset.lead = lead; return t }
// Minutes, then hours, then days: nobody reads 270 hours
const waited = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 2880 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd' }
const isNew = since => seenAt > 0 && since > seenAt
const go = text => el('span', 'go', text)

function needRow(n) {
  const isChat = canChat(n.agentId), options = n.options.length ? el('span', 'opts') : null
  options?.append(...n.options.map(o => el('span', '', o)))
  const b = row(() => isChat ? openChat(n.agentId) : show(n.person),
    [el('em', 'ask', ASKS[n.kind]), el('b', '', n.who), el('i', '', n.session), isNew(n.at) && el('mark', '', 'New'), age(n.at)],
    el('span', 'what', n.text), n.context && el('span', 'ctx', n.context), options, go(isChat ? 'Open chat' : 'Show at desk'))
  b.dataset.person = n.person; return b
}
// A chat the office does not show has no desk to go to, so without a chat to open it is only read
function otherRow(n) {
  const isChat = canChat(n.agentId), b = row(isChat ? () => openChat(n.agentId) : null,
    [el('em', 'quiet', ASKS[n.kind]), el('b', '', n.session), isNew(n.at) && el('mark', '', 'New'), age(n.at, 'waiting ')], el('span', 'what', n.text), isChat && go('Open chat'))
  b.classList.add('other'); return b
}
function needRows(all) {
  const mine = watched(all), others = all.filter(n => n.isOther), rows = mine.length ? mine.map(needRow) : [el('p', 'empty', emptyOffice(office.data) || EMPTY.needs)]
  if (!others.length) return rows
  const isShown = isOthersOpen ?? others.length <= 3, head = el('button', 'group', 'Other chats'); head.append(el('span', '', String(others.length)))
  head.setAttribute('aria-expanded', isShown); head.onclick = () => { isOthersOpen = !isShown; draw() }
  return [...rows, head, ...isShown ? others.map(otherRow) : []]
}
function prRow(p) {
  const [whose, color] = (!isDone(p) && TURN[p.turn]) || ['', ''], who = whose && el('em', 'turn', whose)
  if (who) who.style.background = color
  const next = isDone(p) ? p.state === 'merged' ? 'Merged' : 'Closed' : p.next || (p.state === 'draft' ? 'Draft' : 'Open')
  const b = row(isGithub(p.url) ? () => openUrl(p.url) : null, [el('b', '', '#' + p.number), who, p.updatedAt && age(p.updatedAt)], el('span', 'what', next), el('span', 'ctx', p.title))
  if (isDone(p)) b.classList.add('past')
  return b
}
function warningRow(w) {
  const person = w.people[0], act = isGithub(w.url) ? () => openUrl(w.url) : person ? () => show(person) : null
  return row(act, [el('em', 'warn', WARNS[w.kind]), el('b', '', names(w.people)), isNew(w.at) && el('mark', '', 'New'), age(w.at)], el('span', 'what', w.text), act && go(isGithub(w.url) ? 'Open pull request' : 'Show at desk'))
}
const ask = () => { report = null; parent.postMessage({ summary: true }, '*') }
async function copy(button, text) {
  try { await navigator.clipboard.writeText(text) } catch {
    // Frames without clipboard access still allow the old way
    const box = el('textarea'); box.value = text; document.body.append(box); box.select(); const isCopied = document.execCommand('copy'); box.remove()
    if (!isCopied) { getSelection().selectAllChildren($('#side pre')); return set(button, 'Press ⌘C') }
  }
  set(button, 'Copied')
}
function prRows(prs) {
  const done = prs.filter(isDone), rows = prs.slice(0, prs.length - Math.max(0, done.length - PAST)).map(prRow)
  return done.length > PAST ? [...rows, el('p', 'empty', `${done.length - PAST} older not shown`)] : rows
}
function todayRows() {
  if (!report) return [el('p', 'empty', EMPTY.today)]
  if (report.error) { const again = el('button', 'act', 'Try again'); again.onclick = () => { ask(); draw() }; return [el('p', 'empty', 'Could not read the day: ' + report.error), again] }
  const bar = el('div', 'bar'), take = el('button', 'act', 'Copy'), again = el('button', 'act', 'Refresh'); take.onclick = () => copy(take, report.text); again.onclick = () => { ask(); draw() }; bar.append(take, again)
  return [bar, el('pre', '', report.text)]
}

function draw() {
  const d = office.data; if (!d) return
  const all = items(d), open = isOpen ?? (!isNarrow() || watched(all.needs).length > 0 || !d.people.length)
  const counts = { needs: watched(all.needs).length, prs: all.prs.filter(p => !isDone(p)).length, warnings: all.warnings.length }
  for (const b of $('#tabs').children) { const t = b.dataset.tab, n = b.querySelector('span'); b.setAttribute('aria-selected', open && t === tab); if (n) { n.hidden = !counts[t]; set(n, String(counts[t])) } }
  const isToggled = $('#body').hidden === open; $('#body').hidden = !open
  $('#list').hidden = tab !== 'team'; const box = $('#items'); box.hidden = tab === 'team'
  const list = all[tab], key = JSON.stringify([tab, list, report, seenAt, isOthersOpen, d.canOpen, emptyOffice(d), list && names(all.warnings.flatMap(w => w.people))])
  if (tab !== 'team' && key !== drawn) {
    drawn = key; const focused = box.contains(document.activeElement) ? [...box.children].indexOf(document.activeElement) : -1
    box.replaceChildren(...tab === 'today' ? todayRows() : tab === 'needs' ? needRows(list) : list.length ? tab === 'prs' ? prRows(list) : list.map(warningRow) : [el('p', 'empty', EMPTY[tab])])
    if (focused >= 0) box.children[focused]?.focus()
  }
  for (const t of box.querySelectorAll('time')) set(t, t.dataset.lead + waited(d.now - t.dataset.since))
  if (isToggled) reframe()
}
export const drawPanel = draw
export function showTab(name) { if (name === 'today' && (tab !== 'today' || !report)) ask(); tab = name; isOpen = true; closeCard(); draw() }
export function hidePanel() { isOpen = false; draw() }
export function takeReport(r) { report = r; draw() }
export function nextNeed() {
  showTab('needs'); const rows = $('#items').querySelectorAll('button.item[data-person]'); if (!rows.length) return
  at = (at + 1) % rows.length; rows[at].focus(); focusOn(rows[at].dataset.person)
}
for (const b of $('#tabs').children) b.onclick = () => b.getAttribute('aria-selected') === 'true' ? hidePanel() : showTab(b.dataset.tab)
addEventListener('resize', draw)
