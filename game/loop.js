// Draws only as often as there is something worth seeing, and not at all while the view is out of sight or paused.
const WINDOW = 60, SLOW_WINDOWS = 3, FINE_WINDOWS = 10

// Says whether to draw lighter: after frames stay behind, until they have kept up for a while again
function watchPace() {
  let taken = 0, wanted = 0, frames = 0, slow = 0, fine = 0, isLight = false, needed = FINE_WINDOWS
  return (gap, ask) => {
    // A long gap is a hidden view or a sleeping machine, not a slow one
    if (gap > 1000) return isLight
    taken += gap; wanted += ask
    if (++frames < WINDOW) return isLight
    slow = taken > wanted * 1.4 ? slow + 1 : 0; fine = taken <= wanted * 1.35 ? fine + 1 : 0; taken = wanted = frames = 0
    if (!isLight && slow >= SLOW_WINDOWS) { isLight = true; fine = 0 }
    // Each return to sharp makes the next one wait twice as long, so a weak machine does not keep switching
    else if (isLight && fine >= needed) { isLight = false; slow = 0; needed *= 2 }
    return isLight
  }
}

// Below this rate the browser is woken by a timer instead of on every refresh of the display
const RARE = 4

// tell(isSeen) hears when the view is shown or hidden; wake wakes a resting loop at once, setPaused stops drawing while still seen
export function startLoop(renderer, canvas, frame, rate, setLighter, tell = () => {}) {
  let drawnAt = -Infinity, shadowAt = -Infinity, isOnScreen = true, isSeen = null, isPaused = false, isRunning = null, isLight = false, resting = 0
  const pace = watchPace()
  function tick(ms) {
    const fps = isLight ? Math.min(30, rate(ms)) : rate(ms), gap = ms - drawnAt
    // A little early still counts, so a 60 Hz display gives an even 30
    if (gap < 1000 / fps - 4 || !innerWidth || !innerHeight) return
    drawnAt = ms
    // Shadows are drawn at most about 30 times a second, 10 while everyone sits or on a slow machine
    if (ms - shadowAt >= (isLight || fps < 30 ? 100 : 1000 / 30) - 4) { shadowAt = ms; renderer.shadowMap.needsUpdate = true }
    // Full speed is only asked for short spells, so it says nothing about the machine
    if (fps <= 30 && fps >= RARE && pace(gap, 1000 / fps) !== isLight) setLighter(isLight = !isLight)
    frame(ms)
    if (fps < RARE) rest(1000 / fps)
  }
  // Stopped after the frame, because three.js asks for the next one as this one ends
  function rest(ms) { queueMicrotask(() => resting && renderer.setAnimationLoop(null)); resting = setTimeout(wake, ms) }
  function wake() {
    if (!resting) return
    clearTimeout(resting); resting = 0
    if (isRunning) renderer.setAnimationLoop(tick)
  }
  // Starts or stops the drawing when what it depends on changes
  function apply() {
    const isDrawing = isSeen && !isPaused
    if (isDrawing === isRunning) return
    clearTimeout(resting); resting = 0
    renderer.setAnimationLoop((isRunning = isDrawing) ? tick : null)
  }
  function check() {
    const is = isOnScreen && !document.hidden
    if (is === isSeen) return
    isSeen = is; apply(); tell(isSeen)
  }
  function setPaused(is) { isPaused = is; apply() }
  document.addEventListener('visibilitychange', check)
  new IntersectionObserver(seen => { isOnScreen = seen.at(-1).isIntersecting; check() }).observe(canvas)
  check()
  return { wake, setPaused }
}
