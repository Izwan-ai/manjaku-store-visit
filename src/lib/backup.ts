import JSZip from 'jszip'
import { db, getSettings, updateSettings } from './db'
import {
  ACTION_STATUSES, CATEGORIES, DEPARTMENTS, PRIORITIES, RECORD_TYPES,
  type Action, type Observation, type Photo, type Settings, type Store, type Visit,
} from './types'
import { localDate } from './util'

const FORMAT = 'manjaku-store-visit-backup'
type PhotoMeta = Omit<Photo, 'blob'> & { file: string }
interface Data {
  stores: Store[]
  visits: Visit[]
  observations: Observation[]
  actions: Action[]
  photos: PhotoMeta[]
}

export async function createBackup(): Promise<{ blob: Blob; name: string }> {
  const [stores, visits, observations, actions, photos, drafts, settings] = await db.transaction(
    'r', [db.stores, db.visits, db.observations, db.actions, db.photos, db.drafts, db.settings],
    () => Promise.all([
      db.stores.toArray(), db.visits.toArray(), db.observations.toArray(), db.actions.toArray(),
      db.photos.toArray(), db.drafts.toArray(), getSettings(),
    ]),
  )
  const unsaved = new Set(drafts.flatMap(d => d.addedPhotoIds))
  const saved = new Set(observations.map(o => o.id))
  const zip = new JSZip()
  const meta: PhotoMeta[] = []
  for (const { blob, ...p } of photos) {
    if (unsaved.has(p.id) || !saved.has(p.observationId)) continue
    const file = `photos/${p.id}.jpg`
    zip.file(file, await blob.arrayBuffer(), { compression: 'STORE' })
    meta.push({ ...p, file })
  }
  const data: Data = { stores, visits, observations, actions, photos: meta }
  zip.file('data.json', JSON.stringify({
    format: FORMAT, version: 1, createdAt: new Date().toISOString(),
    settings: { visitTarget: settings.visitTarget, reportingYear: settings.reportingYear },
    ...data,
  }), { compression: 'DEFLATE' })
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip' })
  return { blob, name: `Manjaku_Store_Visit_Backup_${localDate().replaceAll('-', '')}.zip` }
}

export const markBackedUp = () =>
  updateSettings({ lastBackupDate: new Date().toISOString(), completedSinceBackup: 0 })

export interface Backup {
  createdAt: string
  settings: Pick<Settings, 'visitTarget' | 'reportingYear'>
  data: Omit<Data, 'photos'>
  photos: Photo[]
}

const bad = (why: string): never => {
  throw new Error(`This is not a valid backup file (${why}). Nothing was changed.`)
}

type Row = Record<string, unknown>
function check(list: unknown, label: string, strings: string[], oneOf: Record<string, readonly string[]> = {}): Row[] {
  if (!Array.isArray(list)) return bad(`${label} missing`)
  const ids = new Set<string>()
  for (const row of list as Row[]) {
    if (!row || typeof row !== 'object') bad(`${label} damaged`)
    for (const f of ['id', ...strings]) if (typeof row[f] !== 'string') bad(`${label}: ${f} missing`)
    for (const [f, allowed] of Object.entries(oneOf))
      if (!allowed.includes(row[f] as string)) bad(`${label}: unknown ${f}`)
    if (!row.id || ids.has(row.id as string)) bad(`${label}: repeated record`)
    ids.add(row.id as string)
  }
  return list as Row[]
}

/** Reads and fully validates a backup before anything on the phone is touched. */
export async function readBackup(file: Blob): Promise<Backup> {
  let zip: JSZip
  try { zip = await JSZip.loadAsync(await file.arrayBuffer()) } catch { return bad('not a readable ZIP') }
  const entry = zip.file('data.json') ?? bad('data.json missing')
  let json: Row
  try { json = JSON.parse(await entry.async('string')) } catch { return bad('data is damaged') }
  if (json?.format !== FORMAT || json.version !== 1) bad('unknown format')

  const stores = check(json.stores, 'stores', ['name', 'code', 'region', 'location'])
  const visits = check(json.visits, 'visits', ['storeId', 'date', 'startTime', 'endTime', 'purpose', 'createdAt'],
    { status: ['In Progress', 'Completed'] })
  for (const v of visits) {
    for (const k of ['highlights', 'closingComment', 'acknowledgedBy'])
      if (v[k] !== undefined && typeof v[k] !== 'string') bad(`visits: ${k} damaged`)
    if (v.ratings !== undefined && (typeof v.ratings !== 'object' || v.ratings === null)) bad('visits: ratings damaged')
  }
  const observations = check(json.observations, 'observations', ['visitId', 'description', 'nextStep', 'createdAt'],
    { category: CATEGORIES, type: RECORD_TYPES })
  const actions = check(json.actions, 'actions',
    ['observationId', 'visitId', 'storeId', 'description', 'owner', 'dueDate', 'completionDate', 'remarks', 'createdAt'],
    { status: ACTION_STATUSES, priority: PRIORITIES, department: DEPARTMENTS })
  const meta = check(json.photos, 'photos',
    ['visitId', 'observationId', 'actionId', 'file', 'fileName', 'type', 'capturedAt'])

  const has = (list: Row[]) => new Set(list.map(r => r.id as string))
  const [s, v, o, a] = [has(stores), has(visits), has(observations), has(actions)]
  if (visits.some(x => !s.has(x.storeId as string) || !Array.isArray(x.participants))) bad('visit links broken')
  if (observations.some(x => !v.has(x.visitId as string))) bad('observation links broken')
  if (actions.some(x => !o.has(x.observationId as string) || !v.has(x.visitId as string) || !s.has(x.storeId as string)))
    bad('action links broken')
  if (meta.some(x => !o.has(x.observationId as string) || !v.has(x.visitId as string) ||
    (x.actionId !== '' && !a.has(x.actionId as string)))) bad('photo links broken')

  const photos: Photo[] = []
  for (const { file: path, ...p } of meta as unknown as PhotoMeta[]) {
    const img = zip.file(path) ?? bad('a photograph is missing')
    let bytes: ArrayBuffer
    try { bytes = await img.async('arraybuffer') } catch { return bad('a photograph is damaged') }
    photos.push({ ...p, blob: new Blob([bytes], { type: p.type }) })
  }

  const settings = (json.settings ?? {}) as Partial<Settings>
  return {
    createdAt: String(json.createdAt ?? ''),
    settings: {
      visitTarget: Number(settings.visitTarget) || 56,
      reportingYear: Number(settings.reportingYear) || 2027,
    },
    data: { stores, visits, observations, actions } as unknown as Backup['data'],
    photos,
  }
}

/** All-or-nothing: if any step fails the phone keeps exactly what it had. */
export async function restoreBackup(backup: Backup, mode: 'merge' | 'replace') {
  const tables = [db.stores, db.visits, db.observations, db.actions, db.photos, db.drafts, db.reports, db.settings]
  return db.transaction('rw', tables, async () => {
    if (mode === 'replace') {
      await Promise.all([db.stores, db.visits, db.observations, db.actions, db.photos, db.drafts, db.reports]
        .map(t => t.clear()))
      await updateSettings({ ...backup.settings, completedSinceBackup: 0 })
    }
    else if (!(await db.settings.get('main'))) {
      await updateSettings(backup.settings)
    }
    const { data } = backup
    // The same store may exist here under a different ID (for example, imported from CSV on a new phone).
    const existing = await db.stores.toArray()
    const norm = (x: string) => x.trim().toLowerCase()
    const remap = new Map<string, string>()
    for (const store of data.stores) {
      const match = existing.find(e => e.id === store.id) ??
        existing.find(e => store.code && e.code ? norm(e.code) === norm(store.code) : norm(e.name) === norm(store.name))
      if (match) remap.set(store.id, match.id)
      else await db.stores.add(store)
    }
    const fix = <T extends { storeId: string }>(r: T): T => ({ ...r, storeId: remap.get(r.storeId) ?? r.storeId })

    // Records already on the phone (same ID) are left as they are, so nothing is duplicated.
    let added = 0
    const addMissing = async (table: (typeof tables)[number], rows: { id: string }[]) => {
      const t = table as unknown as import('dexie').Table<{ id: string }, string>
      const found = await t.bulkGet(rows.map(r => r.id))
      const fresh = rows.filter((_, i) => !found[i])
      await t.bulkAdd(fresh)
      return fresh.length
    }
    added += await addMissing(db.visits, data.visits.map(fix))
    await addMissing(db.observations, data.observations)
    await addMissing(db.actions, data.actions.map(fix))
    await addMissing(db.photos, backup.photos)
    return { addedVisits: added }
  })
}
