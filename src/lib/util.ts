import type { Action } from './types'

export const uid = (): string =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

export const localDate = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const addDays = (days: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return localDate(d)
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2027-03-05" -> "5 Mar 2027" */
export const fmtDate = (ymd: string): string => {
  if (!ymd) return '—'
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** "31 Dec 2026, 11:49 am" */
export const fmtDateTime = (iso: string): string => `${fmtDate(localDate(new Date(iso)))}, ${fmtTime(iso)}`

/** Opening dates are sometimes known only to the year. */
export const fmtOpened = (v = ''): string => (v.length > 4 ? fmtDate(v) : v)

export const fmtTime = (iso: string): string =>
  iso ? new Date(iso).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' }) : '—'

export const duration = (start: string, end: string): string => {
  if (!start || !end) return 'In progress'
  const mins = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000))
  const h = Math.floor(mins / 60)
  return h ? `${h} h ${mins % 60} min` : `${mins} min`
}

export const isOverdue = (a: Pick<Action, 'status' | 'dueDate'>, today = localDate()): boolean =>
  a.status !== 'Completed' && a.dueDate !== '' && a.dueDate < today

const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 }
/** Priority first, then earliest target date; actions with no date go last. */
export const sortActions = (a: Action, b: Action): number =>
  PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
  (a.dueDate || '9999').localeCompare(b.dueDate || '9999')

export const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`

export const errorMessage = (e: unknown): string => {
  if (e instanceof Error) {
    const inner = (e as { inner?: Error }).inner
    if (e.name === 'QuotaExceededError' || inner?.name === 'QuotaExceededError')
      return 'Your phone is out of storage space. Create a backup, free some space and try again.'
    return e.message
  }
  return 'Something went wrong. Please try again.'
}
