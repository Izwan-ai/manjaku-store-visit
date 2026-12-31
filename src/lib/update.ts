import { useSyncExternalStore } from 'react'

export interface UpdateInfo { ready: boolean; builtAt: string }

let state: UpdateInfo = { ready: false, builtAt: '' }
let registration: ServiceWorkerRegistration | undefined
const listeners = new Set<() => void>()
const set = (next: UpdateInfo) => { state = next; listeners.forEach(f => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export const useUpdate = () => useSyncExternalStore(subscribe, () => state)

/** A downloaded version is waiting. Ask the website when it was published. */
async function announce() {
  if (!registration?.waiting || !navigator.serviceWorker.controller) return
  set({ ready: true, builtAt: state.builtAt })
  try {
    const res = await fetch('./version.json', { cache: 'no-store' })
    if (res.ok) set({ ready: true, builtAt: String((await res.json()).builtAt ?? '') })
  } catch { /* offline: the update can still be installed, only its date is unknown */ }
}

function watch(worker: ServiceWorker | null) {
  worker?.addEventListener('statechange', () => { if (worker.state === 'installed') void announce() })
}

export async function startUpdates() {
  registration = await navigator.serviceWorker.register('./sw.js')
  registration.addEventListener('updatefound', () => watch(registration!.installing))
  watch(registration.installing)
  void announce()
  // A phone resumes the app without reloading it, so look again whenever it comes back to the front.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void registration?.update().catch(() => {})
  })
}

export async function checkForUpdate(): Promise<'ready' | 'downloading' | 'latest'> {
  if (!registration) throw new Error('Updates cannot be checked in this browser.')
  try { await registration.update() } catch { throw new Error('Could not check. Please connect to the internet.') }
  if (registration.waiting) { await announce(); return 'ready' }
  return registration.installing ? 'downloading' : 'latest'
}

/** Switches to the new version. Saved records are not touched. */
export function applyUpdate() {
  if (!registration?.waiting) return location.reload()
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  registration.waiting.postMessage('SKIP_WAITING')
}
