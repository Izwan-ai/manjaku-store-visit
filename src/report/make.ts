import { loadVisit, storeReport } from '../lib/db'
import { uid } from '../lib/util'
import { loadOverall, overallEmail, visitEmail } from './data'

// The PDF library is loaded only when a report is made, so the app opens quickly.
export async function makeVisitReport(visitId: string): Promise<string> {
  const bundle = await loadVisit(visitId)
  if (!bundle) throw new Error('This visit no longer exists.')
  const { visitPdf } = await import('./pdf')
  const { blob, name } = await visitPdf(bundle)
  const id = uid()
  await storeReport({ id, visitId, year: Number(bundle.visit.date.slice(0, 4)), name, blob, createdAt: new Date().toISOString(), ...visitEmail(bundle) })
  return id
}

export async function makeOverallReport(year: number): Promise<string> {
  const data = await loadOverall(year)
  const { overallPdf } = await import('./pdf')
  const { blob, name } = await overallPdf(data)
  const id = uid()
  await storeReport({ id, visitId: '', year, name, blob, createdAt: new Date().toISOString(), ...overallEmail(data) })
  return id
}
