import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from './lib/db'
import { go, useRoute } from './lib/router'
import { askPersistence, toast } from './lib/toast'
import { errorMessage } from './lib/util'
import Actions from './screens/Actions'
import ActiveVisit from './screens/ActiveVisit'
import Home from './screens/Home'
import ObservationForm from './screens/ObservationForm'
import ReportView from './screens/ReportView'
import Scorecard from './screens/Scorecard'
import Reports from './screens/Reports'
import Settings from './screens/Settings'
import Stores from './screens/Stores'
import Summary from './screens/Summary'
import VisitForm from './screens/VisitForm'
import Visits from './screens/Visits'
import { Icon, NavBar, ToastHost } from './ui'

const TAB: Record<string, string> = {
  '': '', new: '', settings: 'settings', stores: 'settings',
  visits: 'visits', visit: 'visits', obs: 'visits', summary: 'visits', score: 'visits', 'edit-visit': 'visits',
  actions: 'actions', reports: 'reports', report: 'reports',
}

function screen([page, a, b]: string[]) {
  switch (page) {
    case 'new': return <VisitForm />
    case 'edit-visit': return <VisitForm visitId={a} />
    case 'visit': return <ActiveVisit key={a} id={a} />
    case 'obs': return <ObservationForm key={`${a}/${b}`} visitId={a} observationId={b} />
    case 'score': return <Scorecard key={a} id={a} />
    case 'summary': return <Summary key={a} id={a} />
    case 'visits': return <Visits />
    case 'actions': return <Actions key={`${a}/${b}`} mode={a} targetId={b} />
    case 'reports': return <Reports />
    case 'report': return <ReportView key={a} id={a} />
    case 'settings': return <Settings />
    case 'stores': return <Stores />
    default: return <Home />
  }
}

export default function App() {
  const route = useRoute()
  const page = route[0]
  const active = useLiveQuery(() => db.visits.where('status').equals('In Progress').first())
  // Quick capture from any screen while a visit is running.
  const quick = active && ['', 'visits', 'actions', 'reports', 'report', 'summary'].includes(page) &&
    !(page === 'summary' && route[1] === active.id)

  useEffect(() => { window.scrollTo(0, 0) }, [page, route[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const report = (e: PromiseRejectionEvent) => toast(errorMessage(e.reason), true)
    addEventListener('unhandledrejection', report)
    // If the database cannot open (for example private browsing), say so.
    db.open().catch(() => toast('This browser is not allowing the app to store data. Turn off private browsing.', true))
    askPersistence()
    return () => removeEventListener('unhandledrejection', report)
  }, [])

  return (
    <div className={`app ${quick ? 'has-fab' : ''}`}>
      {screen(route)}
      {quick && (
        <button className="fab" onClick={() => go(`obs/${active.id}`)}><Icon name="plus" />Observation</button>
      )}
      <ToastHost />
      <NavBar active={TAB[page] ?? ''} />
    </div>
  )
}
