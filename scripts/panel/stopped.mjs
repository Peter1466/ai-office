import { office } from '../../game/demo.mjs'
import { hooked, run, projects, post, visit, open, shot, sizedAt, clicking, text } from '../bench/browser.mjs'

// A turn that did not finish is said everywhere, and never shown as finished
export default async function checkStopped(check) {
  const click = clicking(10)
  const size = sizedAt(2)
  const halted = () => { const d = projects(); d.ready = []; Object.assign(d.people[6], { stopped: 'limit', status: 'done', blocker: null }); Object.assign(d.people[10], { stopped: 'error', status: 'idle', blocker: null, isShellRunning: false }); return d }
  const sign = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}); return t.dataset.status + '|' + (t.children[1].hidden ? '' : t.children[1].textContent) })()`)
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); const data = halted(); await post(data); await run('__step(30)')
  check('the sign says why it stopped', await sign(data.people[6].name) === 'stopped|Stopped: usage limit' && await sign(data.people[10].name) === 'stopped|Stopped: the provider failed')
  const signedOut = halted(); signedOut.people[6].stopped = 'login'; await post(signedOut); await run('__step(10)'); check('a signed-out chat says so', await sign(data.people[6].name) === 'stopped|Stopped: could not sign in'); await post(data); await run('__step(10)')
  const gone = halted(), who = gone.people[6]; who.stopped = 'model'
  gone.needs = [{ ...office(12).needs[0], id: 'st-model', person: who.id, isOther: false, isOld: false, kind: 'stopped', text: 'That model is not available.', context: '', options: [], answer: 'none', isOffer: false, canDismiss: true, resume: null }]
  await post(gone); await run('__step(10)'); const label = await sign(who.name); await click('#tabs [data-tab=needs]')
  check('a chat without its model says so, and offers no Continue', label === 'stopped|Stopped: model not available' && (await text('#items [data-id=st-model]')).includes('That model is not available.') && await run(`!document.querySelector('#items [data-id=st-model] [data-role=resume]')`))
  await click('#tabs [data-tab=team]'); await click('#list [data-id=p6]'); check('and its card says the same', await text('#card em') === 'Stopped: model not available'); await click('#card .close'); await post(data); await run('__step(10)')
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
