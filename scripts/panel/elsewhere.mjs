import { office } from '../../game/demo.mjs'
import { run, post, open, clicking } from '../bench/browser.mjs'
import { bare } from '../bench/panel.mjs'

// What a chat outside Paseo asks can't be answered here, so its row says where
export default async function checkAskedElsewhere(check) {
  const data = office(12), [question, reply, inPaseo] = ['q1', 'r1', 'p1'].map(id => ({ ...data.needs.find(n => n.id === 'n7'), id, kind: id === 'q1' ? 'question' : 'reply', answer: 'none', options: [], agentId: id === 'p1' ? 'agent-7' : '', place: id === 'p1' ? null : { app: 'Terminal', folder: 'web' } }))
  await open('#virtual'); await run('__step(2)'); await post({ ...data, needs: [question, reply, inPaseo] }); await run('__step(10)')
  check('a question and a reply from outside Paseo say where to answer, one in Paseo does not', await run(`['q1', 'r1', 'p1'].map(id => document.querySelector('[data-id=' + id + '] .hint')?.textContent || '').join('|')`) === 'Answer it where it runs|Answer it where it runs|')

  // The card of a chat started outside Paseo says why it has no button
  const office2 = office(12), click = clicking(10), place = { app: 'Terminal', folder: 'web' }
  Object.assign(office2.people[0], { agentId: '', place }); Object.assign(office2.people[1], { lead: true, agentId: '', place: null, tool: 'codex' })
  Object.assign(office2.people[2], { lead: true, place }); Object.assign(office2.people[3], { agentId: '', place }); Object.assign(office2.people[4], { lead: true, agentId: '', place, tool: 'other', provider: 'OpenCode' })
  Object.assign(office2.people[5], { lead: true, agentId: '', place: { app: 'Paseo', folder: 'web' } }); Object.assign(office2.people[6], { lead: true, agentId: '', place: { app: '', folder: 'web' } })
  office2.needs = []; office2.home = [{ ...bare, place }]
  const shown = () => run(`(() => { const e = document.querySelector('#card .outside'); return document.querySelector('#card').hidden ? 'no card' : e?.offsetHeight ? e.textContent : '' })()`)
  const clickTag = i => run(`[...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}').click(); __step(10)`)
  const placed = 'Runs outside Paseo, in Terminal · web. Answer it there.', unplaced = 'Runs outside Paseo. Answer it where it runs.'
  await post(office2); await run('__step(300)')
  await clickTag(0); check('the card of an outside chat says where to answer it', await shown() === placed)
  await clickTag(1); check('and without a known place that it is where it runs', await shown() === unplaced)
  const others = []; for (const i of [2, 3, 4, 5]) { await clickTag(i); others.push(await shown()) }
  check('a chat in Paseo, a helper and another agent say nothing of it', others.join('|') === '|||')
  await clickTag(6); check('with only the folder known it names no place', await shown() === unplaced)
  await click('#card .close'); await click('#switch'); await click('#groups [data-id=p0]'); check('the list view opens the same card with the line', await shown() === placed)
  await click('#groups [data-id=bare]'); check('somebody who went home has no such line', await shown() === '' && await run(`document.querySelector('#card h2').textContent`) === bare.name)
}
