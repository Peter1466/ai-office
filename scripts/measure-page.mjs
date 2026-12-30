// Measures the page on made-up people (Mac with Apple silicon only), one checkout after the other in turns. node scripts/measure-page.mjs <root[,root]> [rounds=1] [scenario,...] [seconds=8]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { office } from '../game/demo.mjs'
import { printProfile } from './bench/profile.mjs'

const here = fileURLToPath(new URL('..', import.meta.url))
const [roots = here, rounds = '1', only = '', seconds = '8'] = process.argv.slice(2), isProfile = !!process.env.PROFILE
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const counting = `(() => {
  const n = window.__n = { draws: 0, frames: 0, uploads: 0, live: 0, firstAt: 0 }; let inFrame = false
  const G = WebGL2RenderingContext.prototype
  for (const [k, d] of [['createBuffer', 1], ['deleteBuffer', -1], ['createTexture', 1], ['deleteTexture', -1]]) { const f = G[k]; G[k] = function (...a) { n.live += d; return f.apply(this, a) } }
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = G[k]; G[k] = function (...a) { n.draws++; inFrame = true; return f.apply(this, a) } }
  for (const k of ['texImage2D', 'texSubImage2D']) { const f = G[k]; G[k] = function (...a) { n.uploads++; return f.apply(this, a) } }
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = f => raf(t => { inFrame = false; f(t); if (inFrame) { n.frames++; if (window.__n.isFed) n.firstAt ||= performance.now() } })
})()`
async function makePage(root) {
  const { outputFiles } = await build({ entryPoints: [path.join(root, 'game/main.js')], bundle: true, minify: !isProfile, format: 'iife', write: false, legalComments: 'none', nodePaths: [path.join(here, 'node_modules')] })
  const game = outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  return fs.readFileSync(path.join(root, 'office.html'), 'utf8').replace('<script>/*GAME*/', () => `<script>${counting}</script><script>${game}`)
}
const pages = await Promise.all(roots.split(',').map(async root => ({ name: path.basename(path.resolve(root)), html: await makePage(root) })))
const server = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': 'sandbox allow-scripts' }).end(pages[Number(request.url[1])]?.html))
await new Promise(done => server.listen(0, '127.0.0.1', done))

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-measure-'))
const chrome = spawn(CHROME, ['--headless=new', ...process.platform === 'darwin' ? ['--use-angle=metal'] : [], '--enable-gpu', '--window-size=1100,900', '--js-flags=--expose-gc', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
process.on('exit', () => { chrome.kill('SIGKILL'); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch {} })
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))
const sleep = ms => new Promise(done => setTimeout(done, ms))
let port; while (!port) { await sleep(100); try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { /* starting */ } }
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(done => ws.onopen = done)
let id = 0, loaded = () => {}; const waiting = new Map(), errors = new Set()
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) waiting.get(m.id)?.(m); else if (m.method === 'Page.loadEventFired') loaded(); else if (m.method === 'Runtime.exceptionThrown') errors.add(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text) }
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => { waiting.delete(m.id); m.error ? no(new Error(method + ': ' + m.error.message)) : ok(m.result) }); ws.send(JSON.stringify({ id, method, params })) })
const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value
const metric = async name => (await send('Performance.getMetrics')).metrics.find(m => m.name === name).value
// CPU seconds, instructions and energy of this browser's own processes, the graphics one apart. Seconds depend on how fast
// the processor happens to run while others use it; instructions hardly do
const READER = `import ctypes, sys
lib = ctypes.CDLL('/usr/lib/libproc.dylib')
for pid in sys.argv[1:]:
    # rusage_info_v6 of sys/resource.h as 64 bit numbers: times in ticks of 125/3 ns, instructions, nanojoules, wake-ups
    raw = (ctypes.c_uint64 * 64)()
    if lib.proc_pid_rusage(int(pid), 6, ctypes.byref(raw)) == 0: print(pid, (raw[2] + raw[3]) * 125 // 3, raw[31], raw[42], raw[4] + raw[5])`
function readCpu() {
  const sum = { gpu: [0, 0, 0, 0], page: [0, 0, 0, 0] }, kinds = new Map()
  for (const line of execFileSync('ps', ['-axo', 'pid=,command=']).toString().split('\n')) if (line.includes(profile)) kinds.set(line.trim().split(' ')[0], line.includes('--type=gpu-process') ? 'gpu' : 'page')
  for (const line of execFileSync('python3', ['-c', READER, ...kinds.keys()]).toString().trim().split('\n')) { const [pid, ...values] = line.split(' ').map(Number); values.forEach((v, i) => { sum[kinds.get(String(pid))][i] += v }) }
  return sum
}
await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable'); if (isProfile) await send('Profiler.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 2, mobile: false })

const START = Date.now() - 14 * 60_000
let tick = 0
// The made-up office at this moment: somebody busy starts another step every third second, or as often as is said
function makeReading(count, { isWorking = true, isList = false, every = 3 } = {}) {
  const data = office(count, false, START), now = Date.now(), kinds = ['code', 'terminal', 'read']
  tick++
  data.needs = data.needs.filter(n => !n.isOther); data.now = now
  for (const [i, p] of data.people.entries()) {
    if (!isWorking) { Object.assign(p, { status: 'idle', now: null, blocker: null }); p.lastAction = { ...p.lastAction, state: 'ok' }; continue }
    p.status = ['working', 'working', 'thinking', 'working', 'thinking'][i % 5]; p.blocker = null
    const step = Math.floor((tick + i * 5) / every), act = { ...p.lastAction, id: `${p.id}-${step}`, kind: kinds[step % 3], text: `Step ${step} of worker ${i}`, at: now - ((tick + i * 5) % every) * 1000, state: 'running' }
    p.now = p.status === 'working' ? act : null; p.lastAction = act; p.tools = step
    p.log = Array.from({ length: 40 }, (_, k) => ({ ...act, id: `${p.id}-${step - 39 + k}`, peek: undefined, state: k < 39 ? 'ok' : 'running' }))
  }
  return { ...data, needs: isWorking ? data.needs : [], isList }
}
const feed = async data => { await run(`__n.isFed = true; postMessage(${JSON.stringify(data)}, '*')`) }
const SCENARIOS = {
  '1 working': { count: 1 }, '8 working': { count: 8 }, '25 working': { count: 25 },
  '8 steady': { count: 8, every: 18 }, '8 still': { count: 8, isWorking: false }, '8 list': { count: 8, isList: true }, '25 list': { count: 25, isList: true },
  '8 behind': { count: 8, isBehind: true }, '8 hidden': { count: 8, isHidden: true }, '8 card open': { count: 8, isCard: true }, 'reduced motion': { count: 8, isReduced: true },
}
async function open(index) { const load = new Promise(done => loaded = done); await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${index}?${Math.random()}` }); await load }
async function measure(index, { count, isBehind, isHidden, isCard, isReduced, ...how }) {
  await send('Emulation.setEmulatedMedia', { features: isReduced ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [] })
  await open(index); await feed(makeReading(count, how))
  if (isBehind) await run(`postMessage({ isBehind: true }, '*')`)
  if (isHidden) await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`)
  // A view nobody sees is given nothing, and one behind another app a reading every 5 seconds
  const feeder = isHidden ? null : setInterval(() => feed(makeReading(count, how)).catch(() => {}), isBehind ? 5000 : 1000)
  await sleep(4000); if (isCard) await run(`document.querySelector('#list [data-id=p1]').click()`); await sleep(3000)
  await run('gc(); __n.draws = __n.frames = __n.uploads = 0'); if (isProfile) await send('Profiler.start')
  const cpu = readCpu(), names = ['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'TaskDuration', 'LayoutCount'], was = await Promise.all(names.map(metric)), from = performance.now()
  await sleep(Number(seconds) * 1000)
  const lasted = (performance.now() - from) / 1000, n = await run('({ ...__n })'), is = await Promise.all(names.map(metric)), after = readCpu()
  if (isProfile) printProfile((await send('Profiler.stop')).profile, Number(seconds))
  clearInterval(feeder)
  const [script, layout, style, task, layouts] = is.map((v, i) => (v - was[i]) / lasted)
  const [times, instructions, energy, wakes] = ['page', 'gpu'].map(k => after[k].map((v, i) => (v - cpu[k][i]) / lasted)).reduce((a, b) => a.map((v, i) => [v, b[i]]))
  return { 'frames/s': n.frames / lasted, 'draws/frame': n.draws / (n.frames || 1), 'uploads/s': n.uploads / lasted, 'layouts/s': layouts, 'script %': script * 100, 'layout+style %': (layout + style) * 100, 'main thread %': task * 100, 'cpu %': (times[0] + times[1]) / 1e7, 'page Minstr/s': instructions[0] / 1e6, 'gpu process Minstr/s': instructions[1] / 1e6, 'all Minstr/s': (instructions[0] + instructions[1]) / 1e6, 'cpu mW': (energy[0] + energy[1]) / 1e6, 'wakes/s': wakes[0] + wakes[1] }
}
// From the start of loading to the first picture with people in it
async function measureStart(index) {
  await send('Emulation.setEmulatedMedia', { features: [] })
  await open(index); await feed(makeReading(8)); let at = 0
  while (!(at = await run('__n.firstAt'))) await sleep(20)
  const { t, script } = await run(`(() => { const e = performance.getEntriesByType('navigation')[0]; return { t: e.domContentLoadedEventEnd - e.responseEnd, script: __n.firstAt } })()`)
  return { 'page ready ms': t, 'first picture ms': script, 'heap MB': await metric('JSHeapUsedSize') / 1e6 }
}
// An hour of readings, given as fast as the page takes them
async function measureGrowth(index) {
  await open(index); await feed(makeReading(8)); await sleep(2000)
  const look = async () => { await run('gc(); gc()'); return { heap: await metric('JSHeapUsedSize') / 1e6, nodes: await metric('Nodes'), listeners: await metric('JSEventListeners'), gpu: await run('__n.live') } }
  // Made inside the page: the browser keeps every reading handed to it from here, and the page would seem to grow
  await run(`window.__feed = (base => async from => {
    for (let i = from; i < from + 900; i++) {
      const data = structuredClone(base); data.now += i * 1000
      for (const p of data.people) { p.tools = i; p.log.forEach((e, k) => { e.id = p.id + '-' + (i + k) }); if (p.now) p.now.id = p.id + '-' + (i + 39) }
      postMessage(data, '*'); await new Promise(done => setTimeout(done, i % 90 ? 0 : 150))
    }
  })(${JSON.stringify(makeReading(8))}); 0`)
  const rows = [await look()]
  for (let part = 0; part < 4; part++) {
    await run(`__feed(${part * 900})`)
    await sleep(500); rows.push(await look())
  }
  return Object.fromEntries(rows.flatMap((r, i) => [[`heap MB ${i * 15}m`, r.heap], [`nodes ${i * 15}m`, r.nodes], [`listeners ${i * 15}m`, r.listeners], [`gpu objects ${i * 15}m`, r.gpu]]))
}
const MORE = { start: measureStart, growth: measureGrowth }, wanted = only ? only.split(',') : [...Object.keys(SCENARIOS), 'start'], seen = new Map()
for (let round = 0; round < Number(rounds); round++) for (const name of wanted) for (const index of pages.keys()) {
  const row = await (MORE[name] ? MORE[name](index) : measure(index, SCENARIOS[name])), key = `${name} | ${pages[index].name}`
  if (!seen.has(key)) seen.set(key, []); seen.get(key).push(row)
}
const middle = list => list.sort((a, b) => a - b)[list.length >> 1], tidy = v => Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1)
for (const [key, rows] of seen) console.log(key.padEnd(28), Object.keys(rows[0]).map(k => { const all = rows.map(r => r[k]), mid = middle(all); return `${k} ${tidy(mid)}${all.length > 1 ? ` (${tidy(all[0])}-${tidy(all.at(-1))})` : ''}` }).join(' · '))
console.log(errors.size ? 'PAGE ERRORS: ' + [...errors].slice(0, 3).join('\n') : 'no page errors')
ws.close(); process.exit(errors.size ? 1 : 0)
