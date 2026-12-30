import { office } from '../../game/demo.mjs'
import { send, run, sleep, recordRequests, post, open, shot, sizedAt, sent, text } from '../bench/browser.mjs'

// Without WebGL the list stands in, and the view you chose stays chosen
export default async function checkBlind(check) {
  const size = sizedAt(2)
  const isListed = () => run(`document.body.classList.contains('listed') && !document.querySelector('#rows').hidden && document.querySelector('#switch').hidden && !document.querySelector('#blind').hidden`)
  const press = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', text: 'v' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV' }); await run('__step(3)') }
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return String(kind).includes('webgl') ? null : get.call(this, kind, ...more) }` })
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
    check(`with no WebGL the list opens and says why at ${width}px`, await isListed() && await text('#blind') === "3D can't start here, so this is the list." && await run(`document.querySelectorAll('#groups button').length`) === 12)
    await shot('blind-' + name)
  }
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
  await press(); await run(`document.querySelector('#switch').click(); __step(3)`)
  check('V keeps the list and remembers nothing', await isListed() && (await sent()) === '')
  await run(`document.querySelector('#groups [data-id=p1]').click(); __step(10)`); check('cards still open', await text('#card h2') === 'Worker 1')
  await run(`document.querySelector('#card .close').click(); document.querySelector('[data-id=n3] .opts button').click(); __step(5)`); check('and answers are still sent', (await sent()) === '{"answer":{"id":"n3","option":0}}')
  await post(office(0)); await run(`__step(5); document.querySelector('#nobody .act').click(); __step(10)`)
  check('and the demo still runs', await isListed() && await run(`document.querySelectorAll('#groups button').length`) === 12)
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  // Lost while it runs
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(30)'); await sent()
  await run(`window.__lose = document.querySelector('#view').getContext('webgl2').getExtension('WEBGL_lose_context'); __lose.loseContext()`); await sleep(1000); await run('__step(3)')
  check('a lost context is given a moment', !await run(`document.body.classList.contains('listed')`))
  await sleep(2600); await run('__step(3)')
  check('lost for good, the list takes over and remembers nothing', await isListed() && await text('#blind') === '3D stopped working, so this is the list.' && (await sent()) === '')
  await run('__lose.restoreContext()'); await sleep(500); await run('__step(3)')
  check('if it comes back, the office can be chosen again', await run(`!document.querySelector('#switch').hidden && document.querySelector('#blind').hidden`))
  await size(1400, 900)
}
