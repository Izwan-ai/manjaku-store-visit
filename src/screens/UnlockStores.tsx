import { useState } from 'react'
import { askPersistence, run, toast } from '../lib/toast'
import { unlockStores } from '../lib/unlock'
import { plural } from '../lib/util'

export default function UnlockStores() {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const unlock = () => run(async () => {
    setBusy(true)
    try {
      const r = await unlockStores(code)
      setCode('')
      askPersistence()
      toast(`Store list loaded: ${plural(r.added + r.updated, 'store')}`)
    } finally {
      setBusy(false)
    }
  })
  return (
    <div className="card nav-card unlock">
      <strong>Manjaku store list</strong>
      <span className="muted">Enter your unlock code once to load it.</span>
      <input value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && unlock()}
        aria-label="Unlock code" placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect="off"
        autoComplete="off" spellCheck={false} />
      <button className="btn navy wide" onClick={unlock} disabled={busy}>{busy ? 'Opening…' : 'Load store list'}</button>
    </div>
  )
}
