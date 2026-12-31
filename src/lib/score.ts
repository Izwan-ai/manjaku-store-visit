import { CATEGORIES, type Rating, type Visit } from './types'

/** "Management / Others" is not an area of the store, so it is not scored. */
export const SCORE_AREAS = CATEGORIES.filter(c => c !== 'Management / Others')
const POINTS: Record<Rating, number> = { Good: 100, Attention: 50, Critical: 0 }

/** Average of the rated areas only; null when nothing was rated. */
export function scoreOf(visit: Pick<Visit, 'ratings'>) {
  const rated = SCORE_AREAS.flatMap(area => {
    const rating = visit.ratings?.[area]
    return rating && rating in POINTS ? [{ area, rating }] : []
  })
  if (!rated.length) return null
  return {
    percent: Math.round(rated.reduce((n, r) => n + POINTS[r.rating], 0) / rated.length),
    rated,
    critical: rated.filter(r => r.rating === 'Critical').map(r => r.area),
  }
}

export const SCORE_NOTE = 'Good = 100, Attention = 50, Critical = 0, averaged over the areas rated.'
