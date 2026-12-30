import { office } from '../../game/demo.mjs'
import { run, post, clicking, sent, text } from '../bench/browser.mjs'
import { openTab, tapOn, isOn, answered, openOffice } from '../bench/panel.mjs'

// Asking an agent to fix its pull request
export default async function checkFix(check) {
  const click = clicking(10)
  await openOffice()
  const fixable = (patch = {}) => { const d = office(12); Object.assign(d.prs[2], { fix: 'checks', fixPerson: 'p1', ...patch }); Object.assign(d.prs[4], { fix: 'conflicts', fixPerson: 'p1' }); return d }
  const fix = n => `[data-id="https://github.com/demo/demo/pull/${n}"] .check`, pull = 'https://github.com/demo/demo/pull/103'
  await post(fixable()); await run('__step(10)'); await openTab('prs'); await sent()
  check('a pull request offers to have its checks or its conflicts fixed', await text(fix(103)) === 'Ask to fix the checks' && await text(fix(105)) === 'Ask to fix the conflicts' && await run(`document.querySelectorAll('#items .check').length`) === 2)
  await click(`[data-id="${pull}"] .go`); check('and can still be opened', (await sent()) === `{"url":"${pull}"}`)
  await run('__step(30)'); await click(fix(103)); await run(`document.querySelector('${fix(103)}')?.click()`)
  check('a fix is asked for once', (await sent()) === `{"askFix":"${pull}"}` && !(await isOn(fix(103))) && await text(fix(103)) === 'Sending…')
  for (const [status, words] of [['sent', 'Sent'], ['gone', 'No longer there'], ['refused', 'Open the chat to ask']]) { await answered('fix:' + pull, status); check(`the fix button says ${words}`, await text(fix(103)) === words && !(await isOn(fix(103)))) }
  await answered('fix:' + pull, 'failed'); check('a failed ask can be tried again', await isOn(fix(103)) && await text(fix(103)) === 'Could not send. Try again')
  await answered('fix:' + pull, 'sent'); await post(fixable({ updatedAt: 1 })); await run('__step(10)'); check('and so can a changed pull request', await isOn(fix(103)))
  // Once asked, the reading offers no fix, and the row keeps what the button said
  await post(fixable({ updatedAt: 2 })); await run('__step(10)'); await run('__step(30)'); await click(fix(103)); await sent()
  await post(fixable({ updatedAt: 2, fix: null })); await run('__step(10)')
  check('a sent fix stays on its row when the reading offers none', await text(fix(103)) === 'Sending…' && !(await isOn(fix(103))))
  await answered('fix:' + pull, 'unsure'); check('and so does the doubt about it', await text(fix(103)) === 'It may have arrived. Open the chat' && !(await isOn(fix(103))))
  await post(fixable({ updatedAt: 2, fix: 'conflicts' })); await run('__step(10)'); check('a new reason can be asked about', await isOn(fix(103)) && await text(fix(103)) === 'Ask to fix the conflicts')
  await post(fixable({ updatedAt: 3, fix: null })); await run('__step(10)'); check('a later change clears the words', await run(`!document.querySelector('${fix(103)}')`))
  // The rows above it go, so it lands where another one was
  const moved2 = fixable({ updatedAt: 1 }); moved2.prs.splice(0, 2); await run('__step(30)'); await post(moved2); await run('__step(1)'); await sent()
  await tapOn(fix(103)); check('a fix click just after the rows moved is ignored', (await sent()) === '')
  await run('__step(30)'); await tapOn(fix(103)); check('and lands once they rest', (await sent()) === `{"askFix":"${pull}"}`)
}
