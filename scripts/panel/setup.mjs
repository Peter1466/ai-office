import { office } from '../../game/demo.mjs'
import { run, recordRequests, post, open, clicking, sent, text, size } from '../bench/browser.mjs'

// The setup view draws what the server found, as text
export default async function checkSetup(check) {
  const click = clicking(10)
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(10)'); await sent()
  await click('#open-setup')
  check('the head button asks for the setup check', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…' && await run(`!document.querySelector('#body').hidden && !document.querySelector('#tabs [aria-selected=true]')`))
  const line = () => run(`(() => { const e = document.querySelector('#items').firstElementChild; return [e.tagName, e.getAttribute('role'), e.textContent].join('|') })()`)
  const height = () => run(`document.querySelector('#items').firstElementChild.offsetHeight`), below = () => run(`document.querySelector('#items').children[1].offsetTop`)
  const waiting = [await height(), await below()]
  check('the top line says the setup is being checked', await line() === 'P||Checking setup…')
  const answer = (...rows) => post({ setup: { rows: rows.map(([state, title]) => ({ id: title, state, title, found: 'Found', fix: '' })) } })
  const isSame = async () => (await height()) === waiting[0] && (await below()) === waiting[1]
  const told = () => text('#told'), quiet = await told()
  await run(`window.__said = []; new MutationObserver(() => __said.push(document.querySelector('#told').textContent)).observe(document.querySelector('#told'), { childList: true })`)
  await answer(['ok', 'GitHub'], ['off', 'Codex']); await run('__step(5)')
  check('with nothing to fix it says so', await line() === 'P||Setup check: all fine' && await isSame())
  // Emptied by hand, so that a redraw that spoke again would show
  const said = await run('__said.join()'); await run(`document.querySelector('#told').textContent = ''; document.querySelector('#items').firstElementChild.dataset.old = 1`)
  await post(office(11)); await run('__step(5)')
  check('the result is said once when the check finishes, not again on a redraw', quiet === '' && said === 'Setup check: all fine' && await told() === '' && await run(`!document.querySelector('#items [data-old]') && !document.querySelector('#items > .setup-line[role]')`))
  await click('#items .act'); await answer(['ok', 'GitHub']); await run('__step(5)'); await click('#items .act'); await answer(['ok', 'GitHub']); await run('__step(5)')
  check('the next check says it again', await told() === 'Setup check: all fine' && await run(`__said.slice(-3).join('|')`) === 'Setup check: all fine||Setup check: all fine')
  await post(office(12)); await run('__step(5)'); await sent()
  await answer(['ok', 'GitHub'], ['unknown', 'Paseo']); await run('__step(5)')
  check('what could not be checked is named', await line() === 'BUTTON||Setup check: 1 could not be checked: Paseo' && await isSame())
  await answer(['unknown', 'Paseo'], ['problem', 'GitHub'], ['problem', 'Codex']); await run('__step(5)')
  check('problems come before what is not known', await line() === 'BUTTON||Setup check: 2 to fix: GitHub, Codex' && await isSame())
  await answer(['unknown', 'Paseo'], ...['GitHub', 'Codex', 'Codex review', 'Claude Code', 'Session files', 'Notifications', 'Settings file'].map(title => ['problem', title])); await run('__step(5)')
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await run('__step(5); document.querySelector("#body").scrollTop = 0')
    check(`the line is one line with no overflow, ${name}`, await run(`(() => { const e = document.querySelector('#items').firstElementChild, box = document.querySelector('#body'); return e.matches('.setup-line') && e.offsetHeight === ${waiting[0]} && box.scrollWidth <= box.clientWidth && e.getBoundingClientRect().right <= box.getBoundingClientRect().right })()`))
    await click('#items > button')
    check(`a click shows the first row to fix and moves focus there, ${name}`, await run(`(() => { const e = document.activeElement, r = e.getBoundingClientRect(), box = document.querySelector('#body').getBoundingClientRect(); return e.matches('#items .setup') && e.querySelector('b').textContent === 'GitHub' && r.top >= box.top - 1 && r.bottom <= box.bottom + 1 })()`))
  }
  await size(1400, 900); await run('__step(5); document.querySelector("#body").scrollTop = 0')
  await post({ setup: { rows: [{ id: 'github', state: 'problem', title: 'GitHub', found: '<img src=x>', fix: 'Run gh auth login in a terminal.' }, { id: 'codex', state: 'off', title: 'Codex', found: 'No folder', fix: '' }] } }); await run('__step(5)')
  check('one thing to fix is a button at the top', await line() === 'BUTTON||Setup check: 1 to fix: GitHub')
  check('each row says its state in words, its finding and what to do', await run(`[...document.querySelectorAll('#items .setup')].map(r => r.textContent).join('|')`) === 'ProblemGitHub<img src=x>Run gh auth login in a terminal.|OffCodexNo folder' && await run(`!document.querySelector('#items img')`))
  await sent(); await click('#items .act'); check('Check again asks once more', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…')
  await post({ setup: { error: 'no answer' } }); check('a failed check says so', await text('#items .empty') === 'Could not check: no answer')
  await click('#tabs [data-tab=needs]'); check('a tab leads back', await run(`document.querySelectorAll('#items .item[data-person]').length`) === 4)
  await post(office(0)); await run('__step(5)')
  await sent(); check('an empty office offers the setup check', await run(`[...document.querySelectorAll('#items .act')].map(b => b.textContent).join()`) === 'See a demo,Check setup')
  await run(`[...document.querySelectorAll('#items .act')][1].click(); __step(5)`); check('from there too', (await sent()) === '{"setup":true}')
}
