import { office } from '../../game/demo.mjs'
import { send, run, recordRequests, post, open, clicking, sent, text } from '../bench/browser.mjs'

// A first reading that fails is said as a failure, with a way to look around
export default async function checkFirst(check) {
  const click = clicking(10), why = { error: 'made-up reason.' }, line = "Can't read your chats: made-up reason. Trying again…"
  const demoButton = () => run(`[...document.querySelectorAll('#items button')].find(b => b.textContent === 'See a demo' && b.offsetParent)?.textContent || ''`)
  const tags = () => run(`document.querySelectorAll('button.tag:not(.nabil):not(.you)').length`)
  const isUnread = async () => await text('#title') === 'AI Office' && await text('#pick') === "Can't read your chats" && await text('#counts') === line && await demoButton() === 'See a demo' && await tags() === 0
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...type === 'keyDown' && { text: '\r' } }); await run('__step(10)') }
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(why); await run('__step(10)')
  console.log('after a first error: ' + JSON.stringify({ title: await text('#title'), pick: await text('#pick'), counts: await text('#counts'), tabs: await run(`[...document.querySelectorAll('#tabs button')].filter(b => b.offsetParent).length`), items: await text('#items'), demo: await demoButton() }))
  check('a failed first reading is not called opening', await text('#pick') === "Can't read your chats")
  check('the line says why, and that it goes on trying', await text('#counts') === line)
  check('a demo is offered with no reading', await demoButton() === 'See a demo')
  await run(`document.querySelector('#items button')?.focus()`); await post(why); await run('__step(5)')
  check('the same error again keeps the keyboard where it was', await run(`document.activeElement.textContent === 'See a demo'`))
  await enter()
  check('Enter opens the demo', await run(`!document.querySelector('#demo').hidden`) && await tags() === 12)
  const counts = await text('#counts'); await post(why); await run('__step(5)')
  check('an error during the demo leaves its header', await text('#counts') === counts && await tags() === 12)
  await click('#tabs [data-tab=team]'); await sent(); await click('#demo button'); await run('__step(30)')
  check('leaving the demo says again that nothing was read', await isUnread() && await run(`document.querySelector('#alerts').hidden && !document.querySelector('#list').textContent`))
  await click('#items button'); await click('#demo button'); await run('__step(30)')
  check('and can be done twice', await isUnread())
  await post(office(0)); await run('__step(10)')
  check('an empty reading then says there are no chats', await text('#pick') === 'Everyone (all live chats)' && (await text('#items')).startsWith('No Claude Code or Codex chats yet'))
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(why); await post(office(12)); await run('__step(600)')
  check('a later reading puts everything back', await text('#title') === 'Everyone in the office' && (await text('#pick')).startsWith('Everyone') && !(await text('#counts')).includes("Can't read") && await demoButton() === '' && await tags() === 12)
  await post(why); await run('__step(5)')
  check('a later error is said as before', await text('#counts') === 'Lost touch with the office: made-up reason.')
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(why); await click('#items button'); await post(office(12)); await run('__step(600)')
  check('a real reading ends a demo opened with no reading', await run(`document.querySelector('#demo').hidden`) && await tags() === 12)
}
