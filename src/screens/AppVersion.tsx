import { useState } from 'react'
import { run, toast } from '../lib/toast'
import { applyUpdate, checkForUpdate, useUpdate } from '../lib/update'
import { fmtDateTime } from '../lib/util'

export default function AppVersion() {
  const update = useUpdate()
  const [checking, setChecking] = useState(false)
  const check = () => run(async () => {
    setChecking(true)
    try {
      const result = await checkForUpdate()
      if (result === 'latest') toast('You have the latest version')
      if (result === 'downloading') toast('Downloading the new version…')
    } finally {
      setChecking(false)
    }
  })

  return (
    <>
      {update.ready && (
        <div className="banner warn" role="status">
          <strong>New version available</strong>
          <span>{update.builtAt ? `Released ${fmtDateTime(update.builtAt)}` : 'Release date shows when you are online.'}</span>
          <button className="btn primary wide" onClick={applyUpdate}>UPDATE NOW</button>
          <span>Your visits, photos and stores stay on this phone.</span>
        </div>
      )}
      <p className="muted">This version: {fmtDateTime(__BUILD_TIME__)}</p>
      {!update.ready && (
        <button className="btn outline wide" onClick={check} disabled={checking}>
          {checking ? 'Checking…' : 'Check for update'}
        </button>
      )}
    </>
  )
}
