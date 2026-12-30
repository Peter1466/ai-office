import { office } from '../../game/demo.mjs'
import { server, send, run, sleep, projects, recordRequests, post, visit, open, size, clicking, sent, text } from '../bench/browser.mjs'

// What a review found: each of these went wrong once
export default async function checkReview(check) {
  const key = async (name, code = '', more = {}) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, ...more }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code }) }
  const click = clicking(10)
  const isCardOpen = () => run(`!document.querySelector('#card').hidden`), isListed = () => run(`document.body.classList.contains('listed')`), focus = sel => run(`document.querySelector(${JSON.stringify(sel)}).focus(); __step(3)`)
  // The demo requests name a cart too
  const listed = () => { const d = projects(); return { ...d, people: d.people.map(p => ({ ...p, recall: null })), isList: true } }
  const start = async data => { await open('#virtual'); await run('__step(2)'); await recordRequests(); if (data) { await post(data); await run('__step(30)') } await sent() }
  const shown = () => run(`[...document.querySelectorAll('#groups li:not([hidden]) > button')].filter(b => b.offsetParent).map(b => b.dataset.id).join()`)
  const top = sel => run(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top`)
  // Headless Chrome only calls a page focused after real input, and a row is held only in a focused one
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await size(1400, 900)
  // The page follows the hour even when the list is all it ever shows
  await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await post(listed()); await run('__step(10)')
  check('a page opened in the list at night is dark', await run(`document.body.classList.contains('night')`))
  // Before the first reading
  await start(); await click('#switch'); await post(projects()); await run('__step(10)')
  check('List pressed before the first reading is not undone by it', await isListed())
  await start(); await key('v', 'KeyV'); await key('v', 'KeyV'); await post(listed()); await run('__step(10)')
  check('nor is going back to the office', !await isListed())
  // The card under the list on a small screen, with the focus held on a row
  for (const [width, height] of [[400, 800], [800, 900]]) {
    await size(width, height); await start(listed()); await focus('#groups [data-id=p11]'); await key(' ', 'Space', { windowsVirtualKeyCode: 32, text: ' ' }); await run('__step(10)'); await run('window.__painted()')
    check(`the open card covers no row at ${width}px`, await run(`(() => { const [rows, card, row, scroll] = ['#rows', '#card', '#groups [data-id=p11]', '#scroll'].map(q => document.querySelector(q).getBoundingClientRect()); return rows.bottom <= card.top && row.top >= scroll.top - 1 && row.bottom <= scroll.bottom + 1 && document.activeElement.dataset.id === 'p11' })()`))
  }
  await size(400, 800); await start(listed()); await focus('#groups [data-id=p3]'); const was = await top('#rows')
  await post({ ...listed(), update: { current: '0.5.0', latest: '0.6.0' } }); await run('__step(5); window.__painted()')
  check('a taller header waits while a row is held', await top('#rows') === was)
  await run(`document.activeElement.blur()`); await sleep(100); await run('window.__painted()')
  check('and takes its room once the rows are left', await top('#rows') > was)
  await size(1400, 900)
  // A filter and held rows
  await start(listed()); await run(`const f = document.querySelector('#find'); f.value = 'cart'; f.dispatchEvent(new Event('input'))`); await focus('#groups [data-id=p9]')
  const at = await top('#groups [data-id=p9]'), renamed = listed(); renamed.people[1].task = 'Something else'; renamed.people[3].task = 'Cart review'
  renamed.people.push({ ...renamed.people[1], id: 'late', name: 'Late cart', session: 'p8' }, { ...renamed.people[1], id: 'none', name: 'Unrelated', session: 'p8', checkout: null }); renamed.people.at(-2).task = 'cart too'
  await post(renamed); await run('__step(5)')
  check('a filtered list does not move under you, and new rows are still filtered', await shown() === 'p1,p9,late' && await top('#groups [data-id=p9]') === at)
  await run(`const g = document.querySelector('#find'); g.value = 'cart '; g.dispatchEvent(new Event('input')); g.value = 'review'; g.dispatchEvent(new Event('input'))`)
  check('new words filter every row again', await shown() === 'p3,p11')
  await focus('#groups [data-id=p3]'); await key('Escape', 'Escape')
  check('and Esc on a held row shows everyone again', (await shown()).split(',').length === 15)
  // Held only while the page has the focus
  await start(listed()); await focus('#groups [data-id=p9]'); await run(`document.hasFocus = () => false`)
  const longer = () => { const d = listed(); d.people[11].status = 'waiting'; d.needs.push({ ...d.needs[0], id: 'late', person: 'p11', at: d.now - 3600000 }); return d }
  await post(longer()); await run('__step(5)')
  check('a row in a page without the focus is not held', await run(`document.querySelector('#groups button').dataset.id`) === 'p8')
  // A held Enter
  const enter = { windowsVirtualKeyCode: 13, text: '\r' }
  await start(listed()); await focus('#groups [data-id=p4]'); await key('Enter', 'Enter', enter); await key('Enter', 'Enter', { ...enter, autoRepeat: true })
  check('a held Enter does not close the card it opened', await isCardOpen())
  // Shortcuts and composing are not ours
  await key('Escape', 'Escape', { modifiers: 2 }); await key('Escape', 'Escape', { modifiers: 4 }); await run(`dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }))`)
  check('Escape with a modifier or while composing does nothing', await isCardOpen())
  await start(office(12)); await run(`const i = document.querySelector('[data-id=n7] input'); i.focus(); i.value = 'yes'; for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...extra })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }))`)
  check('nor in the reply box', (await sent()) === '' && await run(`document.activeElement.tagName`) === 'INPUT')
  // The card asked for elsewhere
  const elsewhere = () => { const d = office(12); d.selected = 's'; d.people = d.people.filter(p => p.id !== 'p3'); return d }
  await start(elsewhere()); await click('[data-id=n3] .go'); await key('x', 'KeyX'); await post(office(12)); await run('__step(10)')
  check('typing forgets the card asked for', !await isCardOpen())
  await start(elsewhere()); await click('[data-id=n3] .go'); await post({ error: 'the plugin stopped' }); await post(office(12)); await run('__step(10)')
  check('and so does a failed reading', !await isCardOpen())
  // Links just after the rows moved
  const tap = sel => run(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true })); __step(1)`)
  await start(office(12)); await run('__step(30)'); const gone = office(12); gone.needs.shift(); await post(gone); await run('__step(1)'); await sent()
  await tap('[data-id=n4]'); await tap('[data-id=n7] .go')
  check('no chat is opened by rows that just moved', (await sent()) === '')
  await run('__step(30)'); await tap('[data-id=n7] .go'); check('and it is once they rest', (await sent()) === '{"open":"agent-7"}')
  // A fold heading keeps the focus when rows come above it
  await start(office(12)); await run(`[...document.querySelectorAll('#items .group')].at(-1).focus()`); const heading = await run(`document.activeElement.textContent`)
  const more = office(12); more.needs.push({ ...more.needs[0], id: 'extra', person: 'p1' }); await post(more); await run('__step(5)')
  check('a fold heading keeps the focus', await run(`document.activeElement.textContent`) === heading && await run(`document.activeElement.classList.contains('group')`))
  // Nobody, under the rows
  await start({ ...listed(), people: [], needs: [] })
  check('what is said about the rows comes after them', await run(`document.querySelector('#groups').getBoundingClientRect().bottom <= document.querySelector('#nobody').getBoundingClientRect().top`))
  // A demo takes no real answers and shows its own setup
  await start({ ...office(0), isList: true }); await click('#open-setup'); await click('#nobody .act'); await run('__step(10)')
  check('the demo shows its own setup', (await text('#items')).includes('gh is not signed in'))
  await post({ setup: { rows: [{ id: 'x', state: 'ok', title: 'Real', found: 'real machine', fix: '' }] } }); await run('__step(3)')
  check('and takes no real setup answer', !(await text('#items')).includes('real machine'))
  await click('#tabs [data-tab=today]'); await post({ report: { text: 'the real day' } }); await run('__step(3)')
  check('nor a real day', !(await text('#items')).includes('the real day'))
  await size(1400, 900); await send('Emulation.setFocusEmulationEnabled', { enabled: false })
}
