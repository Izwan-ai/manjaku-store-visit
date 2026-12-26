// Proves that records on a phone survive an app update.
// Run before publishing: npm run test:upgrade            (compares the published version with your changes)
//                    or: npm run test:upgrade -- <commit> (starts from an older version)
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright-core'

const from = process.argv[2] ?? 'origin/main'
const oldDir = resolve('test-output/old-version')
rmSync(oldDir, { recursive: true, force: true })
mkdirSync(oldDir, { recursive: true })
const tar = join(oldDir, 'old.tar')
writeFileSync(tar, execFileSync('git', ['archive', from], { maxBuffer: 100 * 1024 * 1024 }))
execFileSync('tar', ['-xf', 'old.tar'], { cwd: oldDir })
const vite = resolve('node_modules/vite/bin/vite.js')
execFileSync(process.execPath, [vite, 'build'], { cwd: oldDir, stdio: 'ignore' })
execFileSync(process.execPath, [vite, 'build'], { stdio: 'ignore' })

// One web address, whose files are swapped to imitate publishing a new version.
let dist = join(oldDir, 'dist')
const BASE = '/manjaku-store-visit/'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0])
  const file = join(dist, path.slice(BASE.length) || 'index.html')
  if (!path.startsWith(BASE) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' })
  res.end(readFileSync(file))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}${BASE}`

const browser = await chromium.launch({ channel: 'msedge' })
const ctx = await browser.newContext({ ...devices['Pixel 7'] })
const open = async () => {
  const page = await ctx.newPage()
  await page.goto(url)
  await page.getByRole('button', { name: 'NEW STORE VISIT' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  return page
}
const cacheNames = page => page.evaluate(() => caches.keys())
/** Every saved record, with a fingerprint of each photo. */
const snapshot = page => page.evaluate(() => new Promise((done, fail) => {
  const request = indexedDB.open('manjaku-store-visit')
  request.onerror = () => fail(request.error)
  request.onsuccess = async () => {
    const db = request.result
    const out = {}
    for (const name of [...db.objectStoreNames].sort()) {
      const rows = await new Promise(ok => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => ok(q.result) })
      for (const row of rows) if (row.blob) {
        const hash = await crypto.subtle.digest('SHA-256', await row.blob.arrayBuffer())
        row.blob = Array.from(new Uint8Array(hash)).join('.')
      }
      out[name] = rows
    }
    db.close()
    done(out)
  }
}))

let failed = false
try {
  let page = await open()
  const button = name => page.getByRole('button', { name, exact: true })
  await button('NEW STORE VISIT').click()
  await button('+ Add new store').click()
  await page.getByLabel('Store name').fill('TEST Upgrade Store')
  await button('Save store').click()
  await button('COO').click()
  await button('Operational Review').click()
  await button('START VISIT').click()
  await button('ADD OBSERVATION').click()
  const jpg = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; c.getContext('2d').fillRect(0, 0, 450, 300); return c.toDataURL('image/jpeg').split(',')[1] })
  await page.getByTestId('camera-input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') })
  await page.locator('.thumb').waitFor()
  await page.getByLabel('Category').selectOption('Store Operations')
  await button('Action').click()
  await page.getByLabel('Observation / notes').fill('TEST keep me after the update')
  await button('SAVE OBSERVATION').click()
  await page.getByText('Observation saved').waitFor()

  const before = await snapshot(page)
  const oldCache = await cacheNames(page)
  assert.equal(before.photos.length, 1)
  await page.close() // the user closes the app

  dist = resolve('dist') // the new version is published
  page = await open() // first opening downloads the update
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting, null, { timeout: 30000 })
    .catch(() => { throw new Error('No update was found. The two versions may be identical.') })
  await page.close()
  page = await open() // second opening runs it
  await page.waitForFunction(old => caches.keys().then(k => k.length === 1 && k[0] !== old), oldCache[0])

  assert.deepEqual(await snapshot(page), before)
  await page.getByText('Unfinished visit: TEST Upgrade Store').click()
  await page.getByText('TEST keep me after the update').first().waitFor()
  await ctx.setOffline(true)
  await page.reload()
  await page.getByText('TEST keep me after the update').first().waitFor()
  console.log(`PASS  Updated from ${from}: store, visit, observation, action and photo unchanged, online and offline`)
} catch (e) {
  failed = true
  console.log(`FAIL  ${e.message}`)
}
await browser.close()
server.close()
server.closeAllConnections()
process.exit(failed ? 1 : 0)
