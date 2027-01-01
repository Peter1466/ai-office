import { office } from '../../game/demo.mjs'
import { run, post, open, shot, size } from '../bench/browser.mjs'

// A command that has run a full minute says what it is and how long, on the sign, the card, the team and the list
export default async function checkRunning(check) {
  const d = office(12), ago = s => d.now - s * 1000, min = n => ago(n * 60)
  const command = (at, more = {}) => ({ kind: 'terminal', text: 'Run the cart tests', at, id: 'a', state: 'running', peek: { title: 'cart', lines: [], out: [], isShell: true }, ...more })
  d.needs = []; for (const p of d.people) Object.assign(p, { lead: false, blocker: null, proof: null, stopped: null, isMaybeWaiting: false, steps: null, status: 'working', isShellRunning: false, shell: null, task: 'Write the tax tests', now: command(min(4)), lastAction: command(min(4)) })
  const give = (i, extra) => Object.assign(d.people[i], extra), idle = shell => ({ status: 'idle', now: null, isShellRunning: true, shell, lastAction: command(ago(10), { state: 'ok' }) })
  give(0, { lead: true, now: command(min(6), { kind: 'team', text: 'Briefing a teammate', peek: undefined }), blocker: { kind: 'agent', text: 'Waiting for Builder 2', since: min(6), on: ['p1', 'p3'] } })
  give(1, { name: 'Builder 2' }); give(2, { lead: true, steps: { done: 1, total: 5, text: 'Test the cart', left: null }, now: command(min(125)) }); give(3, { now: command(ago(59), { text: 'Build the page' }) })
  give(4, idle({ text: 'Start the demo server', at: min(4) })); give(5, idle({ text: '', at: min(4) })); give(6, idle(null))
  give(7, { blocker: { kind: 'stuck', text: 'This step has run for 12 minutes', since: min(12) } }); give(8, { blocker: { kind: 'you', text: 'Waiting for your answer', since: min(1) } })
  give(9, { now: command(min(4), { kind: 'code', text: 'Editing cart.ts', peek: undefined }) }); give(10, { tool: 'codex', now: command(min(4), { kind: 'team', text: 'Waiting for the team', peek: undefined }) })
  give(11, { now: command(min(4), { kind: 'prod', text: 'Reading orders' }) })
  const signs = () => run(`Object.fromEntries([...document.querySelectorAll('button.tag')].map(t => [t.firstChild.textContent, t.children[1].hidden ? '' : t.children[1].textContent]))`)
  const team = i => run(`document.querySelector('#list [data-id=p${i}] span').textContent`)
  const card = async i => { await run(`document.querySelector('#list [data-id=p${i}]').click(); __step(5)`); return run(`[document.querySelector('#card .doing').textContent, document.querySelector('#card .blocked').hidden ? '' : document.querySelector('#card .blocked').textContent]`) }
  const rows = () => run(`Object.fromEntries([...document.querySelectorAll('#groups button')].map(b => [b.dataset.id, { label: b.getAttribute('aria-label'), does: b.querySelector('.does').textContent, time: b.querySelector('time').textContent }]))`)
  const send = async data => { await post(data); await run('__step(10)') }
  let at
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(d); await run('__step(300)'); at = await signs(); await shot('running-' + name)
    check(`a timed sign stays one short line at ${width}px`, await run(`[...document.querySelectorAll('.tag[data-blocker=work] small')].every(s => s.offsetWidth <= 140 && s.offsetHeight < 20)`))
  }
  await size(1400, 900); await send(d)
  check('a helper in a long command says its age first, then the command', at['Builder 2'] === '4 min · Run the cart tests' && at['Worker 11'] === '4 min · Reading orders')
  check('a lead says hours, without its step number', at['Worker 2'] === '2 h · Run the cart tests' && await run(`[...document.querySelectorAll('button.tag')].some(t => t.firstChild.textContent === 'Worker 2' && !t.children[2].hidden)`))
  check('59 seconds reads as before', at['Worker 3'] === 'Write the tax tests' && await team(3) === 'Build the page')
  check('a background command says how long on its sign', at['Worker 4'] === 'Command still running · 4 min' && at['Worker 5'] === 'Command still running · 4 min' && at['Worker 6'] === 'Background command still running')
  check('a stuck or needs-you sign still wins', at['Worker 7'] === 'Stuck 12m' && at['Worker 8'] === 'Needs you' && at['Worker 0'].startsWith('Waiting for '))
  check('an edit and a wait for the team get no age', at['Worker 9'] === 'Write the tax tests' && await team(9) === 'Editing cart.ts' && await team(10) === 'Waiting for the team')
  check('the team tab names the command and its age', await team(1) === 'Run the cart tests · 4 min' && await team(4) === 'In the background: Start the demo server · 4 min' && await team(5) === 'Background command still running · 4 min' && await team(6) === 'Background command still running')
  const lead = await card(0); await shot('running-card-lead')
  check('a waiting lead says what its helper runs, and keeps the wait age with a digit in the name', lead[1] === 'Waiting for Builder 2 · 6m. Running: Run the cart tests · 4 min')
  check('the card says the command and its age', (await card(1))[0] === 'Run the cart tests · 4 min' && (await card(4))[0] === 'In the background: Start the demo server · 4 min')
  check('a stuck line is not given a second age', (await card(7))[1] === 'This step has run for 12 minutes')
  const later = async ms => { await send({ ...d, now: d.now + ms }); return signs() }
  const soon = await later(1000)
  check('a second later no sign changes but the one that reaches a minute', Object.keys(at).every(n => n === 'Worker 3' || soon[n] === at[n]) && soon['Worker 3'] === '1 min · Build the page')
  const next = await later(60000)
  check('a minute later the age has moved on', next['Builder 2'] === '5 min · Run the cart tests' && next['Worker 4'] === 'Command still running · 5 min' && (await card(1))[0] === 'Run the cart tests · 5 min')
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`); await send(d)
  const row = await rows(); await shot('running-list')
  check('the list names the command aloud, after the time', row.p1.label.startsWith('Builder 2, working, 4 minutes, Run the cart tests, ') && row.p4.label.startsWith('Worker 4, command still running, 4 minutes, Start the demo server, '))
  check('a background row counts from the command, and reads as before', row.p4.time === '4m' && row.p4.does === 'Write the tax tests · Background command still running' && row.p1.does === 'Write the tax tests · Run the cart tests')
  check('a short command or one with no name is not added to the row', !row.p3.label.includes('Build the page') && row.p5.label.startsWith('Worker 5, command still running, 4 minutes, Write the tax tests'))
  await send({ ...d, now: d.now + 500 })
  check('a second later no row is read out differently', Object.entries(await rows()).every(([id, r]) => id === 'p3' || r.label === row[id].label))
  await run(`document.querySelector('#switch').click()`)

  // Steps that are no command, and people whose command must not be timed
  const odd = structuredClone(d), bare = { peek: undefined }, set = (i, extra) => Object.assign(odd.people[i], extra)
  set(0, { blocker: { kind: 'agent', text: 'Waiting for the crew', since: min(6), on: ['p1', 'p3', 'p5', 'p6', 'p7'] } })
  set(1, { now: command(min(5), { text: 'TaskOutput', ...bare }) }); set(2, { blocker: null, now: command(min(5), { text: 'TaskOutput', ...bare }) })
  set(3, { now: command(min(4), { kind: 'prod', isWrite: true }) }); set(5, { status: 'working', isShellRunning: false, shell: null, now: command(min(4)), stopped: 'limit' })
  set(6, { status: 'working', isShellRunning: false, now: command(min(4)), isMaybeWaiting: true }); set(7, { blocker: null, now: command(min(4)), isUnreadable: true, doubt: 'format' })
  set(10, { now: command(min(4), { text: 'Running a command', ...bare }) }); set(11, { blocker: { kind: 'agent', text: 'Waiting for Codex', since: min(6), on: ['p10'] } })
  await send(odd); const plain = await signs(), held = (await card(0))[1]
  check('a tool that is no command keeps its sign and card as they were', plain['Builder 2'] === 'Write the tax tests' && plain['Worker 2'] === '2/5 · Test the cart' && await team(1) === 'TaskOutput' && !held.includes('TaskOutput'))
  check('a Codex command still says its age', plain['Worker 10'] === '4 min · Running a command')
  check('a waiting lead does not say Running twice', (await card(11))[1] === 'Waiting for Codex · 6m. Running: a command · 4 min')
  check('a production write keeps the job on the sign and the warning on the card', plain['Worker 3'] === 'Write the tax tests' && await team(3) === '⚠ Looks like a write on PROD' && (await card(3))[0] === '⚠ Looks like a write on PROD')
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`); await send(odd)
  const halted = await rows()
  check('a stopped, maybe waiting or unreadable chat gets no age', !held.includes('Running') && ['p3', 'p5', 'p6', 'p7'].every(id => !halted[id].label.includes('Run the cart tests')))
  await run(`document.querySelector('#switch').click()`)
}
