// One agent: where it goes, what it does there and what its screens show.
import { Person } from './person.js'
import { dropBaked } from './bake.js'
import { paintScreen, paintSteps } from './screen.js'
import { scene } from './view.js'
import { $, office, workers, taken, isStill } from './state.js'
import { meet } from './player.js'
import { cardScreen } from './hud.js'
import { COLS } from './seats.mjs'

const PLAY = 75, BREAK = 25 // seconds of games, then a sit-down
// Whoever has a command running, can't be read or stopped early neither plays nor goes for coffee
const isKeptAtDesk = p => !!(p.isShellRunning || p.isUnreadable || p.stopped)
const TRIP = { read: 'shelf', web: 'web', team: 'team', prod: 'prod', staging: 'staging' }

export class Worker {
  constructor(p, chair, isNew) {
    this.id = p.id; this.chair = chair; this.p = p; this.body = new Person(p.id, { isShortHair: p.lead, agent: p.tool || 'claude' }); scene.add(this.body.g)
    this.place = 'desk'; this.trips = []; this.until = 0; this.seen = new Set(p.log.map(e => e.id)); this.drawn = 0
    this.tag = document.createElement('button'); this.tag.className = 'tag'; this.tag.innerHTML = '<b></b><small hidden></small><i class="steps" hidden></i>'; this.tag.onclick = () => meet(this); $('#tags').append(this.tag)
    if (isNew) { this.body.pos.copy(office.room.door); this.go('desk') } else this.sitNow()
  }
  get slot() { return office.plan.indexOf(this.chair.row) * COLS + this.chair.col }
  get desk() { return office.room.desks[this.slot] }
  clearDesk() { this.desk.shine(0, 'off'); for (const s of [this.desk.scr, this.desk.steps]) { s.key = null; s.ctx.fillStyle = '#0b1114'; s.ctx.fillRect(0, 0, s.w, s.h); s.t.needsUpdate = true } }
  // Given another chair in the same room: walk over to it
  move(chair) {
    const old = this.desk, isSeated = this.place === 'desk' && this.body.pos.distanceTo(old.seat) < .1
    this.clearDesk(); this.chair = chair; if (this.place !== 'desk') return
    if (isSeated) this.body.pos.copy(old.side)
    this.go('desk')
  }
  sitNow() { this.release(); this.place = 'desk'; this.target = null; this.body.path = []; this.body.pos.copy(this.desk.seat); this.body.face = this.body.g.rotation.y = this.desk.face; this.body.carry(null) }
  release() { if (this.spot) { taken.delete(this.spot); this.spot = null } }
  go(place) {
    const room = office.room
    let spot = null
    if (place !== 'desk' && place !== 'door') { spot = room.spots[place].find(s => !taken.has(s)); if (!spot) return false }
    const old = this.spot; this.release(); if (spot) { taken.set(spot, this); this.spot = spot }
    const from = this.body.pos.clone(), path = []
    if (this.place === 'desk' && from.distanceTo(this.desk.seat) < .1) { path.push(this.desk.side.clone()); from.copy(this.desk.side) }
    if (old?.seat && from.distanceTo(old.seat) < .1) { path.push(old.at.clone()); from.copy(old.at) }
    path.push(...room.path(from, place === 'desk' ? this.desk.side : place === 'door' ? room.door : spot.at)); if (place === 'desk') path.push(this.desk.seat.clone()); else if (spot?.seat) path.push(spot.seat.clone())
    this.place = place
    if (isStill) { this.body.pos.copy(path.at(-1)); this.arrive() } else this.body.walk(path)
    return true
  }
  arrive() {
    this.body.path = []; this.body.face = this.place === 'desk' ? this.desk.face : this.spot?.face ?? this.body.face
    if (this.place === 'desk') this.body.carry(null)
    if (this.place === 'coffee') this.body.carry('cup')
    if (this.place === 'pong') this.body.carry('paddle')
    this.until = office.now + (this.place === 'desk' ? 1.2 : 1.8)
  }
  take(p) {
    this.p = p
    for (const e of p.log) if (e.id && !this.seen.has(e.id)) {
      this.seen.add(e.id); const to = TRIP[e.kind]
      if (to && this.trips.at(-1) !== to && this.trips.length < 2) this.trips.push(to)
    }
  }
  // Pairs play ping-pong or foosball, swapping the first pick each round; someone alone plays the arcade
  restPlace() {
    const now = office.now
    if (now % (PLAY + BREAK) > PLAY) return 'coffee'
    const free = [...workers.values()].filter(w => !w.isLeaving && (w.p.status === 'idle' || w.p.status === 'done') && !isKeptAtDesk(w.p)).sort((a, b) => a.slot - b.slot), i = free.indexOf(this)
    const games = Math.floor(now / (PLAY + BREAK)) % 2 ? ['foosball', 'pong'] : ['pong', 'foosball'], paired = Math.min(4, free.length - free.length % 2)
    return i < paired ? games[i >> 1] : i < paired + 2 ? 'arcade' : 'coffee'
  }
  decide() {
    const s = this.p.status, isBusy = s === 'working' || s === 'thinking'
    if (this.isLeaving) { if (this.place !== 'door') { this.body.carry(null); this.go('door') } else this.isGone = true; return }
    if (office.now < this.until) return
    if (!isBusy) {
      this.trips = []; const want = s === 'waiting' ? 'bell' : isKeptAtDesk(this.p) ? 'desk' : this.restPlace()
      if (this.place !== want) { this.body.carry(null); if (!this.go(want) && this.place !== 'desk') this.go('desk') }
      return
    }
    const isStillThere = this.p.now && TRIP[this.p.now.kind] === this.place
    if (this.place !== 'desk') { if (isStillThere) return; if (this.place in this.body.items) this.body.carry(this.place); else this.body.carry(null); this.go('desk'); return }
    const next = this.trips.shift(); if (next) this.go(next)
  }
  frame(t, dt) {
    if (this.body.isWalking) { if (this.body.step(dt, 3.1)) this.arrive() } else this.decide()
    const s = this.p.status
    this.body.anim = this.body.isWalking ? 'walk' : this.place === 'desk' ? (s === 'working' ? 'type' : s === 'thinking' ? 'think' : s === 'waiting' ? 'wave' : 'relax')
      : this.spot?.seat ? 'relax' : { shelf: 'reach', web: 'reach', pong: this.isPlaying ? 'pong' : 'stand', foosball: this.isPlaying ? 'foosball' : 'stand', arcade: 'arcade', prod: 'reach', staging: 'reach', team: 'talk', bell: 'wave' }[this.place] || 'stand'
    this.body.animate(isStill ? 0 : t, dt)
    if (t - this.drawn > (workers.size > 8 && this.id !== office.openId ? .5 : .16)) { this.drawn = t; this.paint(t) }
  }
  paint(t) {
    const isHere = this.place === 'desk' && !this.body.isWalking, s = this.p.status
    this.desk.shine(isStill ? 0 : t, isHere && s === 'working' ? isStill ? 'on' : 'type' : isHere && s === 'thinking' ? 'on' : 'off')
    paintScreen(this.desk.scr, this.p, t, isStill); paintSteps(this.desk.steps, this.p)
    if (this.id === office.openId) paintScreen(cardScreen, this.p, t, isStill)
  }
  remove() { this.release(); this.clearDesk(); scene.remove(this.body.g); dropBaked(this.body.g); this.tag.remove(); workers.delete(this.id) }
}

