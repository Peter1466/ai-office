// @ts-nocheck
// When a usage limit resets, from the words Claude ends a turn with: "resets 3pm (Europe/Paris)", "resets Dec 31, 3:30pm".
const RESETS = /\bresets (?:([A-Z][a-z]{2}) (\d{1,2})(?:,| at) )?(\d{1,2})(?::(\d{2}))? ?([ap])m(?: \(([\w+/-]+)\))?/i
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAY = 24 * 60 * 60_000
// No limit that says a time lasts longer than a week, so a later one was misread
const LONGEST = 8 * DAY
// A turn can end a moment after the time it names
const JUST_NOW = 10 * 60_000
export const isPlausibleReset = (resetsAt, at) => resetsAt > at && resetsAt - at < LONGEST

// One place can have two names, such as Asia/Calcutta and Asia/Kolkata
function isHere(zone) {
  try { return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone === Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return false }
}
// 0 when it is not said, or said for the clock of another place
export function readReset(text, at) {
  const [, month, day, hour, minute = 0, half, zone] = RESETS.exec(text) || []
  if (!hour || (zone && !isHere(zone))) return 0
  const when = new Date(at)
  if (month) when.setMonth(MONTHS.indexOf(month.toLowerCase()), Number(day))
  when.setHours(hour % 12 + (half.toLowerCase() === 'p' ? 12 : 0), Number(minute), 0, 0)
  if (when <= at && at - when < JUST_NOW) return 0
  // A time already past is tomorrow's, and a date already past is next year's
  if (when <= at) month ? when.setFullYear(when.getFullYear() + 1) : when.setDate(when.getDate() + 1)
  return isPlausibleReset(when.getTime(), at) ? when.getTime() : 0
}
