import { useState } from 'react'
import { db } from '../lib/db'
import { run, toast } from '../lib/toast'
import type { Store } from '../lib/types'
import { uid } from '../lib/util'
import { Field } from '../ui'

export function StoreForm({ store, initialName = '', onSaved, onClose }: {
  store?: Store; initialName?: string; onSaved: (s: Store) => void; onClose: () => void
}) {
  const [f, setF] = useState<Store>(store ?? { id: uid(), name: initialName, code: '', region: '', location: '' })
  const input = (key: 'name' | 'code' | 'region' | 'location' | 'manager' | 'storeType', label: string) => (
    <Field label={label}>
      <input value={f[key] ?? ''} onChange={e => setF({ ...f, [key]: e.target.value })} />
    </Field>
  )
  const save = () => run(async () => {
    const next = { ...f, name: f.name.trim(), code: f.code.trim(), region: f.region.trim(), location: f.location.trim() }
    if (!next.name) return toast('Please enter the store name.', true)
    const clash = next.code &&
      (await db.stores.toArray()).find(s => s.id !== next.id && s.code.toLowerCase() === next.code.toLowerCase())
    if (clash) return toast(`Store code ${next.code} already belongs to ${clash.name}.`, true)
    await db.stores.put(next)
    toast('Store saved')
    onSaved(next)
  })
  return (
    <div className="card">
      {input('name', 'Store name')}
      {input('code', 'Store code')}
      {input('region', 'Region')}
      {input('location', 'Location (optional)')}
      {input('manager', 'RSOM / Area Manager (optional)')}
      {input('storeType', 'Store type (optional)')}
      <div className="row">
        <button className="btn outline grow" onClick={onClose}>Cancel</button>
        <button className="btn navy grow" onClick={save}>Save store</button>
      </div>
    </div>
  )
}
