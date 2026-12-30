import { office } from '../../game/demo.mjs'
import { send, run, post, size, clicking, sent, text } from '../bench/browser.mjs'
import { openTab, fresh, openOffice } from '../bench/panel.mjs'

// Name tags on small windows, and leads who went home
export default async function checkTags(check) {
  const click = clicking(10)
  await openOffice()
  // On a small window the tags stay out from under the header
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
  // Zoomed out the names crowd together; the one being pointed at stays put, and so do the others
  await post(office(40)); await run('__step(300)')
  for (let i = 0; i < 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 450, deltaX: 0, deltaY: 240 }); await run('__step(8)') }
  await run('__step(120)')
  const count = await run(`document.querySelectorAll('button.tag').length`)
  let tried = 0; const lost = []
  for (let n = 0; n < count; n++) {
    // Where it is with nobody pointing, for pointing at one moves its neighbours
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 895 })
    const spot = await run(`(() => { __step(2); const t = document.querySelectorAll('button.tag')[${n}], r = t.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return document.elementFromPoint(x, y)?.closest('.tag') === t && { x, y } })()`)
    if (!spot) continue
    tried++
    const seen = []
    // The pointer is told again each time, as a browser does after things move under it
    for (let i = 0; i < 4; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x + i % 2 * .5, y: spot.y }); seen.push(await run(`(() => { __step(1); return document.querySelectorAll('button.tag')[${n}].matches(':hover') })()`)) }
    if (seen.includes(false)) lost.push(n)
  }
  check(`a name in a crowd stays under the pointer (${tried} names, ${lost.length} lost)`, tried > 15 && !lost.length)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 895 }); await run('document.querySelector("#fit").click(); __step(300)')
  // A lead who went home has no desk, and is still listed with the chat
  const wentHome = { id: 'gone', name: 'Lead · Opus 5.6', task: 'Old work', agentId: 'agent-gone', at: office(12).now - 600000, last: 'Ran the tests' }
  await post({ ...office(12), left: 1, home: [wentHome] }); await run('__step(10)'); await openTab('team'); await sent()
  check('somebody who went home stays in the team list', (await text('#list [data-id=gone]')).includes('Went home · 10m 0s ago') && (await text('#list [data-id=gone]')).includes('Open chat'))
  await click('#list [data-id=gone]'); check('and their chat can be opened', (await sent()) === '{"open":"agent-gone"}')
  await post({ ...office(12), people: [], needs: [], warnings: [], left: 1, home: [wentHome] }); await run('__step(600)'); await openTab('needs')
  check('everyone gone home is neither an ended session nor a new user', await text('#items .empty') === 'Nothing needs you' && await run(`![...document.querySelectorAll('#items button')].some(b => b.textContent === 'See a demo')`))
}
