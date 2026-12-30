import { office } from '../../game/demo.mjs'
import { server, run, post, visit, open, recordRequests, shot, sent, text, sizedAt, clicking } from '../bench/browser.mjs'

// Chats the "show" setting keeps out: a line in the head panel, a switch for each under the gear, and the way out of an empty office
export default async function checkShows(check) {
  const click = clicking(10)
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`), focused = () => run(`(() => { const a = document.activeElement; return [a.id, a.className, a.dataset.role, a.closest('[data-id]')?.dataset.id].map(x => x || '').join('|') })()`)
  const focus = sel => run(`document.querySelector(${JSON.stringify(sel)}).focus()`), answered = async (id, status) => { await post({ answered: { key: 'show:' + id, status } }); await run('__step(5)'); await sent() }
  const size = sizedAt(2)
  const row = (id, name, patch) => ({ id, name, project: 'demo', isOn: false, isHere: false, others: 0, canChange: true, ...patch })
  const long = 'إعادة ترتيب صفحة الأسعار\u202e\u0007 and a very long chat name that goes on <img src=x> and on until it has to wrap twice'
  const rows = () => [row('here', 'Sort demo', { isHere: true }), row('other', long, { project: 'shop', others: 2 }), row('on', 'Payments page', { isOn: true, others: 1, project: 'payments' })]
  const reading = (shows, patch) => ({ ...office(12), shows, ...patch }), flip = id => `[data-id="show:${id}"] [data-role=show]`
  const choices = { canChange: false, on: office(12).choices.on }, one = '#shows .one', many = '#shows .many'
  const start = async (data, width = 1400, height = 900) => { await size(width, height); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(10)'); await sent() }
  const next = async data => { await post(data); await run('__step(5)') }
  const night = async (data, width, height) => { await size(width, height); await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(30)') }

  await start(office(12)); check('nothing about chats while none is hidden', !await isShown('#shows'))
  await next(reading(rows())); check('the head offers this chat and counts the hidden ones', await text(one) === 'Show this chat' && await text(many) === '2 chats hidden' && await text('#shows span') === '')
  await shot('shows-head-1400')
  await focus(one); await click(one); await click(one)
  check('Show asks once, says Showing… and keeps the focus', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text('#shows span') === 'Showing…' && await focused() === '|one||' && await text('#showsaid') === 'Sort demo: Showing…' && await run(`document.querySelector('${one}').getAttribute('aria-disabled')`) === 'true')
  await answered('here', 'sent'); check('it stays said until a reading shows it', await text('#shows span') === 'Showing…' && await sent() === '')
  await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true }), ...rows().slice(1)]))
  check('then the same button hides it, quietly', await text(one) === 'Hide this chat' && await focused() === '|one hides||' && await text('#showsaid') === '' && await text(many) === '1 chat hidden' && await run(`getComputedStyle(document.querySelector('${one}')).color !== getComputedStyle(document.querySelector('#update .how')).color`))
  await click(one); check('Hide asks to hide', await sent() === '{"showChat":{"id":"here","isOn":false}}' && await text('#shows span') === 'Hiding…')
  await next(reading([row('here', 'Sort demo', { isHere: true, others: 3 }), ...rows().slice(1)])); check('what one click takes along is said beside it', await text('#shows span') === 'Also shows 3 other chats')
  await click(one); await sent()
  for (const [status, words] of [['refused', 'Could not change the settings file'], ['failed', 'Could not send. Try again'], ['gone', 'That chat has closed'], ['changed', 'Also shows 3 other chats now. Click again to go on']]) {
    await answered('here', status); check(`${status} says why`, await text('#shows span') === words && await text('#showsaid') === 'Sort demo: ' + words)
    if (status !== 'gone') { await click(one); check(`and ${status} can be clicked again`, await sent() === '{"showChat":{"id":"here","isOn":true}}') }
    else { await start(reading([row('here', 'Sort demo', { isHere: true, others: 3 }), ...rows().slice(1)])); await click(one); await sent() }
  }
  await start(reading(rows())); await click(one); await sent(); await answered('here', 'gone'); await next(reading(rows().slice(1)))
  check('a chat that closed is still said to have', await text('#showsaid') === 'That chat has closed' && !await isShown(one))
  await start(reading(rows())); await focus(one); await next(reading(rows().slice(1))); check('the focus of a button that went away moves along', await focused() === '|many||')
  await next(reading([])); check('and to the gear when the line is gone', await focused() === 'open-setup|||')
  await start(reading(rows().slice(0, 1), { choices })); await click(one)
  check('a file that cannot be written says so and sends nothing', await sent() === '' && await text('#shows span') === "Can't be changed here: check the settings file" && await run(`document.querySelector('${one}').getAttribute('aria-disabled')`) === 'true')
  await start(reading([row('beside', 'Other work', { isHere: true })], { selected: 's' })); check('with another chat picked, no button acts on the one beside the office', !await isShown(one) && await text('#shows .many') === '1 chat hidden')
  await start(reading([row('here', '', { isHere: true, canChange: false })])); await click(one)
  check('nor can a chat without a name', await sent() === '' && await text('#shows span') === 'Give it a title first')

  // The list under the gear
  await start(reading(rows())); await click(many)
  check('the count opens the chats, on the first hidden one', await run(`document.querySelector('#tabs') && !document.querySelector('#body').hidden && !!document.querySelector('#chats')`) && await focused() === '|alerts|show|show:here')
  check('the chats sit between the switches and the setup check', await run(`[...document.querySelectorAll('#items h2')].map(h => h.textContent).join()`) === 'Settings,Chats,Check setup')
  const listed = () => run(`[...document.querySelectorAll('[data-id^="show:"]')].map(r => r.dataset.id.slice(5) + ':' + r.querySelector('[role=switch]').getAttribute('aria-checked')).join()`)
  check('one switch a chat, named and in order', await listed() === 'here:false,other:false,on:true' && await run(`[...document.querySelectorAll('[data-id^="show:"] [role=switch]')].every(s => document.getElementById(s.getAttribute('aria-labelledby'))?.textContent && document.getElementById(s.getAttribute('aria-describedby')))`))
  const name = await text('[data-id="show:other"] b'), about = id => text(`[data-id="show:${id}"] .ctx`)
  check('a name is plain text without control characters', name === long.replace(/[\u0007\u202e]/g, '') && await run(`!document.querySelector('#items img')`))
  check('and each says what goes along', await about('here') === 'demo' && await about('other') === 'shop · Also shows 2 other chats' && await about('on') === 'payments · Also hides 1 other chat')
  await shot('shows-gear-1400'); await sent()
  await focus(flip('other')); await click(flip('other')); await click(flip('other'))
  check('a switch asks once and keeps the focus', await sent() === '{"showChat":{"id":"other","isOn":true}}' && await focused() === '|alerts|show|show:other' && await text('[data-id="show:other"] .state') === 'Showing…')
  const moved = rows(); moved[1].isOn = true; await next(reading([moved[1], moved[0], moved[2]]))
  check('a flipped row keeps its place and the focus', await listed() === 'here:false,other:true,on:true' && await focused() === '|alerts|show|show:other')
  await next(reading([moved[0], moved[2]])); check('a row that went leaves the focus on a switch', await focused() === '|alerts|show|show:here')
  await next(reading([])); check('and with none left the focus goes to the gear', await focused() === 'open-setup|||' && !await isShown('#chats'))
  await start(reading(rows(), { choices })); await click(many); await sent(); await click(flip('here'))
  check('no switch works while the file cannot be written', await sent() === '' && await run(`[...document.querySelectorAll('[data-id^="show:"] [role=switch]')].every(s => s.getAttribute('aria-disabled') === 'true')`) && await text('[data-id="show:here"] .state') === "Can't be changed here: check the settings file")
  await start(reading(rows())); await click(many); await next({ error: 'the plugin stopped' }); await sent(); await click(flip('here')); await click(one)
  check('nothing is asked on a stale reading', await sent() === '' && await run(`['${one}', '${flip('here')}'].every(sel => document.querySelector(sel).getAttribute('aria-disabled') === 'true')`))

  // The empty offices
  const hidden = (selected, shows, patch) => reading(shows, { selected, isHidden: true, people: [], needs: [], warnings: [], ...patch })
  const empty = () => text('#items .empty'), here = '#items [data-role=show-here]'
  await start(hidden('here', rows()))
  check('a hidden chat offers to be shown', await empty() === 'This chat is hidden. Choose Everyone at the top left for the other chats.' && await text(here) === 'Show this chat' && await text('#title') === 'This chat is hidden')
  await shot('shows-hidden-one-1400')
  await focus(here); await click(here); await click(here)
  check('its button asks once and says Showing…', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text(here) === 'Showing…' && await focused() === '|act|show-here|')
  await answered('here', 'refused'); check('or why not', await empty() !== '' && (await run(`document.querySelector('#items').textContent`)).includes('Could not change the settings file'))
  await click(here); await sent(); await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true })], { selected: 'here' }))
  check('once shown the head line takes the focus', await focused() === '|one hides||' && !await isShown(here))
  await start(hidden('all', rows())); check('an office with all hidden offers the list', await empty() === 'Every chat is hidden.' && await text(here) === 'See hidden chats' && await text('#title') === 'All chats are hidden')
  await shot('shows-hidden-all-1400')
  await click(here); check('which opens on the first of them', await sent() === '{"setup":true}' && await focused() === '|alerts|show|show:here')
  await start(hidden('here', rows(), { choices }))
  check('only a file that cannot be written sends you to it', await empty() === `This chat is hidden. The settings file can't be changed here: edit its "show" list to see it. Choose Everyone at the top left for the other chats.` && !await isShown(here))
  await start(hidden('here', [row('here', '', { isHere: true, canChange: false })])); check('no button for a chat without a name', !await isShown(here))
  await start(hidden('here', rows(), { isList: true }))
  check('the list view offers it too', await text('#nobody [data-role=show-here]') === 'Show this chat')
  await focus('#nobody [data-role=show-here]'); await click('#nobody [data-role=show-here]')
  check('and says Showing… there', await sent() === '{"showChat":{"id":"here","isOn":true}}' && await text('#nobody [data-role=show-here]') === 'Showing…' && await focused() === '|act|show-here|')
  await next(reading([row('here', 'Sort demo', { isHere: true, isOn: true })], { isList: true, selected: 'here' })); check('and hands the focus on there too', await focused() === '|one hides||')

  // Room
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 && document.documentElement.scrollWidth <= innerWidth })()`)
  for (const [width, height] of [[1400, 900], [400, 800]]) {
    await start(reading([row('here', 'Sort demo', { isHere: true, others: 2 }), ...rows().slice(1)]), width, height); check(`the head line leaves the needs alone at ${width}px`, await clear() && await run(`document.querySelectorAll('#items .item[data-person]').length === 4`)); await shot('shows-head-others-' + width)
    await click(many); check(`a long name fits its row at ${width}px`, await run(`[...document.querySelectorAll('[data-id^="show:"]')].every(r => r.scrollWidth <= r.clientWidth) && document.documentElement.scrollWidth <= ${width}`)); await shot('shows-gear-' + width)
    await night(reading(rows()), width, height); await click(many); await shot('shows-gear-night-' + width)
    await start(hidden('here', rows()), width, height); await shot('shows-hidden-one-' + width); await start(hidden('all', rows()), width, height); await shot('shows-hidden-all-' + width)
    await start(reading(rows(), { isList: true }), width, height); await shot('shows-list-' + width); await start(hidden('all', rows(), { isList: true }), width, height); await shot('shows-list-hidden-' + width)
  }
  await night(reading(rows()), 1400, 900); await shot('shows-head-night')
  await size(1400, 900)
}
