import { office } from '../../game/demo.mjs'
import { send, run, sleep, recordRequests, post, open, shot, sizedAt, clicking, sent, text } from '../bench/browser.mjs'

// A stopped chat is told to go on from its row or card, and several at once only after a second click
export default async function checkResume(check) {
  const click = clicking(10)
  const isThere = sel => run(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`), isOff = sel => run(`document.querySelector(${JSON.stringify(sel)})?.disabled === true`)
  const answered = async (id, status) => { await post({ answered: { key: 'resume:' + id, status } }); await run('__step(5)') }
  const size = sizedAt(2)
  const now = office(12).now, soon = now + 3600000, names = ['Demo shop', 'Payments page', 'Release notes', 'Docs cleanup']
  const stops = (...states) => {
    const d = office(12); d.needs = states.map((state, i) => ({ id: 's' + i, person: 'p' + i, agentId: 'agent-' + i, who: 'Worker ' + i, session: names[i], kind: 'stopped', text: 'The provider failed', context: '', options: [], answer: 'none', at: now - 60000, canDismiss: true, resume: { state, at: state === 'early' ? soon : 0 } }))
    for (const n of d.needs) Object.assign(d.people.find(p => p.id === n.person), { stopped: 'error', status: 'idle', now: null, blocker: null })
    return d
  }
  const fresh = async d => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await post(d); await run('__step(10)'); await sent() }
  const one = '#items [data-id=s0] [data-role=resume]', said = '#items [data-id=s0] .state', all = '#items [data-role=resume-all]', back = '#items [data-role=resume-back]', says = '#resume-says'
  const sentence = 'This sends "Continue where you stopped." to: Demo shop, Payments page.'
  const message = ids => ids.map(id => `{"resume":"${id}"}`).join(' ')
  await size(1400, 900); await fresh(stops('ready'))
  check('a stopped chat has Continue, and one alone has no bar', await text(one) === 'Continue' && !await isThere(all))
  const tells = sel => run(`(b => [b.title, b.getAttribute('aria-description')].every(t => t === 'Sends "Continue where you stopped." to this chat'))(document.querySelector('${sel}'))`)
  check('Continue says what it sends before it is pressed', await tells(one))
  await run(`const b = document.querySelector('${one}'); b.click(); b.click(); __step(10)`)
  check('two quick clicks send one message', await sent() === message(['s0']) && await isOff(one) && await text(said) === 'Sending…')
  const results = { sent: 'Sent', gone: 'It already went on', asking: 'It waits for your OK. Open the chat', queued: 'A message is already waiting in the chat', refused: 'Open the chat to continue it', failed: 'Could not send. Try again', unsure: 'It may have arrived. Open the chat', again: 'Already asked to continue. Open the chat if nothing happens.', busy: 'It is working again' }
  for (const [status, words] of Object.entries(results)) {
    await answered('s0', status); const isAgain = ['asking', 'queued', 'failed', 'busy'].includes(status)
    check(`the result ${status} is said, and ${isAgain ? 'it can be tried again' : 'the button is spent'}`, await text(said) === words && await isOff(one) !== isAgain && await run(`document.querySelector('${said}').getAttribute('role')`) === 'status')
  }
  await fresh(stops('ready')); await click(one); await answered('s0', 'gone'); const isSpent = await isOff(one)
  for (let i = 0; i < 60 && await isOff(one); i++) { await sleep(200); await post(stops('ready')); await run('__step(5)') }
  check('a stop that is still listed can be continued again after "It already went on"', isSpent && !await isOff(one) && await text(one) === 'Continue')
  await fresh(stops('early', 'sent', 'codex', 'terminal'))
  const clock = await run(`new Date(${soon}).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`)
  for (const [i, words] of [`The limit resets at ${clock}. Continue it after that, or open the chat to go on sooner.`, 'Already asked to continue. Open the chat if nothing happens.', "Codex chats can't be continued from here yet. Open the chat.", 'Continue it in its terminal.'].entries())
    check(`no button, only words: ${words}`, (await text(`#items [data-id=s${i}]`)).includes(words) && !await isThere(`#items [data-id=s${i}] [data-role=resume]`))
  const later = stops('early'); later.needs[0].resume.at = now + 3 * 86400000; await post(later); await run('__step(5)')
  check('a reset on another day has its date', /resets at \d\d:\d\d on [^.]*\d[^.]*\. Continue/.test(await text('#items [data-id=s0]')))
  const apart = stops('ready', 'early', 'ready', 'ready'); apart.needs[2].isOther = true; apart.needs[3].isOld = true; await fresh(apart)
  check('the bar counts only watched chats that are ready now', !await isThere(all))
  await fresh(stops('ready', 'ready'))
  check('two ready ones have a bar', await text(all) === 'Continue all (2)' && !await isThere(back) && !await isThere(says))
  await run(`document.querySelector('${all}').focus()`); await click(all)
  check('the first click sends nothing and names the chats', await sent() === '' && await text(all) === 'Continue 2 chats' && await text(says) === sentence && await isThere(back))
  check('the focus stays, and the button is described by the sentence', await run(`document.activeElement.dataset.role === 'resume-all' && document.activeElement.getAttribute('aria-describedby') === 'resume-says'`))
  // Later than the guard for rows that just moved, so only the double-click rule can stop it
  await run(`__step(30); document.querySelector('${all}').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); __step(3)`); check('a double click is not a yes', await sent() === '' && await text(all) === 'Continue 2 chats')
  await click(back); check('Not now goes back, with the focus on the first button', await sent() === '' && await text(all) === 'Continue all (2)' && !await isThere(says) && await run(`document.activeElement.dataset.role`) === 'resume-all')
  // Chrome makes no click from a repeat sent this way, so the key event itself is asked whether it was stopped
  const isStopped = more => run(`!document.querySelector('${all}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...${JSON.stringify(more)} }))`)
  check('a held key or a shortcut is not a yes, a plain press is', await isStopped({ repeat: true }) && await isStopped({ ctrlKey: true }) && !await isStopped({}))
  const enter = () => send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }), lift = () => send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await run('__step(30)'); await enter(); await lift(); await run('__step(3)'); check('the keyboard asks too', await sent() === '' && await text(all) === 'Continue 2 chats')
  await post(stops('ready', 'ready', 'ready')); await run('__step(5)')
  check('one more stop starts it over', await sent() === '' && await text(all) === 'Continue all (3)' && !await isThere(says))
  const swapped = stops('ready', 'ready', 'ready'); swapped.needs[2].id = 's9'; await click(all); await post(swapped); await run('__step(5)')
  check('so does another stop in place of one', await text(all) === 'Continue all (3)' && !await isThere(says))
  await post(stops('ready', 'ready')); await run('__step(5)'); await click(all); await shot('resume-wide'); await click(all)
  check('the second click sends one message for each, and the bar goes', await sent() === message(['s0', 's1']) && !await isThere(all) && await run(`document.activeElement.dataset.id`) === 's0')
  await fresh(stops('ready', 'early')); await click('#tabs [data-tab=team]'); await click('#list [data-id=p0]')
  const card = '#card .resume button', line = '#card .resume span'
  check('the card has the same button, which says what it sends', await text(card) === 'Continue' && await isThere(card) && await tells(card))
  await run(`document.querySelector('${card}').focus()`); await post(stops('ready', 'early')); await run('__step(5)')
  check('and a new reading keeps the focus on it', await run(`document.activeElement === document.querySelector('${card}')`))
  await run(`const c = document.querySelector('${card}'); c.click(); c.click(); __step(10)`)
  check('it sends one message and says so', await sent() === message(['s0']) && await isOff(card) && await text(line) === 'Sending…')
  await answered('s0', 'failed'); check('a failed one can be tried again from the card', await text(line) === 'Could not send. Try again' && !await isOff(card))
  await click('#card .close'); await click('#list [data-id=p1]'); check('before the reset the card has only the words', !await isThere(card) && (await text(line)).startsWith('The limit resets at '))
  await click('#card .close'); await click('#list [data-id=p5]'); check('a card without a stop has none of it', !await isThere('#card .resume'))
  await fresh(stops('ready', 'ready')); await post({ error: 'the plugin stopped' }); await run('__step(5)'); await sent(); await click(all); await click(one)
  check('old news sends nothing', await sent() === '' && await isOff(one) && await isOff(all) && await text(all) === 'Continue all (2)')
  await click('#tabs [data-tab=team]'); await click('#list [data-id=p0]'); check('nor from the card', await isOff(card))
  await size(400, 800); await fresh({ ...stops('ready', 'ready', 'early', 'codex'), isList: true }); await run(`document.querySelector('#groups [data-id=p0]').click(); __step(10)`)
  const fits = () => run(`document.documentElement.scrollWidth <= 400 && [...document.querySelectorAll('#card .resume, #items .go-all, #items .item')].every(e => e.scrollWidth <= e.clientWidth)`)
  check('the card fits 400 px', await isThere(card) && await fits()); await shot('resume-card-narrow')
  await click('#card .close'); await click('#tabs [data-tab=needs]'); await click(all)
  check('so do the bar and the rows', await isThere(says) && await fits()); await shot('resume-narrow')
  await size(1400, 900)
}
