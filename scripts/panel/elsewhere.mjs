import { office } from '../../game/demo.mjs'
import { run, post, open } from '../bench/browser.mjs'

// What a chat outside Paseo asks can't be answered here, so its row says where
export default async function checkAskedElsewhere(check) {
  const data = office(12), [question, reply, inPaseo] = ['q1', 'r1', 'p1'].map(id => ({ ...data.needs.find(n => n.id === 'n7'), id, kind: id === 'q1' ? 'question' : 'reply', answer: 'none', options: [], agentId: id === 'p1' ? 'agent-7' : '', place: id === 'p1' ? null : { app: 'Terminal', folder: 'web' } }))
  await open('#virtual'); await run('__step(2)'); await post({ ...data, needs: [question, reply, inPaseo] }); await run('__step(10)')
  check('a question and a reply from outside Paseo say where to answer, one in Paseo does not', await run(`['q1', 'r1', 'p1'].map(id => document.querySelector('[data-id=' + id + '] .hint')?.textContent || '').join('|')`) === 'Answer it where it runs|Answer it where it runs|')
}
