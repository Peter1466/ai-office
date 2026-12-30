// What is on a worker's screens, drawn from the real command, edit, file or search.
import { doubtLine, toolName, sayStopped, isHalted } from './state.js'
const MONO = '"SF Mono",Menlo,Consolas,monospace', SANS = '"Avenir Next",system-ui,sans-serif'
const KEYWORD = /\b(func|return|if|else|for|range|const|let|var|type|struct|import|from|export|function|class|new|def|select|where|and|or|nil|null|true|false|err|error|package|async|await|case|switch|SELECT|FROM|WHERE|ORDER BY|LIMIT|UPDATE|INSERT|SET)\b/
const TOKENS = /(\/\/.*|"[^"]*"?|'[^']*'?|`[^`]*`?|\b\d+\b|\b[A-Za-z_]\w*\b(?=\()|\b[A-Za-z_]+\b|\s+|.)/g
const COLOR = { working: '#2fae66', thinking: '#d99a2b' }
// The same as --s of a stopped person in office.html
const RUST = '#8a3b12'
// Characters typed a second
const EDIT_SPEED = 90, COMMAND_SPEED = 70

export const fit = (c, text, w) => { if (c.measureText(text).width <= w) return text; let n = text.length; while (n > 1 && c.measureText(text.slice(0, n) + '…').width > w) n = Math.min(n - 1, Math.ceil(n * .92)); return text.slice(0, n) + '…' }
function wrap(c, text, w, max) {
  const out = []; let line = ''
  for (const word of text.split(' ')) { if (line && c.measureText(line + word).width > w) { out.push(line.trimEnd()); line = '' } line += word + ' ' }
  out.push(line.trimEnd()); if (out.length > max) { out.length = max; out[max - 1] += '…' }
  return out.map(l => fit(c, l, w))
}
function code(c, text, x, y, w) {
  const end = x + w
  for (const [tok] of text.matchAll(TOKENS)) {
    c.fillStyle = /^\/\//.test(tok) ? '#7f93a0' : /^["'`]/.test(tok) ? '#b9e08c' : /^\d/.test(tok) ? '#f7a878' : KEYWORD.test(tok) ? '#d3a6ff' : /^[A-Za-z_]/.test(tok) ? '#dcebf5' : '#8fd0ff'
    const n = c.measureText(tok).width; if (x + n > end) return
    c.fillText(tok, x, y); x += n
  }
}

// How tall the card's copy needs to be for what is on it
export function screenHeight(p) {
  if (isHalted(p) || p.status === 'idle' || p.status === 'done' || p.isUnreadable) return 230
  const act = p.now || p.lastAction, lines = act?.peek?.lines?.length || 0, out = act?.peek?.out?.length || 0
  const rows = p.status === 'waiting' ? 0 : act?.kind === 'code' ? Math.min(lines, 9) : act?.kind === 'terminal' || act?.peek?.isShell ? Math.min(9, Math.min(lines, out ? 3 : 6) + out) : 0
  return rows ? Math.max(210, Math.min(384, 110 + rows * 29)) : 384
}

// Everything a busy screen shows at this moment that can change: its words, how far they are typed, and what blinks or moves
function readMoment(p, act, kind, lines, out, t, age, isStill) {
  const typed = (speed, all) => Math.min(all.join('').length, Math.floor(age * speed))
  const isShell = kind === 'terminal' || act?.peek?.isShell, isReading = kind !== 'code' && !isShell && kind !== 'web' && kind !== 'team'
  const moves = isStill ? '' : [Math.floor(t * 2) % 6, kind === 'code' ? typed(EDIT_SPEED, lines) : isShell && p.now ? typed(COMMAND_SPEED, lines.slice(0, out.length ? 3 : 6)) : '', p.now && !out.length && (isReading || kind === 'web') ? Math.floor(t * 5) % 42 : '', isReading && out.length ? Math.floor(t * 1.5) % Math.min(out.length, lines[0] ? 8 : 9) : '']
  return JSON.stringify([p.status, p.name, kind, act?.text, act?.peek?.title, act?.peek?.isShell, lines, out, p.now ? Math.floor(age) : '', moves])
}

export function paintScreen(scr, p, t, isStill) {
  const { ctx: c, w, h } = scr, s = p.status, act = p.now || p.lastAction, kind = act?.kind || 'read', peek = act?.peek, lines = peek?.lines || [], out = peek?.out || []
  const fill = (col, x, y, a, b, r = 0) => { c.fillStyle = col; if (r) { c.beginPath(); c.roundRect(x, y, a, b, r); c.fill() } else c.fillRect(x, y, a, b) }
  const text = (str, x, y, col, font, max = w - x - 16) => { c.font = font; c.fillStyle = col; c.fillText(fit(c, str, max), x, y) }
  // Drawn and sent to the graphics card again only when it would look different; the still screens change once a minute at most
  const isAway = s === 'idle' || s === 'done' || !!p.isUnreadable, isStopped = isHalted(p) && !p.isUnreadable
  const still = isStopped ? 'stopped' + p.stopped : p.isUnreadable ? 'unread' + s + p.doubt : s === 'waiting' ? s + (act?.text || '') : s === 'idle' || s === 'done' ? s + !!p.isShellRunning + Math.floor(Date.now() / 60000) : null
  const age = Math.max(0, (Date.now() - (act?.at || 0)) / 1000), key = still || readMoment(p, act, kind, lines, out, t, age, isStill)
  if (scr.key === key) return
  scr.key = key
  c.textAlign = 'left'; c.textBaseline = 'middle'
  // A turn that did not finish is never drawn as finished or as ready
  if (isStopped) {
    fill(RUST, 0, 0, w, h); fill('#fff', w / 2 - 34, h / 2 - 90, 68, 68, 8); c.textAlign = 'center'; c.font = `700 40px ${SANS}`
    wrap(c, sayStopped(p), w - 80, 2).forEach((l, i) => text(l, w / 2, h / 2 + 36 + i * 52, '#fff', `700 40px ${SANS}`, w - 40)); scr.t.needsUpdate = true; return
  }
  if (isAway) {
    const f = c.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#16323b'); f.addColorStop(1, '#274f57'); c.fillStyle = f; c.fillRect(0, 0, w, h); c.textAlign = 'center'
    if (p.isUnreadable) {
      c.font = `600 34px ${SANS}`; wrap(c, doubtLine(p), w - 80, 4).forEach((l, i, all) => text(l, w / 2, h / 2 + (i - (all.length - 1) / 2) * 46, '#f2f7f5', `600 34px ${SANS}`, w - 40)); scr.t.needsUpdate = true; return
    }
    text(s === 'done' ? '✓' : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), w / 2, h / 2 - 22, s === 'done' ? '#7be39b' : '#f2f7f5', `700 96px ${SANS}`, w)
    text(p.isShellRunning ? 'Background command still running' : s === 'done' ? 'Report handed in' : act?.kind === 'error' ? act.text : 'Ready for the next task', w / 2, h / 2 + 64, '#b9d2d2', `500 28px ${SANS}`, w - 40); scr.t.needsUpdate = true; return
  }
  if (s === 'waiting') {
    fill('#a83826', 0, 0, w, h); text('Needs your answer', 32, 56, '#ffe3d6', `700 30px ${SANS}`)
    c.font = `600 34px ${SANS}`; wrap(c, act?.text || 'Waiting for you', w - 64, 5).forEach((l, i) => text(l, 32, 122 + i * 46, '#fff', `600 34px ${SANS}`)); scr.t.needsUpdate = true; return
  }
  const isRunning = !!p.now, isOn = isStill || Math.floor(t * 2) % 2 === 0, isLight = kind === 'web' || kind === 'team'
  fill(isLight ? '#f7f4ec' : '#0f1a21', 0, 0, w, h); fill(isLight ? '#e4ddcd' : '#1d2b34', 0, 0, w, 40)
  ;['#e8604c', '#e9b13c', '#53b867'].forEach((col, i) => fill(col, 14 + i * 20, 14, 12, 12, 6))
  const title = peek?.title || act?.text || 'Getting ready'
  text(title, 84, 21, isLight ? '#3c4947' : '#c4d3da', `600 19px ${SANS}`, w - 100)
  const LH = 29, y0 = 62, room = 9, font = `500 20px ${MONO}`; c.font = font
  if (kind === 'code') {
    // The edit types itself in, then stays with its diff colours
    let left = isStill ? Infinity : age * EDIT_SPEED, y = y0
    for (const [i, raw] of lines.slice(0, room).entries()) {
      if (left <= 0) break
      const sign = raw[0], body = raw.slice(1).slice(0, left); left -= raw.length
      if (sign === '+') fill('#17402c', 0, y - LH / 2, w, LH); if (sign === '-') fill('#4a2226', 0, y - LH / 2, w, LH)
      text(String(i + 1), 12, y, '#54707f', font, 30); text(sign === ' ' ? '' : sign, 42, y, sign === '+' ? '#6fe08f' : '#ff8f80', font); c.font = font; code(c, body, 62, y, w - 74)
      if (left <= 0 && isOn) fill('#fff', 62 + Math.min(w - 90, c.measureText(body).width), y - 11, 11, 22)
      y += LH
    }
  } else if (kind === 'terminal' || peek?.isShell) {
    const cmd = lines.slice(0, out.length ? 3 : 6), shown = out.slice(-(room - cmd.length)); let y = y0
    let left = isStill || !isRunning ? Infinity : age * COMMAND_SPEED
    cmd.forEach((l, i) => { if (left > 0) text((i ? '  ' : '$ ') + l.slice(0, left), 14, y, '#eaf4f7', font); left -= l.length; y += LH })
    if (left > 0) for (const l of shown) { text(l, 14, y, /\b(FAIL|failed|error|panic)\b/i.test(l) ? '#ff8f80' : /\b(ok|PASS|passed|success|done)\b/i.test(l) ? '#6fe08f' : '#9fb6c1', font); y += LH }
    if (isRunning && isOn) fill('#6fe08f', 14, Math.min(y, h - 60) - 11, 12, 22)
  } else if (kind === 'web') {
    fill('#fff', 14, 50, w - 28, 36, 18); text(peek?.lines?.[0] || title, 34, 69, '#34504f', `500 19px ${SANS}`, w - 80)
    if (out.length) out.slice(0, 8).forEach((l, i) => text(l, 24, 112 + i * LH, '#2a3a38', `500 19px ${SANS}`))
    else for (let i = 0; i < 6; i++) fill(isRunning && !isStill && Math.floor(t * 5) % 6 === i ? '#9ccbe0' : '#dfe5e2', 24, 108 + i * 34, [420, 560, 510, 590, 380, 540][i], 16, 8)
  } else if (kind === 'team') {
    c.font = `500 21px ${SANS}`; const said = wrap(c, lines.join(' ') || act?.text || '', w - 150, 8)
    fill('#cfe6dc', 90, 58, w - 108, said.length * 29 + 26, 16); said.forEach((l, i) => text(l, 110, 86 + i * 29, '#1f3b33', `500 21px ${SANS}`, w - 140)); fill('#2f7f63', 28, 60, 44, 44, 22); text((p.name || '?')[0].toUpperCase(), 42, 83, '#fff', `700 24px ${SANS}`)
  } else {
    // Reading: the search box when there is one, then the text itself with a moving reading line
    let y = y0; const asked = lines[0]
    if (asked) { fill('#24353f', 12, y - 17, w - 24, 34, 8); text('⌕  ' + asked, 24, y, '#ffd98a', font, w - 48); y += 40 }
    const shown = out.slice(0, asked ? 8 : room), at = isStill || !shown.length ? -1 : Math.floor(t * 1.5) % shown.length
    shown.forEach((l, i) => { if (i === at) fill('#22404c', 0, y - LH / 2, w, LH); c.font = font; code(c, l, 16, y, w - 30); y += LH })
    if (!shown.length) for (let i = 0; i < 7; i++) fill(isRunning && !isStill && Math.floor(t * 5) % 7 === i ? '#3f6574' : '#1f313b', 16, y - 6 + i * 32, [380, 520, 450, 560, 300, 490, 410][i], 13, 6)
  }
  // Status strip
  fill(isLight ? '#e4ddcd' : '#1d2b34', 0, h - 36, w, 36); fill(COLOR[s], 14, h - 24, 12, 12, 6)
  const wait = isStill ? '' : '.'.repeat(1 + Math.floor(t * 2) % 3)
  text(s === 'thinking' ? 'Thinking' + wait : act?.text || 'Working', 36, h - 17, isLight ? '#3c4947' : '#dbe7ec', `600 19px ${SANS}`, w - 130)
  if (isRunning) { c.textAlign = 'right'; text(age < 60 ? Math.floor(age) + 's' : Math.floor(age / 60) + 'm ' + Math.floor(age % 60) + 's', w - 14, h - 17, isLight ? '#5a6967' : '#93aab5', `600 19px ${SANS}`, 90) }
  scr.t.needsUpdate = true
}

const KIND = { read: '#e0a526', code: '#8f6fd6', terminal: '#2fae66', web: '#3d93c9', prod: '#c23a2b', staging: '#2b8f5e', team: '#e0705a', ask: '#e8604c', say: '#8fa5ad' }
export function paintSteps(scr, p) {
  const { ctx: c, w, h } = scr, log = p.log.filter(e => e.id).slice(-7), key = p.name + p.tools + log.map(e => e.id + e.state).join()
  if (scr.key === key) return
  scr.key = key; c.fillStyle = '#14232b'; c.fillRect(0, 0, w, h); c.textAlign = 'left'; c.textBaseline = 'middle'
  c.fillStyle = '#f2f7f5'; c.font = `700 24px ${SANS}`; c.fillText(fit(c, p.name, w - 28), 14, 28); c.fillStyle = '#93aab5'; c.font = `500 18px ${SANS}`; c.fillText(p.tool === 'other' ? toolName(p) : `${p.tools} actions`, 14, 54)
  log.reverse().forEach((e, i) => {
    const y = 84 + i * 42; c.fillStyle = e.state === 'running' ? '#23404c' : '#1b2e38'; c.beginPath(); c.roundRect(8, y - 16, w - 16, 36, 6); c.fill()
    c.fillStyle = e.state === 'failed' ? '#ff5f4a' : KIND[e.kind] || '#8fa5ad'; c.fillRect(8, y - 16, 6, 36); c.fillStyle = '#d5e2e8'; c.font = `500 17px ${SANS}`; c.fillText(fit(c, e.text, w - 40), 22, y + 2)
  })
  scr.t.needsUpdate = true
}
