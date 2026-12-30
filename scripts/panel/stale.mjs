import { office } from '../../game/demo.mjs'
import { run, recordRequests, post, open, clicking, sent, text } from '../bench/browser.mjs'

// Old news looks old and sends nothing, and a doubt about somebody is said
export default async function checkStale(check) {
  const isOff = sel => run(`document.querySelector(${JSON.stringify(sel)})?.disabled === true`)
  const click = clicking(5), isStale = () => run(`!document.querySelector('#stale').hidden && document.body.classList.contains('stale')`)
  const wait = seconds => run(`__step(${seconds}, 1000); __timers(); __step(3)`), hide = hidden => run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event('visibilitychange'))`)
  const fixable = () => { const d = office(12); Object.assign(d.prs[2], { fix: 'checks' }); d.needs[3].canDismiss = true; Object.assign(d.people[1], { canAskCheck: true }); return d }
  const option = '[data-id=n3] .opts button', reply = '[data-id=n7] .reply button'
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(fixable()); await run('__step(30)'); await sent()
  await wait(14); check('a fresh reading is not called old', !await isStale())
  await post({ error: 'the plugin stopped' }); await run('__step(3)')
  check('after an error the page says when it last read', await isStale() && /^Last read \d+s ago\. What you see may have changed\.$/.test(await text('#stale')))
  check('and nothing can be sent', await isOff(option) && await isOff(reply) && await isOff('[data-id=n7] .drop') && await isOff('#alerts'))
  await sent(); await run(`document.querySelector('[data-id=n7] input').value = 'yes'; document.querySelector('[data-id=n7] input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  check('not even by Enter in a reply box', (await sent()) === '')
  await click('[data-id=n4]'); check('a chat can still be opened', (await sent()) === '{"open":"agent-4"}')
  await click('#tabs [data-tab=prs]'); check('a pull request cannot be asked to be fixed', await isOff('#items .check'))
  await click('#tabs [data-tab=team]'); await click('#list [data-id=p1]'); check('nor a check asked for', await isOff('#card .check'))
  await click('#card .close'); await post(fixable()); await run('__step(10)'); await click('#tabs [data-tab=needs]'); await run('__step(30)')
  check('the next reading turns it all back on', !await isStale() && !await isOff(option) && !await isOff('#alerts'))
  await wait(16); check('15 s without a reading says so too', await isStale() && await isOff(option))
  await wait(120); check('in minutes after a while', (await text('#stale span')) === 'Last read 2m ago.')
  await post(fixable()); await hide(true); await wait(60); await hide(false); await run('__timers(); __step(3)')
  check('a page just seen again is given 2 s', !await isStale())
  await wait(3); check('and then says so', await isStale())
  await post(fixable()); const doubted = office(12)
  Object.assign(doubted.people[1], { isUnreadable: true, doubt: 'missing', status: 'idle', now: null, lastAction: null, blocker: null })
  Object.assign(doubted.people[2], { isUnreadable: true, doubt: 'format', status: 'idle', now: null, blocker: null })
  Object.assign(doubted.people[9], { doubt: 'state', blocker: null }); Object.assign(doubted.people[10], { isUnreadable: true, doubt: 'failed', status: 'idle', now: null, blocker: null })
  Object.assign(doubted.people[11], { doubt: 'paseo' })
  Object.assign(doubted.prs[1], { isStale: true, readAt: doubted.now - 5 * 60000 })
  await post(doubted); await run('__step(10)'); await click('#tabs [data-tab=team]')
  const row = i => text(`#list [data-id=p${i}]`)
  check('a missing log is said', (await row(1)).includes("Log not found") && (await row(1)).includes("The office can't find this chat's log"))
  check('an unknown log format names Claude Code, not Codex', (await row(2)).includes("This Claude Code version writes a log the office can't read yet"))
  check('a log that failed is said', (await row(10)).includes("The office could not read this chat's log"))
  check('an unknown state keeps the step and says the doubt', (await row(9)).includes('Editing file_9.js · It reports a state'))
  check('and so does Paseo not answering', (await row(11)).includes('Paseo is not answering, so this may be old'))
  await click('#tabs [data-tab=prs]'); check('a pull request GitHub did not answer about says how old it is', (await text('[data-id="https://github.com/demo/demo/pull/102"] .same')) === 'GitHub did not answer. Last read 5m ago')
}
