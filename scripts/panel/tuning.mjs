import { office } from '../../game/demo.mjs'
import { send, run, delivered, post, open, shot, sizedAt } from '../bench/browser.mjs'

// The model and effort on the card
export default async function checkTuning(check) {
  const text = sel => run(`document.querySelector('#card ${sel}').textContent`), isOff = (sel, key = 'hidden') => run(`document.querySelector('#card ${sel}').${key}`), box = '.tuning', model = '[data-kind=model]', effort = '[data-kind=effort]'
  const size = sizedAt(2)
  const chat = (patch = {}) => { const d = office(12); Object.assign(d.people[0], { lead: true, agentId: 'agent-1', role: 'Team lead', model: 'claude-big-5', status: 'idle', context: null, cold: null, ...patch }); return d }
  const offer = { model: 'big', models: [{ id: 'big', label: 'Big 5' }, { id: 'small', label: 'Small 5' }, { id: 'old', label: 'Old 4', isOld: true }], effort: 'low', efforts: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'Extra high' }], isUnfit: false }
  const tell = async (patch = {}, person = 'p0') => { await post({ tuning: { person, offer: patch && { ...offer, ...patch } } }); await run('__step(5)') }, end = async more => { await post({ tuned: { person: 'p0', kind: 'model', turn: await run('__turn'), status: 'done', reason: '', ...more } }); await run('__step(5)') }
  const pick = (sel, id) => run(`{ const s = document.querySelector('#card ${sel}'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')) }`), value = sel => run(`document.querySelector('#card ${sel}').value`)
  const start = async () => { await open('#virtual'); await run('__step(2)'); await run(`window.__asked = []; addEventListener('message', e => { if (e.data.tune) window.__turn = e.data.tune.turn; if ('card' in e.data || 'tune' in e.data) __asked.push(JSON.stringify(e.data)) })`) }
  const asked = async () => { await delivered(); return run(`__asked.splice(0).join(' ')`) }
  const openCard = async () => { await run(`{ const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10) }`); await run(`document.querySelector('#list [data-id=p0]').click(); __step(10)`) }
  await size(1400, 900); await start(); await post(chat()); await run('__step(10)'); await openCard()
  check('the panel is told whose card is open, once', await asked() === '{"card":"p0"}'); await post(chat()); await run('__step(5)'); check('and not with every reading', await asked() === '')
  check('without a list the model is text and there is no control', await isOff(box) && (await text('.role')).includes('big-5'))
  await tell({}, 'p1'); check('a list for somebody else changes nothing', await isOff(box))
  await tell(); check('with one, both controls show what is set', !await isOff(box) && await value(model) === 'big' && await value(effort) === 'low' && !(await text('.role')).includes('big-5'))
  await tell({ model: 'small' }, 'p1'); check('a late list of another card does not take its place', !await isOff(box) && await value(model) === 'big')
  check('they are named, and older models are apart', await run(`[...document.querySelectorAll('#card .tuning label')].map(l => l.firstChild.textContent.trim()).join() + '|' + [...document.querySelectorAll('#card .tuning optgroup')].map(g => g.label + ':' + g.textContent).join()`) === 'Model,Effort|Older models:Old 4')
  await run(`window.__option = document.querySelector('#card ${model} option')`); await post(chat()); await tell(); check('a redraw leaves the list alone', await run(`__option.isConnected`))
  await pick(model, 'small'); check('a pick asks the panel for that chat only', (await asked()).replace(/\d{9,}/, 'N') === '{"tune":{"person":"p0","kind":"model","id":"small","turn":N}}')
  check('until it is answered the card says Changing, and the effort waits', await text('.said') === 'Changing…' && await isOff(effort, 'disabled') && await value(model) === 'small')
  await post(chat()); await run('__step(5)'); check('and a reading does not put the old one back', await value(model) === 'small')
  await tell({ model: 'old' }); await end(); check('then it shows what Paseo set, not what was picked', await value(model) === 'old' && await text('.said') === 'Model is Old 4, not the one you picked.' && !await isOff(effort, 'disabled'))
  await tell(); await pick(effort, 'xhigh'); await end({ kind: 'effort', status: 'failed', reason: 'No <b>access</b>' }); check("a refusal keeps the old one and gives the provider's words as text", await value(effort) === 'low' && await text('.said') === 'Not changed: No <b>access</b>' && await run(`!document.querySelector('#card .said b')`))
  await pick(effort, 'xhigh'); await end({ kind: 'effort', status: 'refused' }); check('without words it says to try again', await text('.said') === 'Could not change it. Try again')
  await post(chat({ status: 'working' })); await tell({ effort: 'xhigh' }); await pick(effort, 'xhigh'); await end({ kind: 'effort' }); check('in the middle of a turn it says so', await text('.said') === 'Effort is now Extra high. A turn that is running may finish on the old one.')
  await post(chat()); await run('__step(5)'); const rested = await text('.said'); await post(chat({ status: 'working' })); await run('__step(5)'); check('but not of a turn that starts later', rested === 'Effort is now Extra high.' && await text('.said') === rested)
  await post(chat()); await tell(); await pick(model, 'small'); await asked(); const first = await run('__turn'); await pick(model, 'old'); await asked(); await end({ turn: first, status: 'failed', reason: 'late' })
  check('of two quick picks the result of the first says nothing', await text('.said') === 'Changing…' && await value(model) === 'old'); await tell({ model: 'old' }); await end(); check('and the last one counts', await text('.said') === 'Model is now Old 4.')
  // Paseo starts Claude anew for some changes, and a reading in between has nobody
  const empty = chat(); empty.people.shift(); await post(empty); await run('__step(5)'); check('the card stays while the chat starts anew after a change', !await run(`document.querySelector('#card').hidden`)); await post(chat()); await run('__step(5)')
  // Real keys: a closed list picks by its first letter
  await tell(); await asked(); await run(`document.querySelector('#card ${model}').focus()`)
  for (const key of ['s', 'o']) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: 'Key' + key.toUpperCase() }) }
  check('a stray letter picks nothing', await asked() === '' && await value(model) === 'big')
  await post({ error: 'lost' }); await run('__step(5)'); await pick(model, 'small'); check('an office out of date keeps the focus and sends nothing', await run(`document.activeElement === document.querySelector('#card ${model}')`) && await asked() === '' && await value(model) === 'big' && await text('.said') === 'Could not change it. Try again'); await post(chat()); await run('__step(5)')
  await post(chat({ agentId: '' })); await run('__step(5)'); check('a chat that left Paseo loses the controls', await isOff(box)); await post(chat({ lead: false })); await run('__step(5)'); check('and a helper has none', await isOff(box)); await post(chat()); await run('__step(5)')
  await tell({ effort: 'off', efforts: [...offer.efforts, { id: 'off', label: 'Off' }], isUnfit: true }); check('an effort the model lacks is said', await text('.unfit') === "Big 5 doesn't offer Off. Pick another effort.")
  await tell({ efforts: [] }); check('a model without efforts has no effort control', await run(`document.querySelector('#card ${effort}').parentElement.hidden`) && !await isOff(box))
  await tell()
  const cost = async patch => { await post(chat(patch)); await run('__step(5)'); return await isOff('#tuning-cost') ? '' : text('#tuning-cost') }
  check('a large chat says what a change can cost', await cost({ context: { used: 320000, compactions: 0 } }) === 'Changing the model or effort can make the next message read about 320k tokens again.'); await shot('tuning-wide')
  await size(400, 800); await run('__step(10)'); await shot('tuning-narrow'); check('it fits a narrow panel', await run(`[...document.querySelectorAll('#card .tuning *')].filter(e => e.offsetWidth).every(e => { const a = e.getBoundingClientRect(), b = document.querySelector('#card').getBoundingClientRect(); return a.left >= b.left && a.right <= b.right })`)); await size(1400, 900)
  check('a small one says nothing', await cost({ context: { used: 149000, compactions: 0 } }) === '' && await cost() === '')
  check('nor does a cold one, which has its own line', await cost({ context: { used: 320000, compactions: 0 }, cold: { since: 1, tokens: 320000 } }) === '')
  await asked(); await run(`document.querySelector('#card .close').click(); __step(5)`); check('closing the card says so', await asked() === '{"card":""}')
  await post(chat({ agentId: '' })); await openCard(); check('a chat outside Paseo has none', await isOff(box)); await run(`document.querySelector('#card .close').click()`); await post(chat()); await openCard(); check('a card opened again waits for its lists', await isOff(box) && await text('.said') !== 'Changing…')
  await tell(); await post({ error: 'lost' }); await run('__step(5)'); check('an office out of date changes nothing', await isOff(model, 'disabled') && await isOff(effort, 'disabled'))
  await post(empty); await run('__step(5)'); check('but without a change the card of a chat that ended closes', await run(`document.querySelector('#card').hidden`)); await post(chat()); await openCard(); await tell()
  const away = chat(); away.people.shift(); away.home = [{ id: 'p0', name: 'Worker 0', task: 'A task', agentId: 'agent-1', at: away.now, last: '', place: null, review: null, checkout: null, answer: null, recall: null, files: [] }]; await post(away); await run('__step(5)'); check('somebody who went home has none', await isOff(box) && !await run(`document.querySelector('#card').hidden`))
}
