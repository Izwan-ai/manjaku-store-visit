import { db } from '../lib/db'
import type { Visit } from '../lib/types'

export interface Card { visit: Visit; store: string; code: string; region: string; observations: number; actions: number }

export async function loadVisitCards(): Promise<Card[]> {
  const [visits, stores, observations, actions] = await Promise.all([
    db.visits.toArray(), db.stores.toArray(), db.observations.toArray(), db.actions.toArray(),
  ])
  return visits
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map(visit => {
      const s = stores.find(x => x.id === visit.storeId)
      return {
        visit,
        store: s?.name ?? 'Unknown store',
        code: s?.code ?? '',
        region: s?.region ?? '',
        observations: observations.filter(o => o.visitId === visit.id).length,
        actions: actions.filter(a => a.visitId === visit.id).length,
      }
    })
}
