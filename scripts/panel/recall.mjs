import { office } from '../../game/demo.mjs'
import { run, recordRequests, post, open, size, text } from '../bench/browser.mjs'

// Where a chat was left off: what was asked and what came of it, on the card, and a way to find it by those words
export default async function checkRecall(check) {
  const isHidden = sel => run(`getComputedStyle(document.querySelector('${sel}')).display === 'none'`)
  const now = office(12).now, asks = [{ text: 'Make the <b>total</b> right.', at: now - 3600000 }, { text: 'yes', at: now - 1800000 }], ended = { text: 'It counts once now.', at: now - 1200000 }
  const with0 = (patch, recall) => { const d = office(12); d.needs = d.needs.filter(n => n.person !== 'p0'); Object.assign(d.people[0], { status: 'idle', now: null, lastAction: null, blocker: null, stopped: '', recall, ...patch }); return d }
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(with0({}, { asked: asks, answered: ended })); await run(`__step(10); document.querySelector('#tabs [data-tab=team]').click(); __step(5); document.querySelector('#list [data-id=p0]').click(); __step(5)`)
  check('the card says what was asked and what came of it', await run(`[...document.querySelectorAll('#card .recall p')].map(p => p.textContent).join('|')`) === 'You asked 1h agoMake the <b>total</b> right.|You asked 30m agoyes|Claude answered 20m agoIt counts once now.' && await run(`!document.querySelector('#card .recall b')`))
  check('in place of a screen with nothing on it', await isHidden('#screen') && await isHidden('#card .doing'))
  await post(with0({ status: 'thinking' }, { asked: asks.slice(0, 1), answered: null })); await run('__step(5)'); check('at work the screen is back, with the request', !await isHidden('#screen') && (await text('#card .recall')).startsWith('You asked 1h ago'))
  await post(with0({ stopped: 'error' }, { asked: asks, answered: ended })); await run('__step(5)'); check('one that stopped still says so', await text('#card .doing') === 'Stopped: the provider failed')
  await post(with0({ tool: 'codex' }, { asked: asks, answered: ended })); await run('__step(5)'); check('Codex is named', (await text('#card .recall p:last-child')).startsWith('Codex answered'))
  await post(with0({}, null)); await run('__step(5)'); check('without a request nothing is made up', await isHidden('#card .recall') && !await isHidden('#screen'))
  const d = with0({}, { asked: asks, answered: ended }); d.people[1].files = [{ path: 'src/deep/ledger.ts', at: now, via: 'edit' }]; await post(d); await run('__step(5)')
  const found = words => run(`(() => { const f = document.querySelector('#find'); f.value = '${words}'; f.oninput(); __step(5); return [...document.querySelectorAll('#groups li')].filter(l => !l.hidden && l.querySelector('[data-id]')).map(l => l.querySelector('[data-id]').dataset.id).join() })()`)
  await run(`document.querySelector('#card .close').click(); document.querySelector('#switch').click(); __step(5)`)
  check('somebody is found by a file they changed', await found('ledger') === 'p1'); d.home = [{ id: 'gone', name: 'Lead', task: 'Old', agentId: '', at: now, last: '', files: [{ path: 'src/deep/invoice.ts', at: now, via: 'edit' }], recall: null }]; await post(d); await run('__step(5)'); check('also when they went home', await found('invoice') === 'gone'); check('a folder finds nobody until a slash is typed', await found('deep') === '' && await found('deep/ledger') === 'p1'); check('and by what they were asked', await found('total</b> right') === 'p0')
  await size(414, 800); await run(`document.querySelector('#find').value = ''; document.querySelector('#find').oninput(); document.querySelector('#groups [data-id=p0]').click(); __step(10)`); check('it fits a narrow panel', await run(`(() => { const r = document.querySelector('#card .recall').getBoundingClientRect(), c = document.querySelector('#card').getBoundingClientRect(); return r.left >= c.left && r.right <= c.right })()`)); await size(1400, 900)
}
