import { run, projects, recordRequests, post, open, shot, sizedAt, clicking, sent, text } from '../bench/browser.mjs'

// Stops that need you, warnings that are only listed, rows from other chats and closed ones
export default async function checkAway(check) {
  const click = clicking(10)
  const has = sel => run(`!!document.querySelector(${JSON.stringify(sel)})`)
  const size = sizedAt(2)
  const openTab = name => run(`const t = document.querySelector('#tabs [data-tab=${name}]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(30)`)
  const badge = name => run(`(() => { const s = document.querySelector('#tabs [data-tab=${name}] span'); return s.hidden ? '' : s.textContent })()`)
  const start = async data => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(data); await run('__step(30)'); await sent() }
  const sign = name => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === ${JSON.stringify(name)}); return t.dataset.status + '|' + (t.children[1].hidden ? '' : t.children[1].textContent) })()`)
  const lead = d => d.people[8], stop = d => d.needs.find(n => n.id === 'st8'), row = '#items [data-id=st8]'
  // The reading may show whoever stopped as waiting on you, which the stop itself must not read as
  const asked = () => { const d = projects(); Object.assign(lead(d), { status: 'waiting', blocker: { kind: 'you', text: 'Needs you', since: d.now - 60000 } }); return d }
  await size(1400, 900); await start(asked()); await openTab('needs')
  const mine = asked().needs.filter(n => !n.isOther && !n.isOld), count = mine.length, who = new Set(mine.map(n => n.person)).size
  check('a stopped lead that needs you still says it stopped', await sign(lead(asked()).name) === 'stopped|Stopped: usage limit')
  check('and is counted under need you only', await badge('needs') === String(count) && await text('#chips [data-status=waiting]') === `${who} need you` && await run(`document.querySelector('#chips [data-status=stopped]').hidden`))
  check('its row is tagged Stopped in rust and says what the reading says', await text(row + ' .meta em') === 'Stopped' && await run(`getComputedStyle(document.querySelector('${row} .meta em')).backgroundColor`) === 'rgb(138, 59, 18)' && await text(row + ' .what') === stop(asked()).text)
  check('with Open chat and Dismiss, and no reply box', await text(row + ' [data-role=open]') === 'Open chat' && await text(row + ' .drop') === 'Dismiss' && !(await has(row + ' input')))
  await shot('new-needs-wide')
  await run('__step(30)'); await click(row + ' .drop'); check('Dismiss is sent for it', (await sent()) === '{"dismiss":"st8"}')
  const unheld = asked(); stop(unheld).agentId = ''; await post(unheld); await run('__step(30)')
  check('without a chat to open it is shown at its desk', await text(row + ' [data-role=open]') === 'Show at desk')
  const aged = asked(); stop(aged).isOld = true; await post(aged); await run('__step(10)')
  check('one folded away for its age is counted as stopped instead', await text('#chips [data-status=stopped]') === '1 stopped' && await badge('needs') === String(count - 1))
  await start({ ...asked(), isList: true })
  check('the list says it stopped, and needs you first', await run(`(() => { const r = document.querySelector('#groups [data-id=p8]'); return r.dataset.status === 'stopped' && r.querySelector('em').textContent === 'Stopped: usage limit' && r.textContent.includes(${JSON.stringify(stop(asked()).text)}) })()`))

  // Listed, never counted
  const warned = () => { const d = projects(); d.warnings.find(w => w.kind === 'other-branch').at = d.now; d.warnings.sort((a, b) => b.at - a.at); return d }
  await start(warned()); await openTab('warnings')
  const kinds = () => run(`[...document.querySelectorAll('#items .item .meta em')].map(e => e.textContent).join()`)
  check('the other-branch warning is listed last, newest or not', await kinds() === 'Stuck,Same file,Other branch')
  check('and is not counted', await badge('warnings') === '2')
  const tone = sel => run(`getComputedStyle(document.querySelector('${sel}')).backgroundColor`)
  check('it looks quieter, with no red and no amber', !['rgb(179, 52, 31)', 'rgb(143, 91, 0)'].includes(await tone('#items .hush em')) && await run(`document.querySelector('#items .hush em').className === 'quiet' && getComputedStyle(document.querySelector('#items .hush .what')).color !== getComputedStyle(document.querySelector('#items .item:not(.hush) .what')).color`))
  await shot('new-warnings-wide')
  const alone = warned(); alone.warnings = alone.warnings.filter(w => w.kind === 'other-branch'); await post(alone); await run('__step(10)')
  check('alone it leaves the tab without a count', await badge('warnings') === '' && await kinds() === 'Other branch')

  const burning = () => { const d = projects(); d.warnings = [{ id: 'tokens:p0', kind: 'tokens', used: '24.0M', text: 'Build the cart used 24.0M tokens in the last 30 minutes, 80% by 7 helpers', people: ['p0'], at: d.now }]; return d }
  await start(burning()); await openTab('warnings')
  check('a chat using tokens fast is tagged Tokens and counted', await kinds() === 'Tokens' && await badge('warnings') === '1')
  await shot('new-warnings-tokens')
  await run('__step(30)'); await click('#items .item')
  check('and it opens that chat like other warnings', await text('#card h2') === burning().people[0].name)
  await click('#card .close')

  // One chat in view, and rows about another
  const whole = () => {
    const d = projects(), gone = { id: 'r9', person: 'p9', agentId: '', who: 'Far builder', session: 'Payments page', text: 'The refund path is done.', at: d.now - 60000, isOld: false, tool: 'claude', provider: '', place: null }
    d.ready.push(gone); d.needs = d.needs.filter(n => n.id !== 'st8')
    d.warnings = [{ id: 'far', kind: 'stuck', text: 'Far builder has been on one step for 12 minutes', people: ['p9'], at: d.now }, { id: 'both', kind: 'same-file', text: 'Two changed total.js', people: ['p9', 'p1'], at: d.now - 60000 }]
    return d
  }
  const one = () => { const d = whole(); d.selected = 'p0'; d.people = d.people.filter(p => p.session === 'p0'); d.needs = d.needs.filter(n => n.isOther || d.people.some(p => p.id === n.person)); return d }
  const under = id => run(`(() => { let e = document.querySelector('${id}'); while (e && !e.classList.contains('group')) e = e.previousElementSibling; return e ? e.firstChild.textContent : '' })()`)
  await start(one()); await openTab('needs')
  const showOthers = () => run(`const g = [...document.querySelectorAll('#items .group')].find(g => g.firstChild.textContent === 'Other chats'); if (g && g.getAttribute('aria-expanded') === 'false') g.click(); __step(30)`)
  await showOthers()
  check('a finished turn from another chat is under Other chats', await under('[data-id=r9]') === 'Other chats' && await under('[data-id=r6]') === 'Ready to look at')
  check('and is still not counted', await badge('needs') === String(one().needs.filter(n => !n.isOther && !n.isOld).length))
  await run('__step(30)'); await click('[data-id=r9] [data-role=open]')
  check('clicking it asks for everyone', (await sent()) === '{"session":"all"}')
  await post(whole()); await run('__step(30)')
  check('and shows its person', await text('#card h2') === whole().people[9].name && !(await run(`document.querySelector('#card').hidden`)))
  await click('#card .close'); await openTab('needs')
  check('with everyone in view it is not another chat', await under('[data-id=r9]') === 'Ready to look at')
  await start(one()); await openTab('warnings')
  const rows = () => run(`[...document.querySelectorAll('#items > *')].map(e => e.classList.contains('group') ? '# ' + e.firstChild.textContent : e.querySelector('.what').textContent).join(' / ')`)
  check('a warning about another chat is under Other chats, one that touches this one is not', await rows() === 'Two changed total.js / # Other chats / Far builder has been on one step for 12 minutes' && await badge('warnings') === '2')
  await run('__step(30)'); await click('#items .item'); check('one that touches this chat shows whoever is in it', (await sent()) === '' && await text('#card h2') === one().people[1].name); await click('#card .close'); await openTab('warnings')
  await run('__step(30)'); await click('#items .group + .item'); check('clicking it asks for everyone too', (await sent()) === '{"session":"all"}')
  await post(whole()); await run('__step(30)'); check('and shows its person', await text('#card h2') === whole().people[9].name)

  // A closed chat cannot be asked anything
  const closed = () => { const d = projects(); Object.assign(d.prs[2], { fix: 'checks', isChatClosed: true }); d.prs[4].isChatClosed = false; return d }
  const pr = `[data-id="https://github.com/demo/demo/pull/103"]`, has103 = what => run(`!!document.querySelector('[data-id$="/103"] ${what}')`)
  await start(closed()); await openTab('prs')
  check('a pull request of a closed chat says so and offers no fix', (await run(`document.querySelector('[data-id$="/103"]').textContent`)).includes('Chat closed') && !(await has103('.check')))
  await shot('new-prs-wide')
  const reopened = closed(); reopened.prs[2].isChatClosed = false; await post(reopened); await run('__step(10)')
  check('an open one still offers it and says nothing', await has103('.check') && !(await run(`document.querySelector('[data-id$="/103"]').textContent`)).includes('Chat closed'))

  await size(400, 800)
  for (const [tab, data] of [['needs', asked()], ['warnings', one()], ['prs', projects()]]) {
    await start(data); await openTab(tab); if (tab === 'warnings') await shot('new-warnings-one-narrow'); else await shot(`new-${tab}-narrow`)
    check(`nothing is wider than 400px on ${tab}`, await run(`document.documentElement.scrollWidth <= 400 && [...document.querySelectorAll('#items .item')].every(e => e.scrollWidth <= e.clientWidth + 1)`))
  }
  await start(one()); await openTab('needs'); await showOthers(); await shot('new-needs-one-narrow')
  await start({ ...asked(), isList: true }); await shot('new-list-narrow')
  await size(1400, 900)
}
