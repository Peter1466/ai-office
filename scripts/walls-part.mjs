// Apart from walls.mjs, so a test can import it without running the whole check
export function pickPart(plans, value = '1/1') {
  const [, part, parts] = value.match(/^([1-9]\d*)\/([1-9]\d*)$/)?.map(Number) ?? []
  if (!(part <= parts)) throw new Error(`WALLS_PART must look like 1/2, not "${value}"`)
  // Every Nth plan, so each part gets big and small ones
  const picked = plans.filter((_, i) => i % parts === part - 1)
  if (!picked.length) throw new Error(`WALLS_PART=${value} holds none of the ${plans.length} plans`)
  return picked
}
