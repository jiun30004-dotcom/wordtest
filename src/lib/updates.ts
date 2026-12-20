type Status = 'idle' | 'checking' | 'ready' | 'current' | 'error' | 'unsupported' | 'applying'
let status: Status = 'idle'
const listeners = new Set<() => void>()
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export const updateStatus = () => status
function set(value: Status) {
  status = value
  listeners.forEach(fn => fn())
}

let registration: ServiceWorkerRegistration | undefined
let lastCheck = 0
let changedElsewhere = false
export async function checkUpdate() {
  if (status === 'checking' || status === 'applying') return
  if (changedElsewhere) return set('ready')
  if (!import.meta.env.PROD || !navigator.serviceWorker) return set('unsupported')
  set('checking')
  lastCheck = Date.now()
  try {
    if (!registration) {
      registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      registration.addEventListener('updatefound', watchInstall)
    } else if (!registration.waiting && !registration.installing) {
      await registration.update()
    }
    watchInstall()
  } catch {
    set('error')
  }
}

function watchInstall() {
  const worker = registration?.installing
  if (worker) {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') set('error')
      if (worker.state === 'installed' && registration?.active) set('ready')
      if (worker.state === 'activated' && status === 'checking') set('current')
    })
  } else set(registration?.waiting ? 'ready' : 'current')
}

export function startUpdates() {
  // 다른 탭에서 적용한 경우에도 현재 학습 화면은 그대로 둔다.
  const sw = navigator.serviceWorker
  let controller = sw?.controller
  sw?.addEventListener('controllerchange', () => {
    if (controller && controller !== sw.controller && status !== 'applying') {
      changedElsewhere = true
      set('ready')
    }
    controller = sw.controller
  })
  void checkUpdate()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastCheck > 60_000) void checkUpdate()
  })
}

export function applyUpdate() {
  const worker = registration?.waiting
  if (!worker) return location.reload()
  set('applying')
  worker.addEventListener('statechange', () => {
    if (worker.state === 'activated') location.reload()
    if (worker.state === 'redundant') set('error')
  })
  worker.postMessage({ type: 'SKIP_WAITING' })
}
