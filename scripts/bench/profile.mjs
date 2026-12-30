import path from 'node:path'

// A CPU profile as two lists: what each function took by itself, and with all it called
export function printProfile({ nodes, samples, timeDeltas }, seconds) {
  const byId = new Map(nodes.map(n => [n.id, n])), parents = new Map(nodes.flatMap(n => (n.children || []).map(c => [c, n.id]))), own = {}, whole = {}
  const nameOf = id => { const { functionName, url, lineNumber } = byId.get(id).callFrame; return `${functionName || '(unnamed)'} ${path.basename(url)}:${lineNumber + 1}` }
  samples.forEach((sample, i) => {
    const names = new Set(), top = nameOf(sample); own[top] = (own[top] || 0) + timeDeltas[i]
    for (let at = sample; at; at = parents.get(at)) names.add(nameOf(at))
    for (const name of names) whole[name] = (whole[name] || 0) + timeDeltas[i]
  })
  for (const [title, table] of Object.entries({ own, whole })) console.log(`${title} ms a second:` + Object.entries(table).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([name, us]) => `\n  ${(us / 1000 / seconds).toFixed(2)} ${name}`).join(''))
}
