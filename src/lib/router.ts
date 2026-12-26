import { useSyncExternalStore } from 'react'

// Hash routing works on any GitHub Pages sub-folder. Only random record IDs appear in the address.
const subscribe = (fn: () => void) => {
  addEventListener('hashchange', fn)
  return () => removeEventListener('hashchange', fn)
}
export const useRoute = (): string[] =>
  useSyncExternalStore(subscribe, () => location.hash).replace(/^#\/?/, '').split('/')

export const go = (path: string, replace = false) => {
  if (replace) location.replace(`#/${path}`)
  else location.hash = `/${path}`
}
