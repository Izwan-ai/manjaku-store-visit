import { jsPDF } from 'jspdf'
import autoTable, { type RowInput } from 'jspdf-autotable'
import type { VisitBundle } from '../lib/db'
import { SCORE_NOTE, scoreOf } from '../lib/score'
import { CATEGORIES, type Photo } from '../lib/types'
import { duration, fmtDate, fmtOpened, fmtTime, isOverdue, localDate, sortActions } from '../lib/util'
import { insights, visitSummary, type Bar, type Overall } from './data'

const NAVY: [number, number, number] = [20, 40, 92]
const PINK: [number, number, number] = [222, 48, 112]
const GREY: [number, number, number] = [100, 108, 126]
const W = 210
const H = 297
const M = 14
const BOTTOM = H - 16

const CP1252 = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'
/** The built-in PDF font only covers Latin text; anything else would print as garbage. */
export const clean = (s: string) =>
  Array.from(s.normalize('NFC').replace(/\r/g, ''), c => {
    const n = c.codePointAt(0)!
    return c === '\n' || (n >= 32 && n < 127) || (n >= 160 && n <= 255) || CP1252.includes(c) ? c : '?'
  }).join('')

class Writer {
  doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  y = M

  async banner(title: string, subtitle: string) {
    const d = this.doc
    const res = await fetch('./logo.png')
    if (!res.ok) throw new Error('The company logo could not be loaded. Please reopen the app and try again.')
    const logo = new Uint8Array(await res.arrayBuffer())
    const size = d.getImageProperties(logo)
    const logoW = 50
    const logoH = (logoW * size.height) / size.width
    d.addImage(logo, 'PNG', M, 9, logoW, logoH, 'logo')
    let y = 9 + logoH + 9
    d.setTextColor(...NAVY); d.setFont('helvetica', 'bold'); d.setFontSize(18)
    d.text(clean(title), M, y)
    y += 6.5
    d.setTextColor(...GREY); d.setFont('helvetica', 'normal'); d.setFontSize(10)
    d.text(d.splitTextToSize(clean(subtitle), W - 2 * M)[0], M, y)
    y += 4
    d.setFillColor(...PINK); d.rect(M, y, W - 2 * M, 1, 'F')
    this.y = y + 8
  }

  room(height: number) {
    if (this.y + height > BOTTOM) { this.doc.addPage(); this.y = M + 4 }
  }

  heading(text: string, keepWithNext = 14) {
    this.room(10 + keepWithNext)
    const d = this.doc
    d.setFont('helvetica', 'bold'); d.setFontSize(12.5); d.setTextColor(...NAVY)
    d.text(clean(text), M, this.y + 4)
    d.setDrawColor(...PINK); d.setLineWidth(0.6); d.line(M, this.y + 6.2, M + 16, this.y + 6.2)
    this.y += 11
  }

  text(value: string, { size = 10, bold = false, colour = [30, 34, 46] as [number, number, number], indent = 0 } = {}) {
    const d = this.doc
    d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(...colour)
    const lines: string[] = d.splitTextToSize(clean(value), W - 2 * M - indent)
    const lh = size * 0.46
    for (const line of lines) {
      this.room(lh)
      d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(...colour)
      d.text(line, M + indent, this.y + lh * 0.75)
      this.y += lh
    }
    this.y += 1.5
  }

  table(head: string[] | null, body: RowInput[], columnStyles: Record<number, object> = {}) {
    autoTable(this.doc, {
      startY: this.y,
      margin: { left: M, right: M, top: M + 4, bottom: H - BOTTOM },
      head: head ? [head.map(clean)] : undefined,
      body: body.map(r => (r as string[]).map(c => clean(String(c)))),
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 1.8, lineColor: [222, 226, 235], textColor: [30, 34, 46], overflow: 'linebreak' },
      headStyles: { fillColor: NAVY, textColor: 255 },
      columnStyles,
      rowPageBreak: 'avoid',
    })
    this.y = (this.doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
  }

  barChart(title: string, bars: Bar[], colour = NAVY) {
    const rowH = 6.2
    const empty = bars.every(b => b[1] === 0)
    this.room(10 + (empty ? 8 : bars.length * rowH) + 4)
    const d = this.doc
    d.setFont('helvetica', 'bold'); d.setFontSize(10.5); d.setTextColor(...NAVY)
    d.text(clean(title), M, this.y + 4)
    this.y += 8
    if (empty) return this.text('Insufficient data.', { colour: GREY })
    const max = Math.max(...bars.map(b => b[1]))
    const x = M + 62
    const full = W - M - x - 12
    d.setFont('helvetica', 'normal'); d.setFontSize(8.5)
    for (const [label, value] of bars) {
      d.setTextColor(30, 34, 46)
      d.text(d.splitTextToSize(clean(label), 59)[0], M, this.y + 3.8)
      d.setFillColor(238, 240, 246); d.rect(x, this.y + 0.8, full, 4, 'F')
      if (value) { d.setFillColor(...colour); d.rect(x, this.y + 0.8, (full * value) / max, 4, 'F') }
      d.text(String(value), x + full + 2, this.y + 3.8)
      this.y += rowH
    }
    this.y += 5
  }

  async photos(items: { photo: Photo; caption: string }[]) {
    const d = this.doc
    const cellW = (W - 2 * M - 6) / 2
    const imgH = 62
    for (let i = 0; i < items.length; i += 2) {
      const row = items.slice(i, i + 2)
      d.setFont('helvetica', 'normal'); d.setFontSize(8.5)
      const captions = row.map(r => (d.splitTextToSize(clean(r.caption), cellW) as string[]).slice(0, 4))
      const capH = Math.max(...captions.map(c => c.length)) * 3.9 + 2
      this.room(imgH + capH + 4)
      for (let j = 0; j < row.length; j++) {
        const x = M + j * (cellW + 6)
        const bytes = new Uint8Array(await row[j].photo.blob.arrayBuffer())
        d.setFillColor(244, 245, 249); d.rect(x, this.y, cellW, imgH, 'F')
        const p = d.getImageProperties(bytes)
        const scale = Math.min(cellW / p.width, imgH / p.height)
        const w = p.width * scale
        const h = p.height * scale
        d.addImage(bytes, 'JPEG', x + (cellW - w) / 2, this.y + (imgH - h) / 2, w, h, row[j].photo.id, 'FAST')
        d.setFont('helvetica', 'normal'); d.setFontSize(8.5); d.setTextColor(30, 34, 46)
        d.text(captions[j], x, this.y + imgH + 4)
      }
      this.y += imgH + capH + 4
    }
  }

  finish(footer: string): Blob {
    const d = this.doc
    const pages = d.getNumberOfPages()
    for (let i = 1; i <= pages; i++) {
      d.setPage(i)
      d.setFont('helvetica', 'normal'); d.setFontSize(8); d.setTextColor(...GREY)
      d.text(clean(footer), M, H - 8)
      d.text(`Page ${i} of ${pages}`, W - M, H - 8, { align: 'right' })
    }
    return d.output('blob')
  }
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '') || 'Store'
const WHEN = () => `Generated ${fmtDate(localDate())} · Confidential`

export async function visitPdf(b: VisitBundle): Promise<{ blob: Blob; name: string }> {
  const { visit, store, observations, actions, photos } = b
  const s = visitSummary(b)
  const w = new Writer()
  await w.banner('Store Visit Report', `${store.name}${store.code ? ` · ${store.code}` : ''} · ${fmtDate(visit.date)}`)
  if (visit.status !== 'Completed') w.text('DRAFT – this visit has not been marked complete.', { bold: true, colour: PINK })

  w.heading('Store Information')
  w.table(null, [
    ['Store name', store.name], ['Store code', store.code || '—'], ['Region', store.region || '—'],
    ...(store.location ? [['Location', store.location]] : []),
    ...(store.manager ? [['RSOM / Area Manager', store.manager]] : []),
    ...(store.storeType ? [['Store type', [store.storeType, store.concept].filter(Boolean).join(' · ')]] : []),
    ...(store.openingDate ? [['Opened', fmtOpened(store.openingDate)]] : []),
  ], { 0: { cellWidth: 45, fontStyle: 'bold' } })

  w.heading('Visit Date and Participants')
  w.table(null, [
    ['Visit date', fmtDate(visit.date)], ['Purpose', visit.purpose],
    ['Participants', visit.participants.join(', ') || '—'],
    ['Start / end', `${fmtTime(visit.startTime)} – ${fmtTime(visit.endTime)}`],
    ['Duration', visit.status !== 'Completed' ? 'In progress' : visit.endTime ? duration(visit.startTime, visit.endTime) : 'Not recorded'],
  ], { 0: { cellWidth: 45, fontStyle: 'bold' } })

  w.heading('Executive Summary')
  w.text(s.text)
  w.y += 3

  w.heading('Visit Statistics')
  w.table(['Observations', 'Photographs', 'Management decisions', 'Action items'],
    [[String(observations.length), String(photos.length), String(s.decisions.length), String(actions.length)]])

  const score = scoreOf(visit)
  if (score) {
    w.heading(`Store Scorecard – ${score.percent}%`, 30)
    w.table(['Area', 'Rating'], score.rated.map(r => [r.area, r.rating]), { 1: { cellWidth: 35 } })
    w.text(SCORE_NOTE, { size: 8.5, colour: GREY })
  }
  if (visit.highlights) {
    w.heading('What Went Well')
    w.text(visit.highlights)
    w.y += 3
  }

  // Numbers link findings, actions and photographs together.
  const ordered = CATEGORIES.flatMap(c => observations.filter(o => o.category === c))
  const no = new Map(ordered.map((o, i) => [o.id, i + 1]))

  w.heading('Key Observations')
  if (!ordered.length) w.text('No observations recorded.', { colour: GREY })
  else w.table(['No.', 'Category', 'Type', 'Observation / notes'],
    ordered.map(o => [String(no.get(o.id)), o.category, o.type, o.description || '(see photograph)']),
    { 0: { cellWidth: 11 }, 1: { cellWidth: 40 }, 2: { cellWidth: 28 } })

  w.heading('Management Decisions')
  if (!s.decisions.length) w.text('No management decisions recorded.', { colour: GREY })
  for (const o of ordered.filter(x => x.type === 'Management Decision'))
    w.text(`${no.get(o.id)}. ${o.description || o.category}`)
  w.y += 4

  const sorted = [...actions].sort(sortActions)
  w.heading('Next Steps and Action Owners')
  if (!sorted.length) w.text('No next steps assigned.', { colour: GREY })
  else w.table(['Ref', 'Action', 'Responsible', 'Department', 'Priority'],
    sorted.map(a => [String(no.get(a.observationId) ?? ''), a.description || '(see photograph)', a.owner || 'Unassigned', a.department, a.priority]),
    { 0: { cellWidth: 11 }, 2: { cellWidth: 32 }, 3: { cellWidth: 30 }, 4: { cellWidth: 18 } })

  w.heading('Target Completion Dates')
  if (!sorted.length) w.text('No target dates.', { colour: GREY })
  else w.table(['Ref', 'Action', 'Target date', 'Status', 'Completion'],
    [...sorted].sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')).map(a => [
      String(no.get(a.observationId) ?? ''), a.description || '(see photograph)', fmtDate(a.dueDate),
      isOverdue(a) ? `${a.status} (OVERDUE)` : a.status,
      [a.completionDate && fmtDate(a.completionDate), a.remarks].filter(Boolean).join(' – ') || '—',
    ]),
    { 0: { cellWidth: 11 }, 2: { cellWidth: 25 }, 3: { cellWidth: 25 }, 4: { cellWidth: 40 } })

  w.heading('Photographic Evidence', 80)
  const captioned = ordered.flatMap(o => {
    const list = photos.filter(p => p.observationId === o.id)
    return list.map((photo, i) => ({
      photo,
      caption: `${no.get(o.id)}${list.length > 1 ? `.${i + 1}` : ''} ${photo.actionId ? 'Completion evidence – ' : ''}${o.category}: ${o.description || o.type}`,
    }))
  })
  if (captioned.length) await w.photos(captioned)
  else w.text('No photographs recorded.', { colour: GREY })

  w.heading('Outstanding Actions')
  if (!s.outstanding.length) w.text('There are no outstanding actions for this visit.', { colour: GREY })
  else w.table(['Action', 'Responsible', 'Due', 'Status'],
    s.outstanding.map(a => [a.description || '(see photograph)', a.owner || 'Unassigned', fmtDate(a.dueDate), isOverdue(a) ? 'OVERDUE' : a.status]),
    { 1: { cellWidth: 35 }, 2: { cellWidth: 26 }, 3: { cellWidth: 25 } })

  if (b.history.outstanding.length) {
    w.heading('Still Open from Earlier Visits', 25)
    w.table(['Action', 'Responsible', 'Due', 'Status'],
      b.history.outstanding.map(a => [a.description || '(see earlier report)', a.owner || 'Unassigned', fmtDate(a.dueDate), isOverdue(a) ? 'OVERDUE' : a.status]),
      { 1: { cellWidth: 35 }, 2: { cellWidth: 26 }, 3: { cellWidth: 25 } })
  }

  w.heading('Closing Review and Acknowledgement', 30)
  if (visit.closingComment) w.text(visit.closingComment)
  w.table(null, [
    ['Reviewed with', visit.acknowledgedBy || ''], ['Signature', ''], ['Date', ''],
  ], { 0: { cellWidth: 45, fontStyle: 'bold', minCellHeight: 9 } })

  return { blob: w.finish(WHEN()), name: `Store_Visit_Report_${safeName(store.name)}_${visit.date}.pdf` }
}

export async function overallPdf(o: Overall): Promise<{ blob: Blob; name: string }> {
  const w = new Writer()
  await w.banner('Overall Store Visit Report', `Reporting year ${o.year}`)

  w.heading('Management Overview')
  w.table(['Measure', 'Value'], [
    ['Total visit target', String(o.target)], ['Total completed visits', String(o.completed)],
    ['Remaining visits', String(o.remaining)], ['Total observations', String(o.observations)],
    ['Total action items', String(o.actions)], ['Open actions', String(o.open)],
    ['In progress actions', String(o.inProgress)], ['Completed actions', String(o.done)],
    ['Overdue actions', String(o.overdue.length)],
    ['Stores visited', `${o.storesVisited} of ${o.storeCount}`],
    ['Action closure rate', o.closureRate === null ? 'Insufficient data' : `${o.closureRate}%`],
  ], { 0: { cellWidth: 90, fontStyle: 'bold' } })
  if (o.unfinished) w.text(
    `${o.unfinished} unfinished visit(s) are not counted as completed, but their observations and actions are included.`,
    { size: 8.5, colour: GREY })

  w.heading('Performance Analysis', 90)
  w.barChart('Completed visits by month', o.byMonth)
  w.barChart('Observations by category', o.byCategory)
  w.barChart('Actions by department', o.byDepartment)
  w.barChart('Action status', o.byStatus)
  w.barChart('Overdue actions by department', o.overdueByDepartment, PINK)
  w.barChart('Overdue actions by priority', o.overdueByPriority, PINK)
  w.barChart('Stores with the most outstanding actions', o.storesOutstanding)

  if (o.storeCount) {
    w.heading('Store Coverage by Region', 25)
    w.table(['Region', 'Stores visited', 'Stores in list'], o.coverage.map(c => [c.region, String(c.visited), String(c.total)]))
  }
  w.heading('Latest Store Scores', 25)
  if (!o.storeScores.length) { w.text('Insufficient data.', { colour: GREY }); w.y += 4 }
  else w.table(['Store', 'Visit', 'Score', 'Previous'],
    o.storeScores.map(s => [s.store, fmtDate(s.date), `${s.percent}%`, s.previous === null ? '—' : `${s.previous}%`]),
    { 1: { cellWidth: 28 }, 2: { cellWidth: 20 }, 3: { cellWidth: 22 } })

  w.heading('Management Insights')
  for (const s of insights(o)) {
    w.room(14)
    w.text(s.title, { bold: true })
    for (const line of s.lines) w.text(`• ${line}`, { indent: 3 })
    w.y += 2
  }

  if (o.overdue.length) {
    w.heading('Overdue Actions', 25)
    w.table(['Store', 'Visit', 'Action', 'Responsible', 'Due'],
      o.overdue.map(a => [o.storeName(a.storeId), fmtDate(o.visitDate(a.visitId)), a.description || '(see visit report)', a.owner || 'Unassigned', fmtDate(a.dueDate)]),
      { 0: { cellWidth: 36 }, 1: { cellWidth: 23 }, 3: { cellWidth: 30 }, 4: { cellWidth: 23 } })
  }
  return { blob: w.finish(WHEN()), name: `Overall_Store_Visit_Report_${o.year}.pdf` }
}
