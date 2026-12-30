import { office } from '../../game/demo.mjs'
import { run, recordRequests, post, open, clicking, sent, text } from '../bench/browser.mjs'

// The setup view draws what the server found, as text
export default async function checkSetup(check) {
  const click = clicking(10)
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(10)'); await sent()
  await click('#open-setup')
  check('the head button asks for the setup check', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…' && await run(`!document.querySelector('#body').hidden && !document.querySelector('#tabs [aria-selected=true]')`))
  await post({ setup: { rows: [{ id: 'github', state: 'problem', title: 'GitHub', found: '<img src=x>', fix: 'Run gh auth login in a terminal.' }, { id: 'codex', state: 'off', title: 'Codex', found: 'No folder', fix: '' }] } }); await run('__step(5)')
  check('each row says its state in words, its finding and what to do', await run(`[...document.querySelectorAll('#items .setup')].map(r => r.textContent).join('|')`) === 'ProblemGitHub<img src=x>Run gh auth login in a terminal.|OffCodexNo folder' && await run(`!document.querySelector('#items img')`))
  await sent(); await click('#items .act'); check('Check again asks once more', (await sent()) === '{"setup":true}' && await text('#items .empty') === 'Checking…')
  await post({ setup: { error: 'no answer' } }); check('a failed check says so', await text('#items .empty') === 'Could not check: no answer')
  await click('#tabs [data-tab=needs]'); check('a tab leads back', await run(`document.querySelectorAll('#items .item[data-person]').length`) === 4)
  await post(office(0)); await run('__step(5)')
  await sent(); check('an empty office offers the setup check', await run(`[...document.querySelectorAll('#items .act')].map(b => b.textContent).join()`) === 'See a demo,Check setup')
  await run(`[...document.querySelectorAll('#items .act')][1].click(); __step(5)`); check('from there too', (await sent()) === '{"setup":true}')
}
