// Puts the office together: takes each reading from the panel and moves everything on, frame by frame.
import { buildRoom } from './world.js'
import { showPlates } from './glass.js'
import { seatPeople } from './seats.mjs'
import { Cat } from './person.js'
import { $, set, office, workers, taken, isStill, watched, settle, ago, waited } from './state.js'
import { renderer, scene, camera, orbit, daylight, fitSun, fitDisplay, fitFog, frameAll, glide, keepInside, setLighter, focusOn, findFollowed } from './view.js'
import { player, youTag, keys, movePlayer, resetPlayer } from './player.js'
import { writeHeader, sharpenCard, tags, detail, postSign, drawAlerts, showWanted } from './hud.js'
import { offerUnreadDemo, showTab, drawPanel, takeReport, takeSetup, onDemo, resetPanel, drawUpdate, drawNotRead, startFolded } from './inbox.js'
import { showcase, office as makeReading } from './demo.mjs'
import { drawBoard } from './board.js'
import { Worker } from './worker.js'
import { startLoop } from './loop.js'
import { nabil } from './nabil.js'
import { drawList, onView, setList } from './list.js'
import { drawShows } from './shows.js'
import { takeTrees, takeCommand } from './worktrees.js'
import { takeDecision } from './decide.js'
import { takeTuning, takeTuned } from './tuning.js'
import { takeRead, drawReader, openAnswer, offerLast } from './reader.js'
import { drawRecap, takeRecap } from './recap.js'

const cat = new Cat(); scene.add(cat.g)

const shapeOf = plan => plan.map(r => r.isRoom ? 'R' : 'o').join('')
function setRoom(plan) {
  const shape = shapeOf(plan); if (shape === office.shape) return
  let room = office.room
  // A rebuilt room keeps the camera with whoever it follows; the first one is framed, then follows the open card
  const followed = workers.get(findFollowed()), isFirst = !room
  if (room) { scene.remove(room.g); room.g.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh || o.isBatchedMesh) o.dispose(); o.skeleton?.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.emissiveMap?.dispose(); o.material.dispose() } }) }
  office.shape = shape; room = office.room = buildRoom(plan); scene.add(room.g); taken.clear()
  fitSun(room.D)
  for (const w of workers.values()) w.sitNow()
  resetPlayer(); cat.path = []; cat.g.position.set(-2, 0, room.D - 1.6); daylight()
  if (isFirst || !followed || followed.isLeaving) frameAll(true)
  if (isFirst && office.openId) focusOn(office.openId)
}

const seen = new Map()
// Nabil comes to tell you about something that needs you, once for each
let known = null
function announce(d, isSwitch) {
  const ids = watched(d.needs).map(n => n.id), fresh = known && !isSwitch ? ids.filter(id => !known.has(id)) : []
  known = new Set(ids); if (fresh.length) nabil.tell(player.pos, fresh.length > 1 ? `${fresh.length} things need you` : 'Someone needs you')
}

// The text around the view: header, panel and card; returns what the wall board shows
function renderPage(d) {
  office.data = d
  const head = writeHeader(d)
  drawUpdate(d.update); drawNotRead(d); drawShows(); drawPanel(); drawList()
  if (office.openId) detail()
  drawReader(); offerLast(); drawRecap()
  return head
}

// Everything drawn in three dimensions
function renderScene(d, { title, counts }) {
  const isSwitch = d.selected !== office.selected
  if (isSwitch) { for (const w of [...workers.values()]) w.remove(); office.selected = d.selected }
  const here = new Set(d.people.map(p => p.id))
  for (const w of workers.values()) if (!here.has(w.id)) w.isLeaving = true
  // Somebody who went home keeps the desk, and walks back to it
  if (isSwitch) seen.clear()
  for (const [id, w] of workers) seen.set(id, w.chair)
  const { plan, chairs } = seatPeople(isSwitch ? [] : office.plan, new Map([...workers].map(([id, w]) => [id, w.chair])), d.people, d.sessions.map(s => s.id), seen, (d.home || []).map(h => h.id))
  office.plan = plan
  // A new shape seats everyone at once; otherwise whoever got another chair walks to it
  const moved = [...workers.values()].filter(w => { const c = chairs.get(w.id); return c.row !== w.chair.row || c.col !== w.chair.col })
  const isRebuilt = shapeOf(plan) !== office.shape
  for (const w of moved) if (isRebuilt) w.chair = chairs.get(w.id); else w.move(chairs.get(w.id))
  setRoom(plan); if (moved.length) nabil.draw()
  plan.forEach((r, i) => { if (r.isRoom) office.room.dress(i, r.name, !here.has(r.lead)) })
  for (const p of d.people) { const w = workers.get(p.id); if (w) { w.isLeaving = false; w.take(p) } else workers.set(p.id, new Worker(p, chairs.get(p.id), !isSwitch)) }
  for (const p of d.people) postSign(workers.get(p.id), p, d)
  announce(d, isSwitch)
  drawBoard(title, counts, d.prs || [])
  $('#tags').hidden = false
  office.room.outside.park(d.people.length)
}

// The list view draws nothing and builds nothing in three dimensions
function render(d) { const head = renderPage(d); if (!office.isList) renderScene(d, head); showWanted() }

// Who has arrived at the places that react to them
function arrivals() {
  const at = { pong: [], foosball: [], arcade: [], prod: [], staging: [] }
  for (const w of workers.values()) { w.isPlaying = false; if (!w.body.isWalking) at[w.place]?.push(w) }
  at.pong.sort((a, b) => a.spot.at.x - b.spot.at.x); at.foosball.sort((a, b) => b.spot.at.z - a.spot.at.z)
  for (const two of [at.pong, at.foosball]) if (two.length === 2) for (const w of two) w.isPlaying = true
  return at
}
const playerOf = w => ({ id: w.id, name: w.p.name, body: w.body })

let last = 0, isCameraMoving = false, inputAt = -Infinity
function frame(ms) {
  const t = ms / 1000, dt = Math.min(.1, t - last), room = office.room; last = office.now = t; fitDisplay(); if (!room) return
  if (office.openId) sharpenCard()
  for (const w of workers.values()) { w.frame(t, dt); if (w.isGone) w.remove() }
  movePlayer(t, dt)
  nabil.frame(t, dt)
  const at = arrivals()
  if (!isStill) {
    room.globes.forEach((g, i) => { g.rotation.y = t * (.5 + i * .1) })
    for (const k in room.racks) room.racks[k].blink(t, at[k].length > 0)
    cat.frame(t, dt, room); room.outside.frame(t, dt); room.runProps(t)
    room.lounge.frame(t, dt, { pong: at.pong.map(playerOf), foosball: at.foosball.map(playerOf), arcade: at.arcade.map(w => w.spot) })
  }
  // The dots beat with the frames: an endless CSS animation keeps the whole screen being drawn
  if (!isStill) document.body.classList.toggle('beat', t % 2 < 1)
  fitFog(); glide(dt); isCameraMoving = orbit.update(); keepInside(); showPlates(room.rooms, camera.position); renderer.render(scene, camera); tags(youTag, player.pos, nabil)
}

const isAnyoneMoving = () => nabil.body.isWalking || [...workers.values()].some(w => w.body.isWalking || w.isPlaying)
// Once a second while another app is in front: enough for a second screen, close to nothing for the battery
const BEHIND = 1
let isBehind = false, wake = () => {}, setPaused = () => {}
function setBehind(isOn) { isBehind = isOn; if (!isOn) wake() }
// Frames a second: full while you or the camera move, half while somebody walks or plays, a quarter while
// everyone sits (the slow cat does not count), low when nobody works there, and barely any when motion is turned off
function rate(ms) {
  if (isBehind && ms - inputAt >= 1000) return BEHIND
  if (keys.size || player.isWalking || isCameraMoving || ms - inputAt < 1000) return 60
  return isStill ? 4 : !workers.size ? 12 : isAnyoneMoving() ? 30 : 15
}
const touch = () => { inputAt = performance.now(); wake() }
for (const type of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'resize']) addEventListener(type, touch, { capture: true, passive: true })
addEventListener('pointermove', e => { if (e.buttons) touch() }, { capture: true, passive: true })

// Coming back from the list seats everyone at once, and nobody announces what you have already read there
onView(isList => {
  keys.clear(); setPaused(isList); office.selected = null; $('#tags').hidden = true
  if (office.data) render(office.data)
})
// Without 3D the list stands in, with a line that says why; what you chose is not touched
const BLIND = { none: "3D can't start here, so this is the list.", lost: '3D stopped working, so this is the list.' }
function setBlind(why) {
  office.blind = why; $('#blind').hidden = !why; $('#switch').hidden = !!why; set($('#blind'), BLIND[why] || '')
  if (why) setList(true)
}
// A lost context usually comes back at once, so it gets a moment
const LOST = 3000
let lost = 0
renderer.domElement.addEventListener('webglcontextlost', () => { lost = setTimeout(setBlind, LOST, 'lost') })
renderer.domElement.addEventListener('webglcontextrestored', () => { clearTimeout(lost); if (office.blind) setBlind('') })
if (office.blind) setBlind(office.blind)

// Old news looks old: after a failed reading, or when none has come for a while to a page in sight
const STALE = 15000, GRACE = 2000
let readAt = 0, shownAt = 0, isShown = true, isFailed = false
function checkStale() {
  const quiet = Date.now() - readAt, isStale = !office.isDemo && !!reading && (isFailed || isShown && quiet > STALE && Date.now() - shownAt > GRACE)
  // A hidden page keeps what it said, as nothing is read for it
  if (!isShown) return
  $('#stale').hidden = !isStale; if (isStale) set($('#stale span'), `Last read ${quiet < 60000 ? ago(quiet) : waited(quiet)} ago.`)
  if (isStale === office.isStale) return
  office.isStale = isStale; document.body.classList.toggle('stale', isStale)
  if (!office.data) return
  drawRecap()
  drawShows(); drawPanel(); drawAlerts(); drawList(); if (office.openId) detail()
}
setInterval(checkStale, 1000)

// The demo lives in this page only, and gives way as soon as a real session appears
let reading = null
function setDemo(isOn) {
  office.isDemo = isOn; resetPanel(); $('#demo').hidden = !isOn; set($('#demo span'), 'made-up data')
  // Nobody walks from the demo into the real office, or the other way
  office.selected = null
  checkStale()
  if (isOn || reading) render(isOn ? { ...showcase(Date.now() - 14 * 60000), selected: 'all' } : reading); else clearDemo()
}
// Before the first reading there is nothing to keep, so the page says it has none
let unread = ''
function drawUnread() {
  set($('#title'), 'AI Office'); set($('#pick option'), "Can't read your chats"); set($('#counts'), `Can't read your chats: ${unread.replace(/\.$/, '')}. Trying again…`); offerUnreadDemo()
}
// No reload: the panel's frame blocks navigation, so an empty reading clears the demo out
function clearDemo() {
  render({ ...makeReading(0, true), choices: undefined }); showTab('needs'); office.data = office.selected = known = null
  delete $('#pick').dataset.key; if (!office.isList) drawBoard('AI Office', '', []); drawUnread()
}
onDemo(() => setDemo(true)); $('#demo button').onclick = () => setDemo(false)

;({ wake, setPaused } = startLoop(renderer, renderer.domElement, frame, rate, setLighter, isSeen => {
  if (isSeen) shownAt = Date.now()
  isShown = office.isSeen = isSeen; parent.postMessage({ isSeen }, '*')
}))
addEventListener('focus', () => { setBehind(false); parent.postMessage({ isFocused: true }, '*') }); addEventListener('blur', () => parent.postMessage({ isFocused: false }, '*'))
addEventListener('message', e => {
  if (e.source !== parent) return
  if (typeof e.data?.isBehind === 'boolean') return setBehind(e.data.isBehind)
  if (e.data?.people) {
    reading = e.data; readAt = Date.now(); isFailed = false; checkStale()
    // The remembered view is taken once, so no reading ever undoes your choice
    if (!office.isViewKnown) { office.isViewKnown = true; if (e.data.isFolded) startFolded(); setList(!!e.data.isList) }
    else if (office.blind) setList(true)
    if (!office.isDemo) render(e.data); else if (e.data.sessions.length) setDemo(false)
  } else if (e.data?.report) { if (!office.isDemo) takeReport(e.data.report) }
  else if (typeof e.data?.setup === 'object') { if (!office.isDemo) takeSetup(e.data.setup) }
  else if (typeof e.data?.recap === 'object') { if (!office.isDemo) takeRecap(e.data.recap) }
  else if (typeof e.data?.worktrees === 'object') { if (!office.isDemo) { takeTrees(e.data.worktrees); drawPanel() } }
  else if (e.data?.openAnswer) { if (!office.isDemo && office.data) openAnswer(e.data.openAnswer) }
  else if (e.data?.read) { if (!office.isDemo) takeRead(e.data.read) }
  else if (typeof e.data?.command === 'object') { if (!office.isDemo) takeCommand(e.data.command) }
  else if (e.data?.tuning) { takeTuning(e.data.tuning); if (office.openId) detail() }
  else if (e.data?.tuned) { takeTuned(e.data.tuned); if (office.openId) detail() }
  else if (e.data?.answered) { const { key, status } = e.data.answered; (key.startsWith('decide:') ? takeDecision : settle)(key, status); if (office.data) { drawShows(); drawList() } drawPanel(); if (office.data) drawAlerts(); if (office.openId) detail() } else if (e.data?.error) { if (reading) set($('#counts'), 'Lost touch with the office: ' + e.data.error); else { unread = e.data.error; if (!office.isDemo) drawUnread() } isFailed = true; office.wanted = null; checkStale() }
})
parent.postMessage({ ready: true }, '*')
