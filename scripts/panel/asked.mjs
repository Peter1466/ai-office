import { office } from '../../game/demo.mjs'
import { run, post, open, clicking, sent, text, recordRequests } from '../bench/browser.mjs'
import { openTab, tapOn, isOn, answered } from '../bench/panel.mjs'

// Dismiss, offers, old questions, background commands and what a pull request touches
export default async function checkAsked(check) {
  const click = clicking(10)
  const asked = () => {
    const d = office(12), [first, second] = d.needs.filter(n => n.isOther)
    Object.assign(d.needs.find(n => n.id === 'n7'), { isOffer: true, canDismiss: true })
    Object.assign(first, { kind: 'background', context: 'claude attach 7f3a', answer: 'none', options: [], canDismiss: true, place: { app: '', folder: 'docs-site' } })
    Object.assign(d.needs.at(-1), { isOld: true, canDismiss: true })
    Object.assign(second, { place: { app: 'Terminal', folder: 'api' }, agentId: '' })
    d.needs.find(n => n.id === 'n3').place = { app: 'GoLand', folder: 'shop' }
    Object.assign(d.people[3], { agentId: '', place: { app: 'GoLand', folder: 'shop' } })
    Object.assign(d.people[10], { isShellRunning: true, status: 'idle', now: null, blocker: null })
    Object.assign(d.prs[0], { additions: 120, deletions: 8, changedFiles: 4, sameFiles: [{ number: 103, files: ['src/a.js', 'src/b.js', 'lib/c.js'], total: 5 }] })
    return d
  }
  await open('#virtual'); await run('__step(2)')
  await recordRequests()
  await post(asked()); await run('__step(900)'); await openTab('needs'); await sent()
  check('an offer is labelled quietly', await text('[data-id=n7] .quiet') === 'Offer' && await run(`!document.querySelector('[data-id=n3] .quiet')`))
  const groups = () => run(`[...document.querySelectorAll('#items .group')].map(g => g.textContent + ':' + g.getAttribute('aria-expanded')).join()`)
  check(`old questions are folded away and not counted (${await groups()})`, await groups() === 'Other chats4:false,Older1:false' && await run(`!document.querySelector('[data-id=o4]')`) && await text('#tabs [data-tab=needs] span') === '4')
  check('a chat with no tab to open says where it runs', await text('[data-id=n3] .where') === 'GoLand · shop' && await run(`!document.querySelector('[data-id=n4] .where')`))
  await run('__step(30)'); await run(`[...document.querySelectorAll('#items .group')].forEach(g => g.click()); __step(1)`)
  check('a background job says so and how to reach it', await text('[data-id=o0] .ask, [data-id=o0] .quiet') === 'Background agent' && await text('[data-id=o0] .ctx') === 'claude attach 7f3a' && await text('[data-id=o0] .where') === 'docs-site')
  await tapOn('[data-id=o0] .drop'); check('a click just after the rows moved is ignored', (await sent()) === '')
  await run('__step(30)'); await tapOn('[data-id=o0] .drop'); await run(`document.querySelector('[data-id=o0] .drop').click()`)
  check('Dismiss asks once', (await sent()) === '{"dismiss":"o0"}' && !(await isOn('[data-id=o0] .drop')) && await text('[data-id=o0] .state') === 'Sending…')
  for (const [status, words] of [['sent', 'Dismissed'], ['gone', 'Already gone'], ['refused', 'This one cannot be dismissed']]) { await answered('dismiss:o0', status); check(`a dismissed row says ${words}`, await text('[data-id=o0] .state') === words && !(await isOn('[data-id=o0] .drop'))) }
  await answered('dismiss:o0', 'failed'); check('a failed dismiss can be tried again', await isOn('[data-id=o0] .drop'))
  // A question answered elsewhere pulls the next one under the pointer
  await run('__step(30)'); const gone = asked(); gone.needs.shift(); await post(gone); await run('__step(1)'); await sent()
  await tapOn('[data-id=n4] ~ [data-id=n7] .reply button'); await tapOn('[data-id=n7] .drop'); check('no answer or dismiss lands on rows that just moved', (await sent()) === '')
  await run('__step(30)'); await tapOn('[data-id=n7] .drop'); check('and they work once the rows rest', (await sent()) === '{"dismiss":"n7"}')
  // A background command keeps somebody at their desk
  await post(asked()); await run('__step(600)'); await openTab('team')
  const idle = asked().people.filter(p => p.status === 'idle').length - 1
  check('the header does not call them on a break', await text('#chips [data-status=shell]') === '1 command still running' && await text('#chips [data-status=idle]') === `${idle} on a break` && (await text('#list [data-id=p10]')).includes('Command still running') && !(await text('#list [data-id=p10]')).includes('On a break'))
  await click('#list [data-id=p10]'); check('nor does their card', await text('#card em') === 'Command still running')
  await click('#card .close'); await click('#fit'); await run('__step(120)')
  const tagOf = i => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}'); return [t?.style.transform, t?.dataset.blocker, t?.children[1].textContent] })()`)
  const busy = await tagOf(10)
  check('a background command is signed as running', busy[1] === 'shell' && busy[2] === 'Background command still running')
  await run('__step(1800)'); const later2 = await tagOf(10), quiet = asked(); quiet.people[10].isShellRunning = false
  await post(quiet); await run('__step(900)')
  check('they stay at the desk until it ends', later2[0] === busy[0] && (await tagOf(10))[0] !== busy[0])
  // Pull requests
  await openTab('prs')
  check('a pull request says how big it is', await text('#items .item:has(.size) .size') === '+120 -8, 4 files')
  check('and which other one changes the same files', await text('#items .same') === 'Same files as #103: a.js, b.js, c.js and 2 more')
  await post({ ...asked(), people: asked().people.map((p, i) => i === 3 ? { ...p, proof: { state: 'unknown', command: '', checkedAt: 0, editedAt: 1 } } : p) }); await run('__step(10)'); await openTab('team')
  check("Can't tell is said on the team list too", await text('#list [data-id=p3] small') === "Can't tell if this was checked" && await run(`!document.querySelector('#list [data-id=p3] small').hidden`))
  await click('#list [data-id=p3]'); check('and said on the card, with where the chat runs', await text('#card .proof span') === "Can't tell if this was checked" && (await text('#card .role')).endsWith('GoLand · shop'))
  await click('#card .close')
}
