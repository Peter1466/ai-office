import fs from 'node:fs'
import path from 'node:path'
import { office } from '../../game/demo.mjs'
import { out, send, run, post, open, size } from '../bench/browser.mjs'

// Under the name of somebody busy: the job of a teammate, the step of a lead, and nothing over anybody else
export default async function checkWork(check) {
  const line = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}), s = t.children[1]; return s.hidden ? '' : s.textContent })()`)
  const step = { kind: 'code', text: 'Fix the login redirect', at: office(1).now, id: 'a', state: 'running' }, d = office(12), long = 'Research how other shops round the tax on an order'
  d.needs = []; for (const p of d.people) Object.assign(p, { blocker: null, isMaybeWaiting: false, proof: null, stopped: null, status: 'working', now: step, lastAction: step, task: 'Write the tax tests' })
  Object.assign(d.people[0], { lead: true, task: 'Demo shop' }); Object.assign(d.people[1], { lead: false, task: long }); Object.assign(d.people[2], { lead: false, task: 'No task description' })
  Object.assign(d.people[3], { lead: false, status: 'idle', now: null }); Object.assign(d.people[4], { lead: false, status: 'thinking', now: null }); Object.assign(d.people[5], { lead: false, blocker: { kind: 'stuck', since: d.now - 12 * 60000 } })
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await post(d); await run('__step(300)')
    fs.writeFileSync(path.join(out, `work-${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    check(`a work line stays one short line at ${width}px`, await run(`[...document.querySelectorAll('.tag[data-blocker=work] small')].every(s => s.offsetWidth <= 140 && s.offsetHeight < 20)`))
  }
  check('a teammate says its job, a lead or somebody without a job the step', await line('Worker 1') === long && await line('Worker 0') === step.text && await line('Worker 2') === step.text && await line('Worker 4') === 'Write the tax tests')
  check('somebody on a break says nothing, and being stuck comes first', await line('Worker 3') === '' && (await line('Worker 5')).startsWith('Stuck'))
  await size(1400, 900)
}
