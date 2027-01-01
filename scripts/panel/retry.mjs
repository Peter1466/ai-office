import { office } from '../../game/demo.mjs'
import { run, post, open, shot, size } from '../bench/browser.mjs'

// While the API does not answer, the sign, the card, the team and the list say so instead of looking busy
export default async function checkRetry(check) {
  const d = office(12), min = n => d.now - n * 60000
  d.needs = []; for (const p of d.people) Object.assign(p, { lead: false, blocker: null, proof: null, stopped: null, isMaybeWaiting: false, steps: null, status: 'thinking', isShellRunning: false, shell: null, retry: null, task: 'Write the tax tests', now: null, lastAction: { kind: 'code', text: 'Editing cart.ts', at: min(8), id: 'a', state: 'ok' } })
  const retry = (more = {}) => ({ at: min(6), attempt: 7, max: 10, isOffline: false, ...more }), give = (i, extra) => Object.assign(d.people[i], extra)
  give(0, { lead: true, retry: retry() }); give(1, { retry: retry() }); give(2, { retry: retry({ at: d.now - 59000 }) })
  give(3, { retry: retry({ attempt: 0 }) }); give(4, { retry: retry({ max: 0 }) }); give(5, { retry: retry({ isOffline: true }) })
  give(6, { status: 'working', retry: retry(), now: { kind: 'terminal', text: 'Run the cart tests', at: min(4), id: 'b', state: 'running', peek: { title: 'cart', lines: [], out: [], isShell: true } } })
  give(7, { status: 'idle', stopped: 'error', retry: retry() }); give(8, { status: 'waiting', retry: retry() }); give(9, { retry: retry(), blocker: { kind: 'you', text: 'Waiting for your answer', since: min(1) } })
  give(10, { retry: retry(), blocker: { kind: 'stuck', text: 'This step has run for 12 minutes', since: min(12) } }); delete d.people[11].retry
  const home = { id: 'gone', name: 'Gone home', task: 'Write docs', at: min(3), last: 'Report handed in', retry: retry() }; d.home = [home]
  const signs = () => run(`Object.fromEntries([...document.querySelectorAll('button.tag')].map(t => [t.firstChild.textContent, t.children[1].hidden ? '' : t.children[1].textContent]))`)
  const team = i => run(`document.querySelector('#list [data-id=p${i}] span').textContent`)
  const card = async id => { await run(`document.querySelector('#list [data-id=${id}]').click(); __step(5)`); return run(`document.querySelector('#card .doing').textContent`) }
  const rows = () => run(`Object.fromEntries([...document.querySelectorAll('#groups button')].map(b => [b.dataset.id, { label: b.getAttribute('aria-label'), does: b.querySelector('.does').textContent }]))`)
  const send = async data => { await post(data); await run('__step(10)') }
  const FULL = 'The API request failed. Retrying · 6 min (try 7 of 10)', BARE = 'The API request failed. Retrying · 6 min'
  let at
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(d); await run('__step(300)'); at = await signs(); await shot('retry-' + name)
    check(`a retrying sign is one short line, not cut off, at ${width}px`, await run(`[...document.querySelectorAll('.tag small')].filter(s => s.textContent.startsWith('Retrying')).every(s => s.scrollWidth <= s.clientWidth && s.offsetHeight < 20)`))
    await card('p1'); await shot('retry-card-' + name)
    check(`the whole card line fits at ${width}px`, await run(`(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1 && e.getBoundingClientRect().right <= innerWidth)(document.querySelector('#card .doing'))`))
    await run(`document.querySelector('#card .close').click()`)
  }
  await size(1400, 900); await send(d)
  check('the sign says how long, over Thinking and a command age', at['Worker 0'] === 'Retrying · 6 min' && at['Worker 1'] === 'Retrying · 6 min' && Object.values(at).filter(t => t === 'Retrying · 6 min').length >= 7)
  check('under a full minute no age is shown', at[d.people[2].name] === 'Retrying' && await team(2) === 'The API request failed. Retrying (try 7 of 10)')
  check('the card and the team tab say the whole line', await card('p1') === FULL && await team(1) === FULL && await team(0) === FULL)
  check('without both attempt numbers there is no bracket', await team(3) === BARE && await team(4) === BARE)
  check('a network that is down says so', await team(5) === 'No network. Retrying · 6 min' && at[d.people[5].name] === 'Retrying · 6 min')
  check('a long command gives way to the retry', at[d.people[6].name] === 'Retrying · 6 min' && await team(6) === FULL)
  check('stopped, waiting and needing you show nothing of it', [7, 8, 9].every(i => !at[d.people[i].name].includes('Retrying')) && !(await team(7) + await team(8) + await team(9)).includes('Retrying'))
  check('somebody who went home shows nothing of it', !(await card('gone')).includes('Retrying'))
  check('the retry wins over a stuck sign', at[d.people[10].name] === 'Retrying · 6 min')
  check('a reading without the field looks as before', at[d.people[11].name] === 'Write the tax tests' && await team(11) === 'Just did: Editing cart.ts')
  await send({ ...d, now: d.now + 60000 })
  check('a minute later the age has moved on', (await signs())[d.people[1].name] === 'Retrying · 7 min' && await team(1) === FULL.replace('6 min', '7 min'))
  await send({ ...d, needs: [{ tool: 'claude', id: 'p1:q', person: 'p1', agentId: '', who: d.people[1].name, session: 'Demo', kind: 'question', text: 'Which cart?', context: '', options: [], at: min(1), answer: 'none' }] })
  check('a need comes before a retry', !(await team(1)).includes('Retrying') && !(await signs())[d.people[1].name].includes('Retrying'))
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`); await send(d)
  const row = await rows(); await shot('retry-list')
  check('the list row shows and reads out the card line', ['p1', 'p6'].every(id => row[id].label.includes(`, ${FULL}, `) && row[id].does.endsWith(FULL)) && row.p5.label.includes(', No network. Retrying · 6 min, ') && !row.p6.label.includes('Run the cart tests'))
  check('the list says nothing of it for one who stopped, waits or lacks the field', ['p7', 'p8', 'p9', 'p11'].every(id => !row[id].label.includes('Retrying')))
  await size(400, 800); await run('__step(5)'); await shot('retry-list-narrow')
  check('the list has no sideways scroll at 400px', await run(`document.documentElement.scrollWidth <= innerWidth`))
  await run(`document.querySelector('#switch').click()`)
}
