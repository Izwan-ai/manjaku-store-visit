import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { CSV_TEMPLATE, importStores } from '../lib/csv'
import { db } from '../lib/db'
import { download } from '../lib/files'
import { run, toast } from '../lib/toast'
import type { Store } from '../lib/types'
import { fmtOpened, plural } from '../lib/util'
import { Empty, Header } from '../ui'
import { StoreForm } from './StoreForm'
import UnlockStores from './UnlockStores'

export default function Stores() {
  const stores = useLiveQuery(async () => (await db.stores.toArray()).sort((a, b) => a.name.localeCompare(b.name)))
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Store | 'new' | null>(null)
  if (!stores) return null
  const q = query.trim().toLowerCase()
  const shown = stores.filter(s => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))

  const importFile = (file?: File) => file && run(async () => {
    const bytes = await file.arrayBuffer()
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
    catch { text = new TextDecoder('windows-1252').decode(bytes) } // older Excel CSV files
    const r = await importStores(text)
    toast(`${r.added} added, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped (no name)` : ''}.`)
  })
  const remove = (s: Store) => run(async () => {
    const used = await db.visits.where('storeId').equals(s.id).count()
    if (used) return toast(`${s.name} has ${plural(used, 'visit')} and cannot be deleted.`, true)
    if (confirm(`Delete ${s.name} from the store list?`)) await db.stores.delete(s.id)
  })
  const form = (s?: Store) => <StoreForm store={s} onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />

  return (
    <>
      <Header title="Store List" back="settings" />
      <main>
        <UnlockStores />
        {editing === 'new' ? form() : <button className="btn primary wide" onClick={() => setEditing('new')}>+ Add store</button>}
        <div className="row">
          <label className="btn outline grow">
            Import CSV
            <input type="file" accept=".csv,text/csv" hidden data-testid="csv-input"
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; importFile(f) }} />
          </label>
          <button className="btn outline grow" onClick={() => download(new Blob(['\uFEFF', CSV_TEMPLATE], { type: 'text/csv' }), 'Manjaku_Store_List_Template.csv')}>
            CSV template
          </button>
        </div>
        <input type="search" placeholder="Search store name or code" aria-label="Search store"
          value={query} onChange={e => setQuery(e.target.value)} />
        <p className="muted">{plural(stores.length, 'store')}</p>
        {!stores.length && <Empty>No stores yet. Download the CSV template, fill it in and import it.</Empty>}
        {shown.map(s => editing !== 'new' && editing?.id === s.id ? <div key={s.id}>{form(s)}</div> : (
          <div className="card row between" key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <div className="muted">{[s.code, s.region, s.storeType, s.concept].filter(Boolean).join(' · ') || 'No code or region'}</div>
              {(s.manager || s.openingDate) && <div className="muted">{[s.manager && `RSOM/AM: ${s.manager}`, s.openingDate && `Opened ${fmtOpened(s.openingDate)}`].filter(Boolean).join(' · ')}</div>}
              {s.location && <div className="muted">{s.location}</div>}
            </div>
            <div className="row">
              <button className="btn small outline" onClick={() => setEditing(s)}>Edit</button>
              <button className="btn small danger" onClick={() => remove(s)}>Delete</button>
            </div>
          </div>
        ))}
      </main>
    </>
  )
}
