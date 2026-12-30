import { office } from '../../game/demo.mjs'
import { send, run, sleep, post, clicking, text } from '../bench/browser.mjs'
import { openTab, openOffice } from '../bench/panel.mjs'

// A newer version, a new user, and a long history
export default async function checkUpdate(check) {
  const click = clicking(10)
  await openOffice()
  // A newer version is mentioned without getting in the way of the needs
  const newer = latest => ({ ...office(12), update: latest && { current: '0.2.0', latest } }), shown = () => run(`!document.querySelector('#update').hidden`)
  await post(newer(null)); await run('__step(5)'); check('no version line while up to date', !(await shown()))
  await post(newer('0.3.0')); await openTab('needs'); check('a newer version is mentioned', await shown() && await text('#update span') === 'Version 0.3.0 is out' && await run(`document.querySelector('#update .cmd').hidden`))
  await click('#update .how'); check('how to update unfolds the command', await run(`!document.querySelector('#update .cmd').hidden`) && await text('#update code') === 'paseo plugin update ai-office || paseo plugin update agent-office')
  await click('#update .take'); for (let i = 0; i < 200 && !['Copied', 'Press ⌘C'].includes(await text('#update .take')); i++) await sleep(50); check('the command can be copied', ['Copied', 'Press ⌘C'].includes(await text('#update .take')))
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 })()`)
  for (const [width, height] of [[1400, 900], [400, 800]]) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false }); await run('__step(5)'); check(`the version line leaves the needs alone at ${width}px`, await clear() && await run(`document.querySelectorAll('#items .item[data-person]').length === 4`)) }
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })
  await click('#update .later'); await post(newer('0.3.0')); await run('__step(5)'); check('Not now hides it for that version', !(await shown()))
  await post(newer('0.4.0')); await run('__step(5)'); check('a still newer version is mentioned again', await shown() && await run(`document.querySelector('#update .cmd').hidden`))
  await post(office(0)); await run('__step(10)')
  check('a new user is told what to do', await run(`document.querySelector('#items .empty').textContent.startsWith('No Claude Code or Codex sessions yet')`))
  const many = office(12); for (let i = 0; i < 130; i++) many.prs.push({ ...many.prs[5], number: 200 + i }); await post(many); await run('__step(10)'); await openTab('prs')
  check('a long history of pull requests is cut short', await run(`document.querySelectorAll('#items .item').length`) === 15 && await run(`document.querySelector('#items .empty').textContent`) === '122 older not shown')
}
