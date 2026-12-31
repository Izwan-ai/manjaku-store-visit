import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, getSettings, updateSettings } from '../lib/db'
import { go } from '../lib/router'
import { run } from '../lib/toast'
import { useUpdate } from '../lib/update'
import { fmtDate, fmtDateTime, isOverdue, localDate } from '../lib/util'
import { Empty, Icon } from '../ui'
import { VisitCard } from './VisitCard'
import { loadVisitCards } from './visitCards'

export default function Home() {
  const [editTarget, setEditTarget] = useState(false)
  const update = useUpdate()
  const data = useLiveQuery(async () => {
    const [settings, cards, actions, stores] = await Promise.all([
      getSettings(), loadVisitCards(), db.actions.toArray(), db.stores.count(),
    ])
    return { settings, cards, actions, stores }
  })
  if (!data) return null
  const { settings, cards, actions, stores } = data
  // On iPhone, Safari and the Home Screen icon each keep their own records.
  const inSafari = /iPhone|iPad|iPod/.test(navigator.userAgent) &&
    (navigator as Navigator & { standalone?: boolean }).standalone !== true
  const completed = cards.filter(c => c.visit.status === 'Completed' && c.visit.date.startsWith(`${settings.reportingYear}-`))
  const unfinished = cards.filter(c => c.visit.status === 'In Progress')
  const open = actions.filter(a => a.status !== 'Completed').length
  const overdue = actions.filter(a => isOverdue(a)).length

  const last = settings.lastBackupDate
  const daysSince = last ? Math.floor((Date.parse(localDate()) - Date.parse(localDate(new Date(last)))) / 86_400_000) : 0
  const reminder = !cards.length ? ''
    : !last ? 'You have not backed up your records yet.'
      : settings.completedSinceBackup >= 3 ? `${settings.completedSinceBackup} visits completed since your last backup.`
        : daysSince > 14 ? `Your last backup was ${daysSince} days ago.` : ''

  return (
    <>
      <header className="top hero">
        <div className="grow">
          <img className="logo" src="./logo.png" alt="Manjaku – Think baby, Think Manjaku" />
          <h1>Store Visit</h1>
        </div>
        <button className="icon-btn" aria-label={update.ready ? 'Settings, update available' : 'Settings'} onClick={() => go('settings')}>
          <Icon name="settings" />{update.ready && <i className="dot" />}
        </button>
      </header>
      <main>
        {inSafari && (
          <p className="banner warn">
            <strong>You are in Safari</strong>
            <span>Records saved here are separate from the Home Screen icon. Use the Store Visit icon to see your data.</span>
          </p>
        )}
        {!stores && !cards.length && (
          <button className="banner" onClick={() => go('settings')}>
            <strong>No stores saved here yet</strong>
            <span>Have a backup? Tap to restore it. If not, import your store list.</span>
          </button>
        )}
        {update.ready && (
          <button className="banner warn" onClick={() => go('settings')}>
            <strong>Update available</strong>
            <span>{update.builtAt && `Released ${fmtDateTime(update.builtAt)} · `}Tap to open Settings & Backup</span>
          </button>
        )}
        {unfinished.map(c => (
          <button key={c.visit.id} className="banner" onClick={() => go(`visit/${c.visit.id}`)}>
            <strong>Unfinished visit: {c.store}</strong>
            <span>{fmtDate(c.visit.date)} · Tap to continue</span>
          </button>
        ))}

        <section className="programme">
          <p>{settings.reportingYear} Store Visit Programme</p>
          <div><b>{completed.length}</b><span>of {settings.visitTarget} visits completed</span></div>
          <progress max={settings.visitTarget} value={Math.min(completed.length, settings.visitTarget)} aria-label="Visit progress" />
        </section>

        <button className="btn accent huge" onClick={() => go('new')}><Icon name="plus" size={28} />NEW STORE VISIT</button>

        <div className="stats">
          <div className="stat">
            {editTarget ? (
              <input type="number" inputMode="numeric" min={1} autoFocus defaultValue={settings.visitTarget} aria-label="Visit target"
                onChange={e => {
                  const n = Math.round(Number(e.target.value))
                  if (n > 0) run(() => updateSettings({ visitTarget: n }))
                }}
                onBlur={() => setEditTarget(false)}
                onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
            ) : (
              <button className="value" onClick={() => setEditTarget(true)} aria-label="Edit visit target">
                {settings.visitTarget} <small>edit</small>
              </button>
            )}
            <span>Visit Target</span>
          </div>
          <button className="stat" onClick={() => go('visits')}><b>{completed.length}</b><span>Completed Visits</span></button>
          <button className="stat" onClick={() => go('actions')}><b>{open}</b><span>Open Actions</span></button>
          <button className={`stat ${overdue ? 'alert' : ''}`} onClick={() => go('actions/overdue')}><b>{overdue}</b><span>Overdue Actions</span></button>
        </div>

        <div className="row">
          <button className="btn outline grow" onClick={() => go('visits')}>VISIT HISTORY</button>
          <button className="btn outline grow" onClick={() => go('reports')}>OVERALL REPORT</button>
        </div>

        <h2>Recent visits</h2>
        {cards.length ? cards.slice(0, 3).map(c => <VisitCard key={c.visit.id} card={c} />)
          : <Empty>No visits yet. Tap “New Store Visit” to begin.</Empty>}

        {reminder && (
          <button className="banner warn" onClick={() => go('settings')}>
            <strong>Back up your records</strong><span>{reminder}</span>
          </button>
        )}
        <p className="muted center">Last backup: {last ? fmtDate(localDate(new Date(last))) : 'Never'}</p>
      </main>
    </>
  )
}
