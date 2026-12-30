import fs from 'node:fs'
import path from 'node:path'
import { office } from '../../game/demo.mjs'
import { out, send, run, post, open, size, text } from '../bench/browser.mjs'

// When the office can't tell whether a check ran, it says why, on the card and in the team list
export default async function checkProofReasons(check) {
  const shot = async name => (await run('window.__painted()'), fs.writeFileSync(path.join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')))
  const proved = (patch, who) => {
    const d = office(12); d.needs = d.needs.filter(n => n.person !== 'p9')
    Object.assign(d.people[9], { status: 'idle', now: null, lastAction: null, blocker: null, canAskCheck: true, proof: { state: 'unknown', command: 'go test ./...', what: 'go test', reason: 'pipe', checkedAt: 0, editedAt: 1, ...patch }, ...who })
    return d
  }
  const say = async (patch) => { await post(proved(patch)); await run('__step(5)'); return text('#card .proof span') }
  const row = '#list [data-id=p9] small', line = '#card .proof span'
  const openRow = () => run(`const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10); document.querySelector('#list [data-id=p9]').click(); __step(30)`)
  const isShown = sel => run(`(() => { const e = document.querySelector('${sel}'); return !e.hidden && e.offsetHeight > 0 })()`)
  await size(1400, 900); await open('#virtual'); await run('__step(2)'); await post(proved()); await run('__step(10)'); await openRow()
  const words = {
    pipe: 'Ran go test, but a pipe hid the result', loop: 'Ran go test, but a loop or condition hid the result', after: 'Ran go test, but a later command hid the result',
    script: "Ran go test among other commands, so its result isn't clear",
    mixed: "Ran go test with other commands. One failed, can't tell which", tried: 'Ran go test, but the same command also changed files', empty: 'Ran go test, but it may have run no tests',
    folder: "Ran go test, but can't tell in which folder", background: 'Started go test in the background, no result yet', stopped: 'go test stopped before it gave a result', write: 'Ran go test, but files may have changed since',
  }
  for (const [reason, said] of Object.entries(words)) { const got = await say({ reason }); check(`the card says "${said}" (${got})`, got === said) }
  check('a check seen only on CI says so', await say({ state: 'none', reason: 'ci', command: '', what: '' }) === 'No check seen, only looked at CI')
  for (const [name, patch] of [['no reason', { reason: '' }], ['an unlisted reason', { reason: 'other' }], ['no name for the check', { what: '' }]]) check(`with ${name} it only says it can't tell`, await say(patch) === "Can't tell if this was checked")
  await say(); await shot('proof-wide')
  check('the card keeps the whole command on hover, and the muted colour', await run(`document.querySelector('${line}').title === 'go test ./...' && getComputedStyle(document.querySelector('${line}')).color === 'rgb(100, 113, 111)'`))
  check('an unknown check can be asked about', await isShown('#card .check') && await run(`!document.querySelector('#card .check').disabled`))
  check('and puts no sign over anybody', await run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker 9'); return t.children[1].hidden || t.dataset.blocker === 'work' })()`))
  await run(`document.querySelector('#card .close').click(); document.querySelector('#list [data-id=p9]').scrollIntoView({ block: 'center' }); __step(10)`)
  check('the team list says it too, in words', await text(row) === words.pipe && await isShown(row)); await shot('proof-list-wide')
  await run(`document.querySelector('#switch').click()`); await run('__step(10)')
  const listRow = '#groups [data-id=p9]', isSaid = async words => (await text(listRow + ' .does')).startsWith(words) && (await run(`document.querySelector('${listRow}').getAttribute('aria-label')`)).includes(words)
  check('the list view shows it and reads it out', await isSaid(words.pipe)); await shot('proof-listview')
  await post(proved({}, { status: 'working' })); await run('__step(5)')
  check('but not for somebody at work', !(await isSaid(words.pipe)))
  check('nor before a question', (await text('#groups [data-id=p4] .does')).startsWith('A task for worker 4'))
  await post(proved()); await run(`document.querySelector('#switch').click()`); await run('__step(10)')
  const long = 'x'.repeat(40), fits = (sel, box) => run(`(() => { const e = document.querySelector('${sel}'), r = e.getBoundingClientRect(), b = document.querySelector('${box}').getBoundingClientRect(); return e.offsetHeight > 0 && e.scrollWidth <= e.clientWidth + 1 && r.left >= b.left - 1 && r.right <= b.right + 1 && document.documentElement.scrollWidth <= 400 })()`)
  await size(400, 800); await open('#virtual'); await run('__step(2)'); await post(proved({ what: long })); await run('__step(10)')
  await run(`document.querySelector('#tabs [data-tab=team]').click(); __step(10); document.querySelector('#list [data-id=p9]').scrollIntoView({ block: 'center' }); __step(5)`)
  check('a long name fits the list on a phone', await fits(row, '#list [data-id=p9]')); await shot('proof-list-narrow')
  await openRow(); check('and the card', await fits(line, '#card')); await shot('proof-card-narrow')
  await size(1400, 900)
}
