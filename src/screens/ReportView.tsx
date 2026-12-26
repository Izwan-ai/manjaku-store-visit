import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db } from '../lib/db'
import { canShareFile, download } from '../lib/files'
import { toast } from '../lib/toast'
import type { SavedReport } from '../lib/types'
import { Empty, Header } from '../ui'

/** Draws the pages onto canvases – phones cannot show a PDF inside a page reliably. */
function Preview({ blob }: { blob: Blob }) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState('Loading preview…')
  useEffect(() => {
    let cancelled = false
    let cleanup = () => {}
    const holder = box.current!
    ;(async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) })
      cleanup = () => void task.destroy()
      const pdf = await task.promise
      const pages = Math.min(pdf.numPages, 8) // keeps memory use safe on older phones
      for (let i = 1; i <= pages && !cancelled; i++) {
        const page = await pdf.getPage(i)
        const view = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: Math.min(1100 / view.width, 2) })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvas, viewport }).promise
        if (!cancelled) holder.append(canvas)
      }
      if (!cancelled) setState(pdf.numPages > pages ? `Preview shows the first ${pages} of ${pdf.numPages} pages.` : '')
    })().catch(() => !cancelled && setState('The preview could not be shown. Sharing and downloading still work.'))
    return () => { cancelled = true; holder.replaceChildren(); cleanup() }
  }, [blob])
  return <><div ref={box} className="preview" />{state && <p className="muted center">{state}</p>}</>
}

export default function ReportView({ id }: { id: string }) {
  const report = useLiveQuery(async () => (await db.reports.get(id)) ?? null, [id])
  if (report === undefined) return null
  if (!report) return <><Header title="Report" back="reports" /><main><Empty>This report is no longer saved. Please generate it again.</Empty></main></>
  return <View report={report} />
}

function View({ report }: { report: SavedReport }) {
  const [fallback, setFallback] = useState('')
  const file = useMemo(() => new File([report.blob], report.name, { type: 'application/pdf' }), [report])
  const shareable = canShareFile(file)
  const back = report.visitId ? `summary/${report.visitId}` : 'reports'
  const mailto = `mailto:?subject=${encodeURIComponent(report.subject)}&body=${encodeURIComponent(
    `${report.body.length > 1500 ? `${report.body.slice(0, 1500)}…\n\n(Full details are in the attached PDF.)` : report.body}`)}`

  const downloadInstead = (why: string) => {
    download(report.blob, report.name)
    setFallback(why)
  }
  const share = async () => {
    if (!shareable) return downloadInstead('This browser cannot attach the PDF to an email for you.')
    try {
      await navigator.share({ files: [file], title: report.subject, text: `${report.subject}\n\n${report.body}` })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') downloadInstead('Sharing did not work on this device.')
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${report.subject}\n\n${report.body}`)
      toast('Email text copied')
    } catch {
      toast('Could not copy. Press and hold the text below to select it.', true)
    }
  }

  return (
    <>
      <Header title="Report" back={back} />
      <main>
        <div className="card">
          <strong className="wrap">{report.name}</strong>
          <div className="muted">Created {new Date(report.createdAt).toLocaleString('en-MY')} · {(report.blob.size / 1_048_576).toFixed(1)} MB</div>
        </div>
        <button className="btn primary huge" onClick={share}>SHARE REPORT</button>
        <button className="btn outline wide" onClick={() => { download(report.blob, report.name); toast('PDF downloaded') }}>Download PDF</button>
        <p className="muted center">Nothing is sent automatically. You choose the app and press Send yourself.</p>

        {fallback && (
          <div className="card note">
            <strong>Attach the PDF yourself</strong>
            <p>{fallback} The PDF has been downloaded to your phone as “{report.name}”.</p>
            <ol>
              <li>Tap “Open email app” below.</li>
              <li>Attach the downloaded PDF.</li>
              <li>Check the message and press Send.</li>
            </ol>
            <a className="btn navy wide" href={mailto}>Open email app</a>
          </div>
        )}

        <h2>PDF preview</h2>
        <Preview blob={report.blob} />

        <h2>Email summary</h2>
        <div className="row">
          <button className="btn small outline grow" onClick={copy}>Copy email text</button>
          <button className="btn small outline grow" onClick={() => downloadInstead('Use these steps to email the report.')}>Email instead</button>
        </div>
        <pre className="card email"><b>Subject: {report.subject}</b>{`\n\n${report.body}`}</pre>
      </main>
    </>
  )
}
