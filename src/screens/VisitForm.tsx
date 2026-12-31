import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { go } from '../lib/router'
import { askPersistence, run, toast } from '../lib/toast'
import { PARTICIPANTS, PURPOSES, type Store, type Visit } from '../lib/types'
import { localDate, uid } from '../lib/util'
import { Choices, Empty, Field, Header } from '../ui'
import Briefing from './Briefing'
import { StoreForm } from './StoreForm'

/** Used both to start a visit and to edit an existing one. */
export default function VisitFormLoader({ visitId }: { visitId?: string }) {
  const data = useLiveQuery(async () => ({
    visit: visitId ? await db.visits.get(visitId) : undefined,
  }), [visitId])
  if (!data) return null
  if (visitId && !data.visit) return <main><Empty>This visit no longer exists.</Empty></main>
  return <VisitForm key={visitId ?? 'new'} visit={data.visit} />
}

function VisitForm({ visit }: { visit?: Visit }) {
  const stores = useLiveQuery(async () => (await db.stores.toArray()).sort((a, b) => a.name.localeCompare(b.name)))
  const [storeId, setStoreId] = useState(visit?.storeId ?? '')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [date, setDate] = useState(visit?.date ?? localDate())
  const [participants, setParticipants] = useState<string[]>(visit?.participants ?? [])
  const [custom, setCustom] = useState('')
  const [purpose, setPurpose] = useState(visit?.purpose ?? '')
  const [saving, setSaving] = useState(false)

  const selected = stores?.find(s => s.id === storeId)
  const q = query.trim().toLowerCase()
  const matches = (stores ?? []).filter(s => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
  const others = participants.filter(p => !(PARTICIPANTS as readonly string[]).includes(p))

  const toggle = (name: string) =>
    setParticipants(list => (list.includes(name) ? list.filter(p => p !== name) : [...list, name]))
  const addCustom = () => {
    const name = custom.trim()
    if (name && !participants.includes(name)) setParticipants([...participants, name])
    setCustom('')
  }

  const submit = () => run(async () => {
    const all = custom.trim() && !participants.includes(custom.trim()) ? [...participants, custom.trim()] : participants
    if (!selected) return toast('Please choose a store.', true)
    if (!date) return toast('Please choose the visit date.', true)
    if (!all.length) return toast('Please choose at least one participant.', true)
    if (!purpose) return toast('Please choose the visit purpose.', true)
    setSaving(true)
    const fields = { storeId: selected.id, date, participants: all, purpose }
    if (visit) {
      await db.transaction('rw', db.visits, db.actions, async () => {
        await db.visits.update(visit.id, fields)
        await db.actions.where('visitId').equals(visit.id).modify({ storeId: selected.id })
      })
      toast('Visit updated')
      go(`${visit.status === 'Completed' ? 'summary' : 'visit'}/${visit.id}`, true)
    } else {
      const now = new Date().toISOString()
      const id = uid()
      await db.visits.add({ ...fields, id, startTime: now, endTime: '', status: 'In Progress', createdAt: now })
      askPersistence()
      go(`visit/${id}`, true)
    }
  })

  return (
    <>
      <Header title={visit ? 'Edit Visit' : 'New Store Visit'} back={visit ? `summary/${visit.id}` : ''} />
      <main>
        <h2>Store</h2>
        {selected ? (
          <div className="card row between">
            <div>
              <strong>{selected.name}</strong>
              <div className="muted">Store code: {selected.code || '—'}{selected.region && ` · ${selected.region}`}</div>
              {(selected.manager || selected.storeType) && <div className="muted">{[selected.storeType, selected.manager && `RSOM/AM: ${selected.manager}`].filter(Boolean).join(' · ')}</div>}
            </div>
            <button className="btn small outline" onClick={() => setStoreId('')}>Change</button>
          </div>
        ) : adding ? (
          <StoreForm initialName={query} onClose={() => setAdding(false)}
            onSaved={(s: Store) => { setStoreId(s.id); setAdding(false); setQuery('') }} />
        ) : (
          <>
            <input type="search" placeholder="Search store name or code" aria-label="Search store name or code"
              value={query} onChange={e => setQuery(e.target.value)} />
            <div className="picklist">
              {matches.slice(0, 6).map(s => (
                <button key={s.id} onClick={() => setStoreId(s.id)}>
                  <strong>{s.name}</strong><span>{s.code}</span>
                </button>
              ))}
            </div>
            {matches.length > 6 && <p className="muted">{matches.length - 6} more – type to narrow the list.</p>}
            {stores && !stores.length && <Empty>No stores yet. Add one below, or import your list in Settings → Store list.</Empty>}
            <button className="btn outline wide" onClick={() => setAdding(true)}>+ Add new store</button>
          </>
        )}

        {!visit && selected && <Briefing storeId={selected.id} />}

        <Field label="Visit date">
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </Field>

        <h2>Participants</h2>
        <Choices options={PARTICIPANTS} value={participants as (typeof PARTICIPANTS)[number][]} onPick={toggle} />
        {others.length > 0 && <div className="choices">
          {others.map(n => <button key={n} className="on" onClick={() => toggle(n)}>{n} ×</button>)}
        </div>}
        <div className="row">
          <input className="grow" placeholder="Others – type a name" aria-label="Other participant"
            value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => e.key === 'Enter' && addCustom()} />
          <button className="btn small outline" onClick={addCustom}>Add</button>
        </div>

        <h2>Visit purpose</h2>
        <Choices options={PURPOSES} value={purpose as (typeof PURPOSES)[number]} onPick={setPurpose} />

        <button className="btn primary huge" onClick={submit} disabled={saving}>{visit ? 'SAVE CHANGES' : 'START VISIT'}</button>
      </main>
    </>
  )
}
