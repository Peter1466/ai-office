// Steps that more than one part of the panel check takes
import { office } from '../../game/demo.mjs'
import { send, run, post, feed, open, recordRequests, clicking } from './browser.mjs'

export const press = async key => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key }); await run('__step(3)'); await send('Input.dispatchKeyEvent', { type: 'keyUp', key }) }
export const onTab = () => run(`document.querySelector('#tabs [aria-selected=true]')?.dataset.tab || 'closed'`)
export const openTab = async name => { if (await onTab() !== name) await clicking(10)(`#tabs [data-tab=${name}]`) }
export const tapOn = sel => run(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true })); __step(1)`)
export const isOn = sel => run(`!!document.querySelector(${JSON.stringify(sel)}) && !document.querySelector(${JSON.stringify(sel)}).disabled`)
export const fresh = () => post(office(12))
export const answered = async (key, status) => { await post({ answered: { key, status } }); await run('__step(3)') }
export const sign = i => run(`(() => { const t = [...document.querySelectorAll('button.tag')].find(t => t.firstChild.textContent === 'Worker ${i}'); return t.children[1].hidden || t.dataset.blocker === 'work' ? '' : t.children[1].textContent })()`)
// The page as a reader first has it: twelve people, the panel open, and its requests recorded
export const openOffice = async () => { await open('#virtual'); await run('__step(2)'); await recordRequests(); await feed(12); await run('__step(300)') }
// Somebody who went home and whose chat cannot be opened
export const bare = { id: 'bare', name: 'Lead · Fable 5', task: 'Old work', agentId: '', at: office(12).now - 600000, last: 'Ran the tests' }
