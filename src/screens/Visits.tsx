import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Empty, Field, Header } from '../ui'
import { VisitCard } from './VisitCard'
import { loadVisitCards } from './visitCards'

export default function Visits() {
  const cards = useLiveQuery(loadVisitCards)
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [year, setYear] = useState('')
  const [region, setRegion] = useState('')
  const [status, setStatus] = useState('')
  if (!cards) return null

  const q = name.trim().toLowerCase()
  const shown = cards.filter(c =>
    (!q || c.store.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) &&
    (!date || c.visit.date === date) &&
    (!year || c.visit.date.startsWith(year)) &&
    (!region || c.region === region) &&
    (!status || c.visit.status === status))
  const distinct = (list: string[]) => [...new Set(list.filter(Boolean))].sort()
  const filtered = q || date || year || region || status

  const select = (label: string, value: string, set: (v: string) => void, options: string[]) => (
    <Field label={label}>
      <select value={value} onChange={e => set(e.target.value)}>
        <option value="">All</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </Field>
  )

  return (
    <>
      <Header title="Visit History" />
      <main>
        <input type="search" placeholder="Search store name or code" aria-label="Search store"
          value={name} onChange={e => setName(e.target.value)} />
        <div className="filters">
          <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
          {select('Year', year, setYear, distinct(cards.map(c => c.visit.date.slice(0, 4))))}
          {select('Region', region, setRegion, distinct(cards.map(c => c.region)))}
          {select('Status', status, setStatus, ['In Progress', 'Completed'])}
        </div>
        {filtered && <button className="btn small ghost" onClick={() => { setName(''); setDate(''); setYear(''); setRegion(''); setStatus('') }}>Clear filters</button>}
        {shown.map(c => <VisitCard key={c.visit.id} card={c} />)}
        {!cards.length && <Empty>No visits recorded yet.</Empty>}
        {cards.length > 0 && !shown.length && <Empty>No visits match these filters.</Empty>}
      </main>
    </>
  )
}
