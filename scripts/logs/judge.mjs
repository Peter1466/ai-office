// What several tries at the task say together. A slow runner can miss once, so a part is broken only when two tries saw it.
const listBroken = ({ looks }) => [...new Set(Object.values(looks).flat().map(b => b.part))]
const isGood = (moments, one) => !one.error && moments.every(m => one.looks[m]) && !listBroken(one).length

// "none" is no result: a tool did not start, or the task was not played to its end
export function judge(moments, tries) {
  if (tries.some(one => isGood(moments, one))) return { state: 'good', broken: [] }
  const seen = tries.flatMap(listBroken), broken = [...new Set(seen.filter((part, i) => seen.indexOf(part) !== i))]
  return { state: broken.length ? 'bad' : 'none', broken }
}
