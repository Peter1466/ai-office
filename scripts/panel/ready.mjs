import { office } from '../../game/demo.mjs'
import { run, recordRequests, post, open, clicking, sent, text } from '../bench/browser.mjs'

// Finished turns sit under the needs and count for nothing
export default async function checkReady(check) {
  const click = clicking(10)
  const done = (i, ago, patch) => ({ id: 's:' + i, person: 'p' + i, agentId: 'agent-' + i, who: 'Worker ' + i, session: 'Demo', text: 'Let me know which option you prefer.', at: office(12).now - ago, tool: 'claude', provider: '', isOld: false, place: null, ...patch })
  const reading = () => ({ ...office(12), ready: [done(8, 60000), done(10, 3600000, { agentId: '' }), done(11, 30 * 3600000, { isOld: true })] })
  const groups = () => run(`[...document.querySelectorAll('#items .group')].map(g => g.firstChild.textContent + ':' + g.querySelector('span').textContent).join()`)
  await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(office(12)); await run('__step(10)'); await post(reading()); await run('__step(30)'); await sent()
  check('finished turns are listed under the needs, the old one under Older', await groups() === 'Ready to look at:2,Other chats:5,Older:1' && await run(`[...document.querySelectorAll('#items .item')].map(i => i.dataset.id).join()`) === 'n3,n4,n5,n7,s:10,s:8')
  check('and count for nothing', await text('#tabs [data-tab=needs] span') === '4' && await text('#chips [data-status=waiting]') === '4 need you' && await run(`document.querySelector('.tag.nabil small').hidden`))
  await click('[data-id="s:8"] .go'); check('its chat can be opened', (await sent()) === '{"open":"agent-8"}')
  await click('[data-id="s:10"] .go'); check('without one its card is', (await sent()) === '' && await text('#card h2') === 'Worker 10'); await click('#card .close'); await run('__step(30)')
  await click('[data-id="s:8"] .drop'); await run(`document.querySelector('[data-id="s:8"] .drop').click()`)
  check('Looked at is sent once', (await sent()) === '{"dismiss":"s:8"}' && await text('[data-id="s:8"] .state') === 'Sending…')
  await post({ answered: { key: 'dismiss:s:8', status: 'sent' } }); await run('__step(3)'); check('and says so', await text('[data-id="s:8"] .state') === 'Looked at')
  await click('#items .group'); check('the group folds', await run(`!document.querySelector('[data-id="s:8"]')`))
}
