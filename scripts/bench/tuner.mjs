
// The lists Paseo gives, made up; "old" is a model it folds away
const MODELS = [
  { id: 'big', label: 'Big 5', thinkingOptions: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'XHigh' }] },
  { id: 'small', label: 'Small 5', aliases: ['tiny'], thinkingOptions: [{ id: 'low', label: 'Low' }, { id: 'mid_way' }] },
  { id: 'plain', label: 'Plain 1', legacy: true }, { id: 'hidden', label: 'Hidden', isSelectable: false },
]
// What the panel tells the page about the open card, and what it lets through to the chat
export async function checkTuner(check, { app, full, props, reading, posted }) {
  const was = { ...app }, told = [], agent = { provider: 'claude', model: 'big', thinking: 'xhigh' }, asked = []
  let settle = async () => {}
  const composer = { agent, setModel: id => (told.push(['model', id]), settle(id)), setThinking: id => (told.push(['effort', id]), settle(id)) }
  Object.assign(app, { card: '', listed: MODELS, composers: { 'agent-1': [composer] }, paseo: { providers: { listModels: async provider => (asked.push(provider), { models: MODELS }) } } })
  app.query = options => String(options.queryKey[0]) === 'office-models' ? { data: options.enabled ? (app.models = options, app.listed) : undefined } : { data: reading, error: app.error, isFetchedAfterMount: false, refetch: () => {} }
  const lead = reading.people[0], before = { lead: lead.lead, agentId: lead.agentId }; Object.assign(lead, { lead: true, agentId: 'agent-1' })
  const walk = node => Array.isArray(node) ? node.forEach(walk) : typeof node?.type === 'function' ? walk(node.type(node.props)) : node?.props && (node.type === 'HtmlFrame' && (app.frame = node.props), walk(node.props.children))
  const mount = card => {
    const effects = []; posted.length = 0
    Object.assign(app, { state: v => [v === '' ? card : typeof v === 'function' ? v() : v, now => { if (v === '') app.card = now }], effect: run => effects.push(run) })
    walk({ type: full.addAgentPanel.Component, props }); app.frame.ref.current = { postMessage: m => posted.push(m) }
    for (const run of effects) run()
    return posted.find(m => m.tuning)?.tuning
  }
  const wait = () => new Promise(r => setImmediate(r)), tune = async (person, kind, id) => { posted.length = 0; told.length = 0; app.frame.onMessage({ tune: { person, kind, id, turn: 7 } }); await wait(); return JSON.stringify([told, posted.map(m => m.tuned)]) }
  const result = (kind, status, reason = '') => ({ person: lead.id, kind, turn: 7, status, reason })
  const { offer } = mount(lead.id) || {}
  check('the panel offers what Paseo lists, in its names', JSON.stringify(offer) === JSON.stringify({ model: 'big', models: [{ id: 'big', label: 'Big 5', isOld: false }, { id: 'small', label: 'Small 5', isOld: false }, { id: 'plain', label: 'Plain 1', isOld: true }], effort: 'xhigh', efforts: [{ id: 'low', label: 'Low' }, { id: 'xhigh', label: 'Extra high' }], isUnfit: false }))
  await app.models.queryFn(); check("the list is asked for that chat's provider", asked.join() === 'claude' && app.models.queryKey.join() === 'office-models,claude')
  check('a listed model is set on that chat, and then said to be', await tune(lead.id, 'model', 'small') === JSON.stringify([[['model', 'small']], [result('model', 'done')]]))
  check('and so is an effort', await tune(lead.id, 'effort', 'low') === JSON.stringify([[['effort', 'low']], [result('effort', 'done')]]))
  check('nothing outside the list is', await tune(lead.id, 'model', 'hidden') === JSON.stringify([[], [result('model', 'refused')]]) && await tune(lead.id, 'effort', 'mid_way') === JSON.stringify([[], [result('effort', 'refused')]]))
  check('nor another kind of setting, or half a wish', await tune(lead.id, 'mode', 'low') === '[[],[]]' && await tune(lead.id, 'model') === '[[],[]]')
  const lost = (person, kind = 'model') => JSON.stringify([[], [{ person, kind, turn: 7, status: 'failed' }]])
  check('nor for somebody whose card is not open', await tune('p1', 'model', 'small') === lost('p1'))
  settle = async () => { throw new Error('No\u202e access\n' + 'x'.repeat(300)) }
  const [, [refusal]] = JSON.parse(await tune(lead.id, 'model', 'small')); check("a refusal passes on the provider's words, short and on one line", refusal.status === 'failed' && refusal.reason.startsWith('No access xx') && refusal.reason.length === 200)
  settle = async () => {}
  app.error = new Error('gone'); mount(lead.id); check('nothing is set on a reading that failed', await tune(lead.id, 'model', 'small') === lost(lead.id)); app.error = undefined
  agent.thinking = 'xhigh'; agent.model = 'tiny'; const kept = mount(lead.id).offer
  check('an effort the model does not offer is kept in sight and marked, and an alias is its model', kept.model === 'small' && kept.isUnfit && kept.efforts.map(e => e.label).join() === 'Low,Mid way,Extra high')
  agent.model = 'gone-1'; const stray = mount(lead.id).offer; check('a model no longer listed is still shown, without efforts', stray.models[0].id === 'gone-1' && stray.model === 'gone-1' && !stray.efforts.length)
  agent.model = 'big'; agent.thinking = null; check('an effort Paseo does not know is not offered', !mount(lead.id).offer.efforts.length); agent.thinking = 'low'
  app.listed = []; check('an empty list offers nothing', mount(lead.id).offer === null); app.listed = undefined; check('nor does a failed one', mount(lead.id).offer === null); app.listed = MODELS
  check('no card, no question', !mount('') && !app.composers.none)
  lead.lead = false; check("a helper is offered nothing, though it carries its lead's chat", !mount(lead.id) && await tune(lead.id, 'model', 'small') === lost(lead.id)); lead.lead = true
  lead.agentId = ''; check('nor is a chat outside Paseo', !mount(lead.id) && await tune(lead.id, 'model', 'small') === lost(lead.id))
  app.frame.onMessage({ card: 'p3' }); check('the page says whose card is open', app.card === 'p3'); app.frame.onMessage({ card: 4 }); check('and only by name', app.card === 'p3'); app.frame.onMessage({ ready: true }); check('a page that starts anew has none open', app.card === '')
  Object.assign(lead, before); for (const key of Object.keys(app)) if (!(key in was)) delete app[key]
  Object.assign(app, was)
}
