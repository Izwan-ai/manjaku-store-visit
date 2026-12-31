import { importStores } from './csv'

/** Opens the built-in store list with the user's code and saves it on this phone. */
export async function unlockStores(input: string) {
  const code = input.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!code) throw new Error('Please type your unlock code.')
  const res = await fetch('./stores.bin')
  if (!res.ok) throw new Error('The store list could not be loaded. Please reopen the app and try again.')
  const data = new Uint8Array(await res.arrayBuffer())
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: data.slice(0, 16), iterations: 600_000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  let csv: ArrayBuffer
  try {
    csv = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(16, 28) }, key, data.slice(28))
  } catch {
    throw new Error('That code is not correct.')
  }
  return importStores(new TextDecoder().decode(csv))
}
