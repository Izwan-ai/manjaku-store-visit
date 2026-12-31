import { db } from './db'
import type { Store } from './types'
import { uid } from './util'

export const CSV_TEMPLATE = 'Store Name,Store Code,Region,Location,Manager,Opening Date,Concept,Store Type\r\n'

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  const firstLine = src.split(/\r?\n/, 1)[0]
  const sep = firstLine.includes(',') ? ',' : firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ','
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(v => v.trim() !== ''))
}

const key = (s: string) => s.trim().toLowerCase()

/** Adds new stores and updates ones that match by code (or by name when there is no code). */
export async function importStores(text: string): Promise<{ added: number; updated: number; skipped: number }> {
  const [header, ...rows] = parseCsv(text)
  if (!header) throw new Error('The file is empty.')
  const col = (...names: string[]) => header.findIndex(h => names.includes(key(h).replace(/[_\s]+/g, ' ')))
  const iName = col('store name', 'name', 'store')
  const iCode = col('store code', 'code')
  const iRegion = col('region')
  const iLocation = col('location', 'address')
  const extras = {
    manager: col('manager', 'rsom/am name', 'rsom/am'),
    openingDate: col('opening date'),
    concept: col('store concept', 'concept'),
    storeType: col('store type', 'type'),
  }
  if (iName < 0) throw new Error('The first row must contain a "Store Name" column. Use the CSV template.')

  const result = { added: 0, updated: 0, skipped: 0 }
  await db.transaction('rw', db.stores, async () => {
    const all = await db.stores.toArray()
    for (const r of rows) {
      const name = (r[iName] ?? '').trim()
      if (!name) { result.skipped++; continue }
      const value = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
      const code = value(iCode)
      const match = all.find(s =>
        code && s.code ? key(s.code) === key(code) : key(s.name) === key(name))
      const next: Store = {
        id: match?.id ?? uid(),
        name,
        code: code || match?.code || '',
        region: value(iRegion) || match?.region || '',
        location: value(iLocation) || match?.location || '',
      }
      for (const [field, i] of Object.entries(extras) as [keyof typeof extras, number][])
        next[field] = value(i) || match?.[field] || ''
      await db.stores.put(next)
      if (match) { all[all.indexOf(match)] = next; result.updated++ }
      else { all.push(next); result.added++ }
    }
  })
  return result
}
