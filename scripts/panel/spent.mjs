import { office } from '../../game/demo.mjs'
import { send, run, post, feed, shot, size, clicking, sent, text } from '../bench/browser.mjs'
import { press, openTab, openOffice, tapOn } from '../bench/panel.mjs'

// Who used the most tokens in the last 5 hours, above the day on Today
export default async function checkSpent(check) {
  const click = clicking(10), now = office(12).now
  const chat = (id, name, tokens, more = {}) => ({ id, name, isClosed: false, tokens, byHelpers: 0, helpers: 0, most: null, ...more })
  const none = { chats: 0, tokens: 0 }
  const claude = { tool: 'claude', tokens: 67900000, isAtLeast: false, more: { chats: 3, tokens: 1200000 }, hidden: { chats: 2, tokens: 900000 }, chats: [
    chat('p0', 'Build the cart', 41300000, { byHelpers: 33040000, helpers: 7, most: { task: 'Write the cart tests', tokens: 12100000 } }),
    chat('shut', 'Old release', 20000000, { isClosed: true, byHelpers: 16000000, helpers: 7, most: { task: '', tokens: 12100000 } }),
    chat('n1', 'Elsewhere', 3000000, { byHelpers: 2400000, helpers: 1, most: { task: 'Write the cart tests', tokens: 2400000 } }),
    chat('p2', 'One helper', 1000000, { byHelpers: 800000, helpers: 1, most: { task: '', tokens: 800000 } }),
    chat('p1', 'Only helpers', 500000, { byHelpers: 500000, helpers: 2 }),
  ] }
  const codex = { tool: 'codex', tokens: 2000000, isAtLeast: true, more: { chats: 1, tokens: 5000 }, hidden: { chats: 1, tokens: 900 }, chats: [chat('c1', '<img src=x>', 2000000, { byHelpers: 1000, helpers: 1, most: { task: '<img src=y>', tokens: 1000 } })] }
  const spent = { at: now - 12 * 60000, tools: [claude, codex] }
  const day = 'Merged today\n- #106 Update the docs'
  const report = async (value, patch) => { await post({ report: { text: day, ...value === undefined ? {} : { spent: value } } }); if (patch) await post(patch); await run('__step(5)') }
  const all = sel => run(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.textContent)`)
  const rows = () => all('#items .item'), part = (n, sel) => run(`document.querySelectorAll('#items .item')[${n}]?.querySelector('${sel}')?.textContent || ''`)
  const tags = n => run(`[...document.querySelectorAll('#items .item')[${n}]?.querySelectorAll('.meta em') || []].map(e => e.textContent).join()`)
  const isDay = async () => await text('#items pre') === day && await run(`[...document.querySelectorAll('#items .bar button')].map(b => b.textContent).join()`) === 'Copy,Refresh'
  const head = '#items > .group', isCardOpen = () => run(`!document.querySelector('#card').hidden`)
  const elsewhere = () => ({ ...office(12), selected: 's' })
  await size(1400, 900); await openOffice(); await openTab('today'); await sent(); await post(elsewhere()); await report(spent)
  check('the fold is above the day, open, and counts the chats', await run(`(() => { const [first] = document.querySelector('#items').children; return first.matches('.group[aria-expanded=true]') && first.textContent === 'Most tokens, last 5 hours6' && !!(first.compareDocumentPosition(document.querySelector('#items .bar')) & 4) })()`) && await isDay())
  check('a row says the name, the tokens and the share', await part(0, 'b') === 'Build the cart' && await part(0, '.what') === '41.3M tokens, 61% of Claude Code' && await tags(0) === '')
  check('helpers: their share, how many and the largest', await part(0, '.ctx') === '80% by 7 helpers. The most: Write the cart tests, 12.1M')
  check('the largest without a known task', await part(1, '.ctx') === '80% by 7 helpers. The most: 12.1M' && await tags(1) === 'Closed')
  check('one helper is named, with or without a task', await part(2, '.ctx') === '80% by 1 helper: Write the cart tests' && await part(3, '.ctx') === '80% by 1 helper')
  check('helpers that used it all are 100%', await part(4, '.ctx') === '100% by 2 helpers')
  check('Codex is tagged and has its own share', await tags(5) === 'Codex' && await part(5, '.what') === '2.0M tokens, 100% of Codex')
  const [first, second, counted] = await all('#items .sum')
  check('one line sums each tool', first === 'Claude Code: 67.9M tokens in all. 3 more chats: 1.2M. 2 chats not shown here: 900k.')
  check('one chat is singular, and a least says so', second === 'Codex: At least 2.0M tokens in all. 1 more chat: 5k. 1 chat not shown here: 900.')
  check('and one says when it was counted', counted === 'Counted 12m ago. This includes what was read again from the cache. Your limit may count tokens differently.')
  check('names and tasks stay text', await part(5, 'b') === '<img src=x>' && await part(5, '.ctx') === 'under 1% by 1 helper: <img src=y>' && await run(`!document.querySelector('#items img')`))
  check('nothing speaks of a limit share or a cost', !/% of your limit|cost/i.test(await text('#items')))
  check('a chat that can open a card is a button, others only rows', await run(`[...document.querySelectorAll('#items .item')].map(e => e.tagName + ' ' + (e.querySelector('.go')?.textContent || '')).join()`) === 'BUTTON Show at desk,DIV ,BUTTON Show at desk,BUTTON Show at desk,BUTTON Show at desk,BUTTON Show at desk')
  await shot('spent-wide')
  await sent(); await run(`document.querySelector('#items button.item').focus()`)
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...enter }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter })
  check('the keyboard opens the card from a row', await isCardOpen() && await text('#card h2') === 'Worker 0')
  await press('Escape'); await run(`document.querySelectorAll('#items .item')[2]?.click(); __step(10)`)
  check('a chat of another session asks for everyone', (await sent()) === '{"session":"all"}')
  await post(office(12)); await run('__step(10)'); await openTab('today'); await sent(); await report(spent)
  check('with everyone read, a chat that is nowhere is only a row', await run(`document.querySelectorAll('#items .item')[2]?.tagName`) === 'DIV')
  // A count that failed for one tool, and nothing read of it
  await report({ at: now, tools: [{ ...codex, tokens: 0, more: none, hidden: none, chats: [] }] })
  check('a tool that could not be read says so, not a least of nothing', (await all('#items .sum'))[0] === 'Codex: Could not count the tokens.')
  // Rows that move on Refresh take no click aimed at what was there
  await report({ ...spent, tools: [claude] }); await run('__step(30)')
  await report({ ...spent, tools: [{ ...claude, chats: [claude.chats[2], claude.chats[0]] }] }); await sent()
  await tapOn('#items button.item[data-id=p0]')
  check('no card opens from a row that just moved', !await isCardOpen() && (await sent()) === '')
  await report(spent)
  // Folding
  await run(`document.querySelector('${head}')?.focus()`); await click(head); await feed(12); await run('__step(5)')
  check('the fold closes, stays closed and keeps the focus', (await rows()).length === 0 && (await all('#items .sum')).length === 0 && await run(`document.activeElement.matches('${head}[aria-expanded=false]')`) && await isDay())
  await click(head); check('and opens again', (await rows()).length === 6 && await run(`document.activeElement.matches('${head}[aria-expanded=true]')`))
  // Little or nothing to show
  await report({ at: now, tools: [{ ...claude, tokens: 5000, more: none, hidden: none, chats: [chat('p0', 'Small', 5000)] }] })
  check('parts with no chats are left out, and a chat alone is 100%', (await all('#items .sum'))[0] === 'Claude Code: 5k tokens in all.' && await part(0, '.what') === '5k tokens, 100% of Claude Code' && await run(`!document.querySelector('#items .item .ctx')`) && (await all('#items .sum'))[1].startsWith('Counted just now. '))
  await report({ at: now, tools: [{ ...claude, tokens: 900000, more: none, chats: [] }] })
  check('only chats that are not shown: no number, only the sum', await text(head) === 'Most tokens, last 5 hours' && (await rows()).length === 0 && (await all('#items .sum'))[0] === 'Claude Code: 900k tokens in all. 2 chats not shown here: 900k.')
  await report({ at: now, tools: [] })
  check('nothing used is said', await text('#items > .empty') === 'No tokens used in the last 5 hours' && await run(`!document.querySelector('${head}')`) && await isDay())
  await report(null)
  check('a failed count is said, and the day still shows', await text('#items > .empty') === 'Could not count the tokens' && await isDay())
  await report(undefined)
  check('an answer without a count shows only the day', await run(`document.querySelector('#items').firstElementChild.matches('.bar')`) && await isDay())
  // Narrow
  await size(400, 800); await report({ ...spent, tools: [{ ...claude, chats: [chat('p0', 'a-very-long-name-'.repeat(5), 41300000, { byHelpers: 33040000, helpers: 7, most: { task: 'a-very-long-task-'.repeat(3), tokens: 12100000 } }), ...claude.chats.slice(1)] }, codex] }, office(12))
  check('at 400 px nothing scrolls sideways', await run(`(() => { const box = document.querySelector('#items'); return document.documentElement.scrollWidth <= 400 && box.scrollWidth <= box.clientWidth && [...box.querySelectorAll('.item, .item span, .sum')].every(e => e.getBoundingClientRect().right <= 400) && box.querySelectorAll('.sum').length === 3 })()`))
  await shot('spent-narrow')
  // The demo shows made-up chats that open nothing
  await size(1400, 900); await post(office(0)); await run('__step(10)'); await openTab('needs'); await click('#items .act'); await openTab('today')
  check('the demo has two made-up chats', (await all('#items .item b')).join() === 'Build the cart API,Update the docs' && await run(`[...document.querySelectorAll('#items .item')].every(e => e.tagName === 'DIV')`) && (await all('#items .sum'))[1]?.startsWith('Counted just now. '))
  await click('#demo button'); await sent()
}
