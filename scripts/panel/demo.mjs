import { office } from '../../game/demo.mjs'
import { run, post, clicking, sent, text } from '../bench/browser.mjs'
import { openTab, fresh, openOffice } from '../bench/panel.mjs'

// The demo, offered only to somebody with no sessions
export default async function checkDemo(check) {
  const click = clicking(10)
  await openOffice()
  await fresh(); await run('__step(600)')
  // The demo, offered only to somebody with no sessions
  await post(office(12, true)); await run('__step(10)'); await openTab('needs')
  check('no demo button while sessions exist', await run(`![...document.querySelectorAll('#items button')].some(b => b.textContent === 'See a demo')`))
  await post(office(0)); await run('__step(10)'); await click('#items .act'); await sent()
  check('the demo fills the office and says it is one', await run(`!document.querySelector('#demo').hidden && document.querySelectorAll('button.tag').length === 12 && document.querySelectorAll('#items .item[data-person]').length === 7`))
  await click('#items .item:nth-child(4)'); await click('#items .item .opts button'); await openTab('prs'); await click('#items button.item'); await openTab('today')
  check('nothing is sent from the demo', (await sent()) === '' && (await text('#demo span')) === 'Nothing is sent in a demo' && (await text('#items pre')).startsWith('Merged today'))
  await openTab('today'); await run(`document.querySelector('#demo button').click()`); await run('__step(10)')
  check('leaving the demo asks for the real day', (await sent()).includes('"summary":true') && await run(`document.querySelectorAll('button.tag:not(.nabil):not(.you)').length === 0`))
  await post(office(0)); await run('__step(10)'); await openTab('needs'); await click('#items .act'); await sent()
  await post(office(0)); await run('__step(5)'); check('an empty reading leaves the demo on', await run(`!document.querySelector('#demo').hidden`))
  await click('#demo button'); await openTab('today'); check('the demo summary does not stay behind', !(await run(`document.querySelector('#items').textContent`)).includes('Merged today')); await openTab('needs'); await sent()
  await run(`document.querySelector('#items .act').click(); __step(10)`)
  await click('#demo button'); check('Exit demo brings the empty office back', await run(`document.querySelector('#demo').hidden`)); await run('__step(1500)'); check('and the made-up people leave', await run(`document.querySelectorAll('button.tag').length`) === 0)
  await openTab('needs'); await click('#items .act'); await post(office(12)); await run('__step(600)')
  check('a real session ends the demo', await run(`document.querySelector('#demo').hidden && [...document.querySelectorAll('button.tag')].some(t => t.firstChild.textContent === 'Worker 4')`))
}
