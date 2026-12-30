import path from 'node:path'
import { build } from 'esbuild'
import { office } from '../../game/demo.mjs'
import { send, run, sleep, delivered, post, open, shot, sizedAt, clicking, here, root, out } from '../bench/browser.mjs'

const MODELS = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', thinkingOptions: [{ id: 'low' }] },
  { id: 'claude-opus-5-6', label: 'Opus 5.6', thinkingOptions: [{ id: 'low' }, { id: 'high' }, { id: 'xhigh' }, { id: 'off' }] },
  { id: 'claude-opus-9', label: 'Opus 9', legacy: true },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' }, { id: 'claude-sonnet-4-6-20250929', label: 'Sonnet 4.6' }, 
  // A date or "[1m]" is no version, and of two alike the plain one is taken
  { id: 'claude-sonnet-5[1m]', label: 'Sonnet 5 long' }, { id: 'claude-sonnet-5-20250929', label: 'Sonnet 5 dated' }, { id: 'claude-sonnet-5', label: 'Sonnet 5' }, { id: 'claude-fable-5-2', label: 'Fable 5.2', isSelectable: false },
]
// What the panel tells the page of a helper's card, and what it lets through to the server
async function checkPanel(check) {
  const stubs = {
    react: 'export const useState = v => globalThis.__app.state(v), useRef = v => ({ current: v }), useEffect = run => globalThis.__app.effect(run), useSyncExternalStore = (_, read) => read()',
    'react/jsx-runtime': 'export const jsx = (type, props) => ({ type, props }), jsxs = jsx, Fragment = "Fragment"',
    'react-native': 'export const View = "View", Text = "Text", Platform = { OS: "ios" }',
    '@tanstack/react-query': 'export const useQuery = options => globalThis.__app.query(options)',
    '@getpaseo/plugin/client': 'export const useRpc = contract => async input => globalThis.__app.call(contract.name, input), usePaseo = () => ({}), useComposers = () => [{ agent: { provider: "claude", model: "claude-opus-5-6" } }], useWorkspaceLayout = (_, select) => select({ tabs: [], focusedTabId: null }), openExternalUrl = async () => {}',
    '@getpaseo/plugin/client/ui': 'export const HtmlFrame = "HtmlFrame"',
  }
  const standIn = { name: 'app', setup: b => { b.onResolve({ filter: /^(react|react\/jsx-runtime|react-native|@tanstack\/react-query|@getpaseo\/plugin\/client(\/ui)?)$/ }, a => ({ path: a.path, namespace: 'app' })); b.onLoad({ filter: /.*/, namespace: 'app' }, a => ({ contents: stubs[a.path] })) } }
  const file = path.join(out, 'hiring-panel.mjs')
  await build({ entryPoints: [path.join(root, 'client/panel.tsx')], bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', outfile: file, plugins: [standIn], nodePaths: [path.join(here, 'node_modules')] })
  const { OfficePanel } = await import(file + '?' + Date.now())
  const reading = office(12), posted = [], calls = [], was = globalThis.__app
  Object.assign(reading.people[1], { agentId: 'agent-1', hire: { role: 'executor', model: 'Sonnet 5.6', state: 'ready', asked: null } })
  let error
  const app = globalThis.__app = { call: (name, input) => (calls.push([name, input]), Promise.resolve({ status: 'sent' })), effect: () => {}, query: options => String(options.queryKey[0]) === 'office-models' ? { data: MODELS } : { data: reading, error, isFetchedAfterMount: false, refetch: () => {} } }
  let frame, effects
  const walk = node => Array.isArray(node) ? node.forEach(walk) : typeof node?.type === 'function' ? walk(node.type(node.props)) : node?.props && (node.type === 'HtmlFrame' && (frame = node.props), walk(node.props.children))
  const mount = card => {
    effects = []; posted.length = 0
    Object.assign(app, { state: v => [v === '' ? card : typeof v === 'function' ? v() : v, () => {}], effect: run => effects.push(run) })
    walk({ type: OfficePanel, props: { theme: { colors: {} }, workspaceId: 'w', params: { agentId: 'agent-1' } } }); frame.ref.current = { postMessage: m => posted.push(m) }
    for (const run of effects) run()
    return posted.find(m => m.tuning)?.tuning
  }
  const got = mount('p1')
  const offer = { models: [{ id: 'opus', label: 'Opus 5.6', efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra high' }] }, { id: 'haiku', label: 'Haiku 5.5', efforts: [] }, { id: 'sonnet', label: 'Sonnet 5', efforts: [] }], efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }, { id: 'xhigh', label: 'Extra high' }] }
  check('the panel offers the newest of each Claude family Paseo lists, by family name and in its order', JSON.stringify(got) === JSON.stringify({ person: 'p1', hire: offer }))
  const ask = async message => { calls.length = 0; posted.length = 0; frame.onMessage({ hire: message }); await new Promise(r => setImmediate(r)); return JSON.stringify([calls, posted.map(m => m.answered)]) }
  const answered = (person, status) => JSON.stringify([[], [{ key: 'hire:' + person, status }]])
  check('only the person, model and effort go on', await ask({ person: 'p1', model: 'opus', effort: '', turn: 1, role: 'other', text: 'do it' }) === JSON.stringify([[['office.hire', { person: 'p1', model: 'opus', effort: '' }]], [{ key: 'hire:p1', status: 'sent' }]]))
  check('half a wish sends nothing', await ask({ person: 'p1', model: 'opus' }) === '[[],[]]' && await ask({ person: 'p1', model: 4, effort: '' }) === '[[],[]]')
  check('nor does somebody who is gone', await ask({ person: 'zz', model: '', effort: '' }) === answered('zz', 'gone'))
  reading.people[1].hire.state = 'fork'; check('nor a helper whose next one cannot be chosen', await ask({ person: 'p1', model: 'opus', effort: '' }) === answered('p1', 'refused') && !mount('p1'))
  reading.people[1].hire.state = 'ready'; mount('p1'); calls.length = 0; frame.onMessage({ hire: { person: 'p1', model: 'opus', effort: '' } }); frame.onMessage({ hire: { person: 'p1', model: 'opus', effort: '' } }); await new Promise(r => setImmediate(r))
  check('two quick clicks call the server once', calls.length === 1)
  error = new Error('lost'); mount('p1'); check('nothing is sent after a failed reading', await ask({ person: 'p1', model: 'opus', effort: '' }) === answered('p1', 'failed')); error = undefined
  reading.people[1].agentId = ''; check('a lead outside Paseo gets no lists', !mount('p1'))
  reading.people[1].agentId = 'agent-1'; check('no card, no lists', !mount(''))
  globalThis.__app = was
}

// What the card of a helper offers for the next one of its role
export default async function checkHiring(check) {
  await checkPanel(check)
  const size = sizedAt(2), box = '#card .hiring', button = `${box} button`, model = `${box} [data-kind=model]`, effort = `${box} [data-kind=effort]`
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)}).textContent`), value = sel => run(`document.querySelector(${JSON.stringify(sel)}).value`)
  const isShown = sel => run(`!!document.querySelector(${JSON.stringify(sel)}).offsetParent`), isOff = () => run(`document.querySelector('${button}').getAttribute('aria-disabled') === 'true'`)
  const step = () => run('__step(5)')
  const helper = (hire = {}, patch = {}) => {
    const d = office(12); Object.assign(d.people[1], { agentId: 'agent-1', effort: 'medium', hire: { role: 'oh-my-claudecode:executor', model: 'Sonnet 5.6', state: 'ready', asked: null, ...hire }, ...patch }); return d
  }
  const lists = { models: [{ id: 'opus', label: 'Opus 5.6', efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }] }, { id: 'haiku', label: 'Haiku 5.5', efforts: [] }], efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }] }
  const tell = async (offer = lists, person = 'p1') => { await post({ tuning: { person, hire: offer } }); await step() }
  const pick = (sel, id) => run(`{ const s = document.querySelector('${sel}'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')) }`)
  const press = async () => { await run(`document.querySelector('${button}').click()`); await step() }
  const asked = async () => { await delivered(); return run(`__asked.splice(0).join(' ')`) }
  const answered = async status => { await post({ answered: { key: 'hire:p1', status } }); await step() }
  const said = () => text(`${box} .said`), preview = async () => await isShown('#hiring-preview') ? text('#hiring-preview') : ''
  const openCard = async (id = 'p1') => { await run(`{ const t = document.querySelector('#tabs [data-tab=team]'); if (t.getAttribute('aria-selected') !== 'true') t.click(); __step(10) }`); await run(`document.querySelector('#list [data-id=${id}]').click(); __step(10)`) }
  const start = async (data = helper()) => {
    await open('#virtual'); await run('__step(2)')
    await run(`window.__asked = []; addEventListener('message', e => { if (e.data.hire || e.data.askCheck) __asked.push(JSON.stringify(e.data)) })`)
    await post(data); await run('__step(10)'); await openCard()
  }
  const words = what => `This sends to the lead, and uses some tokens: "From now on in this chat, ${what}. Helpers that already exist keep theirs. Don't start or stop anything because of this message."`
  const sent = asked, message = (m, e) => `{"hire":{"person":"p1","model":"${m}","effort":"${e}"}}`
  await size(1400, 900); await start()

  check("a helper's card says its model and effort", (await text('#card .role')).startsWith('executor · Sonnet 5.6 · Medium effort'))
  check('without lists there is no control', !await isShown(model) && !await isShown(button))
  await tell(lists, 'p2'); check('nor with the lists of another card', !await isShown(model))
  await tell()
  check('with them it offers the next one of the role, the choice left to the lead', await text(`${box} b`) === 'Next executor' && await run(`[...document.querySelectorAll('${box} option:first-child')].map(o => o.textContent).join()`) === 'Lead decides,Lead decides' && await value(model) === '' && await value(effort) === '')
  check('and says this one keeps its model', (await text(box)).includes('This one keeps its model. It can only be set when a helper starts.'))
  check('with nothing picked there is nothing to send', await isOff() && await preview() === ''); await press(); check('and a click sends nothing', await sent() === '')
  await pick(model, 'opus'); await step()
  check('a pick shows the exact words', await preview() === words('start every new "oh-my-claudecode:executor" helper with model "opus"'))
  await pick(effort, 'high'); await step(); check('both of them', await preview() === words('start every new "oh-my-claudecode:executor" helper with model "opus" and effort "high"'))
  check('picking sends nothing', await sent() === '')
  await run(`window.__option = document.querySelector('${model} option:nth-child(2)'); document.querySelector('${model}').focus()`)
  await post(helper()); await step()
  check('a redraw keeps the picks, the list and the focus', await value(model) === 'opus' && await value(effort) === 'high' && await run(`__option.isConnected && document.activeElement === document.querySelector('${model}')`))
  await pick(model, 'haiku'); await step(); check('an effort the model lacks goes back to the lead', await value(effort) === '' && await run(`document.querySelector('${effort}').options.length`) === 1 && await preview() === words('start every new "oh-my-claudecode:executor" helper with model "haiku"'))
  await pick(model, 'opus'); await pick(effort, 'high'); await step()
  await post(helper({}, { canAskCheck: true, proof: { state: 'stale', command: 'npm test', checkedAt: 1, editedAt: 2 } })); await step()
  check('the button stays its own beside the one that asks for a check', await text(button) === 'Tell the lead')
  await press(); await press()
  check('one click sends one message, and a second none', await sent() === message('opus', 'high') && await said() === 'Sending…' && await isOff())
  await pick(model, 'haiku'); await step(); await press()
  check('while one is on its way another choice is not sent, so an answer is never taken for the wrong one', await sent() === '' && await isOff())
  await pick(model, 'opus'); await pick(effort, 'high'); await step()
  await answered('sent'); check('then it says what new ones should use', await said() === 'Sent. New ones should use Opus 5.6, High.')
  await post(helper({ asked: { model: 'opus', effort: 'high' } })); await step()
  check('the preview leaves once the reading has it', await preview() === '' && await isOff())
  await run(`document.querySelector('#card .close').click(); __step(5)`); await openCard(); await tell()
  check('a card opened again keeps what was asked, on the lists too', await said() === 'You asked for: Opus 5.6, High' && await value(model) === 'opus' && await value(effort) === 'high' && await isOff() && await preview() === '')
  await pick(model, ''); await pick(effort, ''); await step()
  check('after an ask both can go back to the lead', !await isOff() && await preview() === words('choose the model and effort of every new "oh-my-claudecode:executor" helper yourself again'))
  await press(); check('and that is sent', await sent() === message('', '')); await answered('sent'); check('and said', await said() === 'Sent. The lead decides again.')
  await pick(model, 'opus'); await step(); await press(); await answered('waiting')
  check('a lead at work reads it after its turn', await said() === 'Sent. The lead was working, so it reads this after that turn.')
  await post(helper({ asked: { model: 'opus', effort: '' } })); await step()
  await pick(effort, 'low'); await step(); await press()
  // The note stays for some seconds, which this shortens
  await run(`window.__later = setTimeout; window.setTimeout = (f, ms) => __later(f, ms > 5000 ? 100 : ms)`); await answered('refused'); const refused = await said()
  await sleep(300); await run('window.setTimeout = __later'); await post(helper()); await step()
  check('what could not be sent can be tried again after a moment', refused === "That can't be sent now." && await said() === '' && !await isOff())
  await press(); await answered('asking')
  check('a lead that waits for you gets nothing, and it can be tried again', await said() === 'The lead is waiting for your answer. Answer it first.' && !await isOff())
  await answered('again'); check('a choice asked before says so', await said() === 'You already asked for that.')
  check('nothing says a helper changed', !/changed/i.test(await text(box)))

  await run(`document.querySelector('#card .close').click(); __step(5)`); await post(helper({ asked: { model: 'gone', effort: '' } })); await openCard(); await tell()
  check('an ask for a model no longer listed is not undone by itself', await isOff() && await preview() === '')
  await run(`document.querySelector('#card .close').click(); __step(5)`); await post(helper({ asked: { model: 'opus', effort: '', isUnsure: true } })); await openCard(); await tell()
  check('one that may not have arrived says so, and can be sent again', await said() === 'You may have asked for: Opus 5.6' && !await isOff() && await preview() === words('start every new "oh-my-claudecode:executor" helper with model "opus"'))
  await run(`document.querySelector('#card .close').click(); __step(5)`); await post(helper({ asked: { model: 'gone', effort: '', isUnsure: true } })); await openCard(); await tell()
  check('an uncertain ask for a model no longer listed is not undone by itself either', await isOff() && await preview() === '')
  await run(`document.querySelector('#card .close').click(); __step(5)`); await post(helper({ asked: { model: '', effort: '', isUnsure: true } })); await openCard(); await tell()
  check('handing the choice back can be sent again when it may not have arrived', await said() === 'You may have let the lead decide again. Check its chat.' && !await isOff())
  await run(`document.querySelector('#card .close').click(); __step(5)`); await post(helper({ asked: { model: 'opus', effort: '', isUnsure: true } })); await openCard(); await tell()
  check('a screen reader hears on the button what it sends', await run(`document.querySelector('${button}').getAttribute('aria-describedby')`) === 'hiring-preview')
  await post(helper()); await step()
  for (const [state, line] of [['fork', "A copy of the lead always runs on the lead's model."], ['nested', "Another helper started this one, so its model can't be chosen here."], ['outside', 'Its lead runs outside Paseo. Tell it there which model to use.'], ['codex', 'Tell its lead in the chat which model to use.']]) {
    await post(helper({ state })); await step()
    check(`${state}: a plain line takes the place of the control`, await text(`${box} .plain`) === line && await isShown(`${box} .plain`) && !await isShown(model) && !await isShown(button))
  }
  await post(helper({}, { tool: 'codex' })); await step(); await tell(); await pick(model, ''); await pick(effort, 'low'); await step()
  check('a Codex lead is told in its words', await preview() === words('start every new "oh-my-claudecode:executor" helper with reasoning effort "low"'))
  await post(helper()); await step()

  await run(`document.querySelector('#card .close').click(); __step(5)`); await openCard(); await tell(); await asked()
  await run(`document.querySelector('${model}').focus()`)
  const key = async (type, name, more) => send('Input.dispatchKeyEvent', { type, key: name, ...more })
  for (const letter of ['o', 'h']) { await key('keyDown', letter, { code: 'Key' + letter.toUpperCase(), text: letter }); await key('keyUp', letter, { code: 'Key' + letter.toUpperCase() }) }
  await step(); check('a stray letter picks nothing', await value(model) === '' && await preview() === '')
  await pick(model, 'opus'); await step(); await run(`document.querySelector('${button}').focus()`)
  await key('keyDown', 'Enter', { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await key('keyDown', 'Enter', { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat: true }); await key('keyUp', 'Enter', { code: 'Enter' }); await step()
  check('Enter on the button sends once and keeps the focus', await sent() === message('opus', '') && await run(`document.activeElement === document.querySelector('${button}')`))
  check('a held key is not a second yes', await run(`!document.querySelector('${button}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true }))`))
  await answered('failed'); await pick(effort, 'high'); await step(); await run(`document.querySelector('${model}').focus()`)
  await post({ error: 'lost' }); await step(); await press()
  check('an office out of date keeps the focus and sends nothing', await isOff() && await sent() === '' && await run(`document.activeElement === document.querySelector('${model}')`))
  await post(helper()); await step()
  await shot('hiring-wide')
  await size(400, 800); await run('__step(10)')
  await post(helper({ role: 'x'.repeat(80) })); await step(); await tell({ ...lists, models: [{ id: 'opus', label: 'Opus ' + 'very '.repeat(20), efforts: [] }] }); await pick(model, 'opus'); await step(); await shot('hiring-narrow')
  check('a long role and model stay inside a phone-wide card', await run(`[...document.querySelectorAll('#card .hiring, #card .hiring *:not(option), #card .role')].filter(e => e.offsetWidth).every(e => { const a = e.getBoundingClientRect(), b = document.querySelector('#card').getBoundingClientRect(); return a.left >= b.left && a.right <= b.right && e.scrollWidth <= e.clientWidth + 1 || e.tagName === 'SELECT' })`))
  await size(1400, 900)

  await start({ ...helper(), isList: true }); await run(`document.querySelector('#groups [data-id=p1]').click(); __step(10)`); await tell(); await pick(model, 'opus'); await step(); await press()
  check('the card opened from the list view does the same', await sent() === message('opus', ''))

  await start(office(0)); await run('__step(5)')
  await clicking(10)('#tabs [data-tab=needs]'); await clicking(10)('#items .act'); await run('__step(600)'); await asked()
  await run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Sonnet Builder').click(); __step(10)`)
  check('the demo says what a helper runs on, and offers nothing', (await text('#card .role')).startsWith('executor · Sonnet 5.6 · Medium effort') && !await isShown(box) && await sent() === '')
}
