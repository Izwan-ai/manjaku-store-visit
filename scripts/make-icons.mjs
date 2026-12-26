// Builds public/logo.png and the app icons from the company logo picture (needs Microsoft Edge).
// Run: node scripts/make-icons.mjs [path-to-logo-picture]   (default: public/logo.png)
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const out = name => fileURLToPath(new URL(`../public/${name}.png`, import.meta.url))
const source = readFileSync(process.argv[2] ?? out('logo')).toString('base64')
const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage()
const files = await page.evaluate(async source => {
  const img = new Image()
  img.src = `data:image/png;base64,${source}`
  await img.decode()
  const canvas = (w, h) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = c.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
    g.imageSmoothingQuality = 'high'
    return [c, g]
  }
  // Trim the empty white border.
  const [full, fg] = canvas(img.width, img.height)
  fg.drawImage(img, 0, 0)
  const px = fg.getImageData(0, 0, img.width, img.height).data
  let l = img.width, t = img.height, r = 0, b = 0
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const i = (y * img.width + x) * 4
    if (Math.min(px[i], px[i + 1], px[i + 2]) > 240) continue
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y)
  }
  const pad = 4
  l = Math.max(0, l - pad); t = Math.max(0, t - pad); r = Math.min(img.width - 1, r + pad); b = Math.min(img.height - 1, b + pad)
  const w = r - l + 1, h = b - t + 1
  const [logo, lg] = canvas(w, h)
  lg.drawImage(full, l, t, w, h, 0, 0, w, h)
  const icon = (size, share) => {
    const [c, g] = canvas(size, size)
    const iw = size * share, ih = (iw * h) / w
    g.drawImage(logo, (size - iw) / 2, (size - ih) / 2, iw, ih)
    return c
  }
  return Object.fromEntries(Object.entries({
    logo, 'icon-192': icon(192, 0.9), 'icon-512': icon(512, 0.9),
    'icon-maskable-512': icon(512, 0.74), 'apple-touch-icon': icon(180, 0.9),
  }).map(([name, c]) => [name, c.toDataURL('image/png').split(',')[1]]))
}, source)
await browser.close()
for (const [name, data] of Object.entries(files)) writeFileSync(out(name), Buffer.from(data, 'base64'))
