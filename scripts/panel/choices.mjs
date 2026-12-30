import { office } from '../../game/demo.mjs'
import { send, run, recordRequests, post, open, clicking, sent, text } from '../bench/browser.mjs'

// The switches sit above the setup check, and Codex is asked only on a second, separate click
export default async function checkChoices(check) {
  const click = clicking(10)
  const answered = async (key, status) => { await post({ answered: { key, status } }); await run('__step(5)') }
  const flip = name => `[data-role="choice:${name}"]`, isOn = name => run(`document.querySelector('${flip(name)}').getAttribute('aria-checked') === 'true'`), isOff = sel => run(`document.querySelector('${sel}').disabled`)
  const on = { progress: true, notify: true, replies: true, explain: false, decide: false, workflow: false, codexReview: false, checkUpdates: true }
  const choosing = (patch = {}, canChange = true) => ({ ...office(12), choices: { canChange, on: { ...on, ...patch } } })
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(choosing()); await run('__step(10)'); await click('#open-setup'); await sent()
  check('every switch is listed with a name, a state and words', await run(`[...document.querySelectorAll('.choice')].every(r => r.querySelector('b').textContent && r.querySelector('.ctx').textContent && document.getElementById(r.querySelector('[role=switch]').getAttribute('aria-labelledby')) === r.querySelector('b'))`) && await run(`document.querySelectorAll('.choice').length`) === 8 && await isOn('progress') && !await isOn('decide'))
  await run(`document.querySelector('${flip('explain')}').focus()`); await click(flip('explain')); await click(flip('explain'))
  check('a click asks once and keeps the focus', await sent() === '{"choose":{"name":"explain","isOn":true}}' && await run(`document.activeElement.dataset.role`) === 'choice:explain')
  await answered('choice:explain', 'sent'); await post(choosing({ explain: true })); await run('__step(5)'); check('it shows what the reading says', await isOn('explain') && await run(`document.activeElement.dataset.role`) === 'choice:explain')
  await click(flip('decide')); await answered('choice:decide', 'refused'); check('a refused one says why on its own row', await run(`[...document.querySelectorAll('.choice .state')].map(s => s.closest('.choice').querySelector('b').textContent + ': ' + s.textContent).join()`) === 'Allow or deny commands here: Could not change the settings file')
  check('Codex reviews wait for the team workflow', await isOff(flip('codexReview')) && (await text('#about-codexReview')).endsWith('Needs Team workflow.'))
  await post(choosing({ workflow: true })); await run('__step(5)'); check('and can be turned on with it', !await isOff(flip('codexReview')) && (await text('#about-codexReview')) === 'Sends your code to OpenAI.')
  await post(choosing({ codexReview: true })); await run('__step(5)'); check('one left on can always be turned off', !await isOff(flip('codexReview')))
  await post(choosing({}, false)); await run('__step(5)'); check('none can be used when the file cannot be written', await run(`[...document.querySelectorAll('.choice [role=switch]')].every(b => b.disabled)`) && (await text('#items .empty')).includes("can't be changed here"))
  const asking = patch => { const d = office(12); Object.assign(d.people[1], { canAskCodex: true, changedAt: 5, ...patch }); return d }, ask = '#card .second .check', back = '#card .second .back'
  await post(asking()); await run('__step(5)'); await run(`document.querySelector('#tabs [data-tab=team]').click(); __step(5); document.querySelector('#list [data-id=p1]').click(); __step(5)`); await sent()
  check('the card offers Codex', await text(ask) === 'Ask Codex' && await run(`document.querySelector('${back}').hidden`))
  await click(ask); check('the first click only says where the code goes', await sent() === '' && await text(ask) === 'Send to OpenAI' && (await text('#card .second span')).includes('sends them to OpenAI') && !await run(`document.querySelector('${back}').hidden`))
  await run(`document.querySelector('${ask}').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); __step(3)`); check('a double click is not a yes', await sent() === '')
  await run(`document.querySelector('${ask}').focus()`); const enter = autoRepeat => send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat }); await enter(true); await enter(true); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await run('__step(3)'); check('nor is a held key', await sent() === '' && await text(ask) === 'Send to OpenAI')
  await click(back); check('it can be taken back', await sent() === '' && await text(ask) === 'Ask Codex')
  await click(ask); await click(ask); await click(ask); check('the second click asks, once', await sent() === '{"askCodex":"p1"}' && await isOff(ask))
  await answered('codex:p1', 'busy'); check('a busy one says so', (await text(ask)).startsWith('It is working')); await sent(); await click(ask); await click(ask); check('and can be asked again', await sent() === '{"askCodex":"p1"}')
  await answered('codex:p1', 'sent'); await post(asking({ canAskCodex: false })); await run('__step(5)'); check('then it says it was sent', await text(ask) === 'Sent')
  await post(asking()); await run('__step(5)'); check('and once it is offered anew, it can be asked anew', await text(ask) === 'Ask Codex' && !await isOff(ask))
  await post(asking({ changedAt: 9 })); await run('__step(5)'); check('a later edit can be asked about', await text(ask) === 'Ask Codex' && !await isOff(ask))
  await post(asking({ canAskCodex: false, changedAt: 9 })); await run('__step(5)'); check('nobody else is offered it', await run(`document.querySelector('#card .second').hidden`))
}
