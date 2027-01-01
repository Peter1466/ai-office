import { office } from '../../game/demo.mjs'
import { send, run, post, clicking, sent, text } from '../bench/browser.mjs'
import { press, onTab, openTab, isOn, fresh, answered, openOffice } from '../bench/panel.mjs'

// Answering from the panel
export default async function checkAnswers(check) {
  const click = clicking(10)
  await openOffice()
  const type = async chars => { for (const ch of chars) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }) } await run('__step(3)') }
  await fresh(); await run('__step(10)'); await openTab('needs'); await sent()
  const option = '[data-id=n3] .opts button:nth-child(2)'
  await click(option); await run(`document.querySelector(${JSON.stringify(option)})?.click()`)
  check('an option is sent once', (await sent()) === '{"answer":{"id":"n3","option":1}}' && !(await isOn(option)) && await text('[data-id=n3] .state') === 'Sending…')
  for (const [status, words] of [['sent', 'Sent'], ['gone', 'Already answered'], ['refused', 'Open the chat to answer']]) { await answered('need:n3', status); check(`the row says ${words}`, await text('[data-id=n3] .state') === words && !(await isOn(option))) }
  await answered('need:n3', 'failed'); check('a failed send can be tried again', await isOn(option))
  const box = '[data-id=n7] input', you = () => run(`document.querySelector('.tag.you').style.transform`)
  await run(`document.querySelector('${box}').focus()`); const stood = await you(); await type('ntpwasd'); await run('__step(30)')
  check('typing in the reply box does not move or switch tabs', await onTab() === 'needs' && await you() === stood && await run(`document.querySelector('${box}').value`) === 'ntpwasd' && await run(`document.activeElement.tagName`) === 'INPUT')
  const moved = office(12); moved.needs[1].text = 'Plan ready: a new one'; await post(moved); await run('__step(5)')
  check('a new reading keeps the words and the cursor', await run(`document.activeElement.value`) === 'ntpwasd' && await run(`document.activeElement.selectionStart`) === 7)
  await press('Escape'); check('Escape leaves the box and keeps the panel', await run(`document.activeElement.tagName !== 'INPUT'`) && await onTab() === 'needs')
  await sent(); await click('[data-id=n7] .reply button'); await run(`document.querySelector('[data-id=n7] .reply button').click()`)
  check('a reply is sent once', (await sent()) === '{"answer":{"id":"n7","text":"ntpwasd"}}' && !(await isOn(box)))
  await answered('need:n7', 'busy'); check('a busy agent says so and can be asked again', await isOn(box) && await text('[data-id=n7] .state') === 'It is working. Try again when it stops')
  await sent()
  const enter = (extra = {}) => run(`document.querySelector('${box}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...${JSON.stringify(extra)} }))`)
  await enter({ isComposing: true }); await enter({ repeat: true }); check('Enter while composing or held sends nothing', (await sent()) === '')
  await run(`document.querySelector('${box}').focus()`); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await run('__step(3)')
  check('Enter sends the reply', (await sent()) === '{"answer":{"id":"n7","text":"ntpwasd"}}')
  await fresh(); await run('__step(10)')
  check('an answerable row shows everything in full', await run(`getComputedStyle(document.querySelector('[data-id=n3] .what')).webkitLineClamp === 'none' && getComputedStyle(document.querySelector('[data-id=n3] .ctx')).webkitLineClamp === 'none' && document.querySelector('[data-id=n3] .opts small').textContent === 'Users see no change'`))
  check('choices that cannot be picked are only words', await run(`!document.querySelector('[data-id=n4] .opts') && !document.querySelector('[data-id=n4] input')`))
  if (!await run(`!!document.querySelector('[data-id=o0]')`)) await click('.group')
  check('only real buttons look like buttons', await run(`document.querySelector('[data-id=o0] .choices').textContent === 'Choices: Yes · No' && !document.querySelector('[data-id=o0] button') && !!document.querySelector('[data-id=o1] input')`))
  // The row you answered leaves with the next reading, and the keyboard stays at its place
  await fresh(); await run('__step(10)')
  const focused = () => run(`document.activeElement.matches('#items .item') ? document.activeElement.dataset.id : document.activeElement.dataset.tab || document.activeElement.tagName`)
  const listed = () => run(`[...document.querySelectorAll('#items .item[data-id]')].map(e => e.dataset.id)`)
  const without = async gone => { const d = office(12); d.needs = d.needs.filter(n => !gone.includes(n.id)); await post(d); await run('__step(5)') }
  const enterKey = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', windowsVirtualKeyCode: 13 }); await run('__step(3)') }
  const before = await listed(); await run(`document.querySelector('[data-id=n3] .opts button').focus()`); await sent(); await enterKey()
  const held = await focused(), asked = await sent(); await without(['n3']); const next = await focused(); await enterKey(); const again = await sent()
  check('after an answered row leaves, the keyboard is on the row now at its place, and Enter again answers nothing', before[0] === 'n3' && held === 'n3' && asked.includes('"answer"') && next === before[1] && !/answer|dismiss/.test(again))
  // o1 has buttons; with the chats after it gone it is the last row, and o0 above it is only words
  const after = ['o2', 'o3', 'o4']; await fresh(); await without(after); await run(`document.querySelector('[data-id=o1] .reply button').focus()`); const onEnd = await run(`document.activeElement.closest('.item')?.dataset.id`); await without(['o1', ...after])
  const last = await focused(); check('after the last row leaves, the keyboard is on the new last row', onEnd === 'o1' && last === 'o0')
  await fresh(); await run('__step(10)'); await run(`document.querySelector('[data-id=n4]').focus()`); const onRow = await focused(); await without(await listed())
  const tabbed = await focused(); check('with no row left, the keyboard is on the tab', onRow === 'n4' && tabbed === 'needs')
}
