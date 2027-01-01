// A made-up office with every status and screen kind, for the demo button and for bench.mjs
const kinds = ['code', 'terminal', 'read', 'web', 'team', 'prod', 'staging']
const lorem = 'Keep the old value when a user saves the form again, or take the new one?'
export const office = (count, isEmpty, at = Date.parse('2026-01-15T12:00:00Z')) => {
  const people = Array.from({ length: count }, (_, i) => {
    const status = ['working', 'working', 'thinking', 'waiting', 'idle', 'idle', 'done', 'idle', 'idle', 'working', 'idle', 'idle'][i % 12]
    const act = { id: 'a' + i, kind: kinds[i % 7], text: 'Editing file_' + i + '.js', at, state: status === 'working' ? 'running' : 'ok', peek: { title: 'file_' + i + '.js', lines: ['+const value = read(input, 42) // note', '-let old = null', ' return value'], out: ['ok  package 0.3s', 'PASS all tests'] } }
    return { id: 'p' + i, lead: i === 0, name: 'Worker ' + i, role: 'executor', task: 'A task for worker ' + i, status, now: status === 'working' || status === 'waiting' ? act : null, lastAction: act, log: [{ ...act, peek: undefined }], model: 'claude-sonnet-5-6', tools: 12 + i, startedAt: at }
  })
  const now = at + 14 * 60000, pr = (number, state, checks, review, turn, next) => ({ number, title: 'fix: keep the office tidy, part ' + (number - 101), url: 'https://github.com/demo/demo/pull/' + number, state, checks, review, turn, next, updatedAt: at })
  const prs = isEmpty ? [] : [pr(101, 'open', 'pass', 'approved', 'reviewer', 'Ready to merge: ask reviewer'), pr(102, 'draft', 'running', 'waiting', 'you', 'Mark it ready'), pr(103, 'open', 'fail', 'waiting', 'agent', 'Fix the failing checks'),
    pr(104, 'open', 'running', 'waiting', 'ci', 'Checks running'), pr(105, 'open', 'pass', 'changes', 'agent', 'Address requested changes'), pr(106, 'merged', 'pass', 'approved', 'nobody'), pr(107, 'closed', 'none', 'waiting', 'nobody')]
  const need = (i, kind, text, context, options = [], answer = 'none', descriptions = []) => ({ id: 'n' + i, person: 'p' + i, agentId: i === 3 ? '' : 'agent-' + i, who: 'Worker ' + i, session: 'Demo session', kind, text, context, options, answer, descriptions, at: at + i * 60000 })
  const needs = isEmpty || count < 8 ? [] : [need(3, 'question', lorem, 'The old value is what users see today.', ['Keep old', 'Take new'], 'options', ['Users see no change', 'The form wins']), need(4, 'plan', 'Plan ready: load the cart in one query', '3 files, no schema change'),
    need(5, 'permission', 'Run: npm test -- --coverage', 'Bash'), need(7, 'reply', 'Should I open the pull request as a draft?', 'The tests pass and the branch is pushed.', [], 'text')]
  if (count >= 8) for (const [i, hours] of [4, 9, 30, 52, 270].entries()) needs.push({ id: 'o' + i, person: 'other' + i, agentId: i === 1 ? 'agent-other' : '', who: 'Lead · Opus 5.5', session: ['Docs cleanup', 'Untitled session', 'Billing page', 'Mobile app', 'Release checklist'][i], kind: i % 2 ? 'question' : 'reply', text: lorem, context: '', options: i ? [] : ['Yes', 'No'], answer: i === 1 ? 'text' : 'none', at: now - hours * 3600000, isOther: true })
  const warn = (i, kind, text, who, url) => ({ id: 'w' + i, kind, text, people: who, url, at: at + i * 60000 })
  const warnings = isEmpty || count < 8 ? [] : [warn(1, 'prod-write', 'Looks like a write on PROD', ['p5']), warn(2, 'same-file', 'Both wrote src/cart/total.js', ['p1', 'p2']), 
    warn(4, 'stuck', 'No output for 12 minutes', ['p9']), warn(5, 'failing', 'Worker 1 stopped with a failed check: npm run build', ['p1'])]
  if (!isEmpty) for (const [i, p] of people.entries()) {
    Object.assign(p, { agentId: i === 3 ? '' : 'agent-' + i, tokens: { input: 1200, cached: 840000, output: 31000 }, cost: p.lead ? '$4.18' : undefined, busyMs: 500000 })
    if (needs.some(n => n.person === p.id)) p.blocker = { kind: 'you', text: 'Waiting for your answer', since: at }
    else if (i === 0) p.blocker = { kind: 'agent', text: 'Waiting for Worker 1 and Worker 2', since: at, on: ['p1', 'p2'] }
    else if (i === 9) p.blocker = { kind: 'stuck', text: 'This step has run for 12 minutes', since: now - 12 * 60000 }
  }
  // One person for each thing a check can say, with the files and chat size the card shows
  if (!isEmpty) for (const [i, p] of people.entries()) {
    const proof = (state, minutes) => ({ state, command: 'npm test', checkedAt: state === 'none' ? 0 : now - minutes * 60000, editedAt: now - 5 * 60000 })
    p.proof = [proof('passed', 3), proof('stale', 9), proof('none', 0), null, proof('failed', 2), null, proof('failed', 4)][i % 7]
    p.canAskCheck = p.proof?.state === 'stale' || p.proof?.state === 'failed'
    p.canAskCodex = !!p.lead && !!p.proof
    if (p.lead) p.recall = { asked: [{ text: 'Build the cart page, and make the total right when somebody uses a coupon.', at: now - 40 * 60000 }], answered: null }
    p.context = i % 4 === 3 ? null : { used: 310000, compactions: i % 4, tokensBeforeCompaction: i % 4 ? 780000 : undefined }
    if (p.lead) p.usage = { tokens: 9400000, byHelpers: 5828000, helpers: 7, isAtLeast: false }
    // The lead's work went to Codex, which approved it
    p.review = i ? null : { state: 'approved', round: 2, count: 0, reason: '', at: now - 4 * 60000, isEdited: false }
    p.fileCount = i % 5 === 4 ? 0 : i ? 3 : 24
    p.files = Array.from({ length: Math.min(p.fileCount, 20) }, (_, k) => ({ path: `/demo/shop/src/cart/${['total', 'items', 'tax', 'coupon', 'order'][k % 5]}${k > 4 ? k : ''}.js`, at: now - k * 60000, via: k % 4 === 2 ? 'shell' : 'edit' }))
  }
  return { now, selected: 'all', left: 0, ready: [], answers: [], choices: { canChange: true, on: { progress: true, notify: true, replies: true, explain: false, decide: false, workflow: false, codexReview: false, checkUpdates: true } }, home: [], prs, needs, warnings, canOpen: true, sessions: count ? [{ id: 's', name: 'Demo', project: 'demo' }] : [], people }
}
// The same office with names a visitor can read
export function showcase(at) {
  const team = [['Lead · Opus', 'Add the checkout page'], ['Sonnet Builder', 'Build the cart API'], ['Sonnet Designer', 'Draw the empty states'], ['Opus Architect', 'Review the data model'], ['Sonnet Tester', 'Write the checkout tests'], ['Sonnet Security', 'Check the login flow'], ['Haiku Writer', 'Update the docs'], ['Sonnet Verifier', 'Run the release checks']]
  const demo = office(12, false, at); demo.sessions = [{ id: 's', name: 'Demo shop', project: 'shop' }]; demo.warnings = demo.warnings.slice(1, 3)
  demo.warnings.push({ id: 'w6', kind: 'other-branch', text: 'items.js changed on feat/cart-api and on test/checkout', people: ['p1', 'p4'], at: demo.now - 9 * 60000 })
  demo.people.forEach((p, i) => { p.name = team[i % team.length][0] + (i < team.length ? '' : ' 2'); p.task = team[i % team.length][1] })
  // A helper's card says what it runs on, and what the next one of its role can be told
  Object.assign(demo.people[1], { effort: 'medium', hire: { role: 'executor', model: 'Sonnet 5.6', state: 'ready', asked: null } })
  // Two of them are Codex, which wears its own hoodie and reports no cost
  for (const [i, name] of [[6, 'GPT-6 Writer'], [9, 'GPT-6 Builder']]) Object.assign(demo.people[i], { tool: 'codex', name, model: 'gpt-6-astra', cost: undefined, canAskCheck: false, canAskCodex: false })
  // One is known only through Paseo, which gives no log, files, checks or tokens
  Object.assign(demo.people[5], { tool: 'other', provider: 'OpenCode', name: 'OpenCode Security', model: '', tools: 0, log: [], now: null, lastAction: null, tokens: undefined, cost: undefined, busyMs: undefined, proof: null, canAskCheck: false, context: null, files: [], fileCount: 0 })
  // A second session, so the picture shows who leads whom
  Object.assign(demo.people[8], { lead: true, task: 'Payments page' }); demo.people[0].task = 'Demo shop checkout'
  // It has rested long enough that its next message reads the chat again
  Object.assign(demo.people[8], { usage: { tokens: 2100000, byHelpers: 640000, helpers: 3, isAtLeast: false }, cold: { since: demo.now - 2 * 3600000, tokens: demo.people[8].context.used } })
  // One ordinary command to allow or deny, and one that asks twice
  const command = (i, command, says, patch) => ({ ...demo.needs.find(n => n.person === 'p' + i), id: 'c' + i, agentId: 'agent-' + i, kind: 'permission', text: 'Run a command', context: '', options: [], descriptions: [], answer: 'decide', isOffer: false, canDismiss: false,
    permission: { command, folder: '/demo/shop', says, isBackground: false, isOutsideSandbox: false, isRisky: false, seal: 'demo-' + i, ...patch } })
  demo.needs.splice(1, 0, command(3, 'npm test -- --coverage src/cart', 'Run the cart tests with coverage'),
    command(7, 'rm -rf dist && git push --force-with-lease origin feat/cart-api', 'Clear the old build and update the branch', { isBackground: true, isOutsideSandbox: true, isRisky: true }))
  // The second lead ran into the usage limit, which is one more thing that needs you
  Object.assign(demo.people[8], { stopped: 'limit', now: null })
  demo.needs.splice(demo.needs.findIndex(n => n.isOther), 0, { ...demo.needs.find(n => n.kind === 'reply' && !n.isOther), id: 'st8', person: 'p8', agentId: 'agent-8', kind: 'stopped', text: 'Usage limit reached. It goes on when you tell it to.', context: '', options: [], answer: 'none', isOffer: false, canDismiss: true, at: demo.now - 8 * 60000 })
  for (const n of demo.needs) if (!n.isOther) { n.who = demo.people.find(p => p.id === n.person).name; n.session = 'Demo shop'; Object.assign(n, { tool: demo.people.find(p => p.id === n.person).tool, provider: demo.people.find(p => p.id === n.person).provider }) }
  // One of each thing the panel can show about a question, a chat and a pull request
  const others = demo.needs.filter(n => n.isOther)
  Object.assign(demo.needs.find(n => n.kind === 'reply' && !n.isOther), { text: 'Want me to open the pull request as a draft?', isOffer: true, canDismiss: true })
  others[0].place = { app: 'Terminal', folder: 'docs-site' }
  Object.assign(others[2], { kind: 'background', who: 'Background job', session: 'Nightly link check', context: 'claude attach 7f3a', answer: 'none', options: [], canDismiss: true, place: { app: '', folder: 'docs-site' } })
  Object.assign(others[3], { tool: 'codex', place: { app: 'Terminal', folder: 'mobile-app' } })
  Object.assign(others.at(-1), { isOld: true, canDismiss: true, at: demo.now - 31 * 3600000 })
  Object.assign(demo.people[10], { isShellRunning: true, status: 'idle', now: null, blocker: null })
  // The question can be answered here, so its chat is in Paseo; the plan's chat is not
  for (const [i, agentId, place] of [[3, 'agent-3', null], [4, '', { app: 'GoLand', folder: 'shop' }]]) for (const x of [demo.people[i], demo.needs.find(n => n.person === 'p' + i)]) Object.assign(x, { agentId, place })
  // The builder runs its tests, so its card shows a real step
  const builder = demo.people[1], step = (kind, text, peek) => ({ ...builder.now, kind, text, state: 'ok', peek })
  const test = { ...step('terminal', 'Running npm test -- src/cart', { title: 'npm test -- src/cart', lines: ['npm test -- src/cart'], out: ['PASS src/cart/total.test.js', 'PASS src/cart/coupon.test.js', 'Tests: 18 passed, 18 total'] }), state: 'running', at: demo.now - 42000 }
  Object.assign(builder, { now: test, lastAction: test, canAskCheck: false, log: [step('read', 'Reading src/cart/total.js'), step('code', 'Editing src/cart/items.js'), step('code', 'Editing src/cart/total.js'), test] })
  demo.people[2].proof = { state: 'unknown', command: 'npm test', what: 'npm test', reason: 'pipe', checkedAt: 0, editedAt: demo.now }
  for (const p of demo.prs) if (p.state === 'open' || p.state === 'draft') Object.assign(p, { additions: 24 * (p.number - 100), deletions: 4 * (p.number - 100), changedFiles: p.number - 99 })
  for (const [i, other] of [[0, 103], [2, 101]]) demo.prs[i].sameFiles = [{ number: other, files: ['src/cart/total.js', 'src/cart/coupon.js'], total: 2 }]
  Object.assign(demo.prs[2], { fix: 'checks', fixPerson: 'p1' })
  demo.prs[4].isChatClosed = true
  // Whoever has a question waits for the answer rather than going off to play
  for (const p of demo.people) if (demo.needs.some(n => n.person === p.id)) p.status = 'waiting'
  // Two turns that finished and wait to be looked at, one of them since yesterday
  demo.ready = [[6, 'The docs now explain how the total is worked out.', 6 * 60000, false], [11, 'The release checks all pass.', 30 * 3600000, true]].map(([i, text, ago, isOld]) => ({ id: 'r' + i, person: 'p' + i, agentId: 'agent-' + i, who: demo.people[i].name, session: 'Demo shop', text, at: demo.now - ago, isOld, tool: demo.people[i].tool || 'claude', provider: '', place: null }))
  // One of them ends in a long explanation, for the reader
  demo.people[6].answer = demo.ready[0].answer = { id: 'long6', at: demo.ready[0].at }
  demo.answers = [{ person: 'p6', name: 'Demo shop', agentId: 'agent-6', answer: demo.people[6].answer }]
  // Steps they announced: two under way with enough behind them for a guess, one waiting for you, one through
  const minutes = (min, max) => ({ min: min * 60000, max: max * 60000 })
  for (const [i, done, total, text, left] of [[0, 2, 5, 'Put the parts together', minutes(8, 20)], [1, 3, 4, 'Test the cart API', minutes(2, 5)], [4, 1, 3, 'Write the plan', null], [6, 4, 4, '', null]]) demo.people[i].steps = { done, total, text, left }
  for (const p of demo.people) p.checkout = { branch: 'main', folder: 'shop', isLinked: false }
  demo.people[1].checkout = { branch: 'feat/cart-api', folder: 'shop-cart', isLinked: true }
  demo.people[4].checkout = { branch: 'test/checkout', folder: 'shop-tests', isLinked: true }
  for (const p of demo.prs) p.title = ['Add the checkout page', 'Cart totals', 'Fix the login redirect', 'Faster search', 'New empty states', 'Update the docs', 'Old experiment'][p.number - 101]
  return demo
}
// One worktree of each verdict, for the demo and for bench.mjs
export function showcaseTrees(at) {
  const chat = (i, name) => ({ person: 'p' + i, name, agentId: 'agent-' + i }), pr = (number, state) => ({ number, state, url: 'https://github.com/demo/demo/pull/' + number })
  const tree = (id, verdict, folder, branch, patch) => ({ id, project: 'shop', folder, branch, chats: [], hiddenChats: 0, pr: null, verdict, work: { changed: 0, unpushed: 0, stashes: 0, env: 0, ignored: 0 }, doubts: [], remove: 'none', ...patch })
  return { at, left: 0, rows: [
    tree('t1', 'main', 'shop', 'main', { chats: [chat(0, 'Lead · Opus')] }),
    tree('t2', 'use', 'shop-cart', 'feat/cart-api', { chats: [chat(1, 'Sonnet Builder')], hiddenChats: 1, pr: pr(102, 'draft') }),
    tree('t3', 'work', 'shop-login', 'fix/login-redirect', { pr: pr(103, 'open'), work: { changed: 3, unpushed: 2, stashes: 0, env: 1, ignored: 0 } }),
    tree('t4', 'nothing', 'shop-search', 'feat/faster-search', { pr: pr(104, 'merged'), remove: 'copy' }),
    tree('t5', 'unknown', 'docs-links', '', { project: 'docs-site', doubts: ['detached', 'ignored'], work: { changed: 0, unpushed: 0, stashes: 0, env: 0, ignored: 4 } }),
  ] }
}
const plain = text => ({ text, style: 'plain' }), strong = text => ({ text, style: 'strong' }), code = text => ({ text, style: 'code' })
const say = (...spans) => ({ kind: 'text', spans: spans.map(s => typeof s === 'string' ? plain(s) : s) })
const list = (isOrdered, ...items) => ({ kind: 'list', isOrdered, items: items.map(spans => spans.map(s => typeof s === 'string' ? plain(s) : s)) })
// The long answer the demo opens in the reader
export const showcaseAnswer = {
  isCut: false,
  intro: [say('The checkout total is always worked out on the server. The page only shows it, so a price changed in the browser never reaches the order.'), say('Cart → today’s prices → coupon → tax → saved order'), say('One thing to decide: ', strong('coupons are taken off before tax'), '. That is right for most shops, but not in every country.')],
  sections: [
    { title: 'What happens when someone pays', blocks: [list(true, ['The page sends the item numbers and amounts, ', strong('never the prices'), '.'], ['The server reads today’s price of each item from ', code('prices'), '.'], ['It takes off the coupon, if there is one and it is still valid.'], ['It adds tax for the delivery address, and rounds once at the end.'], ['It saves the total with the order, so a later price change does not touch it.'])] },
    { title: 'An order, line by line', blocks: [say('Two shirts and a mug, with a 10% coupon and 20% tax:'), { kind: 'table', head: ['Line', 'How', 'Amount'], rows: [['Shirts', '2 × $20.00', '$40.00'], ['Mug', '1 × $10.00', '$10.00'], ['Coupon', '10% of $50.00', '-$5.00'], ['Tax', '20% of $45.00', '$9.00'], ['Total', '', '$54.00']] }] },
    { title: 'Where it is in the code', blocks: [say('Everything is in ', code('src/cart/total.js'), '. This is the part that sets the order:'), { kind: 'code', language: 'js', text: 'export function readTotal(items, coupon, address) {\n  const goods = sum(items.map(i => i.count * i.price))\n  const reduced = goods - discount(goods, coupon)\n  // Rounded once, here, so the lines always add up to the total\n  return round(reduced * (1 + taxRate(address)))\n}' }, say('The tests beside it cover an old coupon, an empty cart and a rate that changes at midnight.')] },
    { title: 'What I would change next', blocks: [list(false, ['Move the tax rates out of the code, so a new rate needs no release.'], ['Show the coupon as its own line in the cart. People ask support where it went.'], ['Ask someone who knows the rules before selling to a new country.'])] },
  ],
}

// What the recap says of that office: made-up chats, at most one for each state
export function showcaseRecap(now) {
  const ago = minutes => now - minutes * 60000
  const one = (id, name, task, state, doing, minutes, steps = null) => ({ id, name, task, state, doing, since: ago(minutes), steps })
  const steps = (done, total, text, left = null) => ({ done, total, text, left })
  const chat = (person, asked, said, did, helpers = [], moreHelpers = 0) => ({ ...person, tool: 'claude', provider: '', agentId: 'agent-' + person.id.slice(1), asked: { text: asked, at: ago(30) }, said: said.map(([minutes, text]) => ({ text, at: ago(minutes) })), did, helpers, moreHelpers })
  return { now, minutes: 10, quiet: 3, chats: [
    chat(one('p8', 'Lead · Opus', 'Payments page', 'you', 'Keep the old total, or take the new one?', 4, steps(1, 4, 'Save the total')), 'Add a coupon field to the payments page.', [], [{ kind: 'files', at: ago(6), names: ['total.js', 'coupon.js'], total: 2 }]),
    chat(one('p0', 'Lead · Opus', 'Demo shop checkout', 'working', 'Writing the tests', 7, steps(2, 5, 'Writing the tests', { min: 480000, max: 1200000 })), 'Build the cart page, and make the total right when somebody uses a coupon.',
      [[1, 'The coupon field works, now I am adding its tests.'], [6, 'The total is now worked out on the server.']],
      [{ kind: 'files', at: ago(2), names: ['cart.js', 'coupon.js', 'items.js'], total: 5 }, { kind: 'check', at: ago(3), command: 'npm test', result: 'passed' }, { kind: 'pr', at: ago(5), number: 106, title: 'Coupon field', url: 'https://github.com/demo/demo/pull/106', state: 'open' }],
      [one('p1', 'Sonnet Builder', 'Build the cart API', 'working', 'Editing login.js', 5, steps(1, 4, 'Test the cart API')), one('p6', 'GPT-6 Writer', 'Review the cart', 'finished', '', 3)], 2),
    chat(one('p4', 'Lead · Opus', 'Update the docs', 'finished', '', 5), 'Say in the docs how the total is worked out.', [[5, 'The docs now explain how the total is worked out.']], []),
  ] }
}
