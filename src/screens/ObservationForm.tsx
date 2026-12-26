import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { db, discardDraft, draftKey, saveObservation } from '../lib/db'
import { preparePhoto } from '../lib/image'
import { go } from '../lib/router'
import { askPersistence, run, toast } from '../lib/toast'
import {
  CATEGORIES, DEPARTMENTS, PRIORITIES, RECORD_TYPES, type Category, type Department, type ObservationDraft,
} from '../lib/types'
import { addDays, errorMessage, uid } from '../lib/util'
import { Choices, Empty, Field, Header, PhotoButtons, Thumb } from '../ui'

async function initialDraft(visitId: string, observationId?: string) {
  const stored = await db.drafts.get(draftKey(visitId, observationId))
  if (stored) {
    const { id: _key, ...draft } = stored
    void _key
    return { draft, restored: true }
  }
  const blank: ObservationDraft = {
    visitId, observationId: uid(), isNew: true, category: '', type: 'Observation', description: '',
    wantsNextStep: false, nextStep: '', owner: '', department: 'Store Operations', priority: 'Medium',
    dueDate: '', addedPhotoIds: [], removedPhotoIds: [],
  }
  if (!observationId) return { draft: blank, restored: false }
  const o = await db.observations.get(observationId)
  if (!o) return null
  const a = await db.actions.where('observationId').equals(o.id).first()
  const draft: ObservationDraft = {
    ...blank,
    observationId: o.id, isNew: false, category: o.category, type: o.type, description: o.description,
    wantsNextStep: o.type !== 'Action' && !!a,
    nextStep: o.nextStep, owner: a?.owner ?? '', department: a?.department ?? blank.department,
    priority: a?.priority ?? 'Medium', dueDate: a?.dueDate ?? '',
  }
  return { draft, restored: false }
}

export default function ObservationLoader({ visitId, observationId }: { visitId: string; observationId?: string }) {
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof initialDraft>>>()
  useEffect(() => {
    let live = true
    run(async () => {
      const result = (await db.visits.get(visitId)) ? await initialDraft(visitId, observationId) : null
      if (live) setLoaded(result)
    })
    return () => { live = false }
  }, [visitId, observationId])
  if (loaded === undefined) return null
  if (!loaded) return <main><Empty>This record no longer exists.</Empty></main>
  return <ObservationForm key={loaded.draft.observationId} initial={loaded.draft} restored={loaded.restored} />
}

function ObservationForm({ initial, restored }: { initial: ObservationDraft; restored: boolean }) {
  const [d, setD] = useState(initial)
  const [busy, setBusy] = useState(false)
  const dirty = useRef(false)
  const closed = useRef(false)
  const key = draftKey(initial.visitId, initial.isNew ? undefined : initial.observationId)

  const change = (patch: Partial<ObservationDraft>) => {
    dirty.current = true
    setD(v => ({ ...v, ...patch }))
  }
  // Every change is saved as a draft, so nothing is lost if the phone closes the app mid-entry.
  useEffect(() => {
    if (dirty.current && !closed.current) db.drafts.put({ ...d, id: key }).catch(e => toast(errorMessage(e), true))
  }, [d, key])

  const stored = useLiveQuery(
    () => db.photos.where('observationId').equals(d.observationId).sortBy('capturedAt'), [d.observationId])
  const photos = (stored ?? []).filter(p => !p.actionId && !d.removedPhotoIds.includes(p.id))
  const owners = useLiveQuery(async () =>
    [...new Set((await db.actions.toArray()).map(a => a.owner).filter(Boolean))].sort())

  const needsAction = d.type === 'Action' || d.wantsNextStep
  const back = `visit/${d.visitId}`

  const addFiles = async (files: File[]) => {
    setBusy(true)
    dirty.current = true
    let added = d
    for (const file of files) {
      try {
        const photo = await preparePhoto(file, { visitId: d.visitId, observationId: d.observationId, actionId: '' })
        added = { ...added, addedPhotoIds: [...added.addedPhotoIds, photo.id] }
        await db.transaction('rw', db.photos, db.drafts, async () => {
          await db.photos.add(photo)
          await db.drafts.put({ ...added, id: key })
        })
        const ids = added.addedPhotoIds
        setD(v => ({ ...v, addedPhotoIds: ids }))
      } catch (e) {
        toast(errorMessage(e), true)
      }
    }
    setBusy(false)
  }

  const save = async () => {
    if (!d.category) return toast('Please choose a category.', true)
    if (!d.description.trim() && !photos.length) return toast('Add a photo or a short note first.', true)
    if (needsAction && !d.nextStep.trim() && !d.description.trim()) return toast('Please describe the next step.', true)
    setBusy(true)
    closed.current = true
    try {
      await saveObservation(d)
      askPersistence()
      toast('Observation saved ✓')
      go(back, true)
    } catch (e) {
      closed.current = false
      setBusy(false)
      toast(errorMessage(e), true)
    }
  }

  const cancel = () => run(async () => {
    const changed = dirty.current || restored
    if (changed && !confirm('Discard this entry? Unsaved changes will be lost.')) return
    closed.current = true
    await discardDraft({ ...d, id: key })
    go(back, true)
  })

  return (
    <>
      <Header title={d.isNew ? 'Add Observation' : 'Edit Observation'} back={back} />
      <main>
        {restored && <p className="note">Your unsaved entry was restored.</p>}

        <PhotoButtons onFiles={addFiles} busy={busy} />
        {busy && <p className="muted">Processing…</p>}
        {photos.length > 0 && (
          <div className="thumbs">
            {photos.map(p => (
              <Thumb key={p.id} blob={p.blob}
                onRemove={() => change({ removedPhotoIds: [...d.removedPhotoIds, p.id] })} />
            ))}
          </div>
        )}

        <Field label="Category">
          <select value={d.category} onChange={e => change({ category: e.target.value as Category })}>
            <option value="" disabled>Choose a category…</option>
            {CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </Field>

        <h2>Record type</h2>
        <Choices options={RECORD_TYPES} value={d.type} onPick={type => change({ type })} />

        <Field label="Observation / notes">
          <textarea rows={4} value={d.description} placeholder="Type, or use your keyboard’s microphone"
            onChange={e => change({ description: e.target.value })} />
        </Field>

        {d.type !== 'Action' && (
          <label className="check">
            <input type="checkbox" checked={d.wantsNextStep} onChange={e => change({ wantsNextStep: e.target.checked })} />
            Add a next step (follow-up needed)
          </label>
        )}

        {needsAction && (
          <div className="card">
            <Field label="Next step / required action">
              <textarea rows={2} value={d.nextStep} placeholder="Leave blank to use the note above"
                onChange={e => change({ nextStep: e.target.value })} />
            </Field>
            <Field label="Responsible person">
              <input list="owners" value={d.owner} onChange={e => change({ owner: e.target.value })} />
              <datalist id="owners">{owners?.map(n => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label="Department">
              <select value={d.department} onChange={e => change({ department: e.target.value as Department })}>
                {DEPARTMENTS.map(x => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <h3>Priority</h3>
            <Choices options={PRIORITIES} value={d.priority} onPick={priority => change({ priority })} />
            <Field label="Target completion date">
              <input type="date" value={d.dueDate} onChange={e => change({ dueDate: e.target.value })} />
            </Field>
            <div className="choices">
              {[[7, '1 week'], [14, '2 weeks'], [30, '30 days']].map(([days, label]) => (
                <button key={label} type="button" className={d.dueDate === addDays(days as number) ? 'on' : ''}
                  onClick={() => change({ dueDate: addDays(days as number) })}>{label}</button>
              ))}
            </div>
          </div>
        )}

        <button className="btn primary huge" onClick={save} disabled={busy}>SAVE OBSERVATION</button>
        <button className="btn ghost wide" onClick={cancel} disabled={busy}>Cancel</button>
      </main>
    </>
  )
}
