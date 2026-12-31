// End-to-end test in Microsoft Edge with a phone-sized screen. Run: npm test
// The app is served under a sub-folder, the same way GitHub Pages serves a project site.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'
import JSZip from 'jszip'

const dist = resolve('dist')
const out = resolve(process.argv[2] ?? 'test-output')
mkdirSync(out, { recursive: true })
const BASE = '/manjaku-store-visit/'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0])
  let file = join(dist, path.slice(BASE.length) || 'index.html')
  if (!path.startsWith(BASE) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const URL_ = `http://127.0.0.1:${server.address().port}${BASE}`

const browser = await chromium.launch({ channel: 'msedge' })
const results = []
const errors = []
const external = []
const step = async (name, fn) => {
  try { await fn(); results.push(`PASS  ${name}`) }
  catch (e) { results.push(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 6).join('\n      ')}`); throw e }
}
async function newPhone() {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('request', r => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) external.push(r.url()) })
  page.on('dialog', d => d.accept())
  await page.goto(URL_)
  return { ctx, page }
}
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`) })
const nav = (page, label) => page.locator('.nav button', { hasText: label }).click()
const button = (page, name) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const see = async (page, text) => page.getByText(text).first().waitFor({ timeout: 8000 })
/** A large landscape test picture, drawn in the browser. */
const picture = async (page, label, colour) => ({
  name: `${label}.jpg`, mimeType: 'image/jpeg',
  buffer: Buffer.from(await page.evaluate(([label, colour]) => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000
    const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, 3000, 2000)
    g.fillStyle = '#fff'; g.font = '220px sans-serif'; g.fillText(label, 200, 1050)
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  }, [label, colour]), 'base64'),
})
const rows = (page, table) => page.evaluate(table => new Promise((res, rej) => {
  const open = indexedDB.open('manjaku-store-visit')
  open.onerror = () => rej(open.error)
  open.onsuccess = () => {
    const q = open.result.transaction(table).objectStore(table).getAll()
    q.onsuccess = async () => {
      const list = []
      for (const r of q.result) {
        if (r.blob) { const bmp = await createImageBitmap(r.blob).catch(() => null); list.push({ ...r, blob: r.blob.size, isBlob: r.blob instanceof Blob, w: bmp?.width, h: bmp?.height }) }
        else list.push(r)
      }
      open.result.close(); res(list)
    }
  }
}), table)
const downloadFrom = async (page, click) => {
  const [d] = await Promise.all([page.waitForEvent('download'), click()])
  const path = join(out, d.suggestedFilename())
  await d.saveAs(path)
  return path
}

try {
  const { ctx, page } = await newPhone()

  await step('Home screen: empty state and editable target', async () => {
    await see(page, 'No visits yet')
    await button(page, 'Edit visit target').click()
    await page.getByLabel('Visit target').fill('60')
    await page.getByLabel('Visit target').press('Enter')
    await see(page, '60')
    await button(page, 'Edit visit target').click()
    await page.getByLabel('Visit target').fill('56')
    await page.getByLabel('Visit target').press('Enter')
    await shot(page, '01-home-empty')
  })

  await step('Store list: CSV import, update by code, template, search', async () => {
    await button(page, 'Settings').click()
    await button(page, /Store list/).click()
    await page.getByLabel('Unlock code').fill('WRONG-CODE')
    await button(page, 'Load store list').click()
    await see(page, 'That code is not correct')
    assert.equal((await rows(page, 'stores')).length, 0)
    const csv = 'Store Name,Store Code,Region,Location\r\n"TEST Store One, Mall",T001,Central,Level 1\r\nTEST Store Two,T002,North,\r\n'
    await page.getByTestId('csv-input').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await see(page, '2 added')
    await page.getByTestId('csv-input').setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await see(page, '0 added, 2 updated')
    const template = await downloadFrom(page, () => button(page, 'CSV template').click())
    assert.match(readFileSync(template, 'utf8'), /Store Name,Store Code,Region/)
    await page.getByLabel('Search store').fill('t002')
    await see(page, 'TEST Store Two')
    assert.equal(await page.getByText('TEST Store One, Mall').count(), 0)
  })

  await step('Start a visit', async () => {
    await nav(page, 'Home')
    await button(page, 'NEW STORE VISIT').click()
    await page.getByLabel('Search store name or code').fill('T001')
    await button(page, /TEST Store One/).click()
    await button(page, 'COO', ).click()
    await button(page, 'CEO').click()
    await page.getByLabel('Other participant').fill('Test Guest')
    await button(page, 'Add').click()
    await button(page, 'Store Performance Review').click()
    await shot(page, '02-new-visit')
    await button(page, 'START VISIT').click()
    await button(page, 'ADD OBSERVATION').waitFor()
  })

  await step('Observation with several photos, draft survives closing the app', async () => {
    await button(page, 'ADD OBSERVATION').click()
    await page.getByTestId('camera-input').setInputFiles(await picture(page, 'TEST camera', '#2a6'))
    await page.getByTestId('upload-input').setInputFiles([await picture(page, 'TEST two', '#27a'), await picture(page, 'TEST remove', '#a33')])
    await page.locator('.thumb').nth(2).waitFor()
    await page.locator('.thumb .remove').nth(2).click()
    await page.getByLabel('Category').selectOption('Stock & Availability')
    await page.getByLabel('Observation / notes').fill('TEST shelf gaps – “milk” aisle')
    await page.waitForTimeout(300)
    await shot(page, '03-observation-form')
    await page.reload()
    await see(page, 'unsaved entry was restored')
    assert.equal(await page.getByLabel('Observation / notes').inputValue(), 'TEST shelf gaps – “milk” aisle')
    assert.equal(await page.locator('.thumb').count(), 2)
    await button(page, 'SAVE OBSERVATION').click()
    await see(page, 'Observation saved')
    const photos = await rows(page, 'photos')
    assert.equal(photos.length, 2)
    for (const p of photos) { assert.ok(p.isBlob); assert.deepEqual([p.w, p.h], [1920, 1280]) }
  })

  await step('Management decision and action items', async () => {
    await button(page, 'ADD OBSERVATION').click()
    await button(page, 'Management Decision').click()
    await page.getByLabel('Category').selectOption('Pricing & Promotion')
    await page.getByLabel('Observation / notes').fill('TEST decision: move promo bay to entrance')
    await button(page, 'SAVE OBSERVATION').click()
    await button(page, 'ADD OBSERVATION').click()
    await button(page, 'Action').click()
    await page.getByLabel('Category').selectOption('Facilities & Maintenance')
    await page.getByLabel('Observation / notes').fill('TEST broken ceiling light')
    await page.getByLabel('Next step / required action').fill('TEST replace light')
    await page.getByLabel('Responsible person').fill('Tester A')
    await page.getByLabel('Department').selectOption('Facilities')
    await button(page, 'High').click()
    await page.getByLabel('Target completion date').fill('2020-01-15')
    await button(page, 'SAVE OBSERVATION').click()
    await see(page, 'Action: Open (overdue)')
    await button(page, 'ADD OBSERVATION').click()
    await page.getByLabel('Category').selectOption('Stock & Availability')
    await page.getByLabel('Observation / notes').fill('TEST temporary entry')
    await page.getByLabel(/Add a next step/).check()
    await button(page, '1 week').click()
    await button(page, 'SAVE OBSERVATION').click()
    await see(page, 'TEST temporary entry')
    assert.equal((await rows(page, 'actions')).length, 2)
  })

  await step('Edit and delete observations', async () => {
    const card = page.locator('article', { hasText: 'TEST temporary entry' })
    await card.getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel('Observation / notes').fill('TEST temporary entry edited')
    await button(page, 'SAVE OBSERVATION').click()
    await page.locator('article', { hasText: 'edited' }).getByRole('button', { name: 'Delete' }).click()
    await see(page, 'Observation deleted')
    assert.equal((await rows(page, 'observations')).length, 3)
    assert.equal((await rows(page, 'actions')).length, 1)
    assert.equal((await rows(page, 'drafts')).length, 0)
    await shot(page, '04-active-visit')
  })

  await step('Close and reopen: unfinished visit is offered, quick capture works', async () => {
    await page.goto('about:blank')
    await page.goto(URL_)
    await see(page, 'Unfinished visit: TEST Store One, Mall')
    await page.locator('.fab').waitFor()
    await shot(page, '05-home-unfinished')
    await page.getByRole('button', { name: /Unfinished visit/ }).click()
    await see(page, 'TEST broken ceiling light')
  })

  await step('Scorecard and closing review save at once', async () => {
    await page.getByRole('button', { name: /Scorecard & closing review/ }).click()
    const rate = (area, value) => page.getByRole('group', { name: area }).getByRole('button', { name: value }).click()
    await rate('Stock & Availability', 'Critical')
    await rate('Customer Experience', 'Good')
    await rate('Store Operations', 'Good')
    await rate('Store Operations', 'Good') // tapping again clears it
    await page.getByLabel('What went well').fill('TEST friendly greeting')
    await page.getByLabel('Reviewed with (store manager name)').fill('TEST Manager')
    await see(page, '2 of 9 areas rated')
    await page.reload()
    await see(page, '50%')
    await shot(page, '04b-scorecard')
    await button(page, 'Done').click()
    await see(page, 'Score 50% · 2 areas rated')
  })

  await step('Summary, edit visit, complete visit', async () => {
    await button(page, 'Complete Visit').click()
    await see(page, 'Visit statistics')
    await button(page, 'Back to edit').click()
    await button(page, 'Edit').first().click()
    await button(page, 'Operations Team').click()
    await button(page, 'SAVE CHANGES').click()
    await button(page, 'View Visit Summary').click()
    await button(page, 'CONFIRM & COMPLETE VISIT').click()
    await button(page, 'GENERATE VISIT REPORT').waitFor()
    const [v] = await rows(page, 'visits')
    assert.equal(v.status, 'Completed'); assert.ok(v.endTime); assert.ok(v.participants.includes('Operations Team'))
    await shot(page, '06-summary')
  })

  let visitPdfPath
  await step('Individual PDF: preview, photos inside, download', async () => {
    await button(page, 'GENERATE VISIT REPORT').click()
    await page.locator('.preview canvas').first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    await shot(page, '07-report')
    visitPdfPath = await downloadFrom(page, () => button(page, 'Download PDF').click())
    const pdf = readFileSync(visitPdfPath)
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF')
    assert.equal(pdf.toString('latin1').match(/\/Subtype \/Image/g)?.length, 3)
    const pages = await page.locator('.preview canvas').evaluateAll(list => list.map(c => c.toDataURL('image/png').split(',')[1]))
    pages.forEach((p, i) => writeFileSync(join(out, `visit-pdf-page${i + 1}.png`), Buffer.from(p, 'base64')))
  })

  await step('Share: fallback when the browser cannot share files', async () => {
    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }) })
    await page.reload()
    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }) })
    await button(page, 'Download PDF').waitFor()
    await downloadFrom(page, () => button(page, 'SHARE REPORT').click())
    await see(page, 'Attach the PDF yourself')
    const href = await page.getByRole('link', { name: 'Open email app' }).getAttribute('href')
    assert.match(decodeURIComponent(href), /^mailto:\?subject=Store Visit Report – TEST Store One, Mall – /)
    for (const part of ['EXECUTIVE SUMMARY', 'KEY FINDINGS', 'MANAGEMENT DECISIONS', 'NEXT STEPS'])
      assert.ok((await page.locator('pre.email').textContent()).includes(part), part)
  })

  await step('Share: PDF and email text handed to the phone share menu (simulated)', async () => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
      Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared = { name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, title: d.title, text: d.text } } })
    })
    await page.reload()
    await button(page, 'SHARE REPORT').click()
    const s = await page.evaluate(() => window.__shared)
    assert.equal(s.type, 'application/pdf'); assert.ok(s.size > 10000)
    assert.match(s.title, /^Store Visit Report – /); assert.match(s.text, /Outstanding actions: 1/)
  })

  await step('Action tracker: overdue, status changes, completion with evidence', async () => {
    await nav(page, 'Home')
    assert.match(await page.locator('.stat.alert').textContent(), /1\s*Overdue/)
    await nav(page, 'Actions')
    await see(page, 'TEST replace light')
    await button(page, /Overdue only \(1\)/).click()
    await see(page, 'OVERDUE')
    await shot(page, '08-actions')
    await button(page, 'Update').click()
    await button(page, 'In Progress').last().click()
    await see(page, 'Marked In Progress')
    assert.equal((await rows(page, 'actions'))[0].status, 'In Progress')
    await button(page, 'Completed').last().click()
    await page.getByLabel('Completion remarks').fill('TEST done and checked')
    await page.getByTestId('upload-input').setInputFiles(await picture(page, 'TEST evidence', '#555'))
    await page.locator('.thumb').waitFor()
    await button(page, /Overdue only \(0\)/).waitFor()
    const [a] = await rows(page, 'actions')
    assert.equal(a.status, 'Completed'); assert.ok(a.completionDate); assert.equal(a.remarks, 'TEST done and checked')
    assert.equal((await rows(page, 'observations')).length, 3)
    assert.equal((await rows(page, 'photos')).filter(p => p.actionId).length, 1)
  })

  await step('Visit history: search, filters, old photos, previous reports', async () => {
    await nav(page, 'Visits')
    await page.getByLabel('Search store').fill('one')
    await see(page, 'TEST Store One, Mall')
    await page.getByLabel('Search store').fill('zzz')
    await see(page, 'No visits match')
    await button(page, 'Clear filters').click()
    await page.getByLabel('Region').selectOption('Central')
    await page.getByLabel('Status').selectOption('Completed')
    await page.getByLabel('Date').fill('2001-01-01')
    await see(page, 'No visits match')
    await button(page, 'Clear filters').click()
    await page.getByRole('button', { name: /TEST Store One/ }).click()
    await see(page, 'Previous reports')
    await page.locator('.thumb .pic').first().click()
    await page.locator('.lightbox img').waitFor()
    await page.locator('.lightbox button').click()
  })

  await step('Second visit: repeated issue and overdue action', async () => {
    await nav(page, 'Home')
    await button(page, 'NEW STORE VISIT').click()
    await button(page, /TEST Store One/).click()
    await button(page, 'CEO').click()
    await button(page, 'Follow-up Visit').click()
    await page.getByLabel('Visit date').fill('2027-03-10')
    await button(page, 'START VISIT').click()
    await button(page, 'ADD OBSERVATION').click()
    await button(page, 'Action').click()
    await page.getByLabel('Category').selectOption('Stock & Availability')
    await page.getByLabel('Observation / notes').fill('TEST shelf gaps again')
    await page.getByLabel('Target completion date').fill('2021-05-05')
    await button(page, 'SAVE OBSERVATION').click()
    await button(page, 'Complete Visit').click()
    await button(page, 'CONFIRM & COMPLETE VISIT').click()
  })

  await step('Overall report: figures, charts and PDF', async () => {
    await nav(page, 'Reports')
    await page.getByLabel('Reporting year').selectOption('2027')
    await see(page, 'Management overview')
    const overview = await page.locator('dl.grid').textContent()
    for (const part of ['Visit target56', 'Completed visits1', 'Remaining visits55', 'Total observations1', 'Overdue actions1', 'Closure rate0%'])
      assert.ok(overview.includes(part), `${part} not in ${overview}`)
    await button(page, 'GENERATE OVERALL PDF').click()
    await page.locator('.preview canvas').first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    const pages = await page.locator('.preview canvas').evaluateAll(list => list.map(c => c.toDataURL('image/png').split(',')[1]))
    pages.forEach((p, i) => writeFileSync(join(out, `overall-2027-page${i + 1}.png`), Buffer.from(p, 'base64')))
    // The other year holds the first visit, so both years must add up.
    const current = new Date().getFullYear()
    await nav(page, 'Reports')
    await page.getByLabel('Reporting year').selectOption(String(current))
    await see(page, 'Management overview')
    await page.waitForTimeout(500)
    await shot(page, '09-reports')
    await button(page, 'GENERATE OVERALL PDF').click()
    await page.locator('.preview canvas').first().waitFor({ timeout: 30000 })
    await downloadFrom(page, () => button(page, 'Download PDF').click())
    await nav(page, 'Reports')
    await page.getByLabel('Reporting year').selectOption('2027')
  })

  await step('Next visit shows the briefing and can close earlier actions', async () => {
    await nav(page, 'Home')
    await button(page, 'NEW STORE VISIT').click()
    await page.locator('.picklist button', { hasText: 'TEST Store One' }).click()
    await see(page, 'Pre-visit briefing')
    await see(page, 'still open')
    await button(page, 'COO').click()
    await button(page, 'Follow-up Visit').click()
    await page.getByLabel('Visit date').fill('2027-04-01')
    await button(page, 'START VISIT').click()
    await see(page, 'Follow up from earlier visits')
    await shot(page, '09b-followup')
    const open = async () => (await rows(page, 'actions')).filter(a => a.status !== 'Completed').length
    assert.equal(await open(), 1)
    await button(page, 'Done').click()
    await see(page, 'Marked Completed')
    assert.equal(await open(), 0)
    await button(page, 'View Visit Summary').click()
    await button(page, 'Delete visit').click() // keep the later counts as they were
    await see(page, 'Visit deleted')
  })

  let backupPath, before
  const snapshot = async p => {
    const data = {}
    for (const t of ['stores', 'visits', 'observations', 'actions', 'photos'])
      data[t] = (await rows(p, t)).map(r => JSON.stringify(r, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v)).sort()
    return data
  }
  await step('Backup: ZIP contains all records and photos', async () => {
    await nav(page, 'Home')
    await button(page, 'Edit visit target').click()
    await page.getByLabel('Visit target').fill('45')
    await page.reload() // saved even though the box was never left
    await see(page, 'of 45 visits completed')
    before = await snapshot(page)
    await nav(page, 'Home')
    await button(page, 'Settings').click()
    backupPath = await downloadFrom(page, () => button(page, 'CREATE BACKUP').click())
    assert.match(backupPath, /Manjaku_Store_Visit_Backup_\d{8}\.zip$/)
    const zip = await JSZip.loadAsync(readFileSync(backupPath))
    const data = JSON.parse(await zip.file('data.json').async('string'))
    assert.equal(data.visits.length, 2); assert.equal(data.photos.length, 3)
    assert.equal(Object.keys(zip.files).filter(f => f.endsWith('.jpg')).length, 3)
    await see(page, 'Last backup: ')
    await shot(page, '10-settings')
  })

  const restore = async (p, path) => { await p.getByTestId('restore-input').setInputFiles(path) }
  await step('Restore: invalid files change nothing', async () => {
    await restore(page, { name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') })
    await see(page, 'not a valid backup file')
    const zip = await JSZip.loadAsync(readFileSync(backupPath))
    zip.remove(Object.keys(zip.files).find(f => f.endsWith('.jpg')))
    await restore(page, { name: 'x.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) })
    await see(page, 'a photograph is missing')
    assert.deepEqual(await snapshot(page), before)
  })

  await step('Restore: merge does not duplicate', async () => {
    await restore(page, backupPath)
    await see(page, 'Merge with existing records')
    await button(page, 'Restore now').click()
    await see(page, 'Restore complete: 0 visits added')
    assert.deepEqual(await snapshot(page), before)
  })

  await step('Restore on a cleared phone recovers records and photos', async () => {
    const fresh = await newPhone()
    await button(fresh.page, 'Settings').click()
    await restore(fresh.page, backupPath)
    await see(fresh.page, 'Photographs')
    await shot(fresh.page, '11-restore')
    await button(fresh.page, 'Restore now').click()
    await see(fresh.page, 'Restore complete: 2 visits added')
    assert.equal((await rows(fresh.page, 'settings'))[0].visitTarget, 45) // Merge brings the target back
    assert.deepEqual(await snapshot(fresh.page), before)
    await fresh.ctx.close()
  })

  await step('Restore: replace removes what is not in the backup', async () => {
    const other = await newPhone()
    await button(other.page, 'Settings').click()
    await button(other.page, /Store list/).click()
    await button(other.page, '+ Add store').click()
    await other.page.getByLabel('Store name').fill('TEST Only Here')
    await button(other.page, 'Save store').click()
    await see(other.page, 'Store saved')
    await nav(other.page, 'Home')
    await button(other.page, 'Settings').click()
    await restore(other.page, backupPath)
    await other.page.getByLabel('Replace all existing records').check()
    await button(other.page, 'Restore now').click()
    await see(other.page, 'Restore complete')
    assert.deepEqual(await snapshot(other.page), before)
    await other.ctx.close()
  })

  await step('Offline: reopen, see old photos, record a new visit, make a PDF', async () => {
    await nav(page, 'Home')
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await ctx.setOffline(true)
    server.close(); server.closeAllConnections()
    await page.goto('about:blank')
    await page.goto(URL_)
    await see(page, 'NEW STORE VISIT')
    await button(page, 'NEW STORE VISIT').click()
    await button(page, /TEST Store Two/).click()
    await button(page, 'COO').click()
    await button(page, 'Operational Review').click()
    await button(page, 'START VISIT').click()
    await button(page, 'ADD OBSERVATION').click()
    await page.getByTestId('camera-input').setInputFiles(await picture(page, 'TEST offline', '#840'))
    await page.locator('.thumb').waitFor()
    await page.getByLabel('Category').selectOption('Customer Experience')
    await button(page, 'SAVE OBSERVATION').click()
    await see(page, 'Observation saved')
    await button(page, 'Complete Visit').click()
    await button(page, 'CONFIRM & COMPLETE VISIT').click()
    await button(page, 'GENERATE VISIT REPORT').click()
    await page.locator('.preview canvas').first().waitFor({ timeout: 30000 })
    assert.equal((await rows(page, 'visits')).length, 3)
    assert.equal((await rows(page, 'photos')).length, 4)
  })

  await step('Delete a visit removes its records only', async () => {
    await nav(page, 'Visits')
    await page.getByRole('button', { name: /TEST Store Two/ }).click()
    await button(page, 'Delete visit').click()
    await see(page, 'Visit deleted')
    assert.equal((await rows(page, 'visits')).length, 2)
    assert.equal((await rows(page, 'photos')).length, 3)
  })

  await step('Desktop width has no sideways scrolling; small phone too', async () => {
    for (const [w, h] of [[1280, 800], [320, 640]]) {
      await page.setViewportSize({ width: w, height: h })
      for (const label of ['Home', 'Visits', 'Actions', 'Reports', 'Settings']) {
        await nav(page, label)
        await page.waitForTimeout(250)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflows at ${w}px`)
      }
      await nav(page, 'Home'); await shot(page, `12-home-${w}`)
    }
  })

  await step('No page errors and no requests to other servers', async () => {
    assert.deepEqual(errors, [])
    assert.deepEqual(external, [])
  })
} catch { /* recorded above */ }
console.log(results.join('\n'))
if (errors.length) console.log('Browser errors:', errors)
await browser.close()
server.close()
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0)
