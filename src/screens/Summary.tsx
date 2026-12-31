import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { completeVisit, db, deleteVisit, loadVisit, type VisitBundle } from '../lib/db'
import { go } from '../lib/router'
import { SCORE_NOTE, scoreOf } from '../lib/score'
import { run, toast } from '../lib/toast'
import { CATEGORIES } from '../lib/types'
import { duration, fmtDate, fmtTime, isOverdue, plural, sortActions } from '../lib/util'
import { visitSummary } from '../report/data'
import { makeVisitReport } from '../report/make'
import { Empty, Header, PriorityTag, Thumb } from '../ui'

export default function Summary({ id }: { id: string }) {
  const b = useLiveQuery(() => loadVisit(id), [id])
  const reports = useLiveQuery(() => db.reports.where('visitId').equals(id).reverse().sortBy('createdAt'), [id])
  if (b === undefined) return null
  if (!b) return <main><Empty>This visit no longer exists.</Empty></main>
  return <View b={b} reports={reports ?? []} />
}

function View({ b, reports }: { b: VisitBundle; reports: { id: string; name: string; createdAt: string }[] }) {
  const { visit, store, observations, actions, photos, newDraft } = b
  const [busy, setBusy] = useState(false)
  const completed = visit.status === 'Completed'
  const score = scoreOf(visit)
  const decisions = visitSummary(b).decisions

  const report = () => run(async () => {
    setBusy(true)
    try { go(`report/${await makeVisitReport(visit.id)}`) } finally { setBusy(false) }
  })
  const complete = () => run(async () => {
    if (newDraft && !confirm('There is an unsaved observation that will not be included. Complete anyway?')) return
    if (!observations.length && !confirm('No observations were recorded. Complete anyway?')) return
    await completeVisit(visit.id)
    toast('Visit completed ✓')
    window.scrollTo(0, 0)
  })

  return (
    <>
      <Header title={completed ? 'Visit Details' : 'Visit Summary'} sub={store.name} back={completed ? 'visits' : `visit/${visit.id}`} />
      <main>
        <h2>Visit overview</h2>
        <dl className="card grid">
          <dt>Store</dt><dd>{store.name}</dd>
          <dt>Store code</dt><dd>{store.code || '—'}</dd>
          <dt>Region</dt><dd>{store.region || '—'}</dd>
          {store.manager && <><dt>RSOM / AM</dt><dd>{store.manager}</dd></>}
          {store.storeType && <><dt>Store type</dt><dd>{store.storeType}</dd></>}
          <dt>Visit date</dt><dd>{fmtDate(visit.date)}</dd>
          <dt>Purpose</dt><dd>{visit.purpose}</dd>
          <dt>Participants</dt><dd>{visit.participants.join(', ')}</dd>
          <dt>Started</dt><dd>{fmtTime(visit.startTime)}</dd>
          <dt>Duration</dt><dd>{!completed ? 'In progress' : visit.endTime ? duration(visit.startTime, visit.endTime) : 'Not recorded'}</dd>
          <dt>Status</dt><dd>{visit.status}</dd>
        </dl>

        <h2>Visit statistics</h2>
        <div className="stats">
          <div className="stat"><b>{observations.length}</b><span>Observations</span></div>
          <div className="stat"><b>{photos.length}</b><span>Photographs</span></div>
          <div className="stat"><b>{decisions.length}</b><span>Management decisions</span></div>
          <div className="stat"><b>{actions.length}</b><span>Action items</span></div>
        </div>

        <h2>Scorecard & closing review</h2>
        <div className="card">
          {score ? <>
            <div className="score-head"><b>{score.percent}%</b><span>{score.rated.length} areas rated</span></div>
            {score.rated.map(r => (
              <div className="row between line" key={r.area}><span>{r.area}</span><span className={`tag r-${r.rating}`}>{r.rating}</span></div>
            ))}
            <p className="muted">{SCORE_NOTE}</p>
          </> : <p className="muted">Store areas were not rated.</p>}
          {visit.highlights && <p><strong>What went well:</strong> {visit.highlights}</p>}
          {visit.closingComment && <p><strong>Overall comment:</strong> {visit.closingComment}</p>}
          {visit.acknowledgedBy && <p><strong>Reviewed with:</strong> {visit.acknowledgedBy}</p>}
          <button className="btn small outline wide" onClick={() => go(`score/${visit.id}`)}>{score ? 'Edit' : 'Fill in scorecard'}</button>
        </div>

        <h2>Key findings</h2>
        {!observations.length && <Empty>No observations recorded.</Empty>}
        {CATEGORIES.map(c => {
          const list = observations.filter(o => o.category === c)
          return list.length > 0 && (
            <section key={c}>
              <h3>{c}</h3>
              {list.map(o => {
                const mine = photos.filter(p => p.observationId === o.id)
                return (
                  <article className="card" key={o.id}>
                    <span className={`tag t-${o.type.split(' ')[0]}`}>{o.type}</span>
                    <p>{o.description || '(photo only)'}</p>
                    {mine.length > 0 && <div className="thumbs">{mine.map(p => <Thumb key={p.id} blob={p.blob} />)}</div>}
                  </article>
                )
              })}
            </section>
          )
        })}

        <h2>Management decisions</h2>
        {decisions.length ? <ul className="card">{decisions.map(o => <li key={o.id}>{o.description || o.category}</li>)}</ul>
          : <Empty>No management decisions recorded.</Empty>}

        <h2>Next steps</h2>
        {!actions.length && <Empty>No next steps assigned.</Empty>}
        {[...actions].sort(sortActions).map(a => (
          <button className="card tap" key={a.id} onClick={() => go(`actions/id/${a.id}`)}>
            <span className="row between"><strong>{a.description || '(see photo)'}</strong><PriorityTag value={a.priority} /></span>
            <span className="muted">{a.owner || 'Unassigned'} · {a.department} · Due {fmtDate(a.dueDate)}</span>
            <span className={isOverdue(a) ? 'overdue' : 'muted'}>{a.status}{isOverdue(a) && ' · Overdue'}</span>
          </button>
        ))}

        {completed ? (
          <>
            <button className="btn primary huge" onClick={report} disabled={busy}>GENERATE VISIT REPORT</button>
            <button className="btn navy wide big" onClick={report} disabled={busy}>SHARE VISIT REPORT</button>
            {busy && <p className="muted center">Preparing the PDF…</p>}
            {reports.length > 0 && <>
              <h2>Previous reports</h2>
              {reports.map(r => (
                <button key={r.id} className="card tap" onClick={() => go(`report/${r.id}`)}>
                  <strong>{r.name}</strong>
                  <span className="muted">Created {new Date(r.createdAt).toLocaleString('en-MY')}</span>
                </button>
              ))}
            </>}
            <div className="row">
              <button className="btn outline grow" onClick={() => go(`visit/${visit.id}`)}>Edit observations</button>
              <button className="btn outline grow" onClick={() => go(`edit-visit/${visit.id}`)}>Edit visit details</button>
            </div>
          </>
        ) : (
          <>
            <button className="btn primary huge" onClick={complete}>CONFIRM & COMPLETE VISIT</button>
            <button className="btn outline wide" onClick={() => go(`visit/${visit.id}`)}>Back to edit</button>
            <p className="muted center">The PDF report can be generated and shared once the visit is completed.</p>
          </>
        )}
        <button className="btn ghost danger-text wide" onClick={() => {
          if (confirm(`Permanently delete this visit to ${store.name}, with ${plural(observations.length, 'observation')}, ${plural(photos.length, 'photo')} and ${plural(actions.length, 'action')}? This cannot be undone.`))
            run(async () => { await deleteVisit(visit.id); toast('Visit deleted'); go('visits', true) })
        }}>Delete visit</button>
      </main>
    </>
  )
}
