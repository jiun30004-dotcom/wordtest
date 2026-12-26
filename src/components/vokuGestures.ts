type Reaction = 'bounce' | 'wink' | 'jump' | 'pet' | 'patted' | 'press' | 'release' | 'dizzy' | 'nap' | 'wake'
const taps = ['bounce', 'wink', 'jump'] as const

export function listenToVoku(button: HTMLElement, play: (motion: Reaction) => void,
  look: (x: number, y: number) => void, reduced: MediaQueryList) {
  const events = new AbortController()
  const options = { signal: events.signal }
  let pointer: number | null = null
  let startX = 0, startY = 0, hold = 0, nap = 0
  let gesture: 'tap' | 'pet' | 'press' = 'tap'
  let count = 0, rapid = 0, lastTap = -Infinity
  let asleep = false, wakingTap = false

  function activity(event?: Event) {
    if (event?.type === 'pointerdown') wakingTap = asleep && event.target === button
    if (asleep) play('wake')
    asleep = false
    window.clearTimeout(nap)
    nap = window.setTimeout(() => {
      if (pointer !== null || reduced.matches || document.hidden) return
      asleep = true
      play('nap')
    }, 30000)
  }
  activity()
  for (const name of ['pointerdown', 'keydown', 'scroll', 'visibilitychange']) {
    document.addEventListener(name, activity, { ...options, capture: true, passive: true })
  }
  button.addEventListener('pointerdown', e => {
    if (pointer !== null || !e.isPrimary || e.button !== 0) return
    pointer = e.pointerId
    button.setPointerCapture(pointer)
    startX = e.clientX
    startY = e.clientY
    gesture = 'tap'
    hold = window.setTimeout(() => {
      gesture = 'press'
      play('press')
    }, 420)
  }, options)
  button.addEventListener('pointermove', e => {
    if (!e.isPrimary) return
    if (asleep) activity()
    const rect = button.getBoundingClientRect()
    look((e.clientX - rect.left) / rect.width * 2 - 1, (e.clientY - rect.top) / rect.height * 2 - 1)
    if (pointer !== e.pointerId || gesture !== 'tap') return
    const dx = Math.abs(e.clientX - startX)
    if (dx > 10 && dx > Math.abs(e.clientY - startY)) {
      window.clearTimeout(hold)
      gesture = 'pet'
      play('pet')
    }
  }, options)
  function finish(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    window.clearTimeout(hold)
    pointer = null
    look(0, 0)
    if (gesture === 'press') play('release')
    if (gesture === 'pet') play('patted')
    activity()
  }
  button.addEventListener('pointerup', finish, options)
  button.addEventListener('pointercancel', finish, options)
  button.addEventListener('lostpointercapture', finish, options)
  button.addEventListener('pointerleave', () => look(0, 0), options)
  button.addEventListener('contextmenu', e => e.preventDefault(), options)
  button.addEventListener('click', e => {
    if (e.detail && (gesture !== 'tap' || wakingTap)) return
    const now = performance.now()
    rapid = now - lastTap < 360 ? rapid + 1 : 1
    lastTap = now
    if (rapid >= 4) {
      play('dizzy')
      rapid = 0
    } else play(taps[count++ % taps.length])
  }, options)
  return () => {
    events.abort()
    window.clearTimeout(hold)
    window.clearTimeout(nap)
  }
}
