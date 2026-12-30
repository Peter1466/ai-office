import { office } from '../../game/demo.mjs'
import { send, run, recordRequests, post, open, shot, size, clicking, sent } from '../bench/browser.mjs'

// Minimized, the panel is one line with the counts, and it starts that way the next time
export default async function checkFold(check) {
  const click = clicking(10), press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
  const start = async (data = {}) => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post({ ...office(12), ...data }); await run('__step(300)'); await sent() }
  const look = () => run(`(() => { const side = document.querySelector('#side').getBoundingClientRect(), f = document.querySelector('#fold'), r = f.getBoundingClientRect(); return { height: side.height, isIn: side.left >= 0 && side.right <= innerWidth && side.bottom <= innerHeight && r.right <= side.right && r.width >= 22, says: f.getAttribute('aria-label') + ' ' + f.getAttribute('aria-expanded'), tabs: [...document.querySelectorAll('#tabs button')].filter(b => b.offsetParent).map(b => b.dataset.tab).join() } })()`)
  for (const [width, height, name] of [[1400, 900, 'wide'], [700, 800, 'half'], [400, 800, 'narrow'], [800, 500, 'short']]) {
    await size(width, height); await start(); await click('#tabs [data-tab=prs]'); await sent(); const before = await look(); await shot('fold-open-' + name)
    check(`the panel has a Minimize button at ${width}px`, before.isIn && before.says === 'Minimize true')
    await click('#fold'); await run('__step(300)'); const after = await look(); await shot('fold-' + name)
    check(`minimized it is one line with the counts at ${width}px (${after.height}, ${after.tabs})`, after.isIn && after.height <= 44 && after.says === 'Open the panel false' && after.tabs === 'needs,prs,warnings')
    check(`and that is kept at ${width}px`, (await sent()) === '{"remember":{"isFolded":true}}')
    await click('#fold'); check(`it opens again on the same tab at ${width}px`, await run(`document.querySelector('#tabs [aria-selected=true]').dataset.tab`) === 'prs' && (await sent()) === '{"remember":{"isFolded":false}}')
  }
  await size(400, 800); await start({ isFolded: true }); check('a panel minimized last time starts so, also with somebody waiting', await run(`document.querySelector('#body').hidden`))
  await click('#tabs [data-tab=needs]'); await post({ ...office(12), isFolded: true }); await run('__step(5)'); check('a count opens its tab, and no later reading closes it', !await run(`document.querySelector('#body').hidden`) && (await sent()) === '')
  await click('#tabs [data-tab=team]'); await run(`document.querySelector('#tabs [data-tab=team]').focus()`); await press('Escape')
  check('the keyboard is not lost with a tab that goes', await run(`document.activeElement.id`) === 'fold')
  await start({ needs: [], warnings: [], prs: [] }); await run(`if (!document.querySelector('#body').hidden) document.querySelector('#fold').click()`); check('with nothing to count, Needs you stays', (await look()).tabs === 'needs')
  await start(office(0)); await run(`document.querySelector('#items .act').click(); __step(10)`); await sent(); await click('#fold'); check('a demo does not keep it', (await sent()) === '')
  await size(1400, 900)
}
