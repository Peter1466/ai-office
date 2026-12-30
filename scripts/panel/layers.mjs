import { run, size, open, feed } from '../bench/browser.mjs'

// Name tags move as people walk: each is painted by itself and stays on whole pixels
export default async function checkLayers(check) {
  for (const scale of [1, 2]) {
    await size(1400, 900, scale); await open('#virtual'); await run('__step(2)'); await feed(12)
    const seen = await run(`(() => {
      const all = () => [...document.querySelectorAll('.tag')].filter(t => t.style.visibility !== 'hidden'), at = t => t.getBoundingClientRect(), first = new Map(all().map(t => [t, at(t).left])), seen = { tags: all().length, shared: all().filter(t => getComputedStyle(t).willChange !== 'transform').length, between: 0, moved: 0 }
      for (let i = 0; i < 60; i++) { __step(5); for (const t of all()) { const r = at(t); if ([r.left, r.top].some(n => Math.abs(n * ${scale} - Math.round(n * ${scale})) > .01)) seen.between++; if (first.get(t) !== r.left) seen.moved++ } }
      return seen
    })()`)
    check(`every name tag is a layer of its own at ${scale}x (${seen.tags} tags, ${seen.shared} shared)`, seen.tags > 3 && !seen.shared)
    check(`a name tag that moves is never between two pixels at ${scale}x (${seen.moved} moves, ${seen.between} between)`, seen.moved > 20 && !seen.between)
  }
  await size(1400, 900)
}
