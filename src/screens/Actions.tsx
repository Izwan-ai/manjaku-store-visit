import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { addPhoto, preparePhoto } from '../lib/image'
import { go } from '../lib/router'
import { run, toast } from '../lib/toast'
import { ACTION_STATUSES, type Action, type ActionStatus, type Photo } from '../lib/types'
import { errorMessage, fmtDate, isOverdue, localDate, sortActions } from '../lib/util'
import { Choices, Empty, Field, Header, PhotoButtons, PriorityTag, Thumb } from '../ui'

export default function Actions({ mode, targetId }: { mode?: string; targetId?: string }) {
  const data = useLiveQuery(async () => {
    const [actions, visits, stores, photos] = await Promise.all([
      db.actions.toArray(), db.visits.toArray(), db.stores.toArray(),
      db.photos.where('actionId').notEqual('').toArray(),
    ])
    return { actions, visits, stores, photos }
  })
  const [status, setStatus] = useState<ActionStatus | null>(null)
  const [overdueOnly, setOverdueOnly] = useState(mode === 'overdue')
  const [open, setOpen] = useState(mode === 'id' ? targetId ?? '' : '')
  if (!data) return null
  const { actions, visits, stores, photos } = data

  const target = mode === 'id' ? actions.find(a => a.id === targetId) : undefined
  const tab = status ?? target?.status ?? 'Open'
  const shown = actions.filter(a => (overdueOnly ? isOverdue(a) : a.status === tab)).sort(sortActions)
  const overdueCount = actions.filter(a => isOverdue(a)).length

  const update = (a: Action, patch: Partial<Action>) => run(async () => { await db.actions.update(a.id, patch) })
  const setActionStatus = (a: Action, next: ActionStatus) => {
    update(a, { status: next, completionDate: next === 'Completed' ? a.completionDate || localDate() : '' })
    setStatus(next)
    setOverdueOnly(false)
    toast(`Marked ${next}`)
  }
  const addEvidence = async (a: Action, files: File[]) => {
    for (const f of files) {
      try {
        await addPhoto(await preparePhoto(f, { visitId: a.visitId, observationId: a.observationId, actionId: a.id }))
      } catch (e) {
        toast(errorMessage(e), true)
      }
    }
  }

  return (
    <>
      <Header title="Action Tracker" />
      <main>
        <div className="tabs">
          {ACTION_STATUSES.map(s => (
            <button key={s} className={!overdueOnly && tab === s ? 'on' : ''} onClick={() => { setStatus(s); setOverdueOnly(false) }}>
              {s.toUpperCase()} <small>{actions.filter(a => a.status === s).length}</small>
            </button>
          ))}
        </div>
        <button className={`btn small wide ${overdueOnly ? 'danger-solid' : 'outline'}`} aria-pressed={overdueOnly}
          onClick={() => setOverdueOnly(v => !v)}>Overdue only ({overdueCount})</button>

        {!shown.length && <Empty>{actions.length ? 'No actions in this list.' : 'No actions yet. They appear here when you record a next step.'}</Empty>}
        {shown.map(a => {
          const visit = visits.find(v => v.id === a.visitId)
          const store = stores.find(s => s.id === a.storeId)
          const evidence: Photo[] = photos.filter(p => p.actionId === a.id)
          return (
            <article className={`card ${isOverdue(a) ? 'late' : ''}`} key={a.id}>
              <div className="row between">
                <strong>{a.description || '(see visit photos)'}</strong>
                <PriorityTag value={a.priority} />
              </div>
              <p className="muted">{store?.name} · Visit {fmtDate(visit?.date ?? '')}</p>
              <p className="muted">{a.owner || 'Unassigned'} · {a.department}</p>
              <p className={isOverdue(a) ? 'overdue' : 'muted'}>
                Due {fmtDate(a.dueDate)}{isOverdue(a) && ' · OVERDUE'} · {a.status}
                {a.completionDate && ` on ${fmtDate(a.completionDate)}`}
              </p>
              {open !== a.id ? (
                <button className="btn small outline wide" onClick={() => setOpen(a.id)}>Update</button>
              ) : (
                <>
                  <h3>Status</h3>
                  <Choices options={ACTION_STATUSES} value={a.status} onPick={s => setActionStatus(a, s)} />
                  <Field label="Target date">
                    <input type="date" value={a.dueDate} onChange={e => update(a, { dueDate: e.target.value })} />
                  </Field>
                  <Field label="Responsible person">
                    <input defaultValue={a.owner} onBlur={e => update(a, { owner: e.target.value.trim() })} />
                  </Field>
                  {a.status === 'Completed' && (
                    <>
                      <Field label="Completion date">
                        <input type="date" value={a.completionDate} onChange={e => update(a, { completionDate: e.target.value })} />
                      </Field>
                      <Field label="Completion remarks">
                        <textarea rows={2} defaultValue={a.remarks} onChange={e => update(a, { remarks: e.target.value })} />
                      </Field>
                      <h3>Evidence photos (optional)</h3>
                      <PhotoButtons busy={false} onFiles={files => addEvidence(a, files)} />
                      <div className="thumbs">
                        {evidence.map(p => (
                          <Thumb key={p.id} blob={p.blob} onRemove={() => {
                            if (confirm('Remove this evidence photo?')) run(() => db.photos.delete(p.id))
                          }} />
                        ))}
                      </div>
                    </>
                  )}
                  <div className="row">
                    <button className="btn small ghost grow" onClick={() => go(`summary/${a.visitId}`)}>Open visit</button>
                    <button className="btn small navy grow" onClick={() => setOpen('')}>Done</button>
                  </div>
                </>
              )}
            </article>
          )
        })}
      </main>
    </>
  )
}
