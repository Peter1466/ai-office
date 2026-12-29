// The pull requests on the office wall.
import { fit } from './screen.js'
import { office, byTurn, TURN, isDone } from './state.js'

const BOARD_FONT = '"Avenir Next",system-ui,sans-serif'
const ROWS = 5, PILL = { draft: ['Draft', '#7d8a8c'], open: ['Open', '#1f8a4f'], merged: ['Merged', '#7b55c7'] }
// Open and draft work first, then what was merged lately, in the rows that are left
function boardRows(prs) {
  const open = prs.filter(p => !isDone(p)).sort(byTurn).slice(0, ROWS)
  return [...open, ...prs.filter(p => p.state === 'merged').slice(0, Math.min(3, ROWS - open.length))]
}
function drawChecks(c, checks, x, y) {
  if (checks === 'none') return
  c.lineWidth = 14; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath()
  if (checks === 'pass') { c.strokeStyle = '#1f8a4f'; c.moveTo(x - 28, y); c.lineTo(x - 8, y + 22); c.lineTo(x + 30, y - 24) }
  else if (checks === 'fail') { c.strokeStyle = '#c8452e'; c.moveTo(x - 23, y - 23); c.lineTo(x + 23, y + 23); c.moveTo(x + 23, y - 23); c.lineTo(x - 23, y + 23) }
  else { c.strokeStyle = '#c8860f'; c.arc(x, y, 25, -1.2, 3.6) }
  c.stroke()
}
function drawPill(c, text, color, right, y) {
  c.font = `700 62px ${BOARD_FONT}`; const w = c.measureText(text).width + 48
  c.fillStyle = color; c.beginPath(); c.roundRect(right - w, y - 50, w, 100, 50); c.fill(); c.fillStyle = '#fff'; c.fillText(text, right - w + 24, y + 4)
  return right - w - 16
}
function drawPulls(c, rows, counts, w) {
  c.textBaseline = 'middle'; c.fillStyle = '#23423f'; c.fillRect(0, 0, w, 128)
  c.fillStyle = '#fff3d6'; c.font = `800 82px ${BOARD_FONT}`; c.fillText('Pull requests', 34, 68)
  c.textAlign = 'right'; c.font = `600 48px ${BOARD_FONT}`; c.fillText(counts, w - 34, 70, w - 660); c.textAlign = 'left'
  rows.forEach((p, i) => {
    const y = 200 + i * 137
    c.globalAlpha = p.state === 'merged' ? .62 : 1
    if (i) { c.fillStyle = '#e1e4df'; c.fillRect(30, y - 70, w - 60, 4) }
    c.fillStyle = '#16211f'; c.font = `800 92px ${BOARD_FONT}`; const number = '#' + p.number; c.fillText(number, 30, y + 2)
    const x = 30 + c.measureText(number).width + 28
    drawChecks(c, p.checks, w - 62, y)
    // The next step says more than the state, when it is known
    let right = w - 116
    if (p.next && !isDone(p)) { c.font = `700 62px ${BOARD_FONT}`; right = drawPill(c, fit(c, p.next, 720), TURN[p.turn]?.[1] || '#64716f', right, y) }
    else { right = drawPill(c, ...PILL[p.state] || PILL.merged, right, y); if (p.review === 'approved' && !isDone(p)) right = drawPill(c, 'Approved', '#2c5f9e', right, y) }
    c.fillStyle = '#2b3836'; c.font = `700 74px ${BOARD_FONT}`; c.fillText(fit(c, p.title.replace(/^\w+(\([^)]*\))?!?:\s*/, ''), right - x - 4), x, y + 4)
  })
  c.globalAlpha = 1
}
export function drawBoard(title, counts, prs) {
  const room = office.room, { ctx: c, t, w, h } = room.board, rows = boardRows(prs), key = title + counts + JSON.stringify(rows); if (room.boardKey === key) return
  room.boardKey = key; c.fillStyle = '#fdfdfb'; c.fillRect(0, 0, w, h); c.textAlign = 'left'; c.textBaseline = 'top'; t.needsUpdate = true
  if (rows.length) return drawPulls(c, rows, counts, w)
  c.fillStyle = '#22302f'; c.font = `700 134px ${BOARD_FONT}`
  let line = '', y = 78, n = 0
  for (const word of title.split(' ')) { if (c.measureText(line + word).width > w - 180 && line && n < 2) { c.fillText(line, 90, y); y += 156; line = ''; n++ } line += word + ' ' }
  c.fillText(line, 90, y, w - 180); c.fillStyle = '#c8452e'; c.font = `600 92px ${BOARD_FONT}`; c.fillText(counts, 90, h - 164, w - 180)
}
