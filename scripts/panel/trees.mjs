import { office, showcaseTrees } from '../../game/demo.mjs'
import { send, run, projects, recordRequests, post, open, shot, size, clicking, sent, text } from '../bench/browser.mjs'

// Branches on people, and the Worktrees tab: asked for only on a click, drawn as text, never run
export default async function checkTrees(check) {
  const click = clicking(5)
  const rows = () => run(`[...document.querySelectorAll('#items .tree')].map(r => r.dataset.id).join()`), tab = '#tabs [data-tab=worktrees]'
  // The clipboard is stood in for, so what was copied can be read and a refusal made
  const clipboard = () => run(`window.__clip = []; window.__refuse = false; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => __refuse ? Promise.reject(new Error('no')) : (__clip.push(t), Promise.resolve()) } })`)
  const copied = () => run(`__clip.splice(0).join(' ')`)
  const demoTrees = () => showcaseTrees(office(12).now)
  const tree = id => `#items .tree[data-id=${id}]`, button = id => tree(id) + ' [data-role=remove]'
  const reply = async (id, status, command = '') => { await post({ command: { id, status, command } }); await run('__step(3)') }
  const start = async () => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await clipboard(); await post(office(12)); await run('__step(30)'); await sent() }
  const listTrees = async (data = demoTrees()) => { await post({ worktrees: data }); await run('__step(3)') }
  await size(1400, 900); await start()
  await post(office(12)); await run('__step(5); __timers()'); check('nothing is read while the tab is closed', !(await sent()).includes('Worktrees'))
  await click(tab); check('opening the tab asks for the worktrees', (await sent()) === '{"readWorktrees":false}' && await text('#items .empty') === 'Reading the worktrees…')
  const order = demoTrees(); order.rows.reverse(); order.left = 3; await listTrees(order)
  check('the ones you can act on come first, grouped by project', await rows() === 't4,t3,t2,t1,t5' && await run(`[...document.querySelectorAll('#items .project')].map(p => p.textContent).join()`) === 'shop,docs-site')
  const about = id => run(`document.querySelector('${tree(id)}').getAttribute('aria-label')`)
  check('each verdict is said in plain words', await about('t1') === 'shop, branch main, Main folder' && await about('t2') === 'shop-cart, branch feat/cart-api, In use' && await about('t3') === 'shop-login, branch fix/login-redirect, Has work, 3 changed files, 2 commits on no remote, a .env file. The commits stay on the branch' && await about('t4') === 'shop-search, branch feat/faster-search, Nothing to lose, The branch stays' && await about('t5') === "docs-links, Can't tell, It has commits that may be on no branch, it has 4 ignored files that may matter")
  check('the tab says when it read, what it cannot see and how many are left out', /^Read now ago|^Read just now\. A terminal or dev server without a chat is not seen as "in use"\. 3 worktrees are not listed\.$/.test(await text('#items .read')))
  check('only a worktree with nothing to lose offers its command', await run(`[...document.querySelectorAll('#items [data-role=remove]')].map(b => b.closest('.tree').dataset.id).join()`) === 't4')
  const doubts = ['git', 'slow', 'missing', 'locked', 'detached', 'operation', 'shallow', 'partial', 'submodule', 'hidden-edits', 'nested', 'no-remote', 'ignored', 'chats', 'path']
  const doubted = demoTrees(); doubted.rows[4].doubts = doubts; doubted.rows[4].work.ignored = 0; await listTrees(doubted)
  const said = (await text(tree('t5') + ' .what')).toLowerCase().split(', ')
  check('every doubt has its own words', said.length === doubts.length && new Set(said).size === doubts.length && !said.includes('something could not be checked'))
  await run('__step(120, 1000); __timers()'); await post(office(12)); await run('__step(3)')
  check('nothing asks again on its own', (await sent()) === '')
  await click(tab); await click(tab); check('opening it again asks again', (await sent()) === '{"readWorktrees":false}')
  await listTrees(); await click('#items .bar .act'); await run(`document.querySelector('#items .bar .act').click()`)
  check('Check again reads afresh, once', (await sent()) === '{"readWorktrees":true}' && await text('#items .bar .act') === 'Reading…' && await rows() !== '')
  await listTrees({ error: 'git is <b>gone</b>' }); check('a failed reading says so, as text', await text('#items .empty') === 'Could not read the worktrees: git is <b>gone</b>' && await rows() === '')
  await listTrees({ at: 0, left: 0, rows: [] }); check('an empty reading says so', (await text('#items .empty')).startsWith('No worktrees found'))
  const paseo = demoTrees(); paseo.rows[3].remove = 'paseo'; await listTrees(paseo)
  check('one Paseo owns says to archive it there, with no command', await text(tree('t4') + ' .hint') === 'Archive it in Paseo' && await run(`!document.querySelector('#items [data-role=remove]')`))
  // Text from the server
  const hostile = demoTrees(), bad = '<img src=x onerror=window.__ran=1>\u202e\u0007\u2066x'
  Object.assign(hostile.rows[3], { folder: bad, branch: bad, project: bad, chats: [{ person: 'p1', name: bad, agentId: 'agent-1' }] }); await listTrees(hostile)
  const clean = '<img src=x onerror=window.__ran=1>x'
  check('a branch that looks like markup stays text', await text(tree('t4') + ' .branch') === 'Branch ' + clean && await run(`!document.querySelector('#items img') && !window.__ran`))
  check('and control and direction characters are stripped', await run(`!/[\\u0000-\\u001f\\u061c\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/.test([...document.querySelectorAll('#items .tree, #items .project')].map(e => e.textContent + (e.querySelector('b')?.title || '') + (e.getAttribute('aria-label') || '')).join(''))`))
  await sent(); await click(tree('t4') + ' [data-role=chat0]'); check('whoever is there leads to their chat', (await sent()) === '{"open":"agent-1"}')
  const pausedTrees = demoTrees(); pausedTrees.rows[1].chats = [{ person: '', name: 'Paused agent', agentId: 'agent-paused' }, { person: '', name: 'Paused too', agentId: '' }]; await listTrees(pausedTrees); await sent()
  check('a paused agent with no desk is named', await text(tree('t2') + ' .who') === 'Paused agentPaused too1 chat not shown here' && await run(`document.querySelectorAll('${tree('t2')} [data-role^=chat]').length`) === 1)
  await click(tree('t2') + ' [data-role=chat0]'); check('and its chat opens', (await sent()) === '{"open":"agent-paused"}')
  await listTrees(); await click(tree('t3') + ' [data-role=pr]'); check('and the pull request opens', (await sent()) === '{"url":"https://github.com/demo/demo/pull/103"}')
  // The command
  const command = "git -C '/demo/shop' worktree remove '/demo/shop-search'"
  await click(button('t4')); await run(`document.querySelector('${button('t4')}').click()`)
  check('the server is asked first, and once', (await sent()) === '{"removeCommand":"t4"}' && await text(button('t4')) === 'Reading it again…' && await copied() === '' && await run(`!document.querySelector('#items code')`))
  const top = () => run(`document.querySelector('${button('t4')}').getBoundingClientRect().top`), was = await top()
  await reply('t4', 'ready', command)
  check('the button stays where it was clicked', await top() === was)
  check('ready shows the command in the row and copies it', await text(tree('t4') + ' code') === command && await copied() === command && await text(button('t4')) === 'Copied')
  check('and says the office does not run it', (await text(tree('t4') + ' .state')).includes('The office never runs it') && await text('#told') === 'Command copied')
  await listTrees(); check('a new reading drops the old command', await run(`!document.querySelector('#items code')`))
  await run('__refuse = true'); await click(button('t4')); await reply('t4', 'ready', command)
  check('a refused copy leaves the command and a Copy button', await text(tree('t4') + ' code') === command && await copied() === '' && await text(button('t4')) === 'Copy')
  await run('__refuse = false'); await sent(); await click(button('t4'))
  check('the second click copies and asks nothing', await copied() === command && await text(button('t4')) === 'Copied' && (await sent()) === '')
  await listTrees(); await click(button('t4')); await reply('t4', 'ready', 'rm \u202e x')
  check('a command that would not read as it runs is not offered', await run(`!document.querySelector('#items code')`) && await copied() === '' && await text(tree('t4') + ' .state') === 'Could not make the command. Try again')
  await sent(); await click(button('t4')); check('a failed one can be tried again', (await sent()) === '{"removeCommand":"t4"}')
  await reply('t4', 'failed'); await reply('t4', 'ready', command); check('an answer nobody is waiting for is dropped', await run(`!document.querySelector('#items code')`) && await copied() === '')
  await click(button('t4')); await listTrees(); await reply('t4', 'ready', command); check('and so is one for an earlier reading', await run(`!document.querySelector('#items code')`) && await copied() === '')
  await click(button('t4')); await sent(); await reply('t4', 'changed')
  check('a changed one says so and reads again', (await sent()) === '{"readWorktrees":true}' && (await text(tree('t4') + ' .state')).startsWith('It changed since it was read') && await copied() === '')
  const changed = demoTrees(); Object.assign(changed.rows[3], { verdict: 'work', remove: 'none', work: { changed: 1, unpushed: 0, stashes: 0, env: 0, ignored: 0 } }); await listTrees(changed)
  check('and keeps the rows in their places', await rows() === 't4,t3,t2,t1,t5' && await text(tree('t4') + ' .what') === '1 changed file' && (await text(tree('t4') + ' .state')).includes('new reading'))
  await click('#items .bar .act'); await listTrees(changed); check('Check again sorts them', await rows() === 't3,t4,t2,t1,t5')
  // A click just after the rows moved was aimed elsewhere
  await run('__step(30)'); await listTrees(); await sent()
  await run(`document.querySelector('${button('t4')}').dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }))`)
  check('no command is asked for by a row that just moved', (await sent()) === '')
  // Keyboard
  await run(`document.querySelector('${button('t4')}').focus()`); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }); await run('__step(5)')
  check('by keyboard the command is asked for and the focus stays', (await sent()) === '{"removeCommand":"t4"}' && await run(`document.activeElement.dataset.role === 'remove'`))
  await reply('t4', 'ready', command); check('also once it is shown', await run(`document.activeElement.dataset.role === 'remove'`) && await run(`document.querySelector('${tree('t4')}').tabIndex === 0`))
  await copied(); await post({ error: 'the plugin stopped' }); await run('__step(3)'); await listTrees(); await sent()
  await run('__step(30)'); await click(button('t4'))
  check('an office that lost touch asks for nothing', (await sent()) === '' && await run(`document.querySelector('#items .bar .act').disabled`))
  // Out of sight
  await start(); await click(tab); await listTrees(); await click(button('t4'))
  await run(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`); await sent()
  await reply('t4', 'changed'); check('a hidden page reads nothing', (await sent()) === '' && (await text(tree('t4') + ' .state')).includes('Press Check again'))
  await start(); await click(tab); await listTrees(); await click(button('t4')); await click(tab); await reply('t4', 'ready', command)
  check('a folded panel copies nothing by itself', await copied() === '')
  // The demo
  await start(); await post(office(0)); await run('__step(3)'); await click('#items .act'); await run('__step(10)'); await sent(); await click(tab)
  check('the demo shows one row of each verdict and sends nothing', await run(`[...document.querySelectorAll('#items .tree em')].map(e => e.textContent).sort().join()`) === "Can't tell,Has work,In use,Main folder,Nothing to lose" && (await sent()) === '')
  await run('__step(30)'); await click(button('t4')); await click('#items .bar .act')
  check('not even for a command', (await sent()) === '' && await run(`!document.querySelector('#items code')`) && await text('#demo span') === 'Nothing is sent in a demo')
  await listTrees({ at: 0, left: 0, rows: [] }); check('and takes no real reading', await rows() !== '')
  // Branches on people
  const people = () => {
    const d = { ...projects(), isList: false }
    d.people[2].checkout = { branch: 'fix/\u202etax', folder: 'docs-site', isLinked: true }; d.people[2].place = { app: 'Terminal', folder: 'docs-site' }
    d.people[3].checkout = { branch: '', folder: 'shop', isLinked: false }
    d.home[0].checkout = { branch: 'docs/notes', folder: 'docs-notes', isLinked: true }
    return d
  }
  await start(); await post(people()); await run('__step(10)'); await click('#tabs [data-tab=team]')
  const where = id => text(`#list [data-id=${id}] i`)
  check('a team row names the branch and a linked folder', await where('p1') === 'branch feat/cart-api · worktree shop-cart' && await where('p0') === 'branch main' && await where('gone') === 'branch docs/notes · worktree docs-notes')
  check('and an empty branch says nothing', await where('p3') === '' && await run(`document.querySelector('#list [data-id=p3] i').hidden`))
  await click('#list [data-id=p2]'); check('the card does not name a folder twice', await text('#card .branch') === 'branch fix/tax' && await text('#card .role') === 'executor · sonnet-5-6 · Terminal · docs-site')
  await click('#card .close'); await click('#list [data-id=gone]'); check('somebody who went home keeps their branch', await text('#card .branch') === 'branch docs/notes · worktree docs-notes')
  await click('#card .close'); await click('#switch'); await run('__step(5)')
  const at = id => text(`#groups [data-id=${id}] .at`), seen = () => run(`[...document.querySelectorAll('#groups li:not([hidden]) > button')].map(b => b.dataset.id).join()`)
  const filter = words => run(`{ const f = document.querySelector('#find'); f.value = ${JSON.stringify(words)}; f.dispatchEvent(new Event('input')) }`)
  check('a list row names it too, and says it', await at('p1') === 'feat/cart-api · shop-cart' && await at('gone') === 'docs/notes · docs-notes' && (await run(`document.querySelector('#groups [data-id=p1]').getAttribute('aria-label')`)).endsWith('branch feat/cart-api · worktree shop-cart'))
  await filter('cart-api'); check('the filter looks at the branch', await seen() === 'p1')
  await filter('docs-notes'); check('and at a linked folder', await seen() === 'gone')
  await filter(''); await size(400, 800); await run('__step(5); window.__painted()')
  check('on a phone the role gives way to the branch', await run(`(() => { const e = document.querySelector('#groups [data-id=p1] .at'); return e.clientWidth >= 80 && e.clientWidth > 4 * e.previousElementSibling.clientWidth })()`))
  await size(1400, 900)
  // Widths: every tab and count in sight, nothing sideways
  const fits = () => run(`(() => { const side = document.querySelector('#side').getBoundingClientRect(); return [...document.querySelectorAll('#tabs button:not([hidden])')].every(b => { const r = b.getBoundingClientRect(), n = b.querySelector('span'); return r.left >= side.left && r.right <= side.right && b.scrollWidth <= b.clientWidth && (!n || n.hidden || n.getBoundingClientRect().right <= r.right + .5) }) && document.querySelector('#body').scrollWidth <= document.querySelector('#body').clientWidth })()`)
  const busy = () => { const d = office(12); while (d.needs.length < 104) d.needs.push({ ...d.needs[0], id: 'x' + d.needs.length }); return d }
  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow'], [800, 500, 'short']]) {
    await size(width, height); await start(); await post(busy()); await run('__step(600)'); await click(tab); const data = demoTrees(); data.left = 2; data.rows[2].folder = 'shop-login-with-a-very-long-folder-name-that-goes-on'; data.rows[2].branch = 'fix/' + 'very-long-branch-name-'.repeat(4); await listTrees(data)
    await run('__step(30)'); await click(button('t4')); await reply('t4', 'ready', command); await run('__step(10)')
    check(`the tabs and rows fit at ${width}px`, await fits()); await shot('trees-' + name)
    await run(`document.querySelector('#body').scrollTop = 9999; __step(3)`); await shot('trees-' + name + '-end')
  }
  // Read against the ground behind it, as WCAG counts contrast
  const contrast = await run(`(() => { const light = c => c.match(/[\\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0)
    const ground = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)') return c } return 'rgb(255, 253, 248)' }
    return Math.min(...[...document.querySelectorAll('#items em, #items .branch, #items .read, #items .what, #items .state, #items code, #items .project, #items .check, #items .who .go')].map(e => { const [a, b] = [light(getComputedStyle(e).color), light(ground(e))]; return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })) })()`)
  check(`the tab is readable (${contrast.toFixed(1)}:1)`, contrast >= 4.5)

  for (const [width, height, name] of [[1400, 900, 'wide'], [400, 800, 'narrow']]) {
    await size(width, height); await start(); await post(projects()); await click('#switch'); await run('__step(10)'); await shot('branches-list-' + name)
    await click('#groups [data-id=p1]'); await run('__step(10)'); await shot('branches-card-' + name)
  }
  await size(1400, 900)
}
