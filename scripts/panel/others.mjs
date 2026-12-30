import { office } from '../../game/demo.mjs'
import { hooked, send, run, sleep, post, clicking, text } from '../bench/browser.mjs'
import { openTab, openOffice } from '../bench/panel.mjs'

// An agent known only through Paseo, and an older server
export default async function checkOthers(check) {
  const click = clicking(10)
  await openOffice()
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
}
