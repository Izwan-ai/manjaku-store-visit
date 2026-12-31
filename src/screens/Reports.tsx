import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, getSettings, updateSettings } from '../lib/db'
import { go } from '../lib/router'
import { run } from '../lib/toast'
import { fmtDate } from '../lib/util'
import { insights, loadOverall, type Bar } from '../report/data'
import { makeOverallReport, makeVisitReport } from '../report/make'
import { Empty, Field, Header } from '../ui'
import { loadVisitCards } from './visitCards'

function Chart({ title, bars, pink }: { title: string; bars: Bar[]; pink?: boolean }) {
  const max = Math.max(0, ...bars.map(b => b[1]))
  return (
    <figure className="card chart">
      <figcaption>{title}</figcaption>
      {max === 0 ? <p className="muted">Insufficient data.</p> : bars.map(([label, value]) => (
        <div className="bar-row" key={label}>
          <span>{label}</span>
          <div><i style={{ width: `${(value / max) * 100}%` }} className={pink ? 'pink' : ''} /></div>
          <b>{value}</b>
        </div>
      ))}
    </figure>
  )
}

export default function Reports() {
  const [visitId, setVisitId] = useState('')
  const [busy, setBusy] = useState('')
  const base = useLiveQuery(async () => ({ cards: await loadVisitCards(), settings: await getSettings() }))
  const year = base?.settings.reportingYear
  const overall = useLiveQuery(() => (year ? loadOverall(year) : undefined), [year])
  const saved = useLiveQuery(async () => (await db.reports.toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
  if (!base || !overall) return null

  const years = [...new Set([2027, base.settings.reportingYear, ...base.cards.map(c => Number(c.visit.date.slice(0, 4)))])].sort()
  const make = (kind: 'visit' | 'overall') => run(async () => {
    setBusy(kind)
    try {
      go(`report/${kind === 'visit' ? await makeVisitReport(visitId) : await makeOverallReport(overall.year)}`)
    } finally {
      setBusy('')
    }
  })

  return (
    <>
      <Header title="Reports" />
      <main>
        <h2>Individual store visit report</h2>
        {base.cards.length ? (
          <div className="card">
            <Field label="Visit">
              <select value={visitId} onChange={e => setVisitId(e.target.value)}>
                <option value="" disabled>Choose a visit…</option>
                {base.cards.map(c => (
                  <option key={c.visit.id} value={c.visit.id}>
                    {fmtDate(c.visit.date)} – {c.store}{c.visit.status === 'Completed' ? '' : ' (unfinished)'}
                  </option>
                ))}
              </select>
            </Field>
            <button className="btn navy wide" disabled={!visitId || !!busy} onClick={() => make('visit')}>
              {busy === 'visit' ? 'Preparing…' : 'Generate visit PDF'}
            </button>
          </div>
        ) : <Empty>No visits to report on yet.</Empty>}

        <h2>Overall store visit report</h2>
        <Field label="Reporting year">
          <select value={overall.year} onChange={e => run(() => updateSettings({ reportingYear: Number(e.target.value) }))}>
            {years.map(y => <option key={y}>{y}</option>)}
          </select>
        </Field>
        <button className="btn primary big wide" disabled={!!busy} onClick={() => make('overall')}>
          {busy === 'overall' ? 'Preparing…' : 'GENERATE OVERALL PDF'}
        </button>

        <h3>Management overview</h3>
        <dl className="card grid">
          <dt>Visit target</dt><dd>{overall.target}</dd>
          <dt>Completed visits</dt><dd>{overall.completed}</dd>
          <dt>Remaining visits</dt><dd>{overall.remaining}</dd>
          <dt>Total observations</dt><dd>{overall.observations}</dd>
          <dt>Total action items</dt><dd>{overall.actions}</dd>
          <dt>Open actions</dt><dd>{overall.open}</dd>
          <dt>In progress</dt><dd>{overall.inProgress}</dd>
          <dt>Completed actions</dt><dd>{overall.done}</dd>
          <dt>Overdue actions</dt><dd>{overall.overdue.length}</dd>
          <dt>Stores visited</dt><dd>{overall.storesVisited} of {overall.storeCount}</dd>
          <dt>Closure rate</dt><dd>{overall.closureRate === null ? 'Insufficient data' : `${overall.closureRate}%`}</dd>
        </dl>

        <h3>Performance analysis</h3>
        <Chart title="Completed visits by month" bars={overall.byMonth} />
        <Chart title="Observations by category" bars={overall.byCategory} />
        <Chart title="Actions by department" bars={overall.byDepartment} />
        <Chart title="Action status" bars={overall.byStatus} />
        <Chart title="Overdue actions by department" bars={overall.overdueByDepartment} pink />
        <Chart title="Overdue actions by priority" bars={overall.overdueByPriority} pink />
        <Chart title="Stores with the most outstanding actions" bars={overall.storesOutstanding} />

        <h3>Store coverage and scores</h3>
        <div className="card">
          <strong>Stores visited by region</strong>
          {!overall.coverage.length && <p className="muted">Insufficient data.</p>}
          {overall.coverage.map(c => (
            <div className="row between line" key={c.region}><span>{c.region}</span><b>{c.visited} of {c.total}</b></div>
          ))}
        </div>
        <div className="card">
          <strong>Latest store scores (lowest first)</strong>
          {!overall.storeScores.length && <p className="muted">Insufficient data.</p>}
          {overall.storeScores.slice(0, 20).map(s => (
            <div className="row between line" key={s.store}>
              <span>{s.store}</span><b>{s.percent}%{s.previous !== null && <small className="muted"> was {s.previous}%</small>}</b>
            </div>
          ))}
          {overall.storeScores.length > 20 && <p className="muted">{overall.storeScores.length - 20} more in the PDF.</p>}
        </div>

        <h3>Management insights</h3>
        {insights(overall).map(s => (
          <div className="card" key={s.title}>
            <strong>{s.title}</strong>
            <ul>{s.lines.map(l => <li key={l}>{l}</li>)}</ul>
          </div>
        ))}

        {!!saved?.length && <>
          <h2>Saved reports</h2>
          {saved.slice(0, 8).map(r => (
            <button key={r.id} className="card tap" onClick={() => go(`report/${r.id}`)}>
              <strong>{r.name}</strong>
              <span className="muted">Created {new Date(r.createdAt).toLocaleString('en-MY')}</span>
            </button>
          ))}
        </>}
      </main>
    </>
  )
}
