// @ts-nocheck
// How far somebody is: the steps they announce ("Step 2/5: Write the tests"), or a list of steps their tool keeps.
import { clip, mask, plainWords } from './text.ts'

const MOST = 20
const ANNOUNCED = /^[ \t_-]*step (\d{1,2})(?: of |\/)(\d{1,2})(?![\d/])[ \t_:.–—-]*([^\n]*)$/gim
// Steps this uneven say nothing about the next ones
const EVEN = 4
const short = text => clip(mask(plainWords(text)), 80)

export class Steps {
  constructor() { this.clear() }
  clear() { this.said = null; this.list = null; this.tasks = new Map(); this.isPartial = false; this.took = []; this.since = 0; this.isPaused = false }
  // Time spent waiting for the person is no measure of a step
  pause() { this.isPaused = true }
  // A new message from the person after a finished turn starts something else, unless a list still has open steps
  startOver() { if (this.said || !this.count || this.count.done === this.count.total) this.clear() }

  announce(text, at) {
    const found = /step \d/i.test(text) ? [...plainWords(text).matchAll(ANNOUNCED)] : []
    // Several in one text are instructions to somebody, not where this one is
    if (found.length !== 1) return
    const [, a, b, words] = found[0], now = Number(a), total = Number(b)
    if (now < 1 || total < 2 || now > total || total > MOST) return
    const was = this.said?.now
    if (!was || now < was) { this.clear(); this.since = at } else if (now > was) this.finish(now - was, at)
    this.said = { now, total, text: short(words.split(/[.!?](?=\s|$)/)[0]) || (was === now ? this.said.text : '') }
  }
  // One written plan, given whole each time
  take(items, at) {
    // What somebody says themselves comes first
    if (this.said) return
    const list = (Array.isArray(items) ? items : []).map(i => ({ text: short(i?.activeForm || i?.step || i?.content || i?.subject || ''), status: i?.status })).filter(i => i.status !== 'deleted')
    const was = this.list ? this.count.done : 0
    if (list.length < 2 || list.length > MOST) { if (this.list) this.clear(); return }
    if (!this.list) { this.clear(); this.since = at }
    this.list = list
    const { done } = this.count
    if (done > was) this.finish(done - was, at)
  }
  // Claude's tasks come one by one, and the number of a new one only with its result
  addTask(id, input, at) {
    if ([...this.tasks.values()].every(t => t.status === 'completed')) { this.tasks.clear(); this.isPartial = false; this.list = null }
    this.tasks.set(String(id), { subject: input?.subject, activeForm: input?.activeForm, status: 'pending' }); this.takeTasks(at)
  }
  changeTask(input, at) {
    const task = this.tasks.get(String(input?.taskId ?? input?.task_id ?? input?.id))
    // Created before the part of the log that was read, so how many there are is not known
    if (!task) { this.isPartial = true; this.list = null; return }
    for (const key of ['subject', 'activeForm', 'status']) if (input[key]) task[key] = input[key]
    this.takeTasks(at)
  }
  takeTasks(at) { if (!this.isPartial) { const { tasks } = this; this.take([...tasks.values()], at); this.tasks = tasks } }
  finish(count, at) {
    if (!this.isPaused && this.since) this.took.push((at - this.since) / count)
    this.since = at; this.isPaused = false
  }
  get count() {
    if (this.said) return { done: this.said.now - 1, total: this.said.total, text: this.said.text }
    if (!this.list) return null
    return { done: this.list.filter(i => i.status === 'completed').length, total: this.list.length, text: this.list.find(i => i.status === 'in_progress')?.text || '' }
  }
  // isOver: the turn has ended, so an announced last step is behind them; no other step is ever counted as done
  read(now, isOver) {
    const { count } = this; if (!count) return null
    const isLast = isOver && this.said && this.said.now === this.said.total
    return { ...count, done: isLast ? count.total : count.done, left: isOver ? null : this.guess(now, count) }
  }
  // From the pace of this very task, as a range; none for uneven steps, or once this one takes longer than any before
  guess(now, { done, total }) {
    const low = Math.min(...this.took), high = Math.max(...this.took), spent = now - this.since
    if (this.took.length < 2 || done >= total || this.isPaused || high > low * EVEN || spent > high) return null
    return { min: Math.max(0, (total - done) * low - spent), max: (total - done) * high - spent }
  }
}
