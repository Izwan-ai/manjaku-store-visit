import { useLiveQuery } from 'dexie-react-hooks'
import { deleteObservation, loadVisit } from '../lib/db'
import { go } from '../lib/router'
import { scoreOf } from '../lib/score'
import { run, toast } from '../lib/toast'
import { fmtDate, isOverdue, plural } from '../lib/util'
import { Empty, Header, Icon } from '../ui'
import Briefing from './Briefing'

export default function ActiveVisit({ id }: { id: string }) {
  const b = useLiveQuery(() => loadVisit(id), [id])
  if (b === undefined) return null
  if (!b) return <main><Empty>This visit no longer exists.</Empty></main>
  const { visit, store, observations, actions, photos, newDraft } = b
  const completed = visit.status === 'Completed'
  const score = scoreOf(visit)

  return (
    <>
      <Header title={store.name} sub={`${fmtDate(visit.date)}${completed ? ' · Completed (editing)' : ''}`}
        back={completed ? `summary/${id}` : ''}
        right={<button className="btn small ghost" onClick={() => go(`edit-visit/${id}`)}>Edit</button>} />
      <main className="with-bar">
        <p className="muted">{visit.participants.join(' · ')}</p>
        <div className="stats two">
          <div className="stat"><b>{observations.length}</b><span>Observations</span></div>
          <div className="stat"><b>{actions.length}</b><span>Action items</span></div>
        </div>

        <button className="card tap nav-card" onClick={() => go(`score/${id}`)}>
          <span><strong>Scorecard & closing review</strong>
            <span className="muted">{score ? `Score ${score.percent}% · ${score.rated.length} areas rated` : 'Rate the store areas'}</span></span>
          <b aria-hidden="true">›</b>
        </button>

        {!completed && <Briefing storeId={visit.storeId} excludeVisitId={id} update />}

        {newDraft && (
          <button className="banner warn" onClick={() => go(`obs/${id}`)}>
            <strong>Unsaved observation</strong><span>Tap to finish or discard it.</span>
          </button>
        )}

        {!observations.length && <Empty>Nothing recorded yet. Tap “Add Observation”.</Empty>}
        {[...observations].reverse().map(o => {
          const action = actions.find(a => a.observationId === o.id)
          const count = photos.filter(p => p.observationId === o.id).length
          return (
            <article className="card" key={o.id}>
              <div className="row between">
                <strong>{o.category}</strong>
                <span className={`tag t-${o.type.split(' ')[0]}`}>{o.type}</span>
              </div>
              <p className="clamp">{o.description || o.nextStep || '(photo only)'}</p>
              <p className="muted">
                {plural(count, 'photo')}
                {action && ` · Action: ${action.status}${isOverdue(action) ? ' (overdue)' : ''}`}
              </p>
              <div className="row">
                <button className="btn small outline grow" onClick={() => go(`obs/${id}/${o.id}`)}>Edit</button>
                <button className="btn small danger" onClick={() => {
                  if (confirm('Delete this observation, its photos and its action?'))
                    run(async () => { await deleteObservation(o.id); toast('Observation deleted') })
                }}>Delete</button>
              </div>
            </article>
          )
        })}
      </main>
      <div className="bar">
        <button className="btn accent big wide" onClick={() => go(`obs/${id}`)}><Icon name="plus" />ADD OBSERVATION</button>
        <div className="row">
          <button className="btn outline grow" onClick={() => go(`summary/${id}`)}>View Visit Summary</button>
          {!completed && <button className="btn navy grow" onClick={() => go(`summary/${id}`)}>Complete Visit</button>}
        </div>
      </div>
    </>
  )
}
