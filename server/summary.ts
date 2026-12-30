// @ts-nocheck
// The day in plain text, ready to paste. Every line comes from the office reading.
import { clip, mask } from './text.ts'

export function writeSummary({ now, needs, prs, people, ready }, { isReading, isUnread }) {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  // Only the sections built from pull requests can be incomplete
  const section = (title, lines, isAboutPrs) => {
    const shown = lines.map(l => `- ${clip(mask(l), 200)}`)
    if (isAboutPrs && isReading) shown.push('- still reading')
    if (isAboutPrs && isUnread) shown.push('- could not read pull requests')
    return [`${title} (${lines.length})`, ...(shown.length ? shown : ['- none']), '']
  }
  const named = pr => pr.isChatClosed ? `#${pr.number} ${clip(pr.title, 120)} (chat closed)` : `#${pr.number} ${pr.title}`
  const open = prs.filter(pr => pr.state === 'open' || pr.state === 'draft')
  const mine = needs.filter(n => !n.isOther), said = list => list.map(n => `${n.who} in ${n.session}: ${n.text}`)
  // Offers and old replies are listed apart, and only when there are any
  const apart = (title, list) => list.length ? section(title, said(list)) : []
  return [
    `Today, ${new Date(now).toDateString()}`, '',
    ...section('Waiting on you', [...said(mine.filter(n => !n.isOffer && !n.isOld)), ...open.filter(pr => pr.turn === 'you').map(pr => `${named(pr)}: ${pr.next}`)], true),
    ...apart('Offers', mine.filter(n => n.isOffer && !n.isOld)),
    ...apart('Older', mine.filter(n => n.isOld)),
    ...apart('Ready to look at', ready.filter(r => !r.isOld)),
    ...section('Merged today', prs.filter(pr => pr.state === 'merged' && pr.endedAt >= midnight).map(named), true),
    ...section('Closed without merging today', prs.filter(pr => pr.state === 'closed' && pr.endedAt >= midnight).map(named), true),
    ...section('Open PRs', open.map(pr => `${named(pr)}${pr.next ? `: ${pr.next}` : ''}`), true),
    ...section('Still running', people.filter(p => p.status === 'working' || p.status === 'thinking').map(p => `${p.name}: ${p.task}`)),
  ].join('\n').trim()
}
