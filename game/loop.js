// Draws only as often as there is something worth seeing, and not at all while the view is out of sight.
export function startLoop(renderer, canvas, frame, rate) {
  let drawnAt = -Infinity, isOnScreen = true, isRunning = false, isOdd = false
  function tick(ms) {
    const fps = rate(ms)
    // A little early still counts, so a 60 Hz display gives an even 30
    if (ms - drawnAt < 1000 / fps - 4 || !innerWidth || !innerHeight) return
    drawnAt = ms; isOdd = !isOdd
    // Shadows are never drawn more than about 30 times a second
    if (fps <= 30 || isOdd) renderer.shadowMap.needsUpdate = true
    frame(ms)
  }
  function check() {
    const isSeen = isOnScreen && !document.hidden
    if (isSeen !== isRunning) renderer.setAnimationLoop((isRunning = isSeen) ? tick : null)
  }
  document.addEventListener('visibilitychange', check)
  new IntersectionObserver(seen => { isOnScreen = seen.at(-1).isIntersecting; check() }).observe(canvas)
  check()
}
