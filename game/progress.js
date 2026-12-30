// How far somebody is, in words and as a bar with one cut for each step. Nothing is drawn for somebody whose steps are not known.
import { set } from './state.js'

const isResting = p => (p.status === 'idle' || p.status === 'done') && !p.blocker && !p.isShellRunning
const isWaiting = p => p.status === 'waiting' || p.blocker?.kind === 'you'
const isUnderWay = ({ steps, ...p }) => !isResting(p) && steps.done < steps.total
export function sayStep(p) {
  const { steps } = p; if (!steps) return ''
  return isUnderWay(p) ? `Step ${steps.done + 1} of ${steps.total}` : `${steps.done} of ${steps.total} steps done`
}
// The same in the little room over a head
export const shortStep = p => p.steps && isUnderWay(p) ? `${p.steps.done + 1}/${p.steps.total}` : ''
const inMinutes = ms => Math.max(1, Math.round(ms / 60000)), say = m => m < 90 ? m : Math.round(m / 60)
// A range, as no two steps are the same size, and nothing while it waits for you
export function sayLeft(p) {
  const { left } = p.steps || {}; if (!left || !isUnderWay(p)) return ''
  if (isWaiting(p)) return ''
  const max = inMinutes(left.max), min = inMinutes(left.min), unit = max < 90 ? 'min' : 'h'
  if (max <= 2) return 'a minute or two left'
  if (min >= 90 || unit === 'min') return say(min) === say(max) ? `about ${say(max)} ${unit} left` : `about ${say(min)}–${say(max)} ${unit} left`
  return `up to ${say(max)} h left`
}
export function drawSteps(bar, p) {
  const { steps } = p; bar.hidden = !steps; if (!steps) return
  const values = { '--n': steps.total, '--d': steps.done, '--w': isUnderWay(p) ? 1 : 0 }
  for (const [name, value] of Object.entries(values)) if (bar.style.getPropertyValue(name) !== String(value)) bar.style.setProperty(name, value)
}
export function drawProgress(box, p) {
  const { steps } = p; box.hidden = !steps; if (!steps) return
  const [line, bar, now] = box.children, words = sayStep(p), isPaused = isWaiting(p) && isUnderWay(p)
  set(line.children[0], words); set(line.children[1], isPaused ? 'waiting for you' : sayLeft(p).replace(/left$/, 'left at this pace')); line.children[1].title = isPaused || !steps.left ? '' : 'A rough guess: a bigger step takes longer'
  drawSteps(bar, p); const text = isUnderWay(p) ? steps.text : ''; now.hidden = !text; set(now, text)
  for (const [name, value] of Object.entries({ 'aria-valuemin': 0, 'aria-valuemax': steps.total, 'aria-valuenow': steps.done, 'aria-valuetext': words })) if (bar.getAttribute(name) !== String(value)) bar.setAttribute(name, value)
}
