// Encrypts the store list so it can ship inside the public app.
// Run: node scripts/lock-stores.mjs <store-list.csv>
// The unlock code is kept in Manjaku_unlock_code.txt (never committed). It is random on purpose:
// the encrypted file is public, so a short or guessable code could be cracked.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const codeFile = new URL('../Manjaku_unlock_code.txt', import.meta.url)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
if (!existsSync(codeFile)) {
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => ALPHABET[b % 32]).join('')
  writeFileSync(codeFile, `${chars.match(/.{4}/g).join('-')}\n`)
}
const code = readFileSync(codeFile, 'utf8').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
const salt = crypto.getRandomValues(new Uint8Array(16))
const iv = crypto.getRandomValues(new Uint8Array(12))
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey'])
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, readFileSync(process.argv[2]))
writeFileSync(new URL('../public/stores.bin', import.meta.url), Buffer.concat([salt, iv, Buffer.from(sealed)]))
console.log('Store list locked into public/stores.bin')
