// The headless browser every bench mode and panel part shares: one page, built from the project's own sources
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { office, showcase } from '../../game/demo.mjs'

export const here = fileURLToPath(new URL('../..', import.meta.url))
export const [mode = 'perf', root = here, out = path.join(os.tmpdir(), 'ai-office-bench')] = process.argv.slice(2)
const BROWSERS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']
const CHROME = process.env.CHROME || BROWSERS.find(f => fs.existsSync(f))
if (!CHROME) throw new Error('Chrome was not found: set CHROME to its path')
fs.mkdirSync(out, { recursive: true })

const bundle = await build({ entryPoints: [path.join(root, 'game/main.js')], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })
export const game = bundle.outputFiles[0].text

// Fixed randomness, draw call counting and, for screenshots, a clock that only moves when told to
const harness = `(() => {
  let seed = 5; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const n = window.__n = { draws: 0, frames: 0, uploads: 0, tris: 0, live: 0 }; let inFrame = false, bound = null
  const G = WebGL2RenderingContext.prototype
  for (const [k, d] of [['createBuffer', 1], ['deleteBuffer', -1]]) { const f = G[k]; G[k] = function (...a) { if (d > 0 || a[0]) n.live += d; return f.apply(this, a) } }
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = G[k]; G[k] = function (...a) { n.draws++; inFrame = true; if (window.__skip && !bound) return; return f.apply(this, a) } }
  { const f = G.bindFramebuffer; G.bindFramebuffer = function (target, buffer) { bound = buffer; return f.call(this, target, buffer) } }
  for (const k of ['texImage2D', 'texSubImage2D']) { const f = G[k]; G[k] = function (...a) { n.uploads++; return f.apply(this, a) } }
  const raf = window.requestAnimationFrame.bind(window)
  window.__painted = () => new Promise(done => raf(() => raf(done)))
  if (location.hash !== '#virtual') { window.requestAnimationFrame = f => raf(t => { inFrame = false; f(t); if (inFrame) n.frames++ }); return }
  let queue = [], clock = 1000; const RealDate = Date, START = new RealDate(2026, 0, 15, location.search === '?night' ? 23 : 14, 8, 0).getTime()
  window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(START + clock) } static now() { return START + clock } }
  performance.now = () => clock; window.requestAnimationFrame = f => queue.push(f)
  const timers = []; window.setInterval = f => timers.push(f); window.__timers = () => timers.forEach(f => f())
  window.__step = (frames, ms = 1000 / 30) => { for (let i = 0; i < frames; i++) { window.__skip = ${mode === 'panel'} && i < frames - 1; clock += ms; const q = queue; queue = []; for (const f of q) f(clock) } }
})()`
export const html = fs.readFileSync(path.join(root, 'office.html'), 'utf8').replace('<script>/*GAME*/', () => `<script>${harness}</script><script>/*GAME*/`).replace('/*GAME*/', () => game.replace(/<\/script/gi, '<\\/script'))
fs.writeFileSync(path.join(out, 'bench.html'), html)
// Sandboxed the way the panel's frame is, which blocks forms and storage
export const server = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': 'sandbox allow-scripts' }).end(html))
await new Promise(r => server.listen(0, '127.0.0.1', r))
// The same page with its insides on window, for checks the screen alone cannot make
export const hooked = async () => {
  const contents = "import './main.js'; import { nabil } from './nabil.js'; import { office, workers } from './state.js'; import { player } from './player.js'; import { camera, orbit } from './view.js'; window.__office = { nabil, office, workers, player, camera, orbit }"
  const code = (await build({ stdin: { contents, resolveDir: path.join(root, 'game') }, bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })).outputFiles[0].text
  const page = path.join(out, 'hooked.html'); fs.writeFileSync(page, html.replace(game.replace(/<\/script/gi, '<\\/script'), () => code.replace(/<\/script/gi, '<\\/script'))); return page
}

// A tab of a panel run joins the Chrome its parent started
const joined = process.env.BENCH_CHROME_PORT
export const profile = joined ? '' : fs.mkdtempSync(path.join(os.tmpdir(), 'ao-chrome-'))
// GitHub's machines have no graphics card, so WebGL is drawn in software there, with the flags scripts/boot.mjs uses
const gpu = process.platform === 'darwin' ? ['--use-angle=metal'] : process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
const chrome = joined ? null : spawn(CHROME, ['--headless=new', ...gpu, '--enable-gpu', '--hide-scrollbars', '--window-size=1400,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
// A crash must not leave the browser running
process.on('exit', () => {
  chrome?.kill('SIGKILL')
  if (profile) try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch {}
})
// A bench cut short would leave its browser running
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export let port = joined; for (let i = 0; i < 600 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { /* starting */ } }
const tab = joined ? await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json() : (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
export const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
// A browser or tab that goes away would leave a command waiting for ever
const fail = why => { console.log('FAIL  ' + why); process.exit(1) }
ws.onclose = () => fail('the browser went away')
export const errors = []
let id = 0; const waiting = new Map()
let loaded = () => {}
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Inspector.targetCrashed') fail('the tab crashed'); else if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id) } else if (m.method === 'Page.loadEventFired') loaded(); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text) }
const command = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
// Chrome applies a new size, and says what is on screen, only as it renders, so that is waited for
export const send = async (method, params) => { const result = await command(method, params); if (method === 'Emulation.setDeviceMetricsOverride') await run('window.__painted?.()'); return result }
export const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value
await send('Inspector.enable')
// A tab behind another must still take focus and keys
if (joined) await send('Emulation.setFocusEmulationEnabled', { enabled: true })

// Several sessions at once: each entry is a lead's id and how many teammates it has
export const sessions = (spec, away = []) => {
  const data = office(spec.reduce((n, [, size]) => n + 1 + size, 0)); let i = 0
  for (const [id, size] of spec) for (let k = 0; k <= size; k++) Object.assign(data.people[i++], { id: k ? id + k : id, lead: !k, session: id, name: k ? `${id} mate ${k}` : `${id} lead`, task: 'Session ' + id, blocker: null, status: 'working' })
  data.sessions = spec.map(([id]) => ({ id, name: 'Session ' + id, project: 'demo' })); data.needs = []; data.warnings = []
  data.people = data.people.filter(p => !away.includes(p.id))
  return data
}
// Two projects in two chats, one person at home, for the list view
export const projects = () => {
  const data = showcase(office(1).now - 14 * 60000)
  data.sessions = [{ id: 'p0', name: 'Demo shop', project: 'shop' }, { id: 'p8', name: 'Payments page', project: 'payments' }]
  data.people.forEach((p, i) => { p.session = i < 8 ? 'p0' : 'p8' })
  data.sessions.push({ id: 'gone', name: 'Release notes', project: 'docs-site' })
  data.home = [{ id: 'gone', name: 'Lead · Fable', task: 'Tidy the release notes', agentId: '', at: data.now - 25 * 60000, last: 'Ran the tests', place: { app: 'Terminal', folder: 'docs-site' } }]
  return data
}
// What the page asks of the panel; that it is seen or focused is news, not a request
export const recordRequests = () => run(`window.__sent = []; addEventListener('message', e => { if (!['people', 'marker', 'isSeen', 'isFocused', 'worktrees', 'command', 'read', 'card'].some(k => k in e.data)) __sent.push(JSON.stringify(e.data)) })`)
// Messages arrive in the order posted, so once a marker is back everything before it has been handled
export const delivered = (first = '') => run(`new Promise(ok => { ${first}; addEventListener('message', function done(e) { if (e.data?.marker) { removeEventListener('message', done); window.__painted().then(ok) } }); postMessage({ marker: true }, '*') })`)
export const post = data => delivered(`postMessage(${JSON.stringify(data)}, '*')`), feed = (count, isEmpty) => post(office(count, isEmpty))
export const visit = async url => { const load = new Promise(ok => loaded = ok); await send('Page.navigate', { url }); await load }
export const open = hash => visit(`http://127.0.0.1:${server.address().port}/?${Math.random()}${hash}`)

// A screenshot waits for the colour transitions, which run on the real clock
export const shot = async name => (await sleep(300), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
export const size = (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
export const sizedAt = scale => (width, height) => size(width, height, scale)
export const sent = async () => { await delivered(); return run(`__sent.splice(0).join(' ')`) }
export const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent || ''`)
export const clicking = steps => sel => run(`document.querySelector(${JSON.stringify(sel)}).click()${steps ? `; __step(${steps})` : ''}`)
export const quit = async () => {
  ws.onclose = null; ws.close()
  if (joined) await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`)
}
