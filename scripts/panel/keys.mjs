import { office } from '../../game/demo.mjs'
import { run, post, feed, clicking, sent } from '../bench/browser.mjs'
import { press, onTab, openOffice } from '../bench/panel.mjs'

// Keys, tabs, text that stays text, Nabil, and the other chats
export default async function checkKeys(check) {
  const click = clicking(10)
  await openOffice()
  check('Needs you is the first tab', await onTab() === 'needs')
  await click('#items .item:nth-child(2)'); check('a need asks to open its chat', (await sent()) === '{"open":"agent-4"}')
  await click('#items .item:nth-child(1) .go'); check('a need with no chat shows the desk instead', (await sent()) === '' && !(await run(`document.querySelector('#card').hidden`)) && await run(`document.querySelector('#card .chat').hidden`))
  await press('Escape'); check('Esc closes the card first', await run(`document.querySelector('#card').hidden`) && await onTab() === 'needs')
  await press('Escape'); check('Esc then closes the panel', await onTab() === 'closed')
  await openOffice(); await press('Escape')
  await press('p'); check('P opens pull requests', await onTab() === 'prs')
  await click('#items button.item'); check('a pull request asks for its GitHub page', (await sent()) === '{"url":"https://github.com/demo/demo/pull/102"}')
  await press('t'); check('T opens the team', await onTab() === 'team' && await run(`document.querySelectorAll('#list > button').length`) === 12)
  await press('n'); const first = await run(`document.activeElement.dataset.person`); await press('n'); check('N steps through the needs', first === 'p3' && await run(`document.activeElement.dataset.person`) === 'p4')
  await feed(12); await run('__step(5)'); check('a new reading keeps the keyboard focus', await run(`document.activeElement.dataset.person`) === 'p4')
  const needs = await run(`[...document.querySelectorAll('#items .item[data-person]')].map(e => e.dataset.id)`), seen = await run(`document.activeElement.dataset.id`)
  const left = office(12); left.needs = left.needs.filter(n => n.id !== seen); await post(left); await run('__step(5)'); await press('n'); const after = await run(`document.activeElement.dataset.id || document.activeElement.tagName`)
  check('N after an answered row does not skip the next one', after === needs[needs.indexOf(seen) + 1])
  await feed(12); await run('__step(5)')
  await click('#tabs [data-tab=today]'); check('Today asks for the summary', (await sent()).includes('"summary":true'))
  await post({ report: { text: '<img src=x onerror=alert(1)>' } }); check('summary text is shown as text', await run(`document.querySelector('#items pre').textContent.startsWith('<img') && !document.querySelector('#items img')`))
  const bad = office(12); bad.needs[0].text = '<img src=x>'; bad.prs[0].url = 'javascript:alert(1)'; bad.canOpen = false
  await post(bad); await run('__step(5)'); await click('#tabs [data-tab=needs]')
  check('session text is never markup', await run(`!document.querySelector('#items img') && document.querySelector('#items .what').textContent === '<img src=x>'`))
  check('without navigation no chat is offered', await run(`![...document.querySelectorAll('#items .go')].some(g => g.textContent === 'Open chat')`))
  await click('#tabs [data-tab=prs]'); check('only GitHub links are clickable', await run(`document.querySelectorAll('#items button.item').length`) === 6)
  // A new need brings Nabil over to where you stand
  const more = office(12); more.needs.push({ ...more.needs[0], id: 'new', person: 'p1' }); await post(more)
  let told = false; for (let i = 0; i < 80 && !told; i++) { await run('__step(10, 100)'); told = await run(`document.querySelector('.tag.nabil small').textContent === 'Someone needs you' && !document.querySelector('.tag.nabil small').hidden`) }
  check('Nabil comes to tell you about a new need', told)
  await run('__step(80, 100)'); check('and then goes back to his rounds', await run(`document.querySelector('.tag.nabil small').hidden`))
  // Other chats sit apart, never look for a desk and never bring Nabil over
  await click('#tabs [data-tab=needs]'); await post(office(12)); await run('__step(10)')
  const others = () => run(`document.querySelectorAll('#items .item.other').length`)
  check('more than three other chats start collapsed', await others() === 0 && await run(`document.querySelector('.group span').textContent`) === '5')
  check('the main count is the watched teams only', await run(`document.querySelector('#tabs [data-tab=needs] span').textContent`) === '4')
  await click('.group'); await sent()
  check('other chats open, with a button only where a chat exists', await others() === 5 && await run(`document.querySelectorAll('#items button.item.other, #items .item.other .go').length`) === 1)
  await click('#items .item.other'); check('a row with no chat does nothing', (await sent()) === '' && await run(`document.querySelector('#card').hidden`))
  await click('#items .item.other .go'); check('a row with a chat opens it', (await sent()) === '{"open":"agent-other"}')
  const extra = office(12); extra.needs.push({ ...extra.needs.at(-1), id: 'o9' }); await post(extra); let came = false
  for (let i = 0; i < 30 && !came; i++) { await run('__step(10, 100)'); came = await run(`!document.querySelector('.tag.nabil small').hidden`) }
  check('a new question from another chat does not bring Nabil', !came)
}
