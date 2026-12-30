// The short film for the README and posts, drawn frame by frame from made-up data. node scripts/bench.mjs video [project root] [output folder]
// EVERY=30 FROM=4 TO=8 keeps only some pictures, to look at a scene before making all of it. The MP4 needs a Mac with Swift.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { showcase } from '../game/demo.mjs'
import { packWebp } from './webp.mjs'

const FPS = 30, LENGTH = 21.5, WIDTH = 1120, HEIGHT = 630, SCALE = 1920 / WIDTH
const { EVERY = 1, FROM = 0, TO = LENGTH } = process.env
const ASKED = 4.6, CLICKED = 10.4, ANSWERED = 11.2, OPENED = 13.8, CLOSING = 18.5
const CAPTIONS = [[-1, 4.3, 'All your agents in one office'], [4.8, 8.6, 'One of them needs you'], [8.8, 13.3, 'Answer it right here'], [14, 18.4, 'Progress, checks and tokens']]
// Seconds, who or what is in the middle, how far away the camera is, and its turn
const SHOTS = [[0, 'room', 19.5, .02], [4.2, 'room', 19.5, .02], [6.4, 'bell', 15.5, .06], [13.2, 'bell', 15.5, .06], [15, 'lead', 10.5, .05], [18.4, 'lead', 10.5, .05], [LENGTH, 'lead', 10.5, .05]]
// Where the pointer is: seconds and what it is on
const POINTER = [[8.4, 'rest'], [10, 'answer'], [11.3, 'answer'], [12.2, 'rest']]
// What is pointed out on the card
const MARKS = [[14.9, 16.1, '.progress'], [16.1, 17.2, '.proof,.review'], [17.2, 18.4, '.context']]

// Looks come from the id: these differ, and short hair leaves the Codex hoodies in sight
const IDS = { 0: 'p0-10000', 1: 'p1-1m', 2: 'p2-10340', 3: 'p3-1m', 4: 'p4-4220', 6: 'p6-6016', 7: 'p7-5858', 9: 'p9-2877' }

// What the office reads at each moment: everyone busy, one question, then its answer
function readOffice(now, t) {
  const d = showcase(now - 14 * 60000), lead = d.people[0]
  const jobs = { p0: 'Editing src/checkout/page.js', p1: 'Editing src/cart/total.js', p2: 'Editing src/ui/empty.css', p3: 'Editing src/cart/guest.js', p4: 'Editing test/checkout.test.js', p6: 'Editing docs/checkout.md', p7: 'Editing src/api/stock.js', p9: 'Editing src/api/orders.js' }
  d.people = d.people.filter(p => jobs[p.id]); d.prs = d.prs.slice(0, 5); d.home = []; d.ready = []; d.answers = []; d.warnings = []; d.choices.on.notify = undefined
  const question = d.needs.find(n => n.id === 'n3'), isAsking = t >= ASKED && t < ANSWERED
  for (const p of d.people) {
    Object.assign(p, { status: 'working', blocker: null, stopped: undefined, answer: undefined, now: { id: 'now' + p.id, kind: 'code', text: jobs[p.id], state: 'running', at: now - 20000 - t * 1000, peek: { title: jobs[p.id].slice(8), lines: CODE, out: [] } }, log: [], proof: p.id === 'p0' ? p.proof : null })
    p.lastAction = p.now
  }
  Object.assign(d.people.find(p => p.id === 'p9'), { task: 'Build the orders API' }); Object.assign(d.people.find(p => p.id === 'p7'), { tool: 'codex', name: 'GPT-6 Verifier', model: 'gpt-6-astra', task: 'Check the stock API' })
  Object.assign(d.people.find(p => p.id === 'p3'), { task: 'Guest carts' })
  Object.assign(lead, { role: 'Team lead', model: 'claude-opus-5-6', recall: null, canAskCodex: false, steps: { done: t < 15.4 ? 2 : 3, total: 5, text: t < 15.4 ? 'Put the parts together' : 'Test it in the browser', left: { min: 8 * 60000, max: 15 * 60000 } } })
  d.needs = isAsking ? [{ ...question, text: 'Keep the cart when a guest comes back?', context: 'Members already keep theirs.', options: ['Keep it 7 days', 'Start empty'], descriptions: ['The same cart waits', 'A clean start'], at: now }] : []
  if (isAsking) Object.assign(d.people.find(p => p.id === 'p3'), { status: 'waiting', now: null, blocker: { kind: 'you', text: 'Waiting for your answer', since: now } })
  return JSON.parse(JSON.stringify(d).replace(/"p(\d+)"/g, (all, n) => `"${IDS[n] || 'p' + n}"`))
}

const CODE = [' export function Checkout({ cart }) {', '-  const total = cart.total', '+  const total = readTotal(cart)', '   return <Page total={total} />', ' }']

const STYLE = `
#side{zoom:1.25}#card{zoom:1.2;max-height:calc(100% - 24px)}
#card .files,#card ol,#head,#bottom,.tag.you,.tag.nabil,#fold{display:none!important}
#film{position:fixed;inset:0;z-index:9999999;pointer-events:none;font-family:ui-rounded,"SF Pro Rounded","Avenir Next",system-ui,sans-serif}
#film .say{position:absolute;left:28px;bottom:28px;max-width:var(--most,none);padding:13px 28px 15px;border-radius:22px;background:#17302eee;color:#fffdf8;font-size:44px;line-height:1.1;font-weight:800;letter-spacing:-.5px;box-shadow:0 10px 30px #0005}
#film .who{position:absolute;left:28px;top:24px;display:flex;gap:10px}
#film .who b{display:flex;align-items:center;gap:10px;padding:8px 18px 9px;border-radius:99px;background:#fffdf8;color:#1f2d2c;font-size:24px;box-shadow:0 4px 14px #0003}
#film .who b:before{content:"";width:18px;height:18px;border-radius:50%;background:var(--c)}
#film .end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#17302ef5;color:#fffdf8;text-align:center}
#film .end img{width:120px;height:120px;border-radius:28px}#film .end h1{margin:18px 0 4px;font-size:92px;line-height:1;letter-spacing:-2px}
#film .end p{margin:12px 0 0;font-size:38px;font-weight:700}#film .end small{margin-top:16px;font-size:26px;font-weight:600;color:#ffd66b}
#film svg{position:absolute;left:0;top:0;width:44px;height:44px;filter:drop-shadow(0 3px 5px #0006)}
#film .frame{position:absolute;border:4px solid #f2b632;border-radius:14px;box-shadow:0 0 0 3px #f2b63240}
#film .ring{position:absolute;left:-30px;top:-30px;width:60px;height:60px;border-radius:50%;border:5px solid #f2b632}`

// Runs in the page: moves its clock, its camera and what is written over it
function setUpFilm({ captions, shots, pointer, lead, marks, clicked, closing, icon, style }) {
  const { camera, orbit, letGo, workers, office } = window.__film, clamp = v => Math.max(0, Math.min(1, v)), ease = v => { v = clamp(v); return v * v * v * (v * (v * 6 - 15) + 10) }
  const film = document.createElement('div'); film.id = 'film'
  film.innerHTML = `<div class="who"><b style="--c:#e8743b">Claude Code</b><b style="--c:#1b1d22">Codex</b></div>${captions.map(c => `<div class="say" ${c[2].length > 25 && c[0] > 5 ? 'style="--most:480px"' : ''}>${c[2]}</div>`).join('')}<div class="frame"></div><div class="ring"></div><svg viewBox="0 0 24 24"><path d="M4 2l15 11.5-7 .8 4 7-3 1.7-4-7.2-5 4.700z" fill="#fff" stroke="#17302e" stroke-width="1.6" stroke-linejoin="round"/></svg><div class="end"><img src="${icon}"><h1>AI Office</h1><p>Free and open source for Paseo</p><small>Claude Code and Codex, in one place</small></div>`
  const css = document.createElement('style'); css.textContent = style; document.head.append(css); document.body.append(film)
  const [who, frame, says, ring, arrow, end] = [film.querySelector('.who'), film.querySelector('.frame'), [...film.querySelectorAll('.say')], film.querySelector('.ring'), film.querySelector('svg'), film.querySelector('.end')]
  const place = (list, t) => { let i = 0; while (i < list.length - 2 && t >= list[i + 1][0]) i++; return [list[i], list[i + 1], ease((t - list[i][0]) / (list[i + 1][0] - list[i][0]))] }
  const middle = id => id === 'room' ? { x: 0, y: .6, z: office.room.D / 2 - .3 } : id === 'bell' ? { x: -.4, y: .8, z: office.room.D - 4.7 } : { x: workers.get(lead).desk.seat.x, y: 1, z: workers.get(lead).desk.seat.z }
  function aim(t) {
    const [a, b, u] = place(shots, t), from = middle(a[1]), to = middle(b[1]), mix = (p, q) => p + (q - p) * u
    const far = mix(a[2], b[2]), turn = -.615 + mix(a[3], b[3]), up = .62
    // The panel covers the right side, so what matters is kept left of it
    const right = far * Math.tan(camera.fov * Math.PI / 360) * camera.aspect * .33
    letGo(); orbit.target.set(mix(from.x, to.x) + Math.cos(turn) * right, mix(from.y, to.y), mix(from.z, to.z) - Math.sin(turn) * right)
    camera.position.set(orbit.target.x + Math.sin(turn) * Math.cos(up) * far, orbit.target.y + Math.sin(up) * far, orbit.target.z + Math.cos(turn) * Math.cos(up) * far)
  }
  const spotOf = name => { const b = name === 'answer' && document.querySelector('#items .opts button')?.getBoundingClientRect(); if (b) spotOf.last = [b.left + b.width * .6, b.top + b.height * .6]; return name === 'answer' ? spotOf.last || [900, 200] : [690, 470] }
  function write(t) {
    says.forEach((s, i) => { const [on, off] = captions[i], u = Math.min(ease((t - on) / .4), ease((off - t) / .3)); s.style.opacity = u; s.style.transform = `translateY(${(1 - u) * 14}px)` })
    who.style.opacity = ease((4.9 - t) / .4)
    const isShown = t > pointer[0][0] && t < pointer.at(-1)[0], [a, b, u] = place(pointer, t), p = spotOf(a[1]), q = spotOf(b[1]), x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u, tap = (t - clicked) / .5
    arrow.style.opacity = isShown ? Math.min(ease((t - pointer[0][0]) / .3), ease((pointer.at(-1)[0] - t) / .3)) : 0
    arrow.style.transform = `translate(${x - 7}px,${y - 4}px) scale(${Math.abs(t - clicked) < .12 ? .86 : 1})`
    ring.style.opacity = tap > 0 && tap < 1 ? 1 - tap : 0; ring.style.transform = `translate(${x}px,${y}px) scale(${.3 + tap})`
    const mark = marks.find(m => t >= m[0] && t < m[1]), rows = mark ? [...document.querySelectorAll(mark[2].split(',').map(m => '#card ' + m).join())].map(e => e.getBoundingClientRect()).filter(b => b.width) : []
    frame.style.opacity = rows.length ? Math.min(ease((t - mark[0]) / .25), ease((mark[1] - t) / .2)) : 0
    if (rows.length) Object.assign(frame.style, { left: rows[0].left - 8 + 'px', width: rows[0].width + 16 + 'px', top: rows[0].top - 4 + 'px', height: rows.at(-1).bottom - rows[0].top + 8 + 'px' })
    const last = ease((t - closing) / .7); end.style.opacity = last; end.style.visibility = last ? '' : 'hidden'; for (const e of end.children) e.style.opacity = ease((t - closing - .4) / .6)
  }
  // CSS moves on the real clock, so each movement is stopped and turned by hand
  const seen = new WeakSet()
  function turnCss(ms) {
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; continue }
      const total = a.effect.getComputedTiming().endTime
      if (a.currentTime + ms >= total) a.finish(); else a.currentTime += ms
    }
  }
  const ms = 1000 / 30
  window.__film.go = t => { aim(t); dispatchEvent(new Event('wheel')); __step(1, ms); write(t); document.body.offsetWidth; turnCss(ms) }
}

export async function makeFilm({ send, run, post, visit, html, game, root, out, here }) {
  const contents = "import './main.js'; import { camera, orbit, letGo } from './view.js'; import { office, workers } from './state.js'; window.__film = { camera, orbit, letGo, office, workers }"
  // Without the Christmas decorations, so the film stays good after the holidays
  const plain = { name: 'plain', setup: b => b.onLoad({ filter: /christmas\.js$/ }, a => ({ contents: fs.readFileSync(a.path, 'utf8').replace('CHRISTMAS = true', 'CHRISTMAS = false'), loader: 'js' })) }
  const code = (await build({ stdin: { contents, resolveDir: path.join(root, 'game') }, bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none', plugins: [plain], nodePaths: [path.join(here, 'node_modules')] })).outputFiles[0].text
  const safe = text => text.replace(/<\/script/gi, '<\\/script'), page = path.join(out, 'film.html'), frames = path.join(out, 'frames')
  fs.writeFileSync(page, html.replace(safe(game), () => safe(code))); fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames)
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false })
  await visit('file://' + page + '#virtual'); await run('__step(2)')
  const read = async t => post(readOffice(await run('Date.now()'), t))
  await read(0); await run('__step(900)')
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'icon.png'), 'base64')
  await run(`(${setUpFilm})(${JSON.stringify({ captions: CAPTIONS, shots: SHOTS, pointer: POINTER, marks: MARKS, lead: IDS[0], clicked: CLICKED, closing: CLOSING, icon, style: STYLE })})`)
  await run('for (let i = 0; i < 60; i++) __film.go(0)')
  const total = Math.round(LENGTH * FPS), at = s => Math.round(s * FPS)
  for (let i = 0; i < total; i++) {
    const t = i / FPS
    if (i === at(CLICKED)) await run(`document.querySelector('#items .opts button').click()`)
    if (i === at(CLICKED + .35)) await post({ answered: { key: 'need:n3', status: 'sent' } })
    if (i === at(OPENED)) await run(`document.querySelector('#list [data-id=${IDS[0]}]').click()`)
    if (i % FPS === 0 || i === at(ASKED) || i === at(ANSWERED)) await read(t)
    await run(`__film.go(${t})`)
    if (t < FROM || t > TO || i % EVERY) continue
    const { data } = await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
    fs.writeFileSync(path.join(frames, String(i).padStart(4, '0') + '.png'), Buffer.from(data, 'base64'))
  }
  if (EVERY != 1 || FROM != 0 || TO != LENGTH) return
  execFileSync('swift', [path.join(here, 'scripts/video.swift'), frames, path.join(out, 'ai-office.mp4'), String(FPS), '2700000'], { stdio: 'inherit' })
  const picks = fs.readdirSync(frames).sort().filter((_, i) => i % 2 === 0).map(name => [path.join(frames, name), 2000 / FPS])
  await packWebp({ run, picks, file: path.join(out, 'office.webp'), width: 960, height: 540, quality: .4 })
  fs.rmSync(frames, { recursive: true })
}
