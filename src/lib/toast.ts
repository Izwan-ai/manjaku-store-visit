import { errorMessage } from './util'

export interface Toast { text: string; error: boolean }
let current: Toast | null = null
let timer = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())

export function toast(text: string, error = false) {
  current = { text, error }
  emit()
  clearTimeout(timer)
  timer = window.setTimeout(() => { current = null; emit() }, error ? 7000 : 2500)
}
export const subscribeToast = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const getToast = () => current

/** Run an action and tell the user if it fails, instead of failing silently. */
export const run = (task: () => Promise<unknown>) => task().catch(e => toast(errorMessage(e), true))

export const askPersistence = () => navigator.storage?.persist?.().catch(() => false)
