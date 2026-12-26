import { go } from '../lib/router'
import { fmtDate, plural } from '../lib/util'
import type { Card } from './visitCards'

export const VisitCard = ({ card }: { card: Card }) => (
  <button className="card tap" onClick={() => go(`${card.visit.status === 'Completed' ? 'summary' : 'visit'}/${card.visit.id}`)}>
    <span className="row between">
      <strong>{card.store}</strong>
      <span className={`tag ${card.visit.status === 'Completed' ? 'done' : 'progress'}`}>{card.visit.status}</span>
    </span>
    <span className="muted">
      {fmtDate(card.visit.date)} · {plural(card.observations, 'observation')} · {plural(card.actions, 'action')}
    </span>
  </button>
)
