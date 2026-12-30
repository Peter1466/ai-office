// The camera stays with the person you picked, and the angle and distance stay yours
import * as THREE from 'three'
import { workers, isStill } from './state.js'

const AWAY = 9, UP = 6.5, REACH = Math.hypot(AWAY, UP), SIDE = 1.7, SNAP = .003, GLIDE = 4, KEEP_UP = 8

export function makeFollower(camera, orbit) {
  // While isOpening the first glide sets the angle and distance
  let id = null, anchor = null, isOpening = false
  const readArm = () => camera.position.clone().sub(orbit.target)
  // Beside the card, or above the sheet on a narrow window; grows with the distance, so a zoom goes to the person, not the pointer
  function placeBeside(arm) {
    const isNarrow = innerWidth < 640, side = isNarrow ? 0 : SIDE * arm.length() / REACH
    return new THREE.Vector3(arm.z, 0, -arm.x).normalize().multiplyScalar(side).setY(isNarrow ? -.6 : .9)
  }
  function follow(who) {
    id = who; orbit.touches.TWO = who ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN
    isOpening = !!who; if (who) anchor = orbit.target.clone().sub(placeBeside(readArm()))
  }
  function step(dt) {
    if (!id) return
    const w = workers.get(id); if (!w) return follow(null)
    // A chat that restarts is missing from a reading, and comes back; the view may be turned or zoomed meanwhile
    if (w.isLeaving) { anchor = orbit.target.clone().sub(placeBeside(readArm())); return }
    const arm = readArm(), k = isStill ? 1 : 1 - Math.exp(-dt * (isOpening ? GLIDE : KEEP_UP))
    if (isOpening) {
      const want = new THREE.Vector3(arm.x, 0, arm.z).normalize().multiplyScalar(AWAY).setY(UP), isThere = arm.lerp(want, k).distanceTo(want) < SNAP
      if (isThere) { arm.copy(want); isOpening = false }
    }
    if (anchor.lerp(w.body.pos, k).distanceTo(w.body.pos) < SNAP) anchor.copy(w.body.pos)
    // Both move by the same step, so the angle and distance never change by themselves
    orbit.target.copy(anchor).add(placeBeside(arm)); camera.position.copy(orbit.target).add(arm)
  }
  return { follow, step, keepArm: () => { isOpening = false }, get id() { return id } }
}
