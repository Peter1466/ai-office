// What a chat has used, holds and would read again, in the words of the card and the list
import { count, sayCount, waited } from './state.js'

export const sayShare = (part, whole) => { const share = Math.round(100 * part / whole); return share < 1 ? 'under 1%' : Math.min(99, share) + '%' }
const sayUsed = u => u ? `${u.isAtLeast ? 'At least ' : ''}${count(u.tokens)} tokens used${u.helpers ? `, ${sayShare(u.byHelpers, u.tokens)} by ${sayCount(u.helpers, 'helper')}` : ''}` : ''
const sayCompacted = times => times ? `, compacted ${times === 1 ? 'once' : `${times} times`}` : ''

// The card's line: a lead's whole chat with what it holds now, or only what a helper holds
export function sayHeld({ usage, context }) {
  const used = sayUsed(usage), holds = context ? `${used ? 'holds' : 'Holds'} ${count(context.used)}${used ? '' : ' tokens'} now${sayCompacted(context.compactions)}` : ''
  return [used, holds].filter(Boolean).join(' · ')
}
const sayReread = cold => `reads about ${count(cold.tokens)} tokens again`
export const sayCold = (cold, now) => cold ? `Last reply ${waited(now - cold.since)} ago. Your next message ${sayReread(cold)}. For a new task, a new chat reads less.` : ''
// The list's line, with the cold part first so that a narrow row keeps it
export const saySpend = ({ usage, cold }) => [cold ? 'Next message ' + sayReread(cold) : '', sayUsed(usage)].filter(Boolean).join(' · ')
