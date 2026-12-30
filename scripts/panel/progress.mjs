import { office } from '../../game/demo.mjs'
import { run, post, open, shot, size } from '../bench/browser.mjs'

// Steps are drawn over the head, on the card and in the list; nobody else gets a bar
export default async function checkProgress(check) {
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
