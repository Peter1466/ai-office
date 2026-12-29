// Who sits where. A row of the office is four desks; in a lead's row the first one is inside a glass room.
export const COLS = 4

const open = () => ({ lead: '', isRoom: false, name: '' })

// plan: the rows so far; chairs: id -> {row, col} of everyone in sight, leavers included; live: ids of the sessions still running.
// before: the last chair of everyone seen; gone: ids of those who went home. A person who went home gets the same desk back.
export function seatPeople(plan, chairs, people, live = [], before = new Map(), gone = []) {
  const team = new Map(), leads = new Map(), present = new Set(), running = new Set(live)
  let current = ''
  for (const p of people) {
    if (p.lead) { current = p.id; leads.set(p.id, p) }
    const lead = p.lead ? p.id : p.session || current
    team.set(p.id, lead); if (lead) present.add(lead)
  }
  const sizes = new Set([...team].filter(([id, lead]) => id !== lead).map(([, lead]) => lead))
  const isAlone = live.length <= 1 && leads.size === 1
  // A room is for a lead who has a team, or who has the office to themselves
  const roomed = new Set([...present].filter(id => plan.some(r => r.isRoom && r.lead === id) || leads.has(id) && (sizes.has(id) || isAlone)))
  const home = id => roomed.has(team.get(id)) ? team.get(id) : ''
  const next = new Map(), taken = new Map()
  const take = (id, row, col) => { if (!taken.has(row)) taken.set(row, []); taken.get(row)[col] = true; next.set(id, { row, col }) }

  const isRight = (id, c) => {
    const lead = home(id)
    return c.row.lead === lead && (lead && team.get(id) === id ? c.row.isRoom && c.col === 0 : !c.row.isRoom || c.col > 0)
  }
  const isFree = c => !taken.get(c.row)?.[c.col]
  // Whoever is leaving keeps their chair, and so does everyone whose chair is still right for them
  for (const [id, c] of chairs) if (!team.has(id) || isRight(id, c)) take(id, c.row, c.col)
  // The desk of somebody who went home is held, so nobody else is given it and their room stands
  for (const id of gone) {
    const c = before.get(id); if (!c || team.has(id) || chairs.has(id) || !plan.includes(c.row) || !isFree(c)) continue
    if (!taken.has(c.row)) taken.set(c.row, []); taken.get(c.row)[c.col] = true
  }
  // Coming back: the same desk, before anybody new is seated
  for (const p of people) {
    const c = before.get(p.id); if (!next.has(p.id) && c && plan.includes(c.row) && isRight(p.id, c) && isFree(c)) take(p.id, c.row, c.col)
  }
  const isUnused = r => !taken.get(r)?.some(Boolean) && !present.has(r.lead)
  const freeCol = r => { for (let k = r.isRoom ? 1 : 0; k < COLS; k++) if (!taken.get(r)?.[k]) return k; return -1 }
  // Before the office grows: a finished session's room, then one whose whole team is away, then an empty row
  function claim(lead, isRoom, after) {
    let row = isRoom && (plan.find(r => r.isRoom && isUnused(r) && !running.has(r.lead)) || plan.find(r => r.isRoom && isUnused(r)))
    row ||= plan.find(r => !r.isRoom && isUnused(r))
    if (!row) { row = open(); plan.splice(after ? plan.indexOf(after) + 1 : plan.length, 0, row) }
    Object.assign(row, { lead, isRoom, name: '' }); taken.set(row, [])
    return row
  }
  for (const id of roomed) {
    let room = plan.find(r => r.isRoom && r.lead === id)
    if (!room) room = claim(id, true)
    const lead = leads.get(id); if (!lead) continue
    room.name = lead.task
    if (!next.has(id)) take(id, room, 0)
  }
  // Teams first, so their rows sit with their rooms; then everyone in the open
  const waiting = people.filter(p => !next.has(p.id)).sort((a, b) => !home(a.id) - !home(b.id))
  for (const p of waiting) {
    const lead = home(p.id), rows = plan.filter(r => r.lead === lead)
    const row = rows.find(r => freeCol(r) >= 0) || claim(lead, false, lead ? rows.at(-1) : null)
    take(p.id, row, freeCol(row))
  }
  if (!plan.length) plan.push(open())
  return { plan, chairs: next }
}
