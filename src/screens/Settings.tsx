import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { createBackup, markBackedUp, readBackup, restoreBackup, type Backup } from '../lib/backup'
import { db, getSettings, updateSettings } from '../lib/db'
import { canShareFile, download } from '../lib/files'
import { go } from '../lib/router'
import { run, toast } from '../lib/toast'
import { errorMessage, fmtDate, localDate, plural } from '../lib/util'
import { Field, Header } from '../ui'
import AppVersion from './AppVersion'

function Storage() {
  const [info, setInfo] = useState('Checking…')
  useEffect(() => {
    run(async () => {
      const est = await navigator.storage?.estimate?.()
      const persisted = await navigator.storage?.persisted?.()
      const mb = (n = 0) => (n / 1_048_576).toFixed(1)
      setInfo([
        est ? `Using about ${mb(est.usage)} MB of roughly ${mb(est.quota)} MB available to this app.` : 'Storage estimate not available on this browser.',
        persisted ? 'The browser has agreed to protect this data from automatic clean-up.'
          : 'The browser has not guaranteed to keep this data. Back up regularly.',
      ].join(' '))
    })
  }, [])
  return <p className="muted">{info}</p>
}

function BackupSection() {
  const settings = useLiveQuery(getSettings)
  const [busy, setBusy] = useState('')
  const [made, setMade] = useState<File | null>(null)
  const [pending, setPending] = useState<Backup | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')

  const work = async (label: string, task: () => Promise<void>) => {
    setBusy(label)
    try { await task() } catch (e) { toast(errorMessage(e), true) }
    setBusy('')
  }
  const create = () => work('Creating backup…', async () => {
    const { blob, name } = await createBackup()
    download(blob, name)
    await markBackedUp()
    setMade(new File([blob], name, { type: 'application/zip' }))
    toast('Backup created')
  })
  const choose = (file?: File) => file && work('Checking the file…', async () => {
    setPending(null)
    setPending(await readBackup(file))
    setMode('merge')
  })
  const restore = () => work('Restoring…', async () => {
    if (!pending) return
    if (mode === 'replace') {
      const have = await db.visits.count()
      if (!confirm(`REPLACE will permanently delete the ${plural(have, 'visit')} and all photos now on this phone, and put the backup in their place. This cannot be undone. Continue?`)) return
    }
    const { addedVisits } = await restoreBackup(pending, mode)
    setPending(null)
    toast(`Restore complete: ${plural(addedVisits, 'visit')} added.`)
  })

  return (
    <>
      <h2>Backup and restore</h2>
      <p className="muted">Last backup: {settings?.lastBackupDate
        ? `${fmtDate(localDate(new Date(settings.lastBackupDate)))}${settings.completedSinceBackup ? ` · ${plural(settings.completedSinceBackup, 'visit')} completed since` : ''}`
        : 'Never'}</p>
      <button className="btn primary huge" onClick={create} disabled={!!busy}>CREATE BACKUP</button>
      {made && (
        <div className="card note">
          <p>Saved as <strong className="wrap">{made.name}</strong>. Check it is in your Downloads or Files app, and keep a copy somewhere other than this phone.</p>
          {canShareFile(made) && (
            <button className="btn outline wide" onClick={() => navigator.share({ files: [made] }).catch(() => {})}>Save or send a copy</button>
          )}
        </div>
      )}
      <label className="btn navy huge">
        RESTORE BACKUP
        <input type="file" accept=".zip,application/zip" hidden disabled={!!busy} data-testid="restore-input"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; choose(f) }} />
      </label>
      {busy && <p className="muted center">{busy}</p>}

      {pending && (
        <div className="card">
          <strong>Backup from {pending.createdAt ? fmtDate(localDate(new Date(pending.createdAt))) : 'unknown date'}</strong>
          <dl className="grid">
            <dt>Visits</dt><dd>{pending.data.visits.length}</dd>
            <dt>Observations</dt><dd>{pending.data.observations.length}</dd>
            <dt>Actions</dt><dd>{pending.data.actions.length}</dd>
            <dt>Photographs</dt><dd>{pending.photos.length}</dd>
          </dl>
          <label className="check"><input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />Merge with existing records</label>
          <label className="check"><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />Replace all existing records</label>
          <div className="row">
            <button className="btn outline grow" onClick={() => setPending(null)}>Cancel</button>
            <button className="btn navy grow" onClick={restore} disabled={!!busy}>Restore now</button>
          </div>
        </div>
      )}
    </>
  )
}

export default function Settings() {
  const settings = useLiveQuery(getSettings)
  if (!settings) return null
  const number = (key: 'visitTarget' | 'reportingYear', label: string, min: number) => (
    <Field label={label}>
      <input type="number" inputMode="numeric" defaultValue={settings[key]}
        onChange={e => {
          const n = Math.round(Number(e.target.value))
          if (n >= min) run(() => updateSettings({ [key]: n }))
        }}
        onBlur={e => { if (!(Number(e.target.value) >= min)) e.target.value = String(settings[key]) }} />
    </Field>
  )
  return (
    <>
      <Header title="Settings & Backup" back="" />
      <main>
        <AppVersion />
        <BackupSection />
        <h2>Stores</h2>
        <button className="btn outline wide" onClick={() => go('stores')}>Store list (add, edit, import CSV)</button>
        <h2>Preferences</h2>
        {number('visitTarget', 'Visit target', 1)}
        {number('reportingYear', 'Reporting year', 2000)}
        <h2>Storage on this phone</h2>
        <Storage />
        <p className="muted">
          Your records and photos stay in this browser on this device. They do not sync between phones. Clearing the
          browser’s website data, or deleting the app, can permanently remove them.
        </p>
      </main>
    </>
  )
}
