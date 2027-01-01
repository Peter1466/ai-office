import { office } from '../../game/demo.mjs'
import { run, send, recordRequests, post, open, shot, text, sizedAt, sent, clicking } from '../bench/browser.mjs'

// What the office could not read is one line in the head panel, and an empty office does not pretend to know
export default async function checkNotRead(check) {
  const click = clicking(10)
  const size = sizedAt(2)
  const CLAUDE = "Can't tell which Claude Code chats are open, so some may be missing."
  const CODEX = "Can't tell which Codex chats are open, so some may be missing."
  const SETTINGS = "Your settings file can't be read: every switch is off and hidden chats show."
  const NOBODY = "Nobody found, but the office can't see every open chat.", NONE = 'No Claude Code or Codex chats yet'
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`)
  const read = async (unread, count = 12) => { await post({ ...office(count), ...unread && { unread } }); await run('__step(10)') }
  const says = () => text('#notread span'), height = () => run(`document.querySelector('#head').offsetHeight`)
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 })()`)
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await recordRequests()
  await read(); const bare = !await isShown('#notread'); await read([])
  check('a reading that saw everything has no line', bare && !await isShown('#notread'))
  for (const [key, words] of [['claude', CLAUDE], ['codex', CODEX], ['settings', SETTINGS]]) {
    await read([key])
    check(`${key} unread is said in the head panel`, await isShown('#notread') && await says() === words && await text('#notread button') === 'Check setup')
  }
  for (const [width, high] of [[1400, 900], [400, 800]]) {
    await size(width, high); await read(['claude', 'codex', 'settings'])
    check(`all three are said at ${width}px and leave the panel alone`, await says() === [CLAUDE, CODEX, SETTINGS].join(' ') && await isShown('#notread') && await clear() && await run(`(() => { const h = document.querySelector('#head'), r = h.getBoundingClientRect(); return h.scrollWidth <= h.clientWidth && r.right <= innerWidth && r.bottom <= innerHeight })()`))
    await shot(`notread-${width}`)
  }
  await size(1400, 900); await read(['claude'])
  const tall = await height()
  await run(`window.__changes = 0; new MutationObserver(all => __changes += all.length).observe(document.querySelector('#notread span'), { childList: true, characterData: true, subtree: true })`)
  for (let i = 0; i < 10; i++) await read(['claude'])
  const quiet = await run('__changes') === 0 && await height() === tall
  await read(['codex'])
  check('ten equal readings do not say it again', quiet && await run('__changes') > 0)
  await sent(); await run(`document.querySelector('#notread button').focus()`)
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter }); await run('__step(10)')
  check('the button asks for the setup check from the keyboard', await sent() === '{"setup":true}')
  await run(`document.querySelector('#notread button').focus()`); await read()
  check('when the line goes, the keyboard moves to the setup button', !await isShown('#notread') && await run(`document.activeElement.id`) === 'open-setup')
  await click('#tabs [data-tab=needs]')
  await read(['settings'], 0)
  check('with settings alone the empty panel says what it said', (await text('#items .empty')).startsWith(NONE))
  await read(['claude'], 0)
  check('the empty panel does not claim there are no chats', await text('#items .empty') === NOBODY)
  await click('#switch')
  check('the list view shows the line', await isShown('#notread') && await says() === CLAUDE)
  check('the empty list does not claim there are no chats', await text('#nobody .empty') === NOBODY)
  await read(['settings'], 0)
  check('with settings alone the empty list says what it said', (await text('#nobody .empty')).startsWith(NONE))
  await click('#switch'); await read(['codex'], 0)
  await run(`[...document.querySelectorAll('#items .act')].find(b => b.textContent === 'See a demo').click(); __step(10)`)
  check('the demo has no line', await isShown('#demo') && !await isShown('#notread'))
}
