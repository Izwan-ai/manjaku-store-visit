import { useLiveQuery } from 'dexie-react-hooks'
import { db, storeHistory } from '../lib/db'
import { scoreOf } from '../lib/score'
import { run, toast } from '../lib/toast'
import type { Action } from '../lib/types'
import { fmtDate, isOverdue, localDate, plural } from '../lib/util'

/** What HQ should know before walking in: the last visit and what is still open. */
export default function Briefing({ storeId, excludeVisitId, update }: { storeId: string; excludeVisitId?: string; update?: boolean }) {
  const h = useLiveQuery(() => storeHistory(storeId, excludeVisitId), [storeId, excludeVisitId])
  if (!h) return null
  if (!h.last) return update ? null : <p className="note">First recorded visit to this store.</p>
  const score = scoreOf(h.last)
  const overdue = h.outstanding.filter(a => isOverdue(a)).length
  const mark = (a: Action, status: Action['status']) => run(async () => {
    await db.actions.update(a.id, { status, completionDate: status === 'Completed' ? localDate() : '' })
    toast(`Marked ${status}`)
  })

  return (
    <section className="card briefing" aria-label="Previous visit briefing">
      <h3>{update ? 'Follow up from earlier visits' : 'Pre-visit briefing'}</h3>
      <p>Last visit {fmtDate(h.last.date)}{score && ` · Score ${score.percent}%`}</p>
      <p className={overdue ? 'overdue' : 'muted'}>
        {h.outstanding.length ? `${plural(h.outstanding.length, 'action')} still open, ${overdue} overdue` : 'No open actions.'}
      </p>
      {h.outstanding.slice(0, update ? 10 : 3).map(a => (
        <div className="follow" key={a.id}>
          <span>
            <strong>{a.description || '(see visit photos)'}</strong>
            <span className="muted">{a.owner || 'Unassigned'} · Due {fmtDate(a.dueDate)}{isOverdue(a) && ' · Overdue'} · {a.status}</span>
          </span>
          {update && (
            <div className="row">
              <button className="btn small outline grow" disabled={a.status === 'In Progress'} onClick={() => mark(a, 'In Progress')}>In progress</button>
              <button className="btn small navy grow" onClick={() => mark(a, 'Completed')}>Done</button>
            </div>
          )}
        </div>
      ))}
      {h.outstanding.length > (update ? 10 : 3) && <p className="muted">More in the Actions tab.</p>}
    </section>
  )
}
