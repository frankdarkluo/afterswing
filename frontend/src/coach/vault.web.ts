import { openDB } from 'idb'
import type { Connection } from '@afterswing/core/coaching/api.ts'

// Origin-scoped, separate from notebook entries and Supabase. Same-origin code
// can still use a CryptoKey. This only avoids saving the raw credential as text.
export function browserVault(owner: string) {
  async function withStore<T>(op: (db: Awaited<ReturnType<typeof openDB>>) => Promise<T>) {
    const db = await openDB('afterswing-coach-settings', 1, {
      upgrade: (db) => {
        db.createObjectStore('connections')
      },
    })
    try {
      return await op(db)
    } finally {
      db.close()
    }
  }
  const aad = new TextEncoder().encode(owner)
  return {
    async read(): Promise<Connection | null> {
      const row = await withStore((db) => db.get('connections', owner))
      if (!row) return null
      const bytes = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: row.iv, additionalData: aad },
        row.handle,
        row.cipher,
      )
      return JSON.parse(new TextDecoder().decode(bytes))
    },
    async save(value: Connection) {
      const handle = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ])
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const bytes = new TextEncoder().encode(JSON.stringify(value))
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, handle, bytes)
      await withStore((db) => db.put('connections', { handle, iv, cipher }, owner))
    },
    async remove() {
      await withStore((db) => db.delete('connections', owner))
    },
  }
}
export const vault = browserVault
