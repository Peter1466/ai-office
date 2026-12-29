// The light browser check for CI: the built page draws made-up people and its panel opens. node scripts/boot.mjs [project root]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url))
const BROWSERS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']
const CHROME = process.env.CHROME || BROWSERS.find(f => fs.existsSync(f))
if (!CHROME) throw new Error('Chrome was not found: set CHROME to its path')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-boot-'))
const module = fs.readFileSync(path.join(root, 'client/page.ts'), 'utf8')
const file = path.join(tmp, 'page.html')
fs.writeFileSync(file, JSON.parse(module.slice(module.indexOf('= "') + 2, module.lastIndexOf(';'))))

// Linux runners have no graphics card, so WebGL is drawn in software there
const gpu = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const chrome = spawn(CHROME, ['--headless=new', ...gpu, '--window-size=640,400', '--remote-debugging-port=0', `--user-data-dir=${tmp}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
process.on('exit', () => {
  chrome.kill('SIGKILL')
  // Chrome's children can still be writing; a leftover temp folder is not a failed check
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) } catch {}
})
const errors = []
// Already on main: a snow drift in game/christmas.js has NaN points. Remove this once it is fixed
const isKnown = text => text.startsWith('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN')
const report = text => isKnown(text) ? console.log('note  known warning: NaN radius (game/christmas.js)') : errors.push(text)
let step = 'starting Chrome'
const fail = why => { console.log(`FAIL  ${why}`); for (const e of new Set(errors)) console.log('      ' + e.slice(0, 300)); process.exit(1) }
setTimeout(() => fail(`no result after 60 s, while ${step}`), 60_000)

const sleep = ms => new Promise(r => setTimeout(r, ms))
let port
while (!port) { await sleep(100); try { port = fs.readFileSync(path.join(tmp, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { /* starting */ } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const waiting = new Map()
ws.onmessage = e => {
  const m = JSON.parse(e.data)
  if (m.id) return waiting.get(m.id)?.(m)
  if (m.method === 'Runtime.exceptionThrown') report(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') report(m.params.args.map(a => a.value ?? a.description).join(' '))
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') report(m.params.entry.text)
}
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
const run = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true })
  if (r.exceptionDetails) fail(`${step}: ${r.exceptionDetails.exception?.description}`)
  return r.result.value
}
const until = async (label, expression) => { step = `waiting until ${label}`; while (!await run(expression)) { if (errors.length) fail(`page errors before ${label}`); await sleep(200) } console.log(`ok    ${label}`) }

await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false })
// Reduced motion draws seldom, which keeps software rendering quick
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__draws = 0; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const G = WebGL2RenderingContext.prototype, f = G[k]; G[k] = function (...a) { window.__draws++; return f.apply(this, a) } }` })
await send('Page.navigate', { url: 'file://' + file })
await until('the page has loaded', `document.readyState === 'complete' && !!document.querySelector('#tabs')`)

const now = Date.now()
const people = ['working', 'idle', 'waiting'].map((status, i) => ({ id: 'p' + i, lead: i === 0, name: 'Worker ' + i, role: 'executor', task: 'A made-up task', status, now: null, lastAction: null, log: [], model: 'claude-sonnet-5-6', tools: 1, startedAt: now }))
const office = { now, selected: 'all', left: 0, prs: [], needs: [], warnings: [], canOpen: true, sessions: [{ id: 's', name: 'Demo', project: 'demo' }], people }
await run(`postMessage(${JSON.stringify(office)}, '*')`)
await until('the three people have name tags', `['Worker 0', 'Worker 1', 'Worker 2'].every(n => [...document.querySelectorAll('.tag')].some(t => t.firstChild.textContent === n))`)
await until('the 3D view has drawn a frame', `window.__draws > 0`)
step = 'clicking the team tab'
await run(`document.querySelector('#tabs [data-tab=team]').click()`)
await until('the panel opens on the team', `document.querySelector('#tabs [aria-selected=true]')?.dataset.tab === 'team' && document.querySelectorAll('#list > button').length === 3`)
await sleep(500)
if (errors.length) fail('page errors')
console.log('ok    no page or console errors')
process.exit(0)
