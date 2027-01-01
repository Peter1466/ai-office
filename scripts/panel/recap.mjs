import { office, showcaseRecap } from '../../game/demo.mjs'
import { run, post, feed, shot, size, clicking, sent, text } from '../bench/browser.mjs'
import { press, openOffice, tapOn } from '../bench/panel.mjs'

// One page that says what everyone is doing, asked for again only when it is old
export default async function checkRecap(check) {
  const click = clicking(10), now = office(12).now
  const isOpen = () => run(`!document.querySelector('#recap').hidden`), asks = async () => (await sent()).split('{"recap":true}').length - 1
  const all = sel => run(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.textContent)`)
  const focused = () => run(`document.activeElement.id || document.activeElement.className`)
  const key = async k => { await press(k); await run('__step(5)') }
  const later = async ms => { await post({ ...office(12), now: now + ms }); await run('__step(5)') }
  const base = showcaseRecap(now)
  const answer = async (patch = {}, session = 'all') => { await post({ recap: { ...base, ...patch, session } }); await run('__step(5)') }
  await size(1400, 900); await openOffice(); await sent()
  check('the button sits beside List and names its key', await run(`(() => { const b = document.querySelector('#recapbtn'); return b.previousElementSibling.id === 'switch' && b.textContent === 'Recap' && b.getAttribute('aria-keyshortcuts') === 'r' && b.title.endsWith('(R)') })()`))
  await click('#recapbtn')
  check('it opens, asks once and says it is reading', await isOpen() && await asks() === 1 && await text('#recap .says') === 'Reading the last 10 minutes…' && await run(`document.activeElement.matches('#recap .close') && document.querySelector('#recap .copy').disabled`))
  await answer(); await sent()
  check('what needs you leads the counts', await text('#recap .sum') === '1 needs you · 1 working · 1 finished')
  check('each chat is named by its task, in the order read', (await all('#recap h3 button')).join() === 'Payments page,Demo shop checkout,Update the docs')
  check('the state is words, with the step', (await all('#recap .chip')).join() === 'Needs you · step 2 of 4,Working · step 3 of 5,Finished')
  check('the question, the step and the time left', (await all('#recap .now')).join('|') === 'Asks Keep the old total, or take the new one?|Now Writing the tests, about 8–20 min left')
  check('what the lead said, as bullets of their own', (await all('#recap article:nth-child(2) .part:nth-of-type(1) li')).join('|') === 'The coupon field works, now I am adding its tests.|The total is now worked out on the server.')
  check('what was done, in words', (await all('#recap article:nth-child(2) .part:nth-of-type(2) li')).join('|') === 'Changed cart.js, coupon.js, items.js and 2 more files|Check passed: npm test|Opened pull request #106 Coupon field')
  check('each helper in one line', (await all('#recap article:nth-child(2) .part:nth-of-type(3) li')).join('|') === 'Build the cart API: working, step 2 of 4, editing login.js|Review the cart: finished 3m ago|and 2 more')
  check('and the quiet chats are counted', await text('#recap .quiet') === 'Nothing in the last 10 minutes: 3 chats')
  await shot('recap-wide')
  check('words stand 4.5 to 1 from their ground', await run(`(() => {
    const draw = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const read = c => { draw.clearRect(0, 0, 1, 1); draw.fillStyle = c; draw.fillRect(0, 0, 1, 1); return [...draw.getImageData(0, 0, 1, 1).data] }
    const light = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0)
    const ground = e => { for (; e; e = e.parentElement) { const c = read(getComputedStyle(e).backgroundColor); if (c[3] > 200) return c } return [255, 255, 255] }
    return [...document.querySelectorAll('#recap *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).every(e => { const a = light(read(getComputedStyle(e).color)), b = light(ground(e)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5 })
  })()`))
  await click('#recap .link'); check('a pull request asks for its GitHub page', (await sent()) === '{"url":"https://github.com/demo/demo/pull/106"}')
  // Asked again only when old, and nothing moves when nothing changed
  await size(1400, 420); await run('__step(10)')
  await run(`window.__node = document.querySelector('#recap article:nth-child(2)'); document.querySelector('#recap article:nth-child(2) .person').focus(); document.querySelector('#recap .text').scrollTop = 40`)
  await later(14000); check('a reading soon after asks nothing', await asks() === 0)
  await later(16000); check('one 15 seconds later asks once', await asks() === 1)
  await later(18000); check('and not again while that is on its way', await asks() === 0)
  await answer({ now: now + 18000 })
  const isKept = () => run(`document.querySelector('#recap article:nth-child(2)') === __node && document.activeElement.matches('#recap article:nth-child(2) .person') && document.querySelector('#recap .text').scrollTop === 40`)
  check('the same answer redraws nothing and moves nothing', await isKept())
  const changed = structuredClone(base.chats); changed[1].doing = 'Running the tests'
  await answer({ chats: changed })
  check('a changed chat is drawn again and keeps the focus and the scroll', !await isKept() && (await all('#recap .now span'))[1] === 'Running the tests, about 8–20 min left' && await run(`document.activeElement.matches('#recap article:nth-child(2) .person') && document.querySelector('#recap .text').scrollTop === 40`))
  await sent(); await click('#recap .again'); check('Refresh asks at once', await asks() === 1 && await text('#recap .again') === 'Reading…')
  await answer(); check('and reads Refresh again', await text('#recap .again') === 'Refresh')
  await size(1400, 900); await run('__step(10)')
  // Copy
  await run(`window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { __copied = t } } })`)
  await click('#recap .copy'); const copied = await run('__copied')
  check('Copy gives the same as bullet points', await text('#recap .copy') === 'Copied' && copied.startsWith('Recap, last 10 minutes\n1 needs you · 1 working · 1 finished\n\nPayments page: Needs you, step 2 of 4') && copied.includes('\n- Asks: Keep the old total') && copied.includes('\n  - Check passed: npm test\n') && copied.includes('\n  - Review the cart: finished 3m ago') && copied.endsWith('Nothing in the last 10 minutes: 3 chats'))
  // A view of its own
  await answer({ chats: [] }, 'elsewhere'); check('an answer for a view since left is dropped', (await all('#recap article')).length === 3)
  await sent(); await post({ ...office(12), selected: 's' }); await run('__step(5)')
  check('another chat picked asks for it at once', await asks() === 1 && (await all('#recap article')).length === 0)
  await post(office(12)); await run('__step(5)'); await sent()
  // Failing, empty and old
  await answer({ error: 'boom' }); check('a failure is said, with Try again', await text('#recap .says') === 'Could not make the recap.' && await text('#recap .retry') === 'Try again' && !(await text('#recap')).includes('boom'))
  await click('#recap .retry'); check('Try again asks', await asks() === 1)
  await answer(); await answer({ error: 'boom' }); check('a later failure is said above the chats it leaves', await run(`document.querySelector('#recap .text').firstElementChild.textContent === 'Could not make the recap.' && document.querySelectorAll('#recap article').length === 3`) && await text('#recap .retry') === 'Try again')
  await answer({ chats: [], quiet: 4 }); check('nothing happened is said', await text('#recap .text') === 'Nothing happened in the last 10 minutes')
  await post({ ...office(12), people: [], home: [], sessions: [] }); await answer({ chats: [], quiet: 0 }); check('an office with no chats says how to start one', (await text('#recap .text')).startsWith('No Claude Code or Codex chats yet'))
  await post(office(12)); await run('__step(5)'); await sent()
  await answer(); await post({ error: 'gone' }); await run('__step(5)')
  check('old news says so and offers no Refresh', await run(`!document.querySelector('#recap .old').hidden && document.querySelector('#recap .again').disabled && document.querySelectorAll('#recap article').length === 3`))
  await feed(12); await run('__step(5)'); await sent()
  // Text from sessions stays text
  const bad = structuredClone(base.chats); bad[0].task = '<img src=x>'; bad[0].doing = '<img src=y>'; bad[1].did[2].url = 'javascript:alert(1)'; bad[1].tool = 'codex'; bad[2].state = 'unknown'; bad[2].did = []
  await answer({ chats: bad })
  check('session text is never markup, and only GitHub links are buttons', await run(`!document.querySelector('#recap img, #recap .link')`) && await text('#recap h3 button') === '<img src=x>')
  check('Codex is named, and a chat that cannot be read says so', await text('#recap article:nth-child(2) h3 small') === 'Codex' && (await all('#recap .chip'))[2] === "Can't read" && (await all('#recap .now span')).at(-1) === "The office can't read this chat's log")
  // Keys and focus
  await sent(); await key('p'); await key('t'); await key('n'); check('no panel opens behind it', await run(`document.querySelector('#recap').hidden === false`) && (await sent()) === '')
  await key('Escape'); check('Escape closes it and gives the focus back', !await isOpen() && await focused() === 'recapbtn')
  await key('r'); check('R opens it', await isOpen())
  await key('r'); check('and closes it', !await isOpen())
  await click('#recapbtn'); await click('#recap .close'); check('Close gives the focus back', !await isOpen() && await focused() === 'recapbtn' && await run(`document.querySelector('#recapbtn').getAttribute('aria-expanded') === 'false'`))
  // A name opens its person
  await click('#recapbtn'); await answer(); await click('#recap article:nth-child(2) .person')
  check('a name opens that person in the office', !await isOpen() && await run(`!document.querySelector('#card').hidden`) && await text('#card h2') === 'Worker 0')
  await key('Escape'); await sent()
  // Only one of the two is open
  const long = office(12); long.answers = [{ person: 'p0', name: 'Worker 0', agentId: 'agent-0', answer: { id: 'x', at: long.now - 1000 } }]
  await post(long); await run('__step(5)'); await click('#last'); check('the reader opens', await run(`!document.querySelector('#reader').hidden`))
  await click('#recapbtn'); check('the recap takes its place', await isOpen() && await run(`document.querySelector('#reader').hidden && document.body.classList.contains('reading')`))
  await click('#last'); check('and the reader takes it back', !await isOpen() && await run(`!document.querySelector('#reader').hidden && document.body.classList.contains('reading')`))
  await click('#reader .close'); await sent()
  // The list view and a narrow window
  await click('#switch'); await click('#recapbtn'); await answer(); check('it works in the list view', await isOpen() && (await all('#recap article')).length === 3)
  await size(400, 800); await run('__step(10)')
  check('at 400 px it fits, and nothing scrolls sideways', await run(`(() => { const t = document.querySelector('#recap .text'); return document.documentElement.scrollWidth <= 400 && t.scrollWidth <= t.clientWidth && [...document.querySelectorAll('#recap, #recap button, #recap li, #recapbtn')].every(e => e.getBoundingClientRect().right <= 400 && e.getBoundingClientRect().left >= 0) })()`))
  check('and every state still shows', await run(`[...document.querySelectorAll('#recap .chip')].every(e => e.getBoundingClientRect().width > 0)`))
  check('the head of the recap stays on one line', await run(`[...document.querySelectorAll('#recap .line button')].every(b => b.getBoundingClientRect().top < document.querySelector('#recap h2').getBoundingClientRect().bottom)`))
  await shot('recap-narrow')
  await tapOn('#recap .close'); await size(1400, 900); await click('#switch')
  // The demo answers itself and sends nothing
  await post(office(0)); await run('__step(10)'); await click('#fold'); await run(`if (!document.querySelector('#items .act')) document.querySelector('#tabs [data-tab=needs]').click(); __step(10)`); await click('#items .act'); await sent(); await click('#recapbtn')
  check('the demo shows made-up chats and asks nothing', await isOpen() && (await all('#recap article')).length === 3 && (await sent()) === '')
  await shot('recap-demo')
  await click('#demo button'); check('leaving the demo closes it', !await isOpen())
  // A clock behind the demo's, so its age alone would not clear it
  await post({ ...office(12), now: 1 }); await run('__step(10)'); await click('#recapbtn'); check('and nothing made up stays behind', await text('#recap .says') === 'Reading the last 10 minutes…' && (await all('#recap article')).length === 0)
}
