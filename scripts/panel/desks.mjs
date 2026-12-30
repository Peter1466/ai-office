import { office } from '../../game/demo.mjs'
import { run, post, clicking, sent, text } from '../bench/browser.mjs'
import { press, openTab, fresh, openOffice, bare } from '../bench/panel.mjs'

// The card and its focus, the chat picker, and the way to somebody's desk
export default async function checkDesks(check) {
  const click = clicking(10)
  await openOffice()
  await fresh(); await run('__step(10)')
  // Tags stay out of the Tab key's way, and the card takes the focus and gives it back
  check('the controls come before the name tags', await run(`!!(document.querySelector('#side').compareDocumentPosition(document.querySelector('#tags')) & Node.DOCUMENT_POSITION_FOLLOWING)`))
  await openTab('team'); await run(`document.querySelector('#list [data-id=p0]').focus(); document.activeElement.click(); __step(5)`)
  const inCard = await run(`document.activeElement === document.querySelector('#card .close')`); await press('Escape')
  check('the card takes the focus and gives it back', inCard && await run(`document.activeElement.dataset.id`) === 'p0')
  await post({ ...office(12), left: 1, home: [bare] }); await run('__step(5)')
  check('a home row with no chat offers the details instead', await run(`!document.querySelector('#list [data-id=bare]').disabled && document.querySelector('#list [data-id=bare] small').textContent === 'Show details'`))
  await sent(); await click('#list [data-id=bare]')
  check('and opens a card without a desk', (await sent()) === '' && await text('#card h2') === 'Lead · Fable 5' && await text('#card em') === 'Went home' && await text('#card .doing') === 'Ran the tests' && await run(`!document.querySelector('#card').hidden && getComputedStyle(document.querySelector('#screen')).display === 'none' && document.querySelector('#card .chat').hidden && document.querySelector('#card .files').hidden`))
  await click('#card .close'); await openTab('needs')
  await sent(); await run(`const s = document.querySelector('#pick'); s.value = 's'; s.dispatchEvent(new Event('change'))`)
  check('a pick in the session list is shown and kept', (await sent()) === '{"session":"s"} {"remember":{"session":"s"}}')
  // Show at desk for somebody the view does not hold asks for everyone, then opens the card
  const elsewhere = () => { const d = office(12); d.selected = 's'; d.people = d.people.filter(p => p.id !== 'p3'); return d }
  await post(elsewhere()); await run('__step(10)'); await sent(); await click('[data-id=n3] .go, button[data-id=n3]')
  check('a need outside the view asks for everyone, keeping nothing', (await sent()) === '{"session":"all"}' && await run(`document.querySelector('#card').hidden`))
  await post(elsewhere()); check('and waits for that reading', await run(`document.querySelector('#card').hidden`))
  await post(office(12)); await run('__step(10)')
  check('then the card opens', await run(`!document.querySelector('#card').hidden`) && await text('#card h2') === 'Worker 3')
  await click('#card .close'); await post(elsewhere()); await run('__step(10)'); await click('[data-id=n3] .go, button[data-id=n3]'); await click('#tabs [data-tab=needs]'); await post(office(12)); await run('__step(10)')
  check('another click forgets the wait', await run(`document.querySelector('#card').hidden`))
  await openTab('needs'); await post({ ...office(12), left: 1, people: office(12).people.filter(p => p.id !== 'p3'), home: [{ ...bare, id: 'p3' }] }); await run('__step(10)')
  check('somebody at home is offered as details, not a desk', await text('[data-id=n3] .go') === 'Show details')
  await click('[data-id=n3] .go, button[data-id=n3]'); check('and the card opens', await text('#card h2') === 'Lead · Fable 5')
  await click('#card .close'); const nobody = office(12); nobody.people = nobody.people.filter(p => p.id !== 'p3'); await post(nobody); await run('__step(10)'); await click('[data-id=n3] .go, button[data-id=n3]')
  check('somebody who is gone is said to be', await text('#note') === 'Not in the office any more' && await run(`document.querySelector('#card').hidden`))
  const job = office(12); Object.assign(job.needs[1], { kind: 'background', agentId: '', context: 'claude attach 7f3a' }); await post(job); await run('__step(10)')
  check('a background job has no desk to show', await run(`!document.querySelector('[data-id=n4] .go') && document.querySelector('[data-id=n4]').tagName !== 'BUTTON'`))
}
