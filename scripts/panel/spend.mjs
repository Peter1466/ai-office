import { office } from '../../game/demo.mjs'
import { server, send, run, recordRequests, post, visit, open, shot, sizedAt, clicking, text } from '../bench/browser.mjs'

// What a whole chat used, and what a chat that rested long reads again: on the card, the row and nowhere louder
export default async function checkSpend(check) {
  const isHidden = sel => run(`document.querySelector(${JSON.stringify(sel)}).hidden`), click = clicking(10)
  const size = sizedAt(2)
  const now = office(12).now, used = { tokens: 9400000, byHelpers: 5828000, helpers: 7, isAtLeast: false }, cold = { since: now - 2 * 3600000, tokens: 320000 }, holds = { used: 310000, compactions: 1 }
  const chat = (patch = {}) => { const d = office(12); Object.assign(d.people[0], { usage: used, context: holds, cold: null, ...patch }); return d }
  const context = async patch => { await post(chat(patch)); await run('__step(5)'); return await isHidden('#card .context') ? '' : text('#card .context') }
  const openTab = async () => { await run(`const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10)`) }
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(chat()); await run('__step(10)'); await openTab(); await click('#list [data-id=p0]')
  check('a lead card says what the chat used, its helpers, and what it holds', await context() === '9.4M tokens used, 62% by 7 helpers · holds 310k now, compacted once')
  check('one helper is one', await context({ usage: { ...used, helpers: 1 } }) === '9.4M tokens used, 62% by 1 helper · holds 310k now, compacted once')
  check('without helpers there is no share', await context({ usage: { ...used, helpers: 0, byHelpers: 0 } }) === '9.4M tokens used · holds 310k now, compacted once')
  check('a tiny share is under 1%', (await context({ usage: { ...used, byHelpers: 1000 } })).includes(', under 1% by 7 helpers'))
  check('a share is never 100%', (await context({ usage: { ...used, byHelpers: used.tokens - 1 } })).includes(', 99% by 7 helpers'))
  check('a total with a log missing says At least', (await context({ usage: { ...used, isAtLeast: true } })).startsWith('At least 9.4M tokens used'))
  check('999,600 tokens read as 1.0M', (await context({ usage: { ...used, tokens: 999600 } })).startsWith('1.0M tokens used'))
  check('a thousand million is a B', (await context({ usage: { ...used, tokens: 6771903888 } })).startsWith('6.8B tokens used'))
  check('without a total the card says what the chat holds', await context({ usage: null }) === 'Holds 310k tokens now, compacted once')
  check('a total alone is shown', await context({ context: null }) === '9.4M tokens used, 62% by 7 helpers')
  check('with neither there is no line', await context({ usage: null, context: null }) === '')
  await context()
  check('the facts of a lead keep the cost and leave the tokens to that line', (await text('#card .facts')).startsWith('$4.18 · ') && !(await text('#card .facts')).includes('tokens'))
  await post(chat({ cost: undefined })); await run('__step(5)')
  check('and without a cost show no tokens at all', !(await text('#card .facts')).includes('tokens'))
  await post(chat({ cold })); await run('__step(5)')
  check('a cold chat says what the next message reads', !await isHidden('#card .cold') && await text('#card .cold') === 'Last reply 2h ago. Your next message reads about 320k tokens again. For a new task, a new chat reads less.')
  await shot('spend-card-wide')
  await post(chat()); await run('__step(5)'); check('a chat that is not cold has no such line', await isHidden('#card .cold'))
  await post(chat({ cold })); await run('__step(5)'); await click('#card .close'); await click('#list [data-id=p1]')
  check('a helper card says what it holds and keeps its tokens', await text('#card .context') === 'Holds 310k tokens now, compacted once' && (await text('#card .facts')).includes('841k tokens in') && await isHidden('#card .cold'))
  await click('#card .close')
  // Nothing about a cold chat asks for you
  const loud = () => run(`['#tabs', '#chips', '#counts', '#items', '#note'].map(s => document.querySelector(s).innerText).join('|')`)
  await post(chat()); await run('__step(10)'); const calm = await loud(); await post(chat({ cold })); await run('__step(10)')
  check('a cold chat adds no need, alert or chip', await loud() === calm)
  const home = { id: 'gone', name: 'Lead', task: 'Old task', agentId: '', at: now - 3 * 3600000, last: 'Ran the tests', place: null, usage: used, context: holds, cold }
  const listed = () => ({ ...chat({ cold }), home: [home], isList: true })
  await post(listed()); await click('#switch')
  const row = id => `#groups [data-id=${id}]`, line = 'Next message reads about 320k tokens again · 9.4M tokens used, 62% by 7 helpers'
  const height = id => run(`document.querySelector('${row(id)}').offsetHeight`)
  check('a lead row has the line, the cold part first, in full as its title', await text(row('p0') + ' .spend') === line && !await isHidden(row('p0') + ' .spend') && await run(`document.querySelector('${row('p0')} .spend').title`) === line)
  check('and reads it out', (await run(`document.querySelector('${row('p0')}').getAttribute('aria-label')`)).endsWith(', ' + line))
  check('a lead who went home has it too', await text(row('gone') + ' .spend') === line && !await isHidden(row('gone') + ' .spend'))
  check('a helper row has no third line and keeps its height', await isHidden(row('p1') + ' .spend') && await height('p1') === 50 && await height('p0') > 60)
  await shot('spend-list-wide')
  await post({ ...chat({ usage: null, cold }), isList: true }); await run('__step(5)'); check('a row with only a cold chat says only that', await text(row('p0') + ' .spend') === 'Next message reads about 320k tokens again')
  await post({ ...chat({ usage: null }), isList: true }); await run('__step(5)'); check('and one with neither is as before', await isHidden(row('p0') + ' .spend') && await height('p0') === 50)
  // A row must not grow under the pointer, which would move the rows below it
  const box = await run(`(() => { const b = document.querySelector('${row('p1')}').getBoundingClientRect(); return [b.x + 60, b.y + 20] })()`), point = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await point(...box); await post(listed()); await run('__step(5)'); const isStill = await isHidden(row('p0') + ' .spend')
  await point(1, 899); await post(listed()); await run('__step(5)')
  check('the line waits until nobody is on the rows', isStill && !await isHidden(row('p0') + ' .spend'))
  await point(...box); const tall = await height('p0'), over = listed(); over.home = []; Object.assign(over.people[0], { usage: null, cold: null, steps: { done: 1, total: 3, text: 'Next', left: null } }); await post(over); await run('__step(5)')
  check('and there an old line goes, while a new bar moves no row', await text(row('p0') + ' .spend') === '' && await height('p0') === tall)
  await point(1, 899)
  await post(listed()); await run(`__step(5); document.querySelector('${row('gone')}').click(); __step(10)`)
  check('the card of a lead who went home shows both lines', !await isHidden('#card .context') && await text('#card .context') === '9.4M tokens used, 62% by 7 helpers · holds 310k now, compacted once' && !await isHidden('#card .cold') && (await text('#card .cold')).startsWith('Last reply 2h ago. '))
  await click('#card .close')
  await size(400, 800); await post(listed()); await run('__step(10)')
  check('at 400 px the row line is cut, not the page', await run(`(() => { const b = document.querySelector('${row('p0')}'), s = b.querySelector('.spend'); return b.scrollWidth <= b.clientWidth && s.scrollWidth > s.clientWidth && s.getBoundingClientRect().right <= 400 && document.documentElement.scrollWidth <= 400 })()`))
  await shot('spend-list-narrow')
  await click(row('p0'))
  check('and the card lines fit', await run(`(() => { const c = document.querySelector('#card'); return ['.context', '.cold'].every(s => { const e = c.querySelector(s); return !e.hidden && e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= c.getBoundingClientRect().right }) })()`))
  await shot('spend-card-narrow')
  await size(1400, 900); await visit(`http://127.0.0.1:${server.address().port}/?night#virtual`); await run('__step(2)'); await recordRequests(); await post(listed()); await run(`__step(10); document.querySelector('${row('p0')}').click(); __step(30)`)
  await shot('spend-night')
}
