import { office } from '../../game/demo.mjs'
import { run, post, clicking, sent, size, shot } from '../bench/browser.mjs'
import { openTab, openOffice } from '../bench/panel.mjs'

// Pull requests GitHub could not be read for are not an empty list
export default async function checkUnread(check) {
  const click = clicking(10)
  await openOffice()
  const read = (prsUnread, count = 0) => { const d = office(12); d.prs = d.prs.slice(0, count); return { ...d, prsUnread } }
  const give = async (...args) => { await post(read(...args)); await run('__step(10)') }
  const rows = () => run(`[...document.querySelectorAll('#items > *')].map(e => e.textContent).join('|')`)
  const words = (count, many) => `${count} pull request${many} can't be read. The GitHub CLI (gh) may be missing, signed out, or without access to ${count === 1 ? 'it' : 'them'}.Check setup`
  await openTab('prs'); await give(0)
  check('with nothing unread an empty list says there are none yet', (await rows()).startsWith('No pull requests yet'))
  await give(2)
  check('unread pull requests say so instead of none yet', await rows() === words(2, 's'))
  await run(`document.querySelector('#items .act').focus()`); await give(3)
  check('the button keeps the keyboard when the count changes', await rows() === words(3, 's') && await run(`document.activeElement === document.querySelector('#items .act')`))
  await give(1, 1)
  check('the row stands first, above the ones that could be read, in the singular', (await rows()).startsWith(words(1, '') + '|') && await run(`document.querySelectorAll('#items .item[data-id]').length`) === 1)
  await size(400, 800); await run('__step(10)'); await shot('unread-narrow')
  check('the row fits at 400 px', await run(`(() => { const row = document.querySelector('#items .item'), b = row.querySelector('.act').getBoundingClientRect(); return row.scrollWidth <= row.clientWidth && b.width > 0 && b.right <= innerWidth })()`))
  await size(1280, 800); await run('__step(10)')
  await sent(); await run(`document.querySelector('#items .act').focus()`); await click('#items .act')
  check('Check setup opens the setup check', (await sent()) === '{"setup":true}' && await run(`!document.querySelector('#tabs [aria-selected=true]')`))
  check('the keyboard goes on to Check again in the setup view', await run(`document.activeElement !== document.body && document.activeElement === document.querySelector('#items .bar [data-role=again]') && document.activeElement.textContent === 'Check again'`))
  await openTab('prs'); await give(2)
  const before = await rows(); await give(0)
  check('the row leaves once they can be read', before === words(2, 's') && (await rows()).startsWith('No pull requests yet'))
}
