import { office } from '../../game/demo.mjs'
import { send, run, post, clicking } from '../bench/browser.mjs'
import { openTab, openOffice } from '../bench/panel.mjs'

// What Codex's last review said, on the lead's card only
export default async function checkCodexline(check) {
  const click = clicking(10)
  await openOffice(); await openTab('team')
  const now = office(12).now, line = () => run(`(() => { const e = document.querySelector('#card .review'); return e.hidden ? '' : e.textContent || '(empty)' })()`)
  const reviewed = review => { const d = office(12); d.people[0].review = review && { round: 1, count: 0, reason: '', isEdited: false, at: now - 4 * 60000, ...review }; return d }
  const say = async (review, words) => { await post(reviewed(review)); await run('__step(5)'); const got = await line(); check(`the card says "${words}" (${got})`, got === words) }
  await post(office(12)); await run('__step(5)'); await click('#list [data-id=p0]')
  check('the made-up lead has an approved review', await line() === 'Codex approved in round 2 · 4m ago')
  await say({ state: 'asked' }, 'Codex review, round 1: no answer yet · 4m')
  await say({ state: 'approved', round: 2, at: now }, 'Codex approved in round 2 · just now')
  await say({ state: 'approved', isEdited: true }, 'Edited since Codex approved')
  await say({ state: 'changes', count: 3 }, 'Codex asked for 3 changes in round 1')
  await say({ state: 'changes', count: 1, round: 2 }, 'Codex asked for 1 change in round 2')
  await say({ state: 'changes' }, 'Codex asked for changes in round 1')
  await say({ state: 'unclear' }, 'Codex answered without a clear verdict')
  for (const [reason, why] of [['off', 'it is turned off'], ['no-git', 'not a git repository'], ['not-installed', 'Codex is not installed'], ['not-signed-in', 'Codex is not signed in'], ['no-tokens', 'no tokens left'], ['model-refused', 'the model was refused'], ['too-long', 'it took too long'], ['failed', 'it failed']]) await say({ state: 'skipped', reason }, 'No Codex review: ' + why)
  await say({ state: 'skipped', reason: 'no-tokens', round: 2 }, 'No Codex review: no tokens left, round 2')
  await say({ state: 'skipped' }, 'No Codex review')
  await say(null, '')
  // Read against the card behind it, as WCAG counts contrast
  const contrast = () => run(`(() => { const light = e => getComputedStyle(e)[e.id ? 'backgroundColor' : 'color'].match(/\\d+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0); return (light(document.querySelector('#card')) + .05) / (light(document.querySelector('#card .review')) + .05) })()`)
  for (const review of [{ state: 'approved' }, { state: 'changes', count: 3 }, { state: 'asked' }]) { await post(reviewed(review)); await run('__step(5)'); const n = await contrast(); check(`the ${review.state} line is readable (${n.toFixed(1)}:1)`, n >= 4.5) }
  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: false })
  await post(reviewed({ state: 'skipped', reason: 'model-refused', round: 2 })); await run('__step(5)')
  check('the review line does not scroll sideways at 400px', await run(`(() => { const c = document.querySelector('#card'), r = c.querySelector('.review').getBoundingClientRect(); return r.width > 0 && r.right <= c.getBoundingClientRect().right && c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= 400 })()`))
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 2, mobile: false })
  const gone = reviewed({ state: 'approved' }); gone.home = [{ id: 'gone', name: 'Lead', task: 'Old task', agentId: '', at: now, last: 'Ran the tests', place: null }]
  await post(gone); await run('__step(5)'); await run(`document.querySelector('#list [data-id=gone]').click(); __step(5)`)
  check('somebody who went home without a review shows none', await line() === '')
  gone.home[0].review = { state: 'approved', round: 1, count: 0, reason: '', isEdited: false, at: now - 4 * 60000 }; await post(gone); await run('__step(5)')
  check('and a lead who went home keeps the last answer', await line() === 'Codex approved in round 1 · 4m ago')
  await click('#card .close'); await post(office(12)); await run('__step(5)')
}
