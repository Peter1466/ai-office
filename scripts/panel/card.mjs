import { office } from '../../game/demo.mjs'
import { run, post, clicking, sent, text } from '../bench/browser.mjs'
import { openTab, isOn, fresh, answered, sign, openOffice } from '../bench/panel.mjs'

// Proof, files and chat size on the card
export default async function checkCard(check) {
  const click = clicking(10)
  await openOffice()
  await fresh(); await run('__step(10)'); await openTab('team')
  const inList = id => text(`#list [data-id=${id}] small`)
  check('the team list says what the log shows', await inList('p0') === 'Checked 3m ago' && await inList('p1') === 'Edited since the last check' && await inList('p2') === 'No check seen' && await inList('p4') === 'Check failed' && await run(`document.querySelector('#list [data-id=p3] small').hidden`))
  const failing = office(12); Object.assign(failing.people[9], { blocker: null, proof: { state: 'failed', command: 'npm test', checkedAt: 1, editedAt: 1 } }); await post(failing); await run('__step(5)')
  check('a failed check signs only somebody who stopped', await sign(6) === 'Check failed' && await sign(9) === '' && await sign(1) === '')
  await click('#list [data-id=p0]'); check('the card lists the files and folds the rest', await text('#card .files h3') === '24 files changed' && await run(`document.querySelectorAll('#card .files > ul li').length === 5 && !document.querySelector('#card details').open && document.querySelectorAll('#card details li').length === 15`) && await text('#card details summary') === '19 more')
  await run(`document.querySelector('#card details').open = true`); await post(office(12)); await run('__step(5)'); check('the folded files stay open', await run(`document.querySelector('#card details').open`))
  check('the card shows proof and chat size', await text('#card .proof span') === 'Checked 3m ago' && await run(`document.querySelector('#card .check').hidden && document.querySelector('#card .context').textContent === '9.4M tokens used, 62% by 7 helpers · holds 310k now'`))
  await click('#card .close'); await click('#list [data-id=p1]'); await sent()
  check('compaction is counted', await text('#card .context') === 'Holds 310k tokens now, compacted once')
  await click('#card .check'); await run(`document.querySelector('#card .check').click()`); check('a check is asked for once', (await sent()) === '{"askCheck":"p1"}' && !(await isOn('#card .check')))
  await answered('check:p1', 'refused'); check('a refused ask says so', await text('#card .check') === 'Open the chat to ask')
  const later = office(12); later.people[1].proof.editedAt += 1000; await post(later); await run('__step(5)'); check('a later edit can be asked about again', await isOn('#card .check'))
  await click('#card .close')
  // One person with two needs is one person waiting, and an unknown proof is a quiet line with a way to ask
  const unsure = office(12), twice = unsure.needs[0]
  unsure.needs.push({ ...twice, id: twice.id + ':again' }); Object.assign(unsure.people[9], { blocker: null, canAskCheck: true, proof: { state: 'unknown', command: '', checkedAt: 0, editedAt: 1 } })
  await post(unsure); await run('__step(5)'); await openTab('team')
  check('somebody with two needs is counted once', await text('#chips [data-status=waiting]') === `${new Set(unsure.needs.filter(n => !n.isOther).map(n => n.person)).size} need you`)
  await click('#list [data-id=p9]'); check('an unknown check says so, can be asked about and signs nobody', await text('#card .proof span') === "Can't tell if this was checked" && await isOn('#card .check') && await sign(9) === '')
  await click('#card .close')
  const starting = office(12); Object.assign(starting.people[1], { status: 'thinking', lastAction: null, blocker: null }); await post(starting); await run('__step(5)')
  await click('#list [data-id=p1]'); check('with nothing done yet, somebody is reading the task', await text('#card .doing') === 'Reading the task'); await click('#card .close')
  // A chat the settings leave out is alive, and the panel says so
  await post({ ...office(12), selected: 'kept-out', isHidden: true, people: [], needs: [], warnings: [] }); await run('__step(600)'); await openTab('needs')
  check('a hidden chat is not called ended', await text('#items .empty') === 'This chat is hidden. Choose Everyone at the top left for the other chats.' && await run(`document.querySelector('#title').textContent === 'This chat is hidden' && document.querySelector('#pick').value === 'kept-out'`))
  await post({ ...office(12), selected: 'gone-now', people: [], needs: [], warnings: [] }); await run('__step(600)')
  check('an ended chat stays picked in the picker', await run(`document.querySelector('#pick').selectedOptions[0]?.textContent`) === 'Ended chat')
  check('the title and the panel say the chat ended', await run(`document.querySelector('#title').textContent`) === 'This chat has ended' && await text('#items .empty') === 'This chat has ended. Pick another one at the top left.')
  check('the picker speaks of chats', await run(`document.querySelector('#pick').options[0].textContent === 'Everyone (all live chats)' && document.querySelector('#pick').getAttribute('aria-label') === 'Which chat to watch'`))
}
