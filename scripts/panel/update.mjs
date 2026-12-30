import { office } from '../../game/demo.mjs'
import { run, sleep, post, open, shot, text, sizedAt, clicking } from '../bench/browser.mjs'
import { openTab } from '../bench/panel.mjs'

// A newer version is one quiet line, with words and a command that fit how the office was installed. Then a new user, and a long history
export default async function checkUpdate(check) {
  const click = clicking(10)
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`)
  const size = sizedAt(2)
  const newer = (latest, extra) => ({ ...office(12), update: latest && { current: '0.2.0', latest, ...extra } }), shown = () => isShown('#update')
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await post(newer(null)); await run('__step(5)'); check('no version line while up to date', !(await shown()))
  await post(newer('0.3.0')); await run('__step(5)'); check('a newer version is mentioned', await shown() && await text('#update span') === 'Version 0.3.0 is out' && !await isShown('#update .cmd'))
  await click('#update .how'); check('how to update unfolds the command', await isShown('#update .cmd') && await text('#update code') === 'paseo plugin update ai-office || paseo plugin update agent-office')
  await click('#update .take'); for (let i = 0; i < 200 && !['Copied', 'Press ⌘C'].includes(await text('#update .take')); i++) await sleep(50); check('the command can be copied', ['Copied', 'Press ⌘C'].includes(await text('#update .take')))
  const clear = () => run(`(() => { const a = document.querySelector('#head').getBoundingClientRect(), b = document.querySelector('#side').getBoundingClientRect(); return (a.right <= b.left || a.bottom <= b.top) && b.height > 150 })()`)
  const list = "Paseo's list offers a version after Paseo has approved it. If this finds nothing new, it is not there yet."
  const either = 'paseo plugin update ai-office || paseo plugin update agent-office', one = 'paseo plugin update ai-office-2'
  const ways = [['git', one, 'Version 0.3.0 is out', '', one], ['list', one, 'Version 0.3.0 is out on GitHub', list, one],
    ['folder', one, 'Version 0.3.0 is out', 'This office runs from a folder on your computer. Get the new version there, for example with git pull, then reload the plugin in Paseo.', ''],
    ['unknown', '', 'Version 0.3.0 is out', "If you installed it from GitHub or Paseo's list, run this. From Paseo's list a version can come later.", either]]
  for (const [way, command, head, about, code] of ways) {
    await post(newer('0.3.0', { way, command })); await run('__step(5)')
    const words = await text('#update span') === head && await text('#update .about') === about && !!about === await isShown('#update .about')
    const run_ = code ? await text('#update code') === code && await text('#update .run') === 'Run this in a terminal:' && await isShown('#update code') && await isShown('#update .take') && await text('#update .take') === 'Copy' : !await isShown('#update code') && !await isShown('#update .take') && !await isShown('#update .run')
    check(`installed by ${way}: the line says how to get the new one`, words && run_)
    for (const [width, height] of [[1400, 900], [400, 800]]) { await size(width, height); await run('__step(5)'); check(`the ${way} notice leaves the needs alone at ${width}px`, await clear() && await run(`document.querySelectorAll('#items .item[data-person]').length === 4`)); await shot(`update-${way}-${width}`) }
    await size(1400, 900)
  }
  await click('#update .later'); await post(newer('0.3.0')); await run('__step(5)'); check('Not now hides it for that version', !(await shown()))
  await post(newer('0.4.0')); await run('__step(5)'); check('a still newer version is mentioned again', await shown() && !await isShown('#update .cmd'))
  await post(office(0)); await run('__step(10)')
  check('a new user is told what to do', await run(`document.querySelector('#items .empty').textContent.startsWith('No Claude Code or Codex sessions yet')`))
  const many = office(12); for (let i = 0; i < 130; i++) many.prs.push({ ...many.prs[5], number: 200 + i }); await post(many); await run('__step(10)'); await openTab('prs')
  check('a long history of pull requests is cut short', await run(`document.querySelectorAll('#items .item').length`) === 15 && await run(`document.querySelector('#items .empty').textContent`) === '122 older not shown')
}
