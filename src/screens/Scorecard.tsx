import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { go } from '../lib/router'
import { SCORE_AREAS, SCORE_NOTE, scoreOf } from '../lib/score'
import { run, toast } from '../lib/toast'
import { RATINGS, type Rating, type Visit } from '../lib/types'
import { Empty, Field, Header } from '../ui'

export default function Scorecard({ id }: { id: string }) {
  const visit = useLiveQuery(async () => (await db.visits.get(id)) ?? null, [id])
  if (visit === undefined) return null
  if (!visit) return <main><Empty>This visit no longer exists.</Empty></main>
  const score = scoreOf(visit)
  const back = `${visit.status === 'Completed' ? 'summary' : 'visit'}/${id}`

  // Each tap and each keystroke is saved at once.
  const save = (change: (v: Visit) => void) => run(() => db.visits.where('id').equals(id).modify(change))
  const rate = (area: string, rating: Rating) => save(v => {
    const ratings = { ...v.ratings }
    if (ratings[area] === rating) delete ratings[area]
    else ratings[area] = rating
    v.ratings = ratings
  })
  const text = (key: 'highlights' | 'closingComment' | 'acknowledgedBy', label: string, rows: number) => (
    <Field label={label}>
      {rows > 1
        ? <textarea rows={rows} defaultValue={visit[key]} onChange={e => save(v => { v[key] = e.target.value })} />
        : <input defaultValue={visit[key]} onChange={e => save(v => { v[key] = e.target.value })} />}
    </Field>
  )

  return (
    <>
      <Header title="Scorecard & Closing" back={back} />
      <main>
        <div className="score-head">
          <b>{score ? `${score.percent}%` : '—'}</b>
          <span>{score ? `${score.rated.length} of ${SCORE_AREAS.length} areas rated` : 'Not rated yet'}</span>
        </div>
        <p className="muted">Rate what you saw. Skip areas you did not check. Tap again to clear.</p>
        {SCORE_AREAS.map(area => (
          <fieldset className="rating" key={area}>
            <legend>{area}</legend>
            {RATINGS.map(r => (
              <button type="button" key={r} className={`${r} ${visit.ratings?.[area] === r ? 'on' : ''}`}
                aria-pressed={visit.ratings?.[area] === r} onClick={() => rate(area, r)}>{r}</button>
            ))}
          </fieldset>
        ))}
        <p className="muted">{SCORE_NOTE}</p>

        <h2>Closing review</h2>
        {text('highlights', 'What went well', 3)}
        {text('closingComment', 'Overall comment from HQ', 3)}
        {text('acknowledgedBy', 'Reviewed with (store manager name)', 1)}
        <button className="btn navy big wide" onClick={() => { toast('Scorecard saved ✓'); go(back) }}>Done</button>
      </main>
    </>
  )
}
