import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

// Blocks the page from contacting any other server – visit data cannot leave the phone by accident.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; " +
  "font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'"

/** Writes a service worker that stores every built file, so the app opens without internet. */
function offline(builtAt: string): Plugin {
  let out = 'dist'
  return {
    name: 'offline',
    apply: 'build',
    configResolved: c => { out = join(c.root, c.build.outDir) },
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
    closeBundle() {
      const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
        .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
      const files = walk(out).filter(f => !f.endsWith('sw.js') && !f.endsWith('version.json'))
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(f))
      const list = ['./', ...files.map(f => `./${relative(out, f).replaceAll('\\', '/')}`)]
      // Not stored for offline use, so the app can read the date of a newer version from the website.
      writeFileSync(join(out, 'version.json'), JSON.stringify({ builtAt }))
      writeFileSync(join(out, 'sw.js'), `const CACHE = 'msv-${hash.digest('hex').slice(0, 12)}'
const FILES = ${JSON.stringify(list)}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting() })
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('msv-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request, { ignoreSearch: true })) ||
    (e.request.mode === 'navigate' && await c.match('./index.html')) ||
    fetch(e.request)))
})
`)
    },
  }
}

const BUILD_TIME = new Date().toISOString()

export default defineConfig({
  define: { __BUILD_TIME__: JSON.stringify(BUILD_TIME) },
  base: './', // works under any GitHub Pages project address
  plugins: [react(), offline(BUILD_TIME)],
  build: { chunkSizeWarningLimit: 1500 },
})
