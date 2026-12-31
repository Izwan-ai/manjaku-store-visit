import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { getToast, subscribeToast } from './lib/toast'
import { go } from './lib/router'
import { useUpdate } from './lib/update'
import type { Priority } from './lib/types'

const PATHS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  visits: 'M5 4h14v17H5zM9 2v4M15 2v4M8 11h8M8 15h6',
  actions: 'M9 6h11M9 12h11M9 18h11M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2',
  reports: 'M4 20V4M4 20h16M8 20v-7M12 20V8M16 20v-9',
  settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.100 2.100M4.900 19.100L7 17M17 7l2.100-2.100',
  back: 'M15 5l-7 7 7 7',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10.500a3 3 0 100 6 3 3 0 000-6z',
  image: 'M3 4h18v16H3zM8 9.500a1 1 0 100-.1M4 18l5-5 4 4 3-3 4 4',
  plus: 'M12 5v14M5 12h14',
}
export const Icon = ({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export const Header = ({ title, sub, back, right }: { title: string; sub?: string; back?: string; right?: ReactNode }) => (
  <header className="top">
    {back !== undefined && (
      <button className="icon-btn" aria-label="Back" onClick={() => go(back)}><Icon name="back" /></button>
    )}
    <div className="grow">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
    {right}
  </header>
)

export function NavBar({ active }: { active: string }) {
  const update = useUpdate()
  const tabs = [['', 'Home', 'home'], ['visits', 'Visits', 'visits'], ['actions', 'Actions', 'actions'], ['reports', 'Reports', 'reports'], ['settings', 'Settings', 'settings']]
  return (
    <nav className="nav">
      {tabs.map(([path, label, icon]) => (
        <button key={label} className={active === path ? 'on' : ''} onClick={() => go(path)}
          aria-current={active === path ? 'page' : undefined}
          aria-label={path === 'settings' && update.ready ? 'Settings, update available' : undefined}>
          <Icon name={icon} />
          {path === 'settings' && update.ready && <i className="dot" />}
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

export function ToastHost() {
  const t = useSyncExternalStore(subscribeToast, getToast)
  return <div aria-live="polite">{t && <div className={`toast ${t.error ? 'error' : ''}`}>{t.text}</div>}</div>
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}</label>
)

export function Choices<T extends string>({ options, value, onPick }: {
  options: readonly T[]; value: T | T[]; onPick: (v: T) => void
}) {
  const selected = (o: T) => (Array.isArray(value) ? value.includes(o) : value === o)
  return (
    <div className="choices">
      {options.map(o => (
        <button type="button" key={o} className={selected(o) ? 'on' : ''} aria-pressed={selected(o)} onClick={() => onPick(o)}>{o}</button>
      ))}
    </div>
  )
}

export const PriorityTag = ({ value }: { value: Priority }) => <span className={`tag p-${value}`}>{value}</span>

function useBlobUrl(blob: Blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export function Thumb({ blob, onRemove }: { blob: Blob; onRemove?: () => void }) {
  const url = useBlobUrl(blob)
  const [open, setOpen] = useState(false)
  return (
    <div className="thumb">
      <button type="button" className="pic" onClick={() => setOpen(true)} aria-label="View photo">
        {url && <img src={url} alt="Visit photo" />}
      </button>
      {onRemove && <button type="button" className="remove" onClick={onRemove} aria-label="Remove photo">×</button>}
      {open && (
        <div className="lightbox" onClick={() => setOpen(false)} role="dialog">
          <img src={url} alt="Visit photo, enlarged" />
          <button type="button">Close</button>
        </div>
      )}
    </div>
  )
}

export function PhotoButtons({ onFiles, busy }: { onFiles: (files: File[]) => void; busy: boolean }) {
  const input = (camera: boolean) => (
    <label className={`btn outline grow ${busy ? 'disabled' : ''}`}>
      <Icon name={camera ? 'camera' : 'image'} />
      {camera ? 'TAKE PHOTO' : 'UPLOAD PHOTO'}
      <input type="file" accept="image/*" hidden disabled={busy}
        data-testid={camera ? 'camera-input' : 'upload-input'}
        {...(camera ? { capture: 'environment' as const } : { multiple: true })}
        onChange={e => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }} />
    </label>
  )
  return <div className="row">{input(true)}{input(false)}</div>
}
