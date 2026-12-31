import Dexie, { type EntityTable } from 'dexie'
import type {
  Action, Observation, ObservationDraft, Photo, SavedReport, Settings, Store, Visit,
} from './types'
import { localDate, sortActions, uid } from './util'

export type DraftRow = ObservationDraft & { id: string }

export const db = new Dexie('manjaku-store-visit') as Dexie & {
  stores: EntityTable<Store, 'id'>
  visits: EntityTable<Visit, 'id'>
  observations: EntityTable<Observation, 'id'>
  actions: EntityTable<Action, 'id'>
  photos: EntityTable<Photo, 'id'>
  settings: EntityTable<Settings, 'id'>
  drafts: EntityTable<DraftRow, 'id'>
  reports: EntityTable<SavedReport, 'id'>
}

// Records on users' phones live here. Never rename the database or edit version(1) after release:
// add db.version(2) with an upgrade step, and run `npm run test:upgrade` before publishing.
db.version(1).stores({
  stores: 'id, name, code',
  visits: 'id, storeId, date, status',
  observations: 'id, visitId',
  actions: 'id, visitId, storeId, observationId, status',
  photos: 'id, visitId, observationId, actionId',
  settings: 'id',
  drafts: 'id, visitId',
  reports: 'id, visitId',
})

// Version 2 changes no tables. It moves phones still on the old default target of 30 to 56, once.
db.version(2).upgrade(tx => tx.table('settings').toCollection().modify((s: Settings) => {
  if (s.visitTarget === 30) s.visitTarget = 56
}))

export const DEFAULT_SETTINGS: Settings = {
  id: 'main', visitTarget: 56, reportingYear: 2027, lastBackupDate: '', completedSinceBackup: 0,
}

export const getSettings = async (): Promise<Settings> =>
  (await db.settings.get('main')) ?? DEFAULT_SETTINGS

export const updateSettings = (patch: Partial<Settings>) =>
  db.transaction('rw', db.settings, async () => {
    await db.settings.put({ ...(await getSettings()), ...patch, id: 'main' })
  })

/** Draft key: one draft per visit for new entries, one per observation when editing. */
export const draftKey = (visitId: string, observationId?: string) => observationId || `new:${visitId}`

export async function saveObservation(draft: ObservationDraft): Promise<void> {
  await db.transaction('rw', [db.visits, db.observations, db.actions, db.photos, db.drafts], async () => {
    const visit = await db.visits.get(draft.visitId)
    if (!visit) throw new Error('This visit no longer exists.')
    if (!draft.category) throw new Error('Please choose a category.')
    const existing = await db.observations.get(draft.observationId)
    const needsAction = draft.type === 'Action' || draft.wantsNextStep
    const nextStep = needsAction ? draft.nextStep.trim() || draft.description.trim() : ''

    await db.observations.put({
      id: draft.observationId,
      visitId: visit.id,
      category: draft.category,
      type: draft.type,
      description: draft.description.trim(),
      nextStep,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    })

    const action = await db.actions.where('observationId').equals(draft.observationId).first()
    if (needsAction) {
      await db.actions.put({
        status: 'Open', completionDate: '', remarks: '',
        createdAt: new Date().toISOString(),
        ...action,
        id: action?.id ?? uid(),
        observationId: draft.observationId,
        visitId: visit.id,
        storeId: visit.storeId,
        description: nextStep,
        owner: draft.owner.trim(),
        department: draft.department,
        priority: draft.priority,
        dueDate: draft.dueDate,
      })
    } else if (action) {
      await db.actions.delete(action.id)
      await db.photos.where('actionId').equals(action.id).delete()
    }

    await db.photos.bulkDelete(draft.removedPhotoIds)
    await db.drafts.delete(draftKey(visit.id, draft.isNew ? undefined : draft.observationId))
  })
}

export async function discardDraft(row: DraftRow): Promise<void> {
  await db.transaction('rw', [db.drafts, db.photos], async () => {
    await db.photos.bulkDelete(row.addedPhotoIds)
    await db.drafts.delete(row.id)
  })
}

export async function deleteObservation(id: string): Promise<void> {
  await db.transaction('rw', [db.observations, db.actions, db.photos, db.drafts], async () => {
    await db.observations.delete(id)
    await db.actions.where('observationId').equals(id).delete()
    await db.photos.where('observationId').equals(id).delete()
    await db.drafts.delete(id)
  })
}

export async function deleteVisit(id: string): Promise<void> {
  await db.transaction('rw', [db.visits, db.observations, db.actions, db.photos, db.drafts, db.reports], async () => {
    await db.visits.delete(id)
    await db.observations.where('visitId').equals(id).delete()
    await db.actions.where('visitId').equals(id).delete()
    await db.photos.where('visitId').equals(id).delete()
    await db.drafts.where('visitId').equals(id).delete()
    await db.reports.where('visitId').equals(id).delete()
  })
}

export async function completeVisit(id: string): Promise<void> {
  await db.transaction('rw', [db.visits, db.settings], async () => {
    const visit = await db.visits.get(id)
    if (!visit || visit.status === 'Completed') return
    // A visit entered for an earlier day must not show a multi-day duration.
    const sameDay = localDate(new Date(visit.startTime)) === localDate()
    await db.visits.update(id, { status: 'Completed', endTime: sameDay ? new Date().toISOString() : '' })
    const s = await getSettings()
    await db.settings.put({ ...s, completedSinceBackup: s.completedSinceBackup + 1 })
  })
}

/** Keep only the newest three reports for each visit / reporting year. */
export async function storeReport(report: SavedReport): Promise<void> {
  await db.transaction('rw', db.reports, async () => {
    await db.reports.put(report)
    const same = await db.reports
      .where('visitId').equals(report.visitId)
      .filter(r => r.year === report.year)
      .toArray()
    same.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    await db.reports.bulkDelete(same.slice(3).map(r => r.id))
  })
}

/** Visits to a store before the given one (or all of them), and the actions from those visits still open. */
export async function storeHistory(storeId: string, currentVisitId?: string) {
  const all = await db.visits.where('storeId').equals(storeId).toArray()
  const current = all.find(v => v.id === currentVisitId)
  const key = (v: Visit) => `${v.date}|${v.createdAt}`
  const earlier = all.filter(v => v.id !== currentVisitId && (!current || key(v) < key(current)))
    .sort((a, b) => key(b).localeCompare(key(a)))
  const ids = new Set(earlier.map(v => v.id))
  const actions = await db.actions.where('storeId').equals(storeId).toArray()
  return {
    last: earlier[0],
    outstanding: actions.filter(a => ids.has(a.visitId) && a.status !== 'Completed').sort(sortActions),
  }
}

/** Everything belonging to one visit, for screens and reports. */
export async function loadVisit(id: string) {
  const visit = await db.visits.get(id)
  if (!visit) return null
  const [store, observations, actions, photos, drafts] = await Promise.all([
    db.stores.get(visit.storeId),
    db.observations.where('visitId').equals(id).sortBy('createdAt'),
    db.actions.where('visitId').equals(id).toArray(),
    db.photos.where('visitId').equals(id).sortBy('capturedAt'),
    db.drafts.where('visitId').equals(id).toArray(),
  ])
  const history = await storeHistory(visit.storeId, id)
  // Photos attached in an unsaved form are not part of the record yet.
  const saved = new Set(observations.map(o => o.id))
  const unsaved = new Set(drafts.flatMap(d => d.addedPhotoIds))
  return {
    visit,
    history,
    store: store ?? { id: visit.storeId, name: 'Unknown store', code: '', region: '', location: '' },
    observations,
    actions,
    photos: photos.filter(p => saved.has(p.observationId) && !unsaved.has(p.id)),
    newDraft: drafts.find(d => d.isNew),
  }
}
export type VisitBundle = NonNullable<Awaited<ReturnType<typeof loadVisit>>>
