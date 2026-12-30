import { office } from '../../game/demo.mjs'
import { run, post, clicking, text } from '../bench/browser.mjs'
import { openTab, sign, openOffice } from '../bench/panel.mjs'

// Codex people and what the office cannot be sure of about them
export default async function checkCodexpeople(check) {
  const click = clicking(10)
  await openOffice()
  const codex = () => {
    const d = office(12)
    for (const i of [1, 3, 9]) Object.assign(d.people[i], { tool: 'codex', cost: undefined })
    Object.assign(d.people[1], { canAskCheck: true })
    Object.assign(d.people[9], { isMaybeWaiting: true })
    Object.assign(d.people[10], { tool: 'codex', isUnreadable: true, status: 'idle', now: null, lastAction: null, log: [], blocker: null, proof: null })
    d.needs.find(n => n.id === 'n3').tool = 'codex'
    const [outside, claude] = d.needs.filter(n => n.isOther && n.kind === 'question')
    Object.assign(outside, { tool: 'codex', answer: 'none', agentId: '', place: { app: 'Terminal', folder: 'api' } })
    Object.assign(claude, { answer: 'none', agentId: '', place: { app: 'Terminal', folder: 'web' } })
    return d
  }
  await post(codex()); await run('__step(900)'); await openTab('needs')
  check('a Codex question says whose it is, and only that one', await run(`[...document.querySelectorAll('#items .item[data-person]')].filter(i => [...i.querySelectorAll('.meta em')].some(e => e.textContent === 'Codex')).map(i => i.dataset.id).join()`) === 'n3')
  check('a guess is not counted as needing you', await text('#tabs [data-tab=needs] span') === '4' && await text('#chips [data-status=waiting]') === '4 need you')
  if (!await run(`!!document.querySelector('[data-id=o1]')`)) await click('#items .group')
  check('a Codex question in a terminal says to answer it there, and a Claude one does not', await text('[data-id=o1] .hint') === 'Answer it in its terminal' && await run(`document.querySelectorAll('#items .hint').length`) === 1)
  await openTab('team')
  check('the team list names the tool only for Codex', (await text('#list [data-id=p1]')).includes('Codex · executor · ') && !(await text('#list [data-id=p0]')).includes('Codex'))
  check('a possible approval is said as a guess', (await text('#list [data-id=p9]')).includes('May be waiting for your OK. Open its chat to check.') && await sign(9) === 'May be waiting')
  check('an unreadable log is said, not shown as a break', (await text('#list [data-id=p10]')).includes("This Codex version writes a log the office can't read yet") && !(await text('#list [data-id=p10]')).includes('On a break') && await sign(10) === 'Log not readable')
  await click('#list [data-id=p1]'); check('the Codex card names it and does not offer to ask for a check', (await text('#card .role')).startsWith('Codex · executor') && await run(`document.querySelector('#card .check').hidden`))
  await click('#card .close'); await click('#list [data-id=p0]'); check('and a Claude card says nothing about tools', !(await text('#card .role')).includes('Codex'))
  await click('#card .close')
}
