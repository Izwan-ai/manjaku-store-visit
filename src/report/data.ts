import { db, getSettings, type VisitBundle } from '../lib/db'
import { scoreOf } from '../lib/score'
import {
  ACTION_STATUSES, CATEGORIES, DEPARTMENTS, PRIORITIES, RECORD_TYPES,
  type Action, type Observation, type Store, type Visit,
} from '../lib/types'
import { fmtDate, isOverdue, MONTHS, plural, sortActions } from '../lib/util'

export type Bar = [label: string, value: number]

const tally = <T>(items: T[], keys: readonly string[], keyOf: (t: T) => string): Bar[] =>
  keys.map(k => [k, items.filter(i => keyOf(i) === k).length])

const top = (bars: Bar[], n = 10): Bar[] =>
  bars.filter(b => b[1] > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n)

export interface OverallInput {
  year: number
  target: number
  stores: Store[]
  visits: Visit[]
  observations: Observation[]
  actions: Action[]
  today?: string
}

export function analyse({ year, target, stores, visits, observations, actions, today }: OverallInput) {
  const inYear = visits.filter(v => v.date.startsWith(`${year}-`))
  const ids = new Set(inYear.map(v => v.id))
  const obs = observations.filter(o => ids.has(o.visitId))
  const acts = actions.filter(a => ids.has(a.visitId))
  const completedVisits = inYear.filter(v => v.status === 'Completed')
  const outstanding = acts.filter(a => a.status !== 'Completed')
  const overdue = outstanding.filter(a => isOverdue(a, today)).sort(sortActions)
  const done = acts.length - outstanding.length
  const storeName = (id: string) => {
    const s = stores.find(x => x.id === id)
    return s ? (s.code ? `${s.name} (${s.code})` : s.name) : 'Unknown store'
  }

  // Same store + same category on two or more different visits. Decisions are not "issues".
  const groups = new Map<string, { storeId: string; category: string; visits: Set<string>; count: number }>()
  for (const o of obs) {
    if (o.type === 'Management Decision') continue
    const storeId = inYear.find(v => v.id === o.visitId)!.storeId
    const k = `${storeId}|${o.category}`
    const g = groups.get(k) ?? { storeId, category: o.category, visits: new Set<string>(), count: 0 }
    g.visits.add(o.visitId)
    g.count++
    groups.set(k, g)
  }
  const repeated = [...groups.values()]
    .filter(g => g.visits.size >= 2)
    .sort((a, b) => b.visits.size - a.visits.size || b.count - a.count)
    .map(g => ({ store: storeName(g.storeId), category: g.category, visits: g.visits.size, count: g.count }))

  const storeIds = [...new Set(inYear.map(v => v.storeId))]
  const visitedIds = new Set(completedVisits.map(v => v.storeId))
  const regions = [...new Set(stores.map(s => s.region || 'No region'))].sort()
  const coverage = regions.map(region => {
    const list = stores.filter(s => (s.region || 'No region') === region)
    return { region, visited: list.filter(s => visitedIds.has(s.id)).length, total: list.length }
  })
  // Latest scored visit for each store, lowest first so weak stores are seen first.
  const storeScores = storeIds.flatMap(id => {
    const scored = completedVisits.filter(v => v.storeId === id && scoreOf(v))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    if (!scored.length) return []
    return [{
      store: storeName(id), date: scored[0].date, percent: scoreOf(scored[0])!.percent,
      previous: scored[1] ? scoreOf(scored[1])!.percent : null,
    }]
  }).sort((a, b) => a.percent - b.percent)
  return {
    year,
    target,
    coverage,
    storesVisited: coverage.reduce((n, c) => n + c.visited, 0),
    storeCount: stores.length,
    storeScores,
    completed: completedVisits.length,
    unfinished: inYear.length - completedVisits.length,
    remaining: Math.max(0, target - completedVisits.length),
    observations: obs.length,
    actions: acts.length,
    open: acts.filter(a => a.status === 'Open').length,
    inProgress: acts.filter(a => a.status === 'In Progress').length,
    done,
    overdue,
    closureRate: acts.length ? Math.round((done / acts.length) * 100) : null,
    byMonth: MONTHS.map((m, i): Bar => [m, completedVisits.filter(v => Number(v.date.slice(5, 7)) === i + 1).length]),
    byCategory: tally(obs, CATEGORIES, o => o.category),
    byDepartment: tally(acts, DEPARTMENTS, a => a.department),
    byStatus: tally(acts, ACTION_STATUSES, a => a.status),
    overdueByDepartment: tally(overdue, DEPARTMENTS, a => a.department),
    overdueByPriority: tally(overdue, PRIORITIES, a => a.priority),
    storesOutstanding: top(storeIds.map((id): Bar => [storeName(id), outstanding.filter(a => a.storeId === id).length])),
    topCategories: top(tally(obs, CATEGORIES, o => o.category), 3),
    topDepartments: top(tally(outstanding, DEPARTMENTS, a => a.department), 3),
    repeated,
    storeName,
    visitDate: (id: string) => inYear.find(v => v.id === id)?.date ?? '',
  }
}
export type Overall = ReturnType<typeof analyse>

export async function loadOverall(year: number): Promise<Overall> {
  const [stores, visits, observations, actions, settings] = await Promise.all([
    db.stores.toArray(), db.visits.toArray(), db.observations.toArray(), db.actions.toArray(), getSettings(),
  ])
  return analyse({ year, target: settings.visitTarget, stores, visits, observations, actions })
}

export function insights(o: Overall): { title: string; lines: string[] }[] {
  const none = 'Insufficient data.'
  return [
    { title: 'Most common observation categories', lines: o.topCategories.map(([k, n]) => `${k}: ${n}`) },
    {
      title: 'Repeated issues (same store and category on different visits)',
      lines: o.repeated.length
        ? o.repeated.slice(0, 10).map(r => `${r.store} – ${r.category}: ${plural(r.visits, 'visit')}, ${plural(r.count, 'record')}`)
        : o.completed + o.unfinished >= 2 ? ['No repeated issues recorded.'] : [],
    },
    { title: 'Departments with the most outstanding actions', lines: o.topDepartments.map(([k, n]) => `${k}: ${n}`) },
    {
      title: 'Overdue actions',
      lines: o.overdue.length
        ? [plural(o.overdue.length, 'action') + ' overdue (listed in the report).']
        : o.actions ? ['No actions are overdue.'] : [],
    },
    {
      title: 'Action closure rate',
      lines: o.closureRate === null ? [] : [`${o.closureRate}% (${o.done} of ${o.actions} completed)`],
    },
  ].map(s => ({ ...s, lines: s.lines.length ? s.lines : [none] }))
}

const join = (list: string[]) =>
  list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`

/** Plain sentences built only from what was recorded. */
export function visitSummary({ visit, store, observations, actions, photos }: VisitBundle) {
  const counts = RECORD_TYPES.map(t => observations.filter(o => o.type === t).length)
  const decisions = observations.filter(o => o.type === 'Management Decision')
  const categories = top(tally(observations, CATEGORIES, o => o.category), 3)
  const outstanding = actions.filter(a => a.status !== 'Completed')
  const high = outstanding.filter(a => a.priority === 'High').length
  const score = scoreOf(visit)
  const sentences = [
    `${store.name}${store.code ? ` (${store.code})` : ''} was visited on ${fmtDate(visit.date)} for ${visit.purpose}` +
    `${visit.participants.length ? `, attended by ${join(visit.participants)}` : ''}.`,
    observations.length
      ? `${plural(observations.length, 'item was', 'items were')} recorded` +
      ` (${plural(counts[0], 'observation')}, ${plural(counts[1], 'management decision')}, ${plural(counts[2], 'action')})` +
      ` with ${plural(photos.length, 'photograph')}.`
      : 'No observations were recorded.',
    score ? `Store score: ${score.percent}% across ${plural(score.rated.length, 'area')}` +
      `${score.critical.length ? `; critical: ${join(score.critical)}` : ''}.` : '',
    categories.length ? `Main areas: ${join(categories.map(([k, n]) => `${k} (${n})`))}.` : '',
    actions.length
      ? `${plural(actions.length, 'next step')} assigned; ${outstanding.length} outstanding` +
      `${high ? `, of which ${high} high priority` : ''}.`
      : 'No follow-up actions were assigned.',
  ]
  return { text: sentences.filter(Boolean).join(' '), decisions, outstanding: [...outstanding].sort(sortActions) }
}

export function visitEmail(b: VisitBundle) {
  const { visit, store, observations, actions } = b
  const s = visitSummary(b)
  const short = (t: string) => (t.length > 140 ? `${t.slice(0, 137)}...` : t)
  const section = (title: string, lines: string[]) =>
    `${title}\n${lines.length ? lines.slice(0, 10).map(l => `- ${short(l)}`).join('\n') : '- None recorded'}` +
    `${lines.length > 10 ? `\n- ...and ${lines.length - 10} more (see PDF)` : ''}`
  return {
    subject: `Store Visit Report – ${store.name} – ${fmtDate(visit.date)}`,
    body: [
      `VISIT OVERVIEW\nStore: ${store.name}${store.code ? ` (${store.code})` : ''}\nDate: ${fmtDate(visit.date)}\n` +
      `Participants: ${visit.participants.join(', ') || '—'}\nPurpose: ${visit.purpose}`,
      `EXECUTIVE SUMMARY\n${s.text}`,
      section('KEY FINDINGS', observations.filter(o => o.type !== 'Management Decision')
        .map(o => `${o.category}: ${o.description || '(photo only)'}`)),
      section('MANAGEMENT DECISIONS', s.decisions.map(o => o.description || o.category)),
      section('NEXT STEPS', [...actions].sort(sortActions).map(a =>
        `${a.description || '(see PDF)'} — ${a.owner || 'Unassigned'}, ${a.department}, due ${fmtDate(a.dueDate)} (${a.status})`)),
      ...(visit.highlights ? [`WHAT WENT WELL\n${visit.highlights}`] : []),
      `Outstanding actions: ${s.outstanding.length}`,
      ...(b.history.outstanding.length ? [`Still open from earlier visits: ${b.history.outstanding.length}`] : []),
    ].join('\n\n'),
  }
}

export function overallEmail(o: Overall) {
  return {
    subject: `Overall Store Visit Report – ${o.year}`,
    body: [
      `MANAGEMENT OVERVIEW\nVisits completed: ${o.completed} of ${o.target}\nRemaining: ${o.remaining}\n` +
      `Observations: ${o.observations}\nAction items: ${o.actions}\nOpen: ${o.open}\nIn progress: ${o.inProgress}\n` +
      `Completed: ${o.done}\nOverdue: ${o.overdue.length}\nStores visited: ${o.storesVisited} of ${o.storeCount}`,
      ...insights(o).map(s => `${s.title.toUpperCase()}\n${s.lines.map(l => `- ${l}`).join('\n')}`),
    ].join('\n\n'),
  }
}
