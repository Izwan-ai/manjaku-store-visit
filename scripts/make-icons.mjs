// Draws the app icons (white "M" with a pink bar on navy). Run: node scripts/make-icons.mjs
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const M = [[20, 68], [20, 24], [31, 24], [50, 46], [69, 24], [80, 24], [80, 68], [69, 68], [69, 41], [50, 62], [31, 41], [31, 68]]
const inside = (x, y) => M.reduce((hit, [ax, ay], i) => {
  const [bx, by] = M[(i + 1) % M.length]
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit
}, false)

function colour(x, y) {
  if (inside(x, y)) return [255, 255, 255]
  if (x >= 20 && x <= 80 && y >= 75 && y <= 81) return [214, 42, 107]
  return [20, 40, 92]
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function png(size, scale) {
  const raw = Buffer.alloc(size * (size * 3 + 1))
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0]
      for (let s = 0; s < 16; s++) {
        const x = (((px + ((s % 4) + 0.5) / 4) / size) * 100 - 50) / scale + 50
        const y = (((py + (Math.floor(s / 4) + 0.5) / 4) / size) * 100 - 50) / scale + 50
        colour(x, y).forEach((v, i) => (sum[i] += v))
      }
      sum.forEach((v, i) => (raw[py * (size * 3 + 1) + 1 + px * 3 + i] = Math.round(v / 16)))
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head[8] = 8
  head[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const [name, size, scale] of [['icon-192', 192, 1.1], ['icon-512', 512, 1.1], ['icon-maskable-512', 512, 0.85], ['apple-touch-icon', 180, 1.05]])
  writeFileSync(new URL(`../public/${name}.png`, import.meta.url), png(size, scale))
