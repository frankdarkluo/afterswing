import { openDB, type DBSchema } from 'idb'
import { previewOnly } from '../../ui/design.ts'
import type { ExchangeStore } from './exchangeJournal.ts'

interface ExchangeDB extends DBSchema {
  exchange: { key: string; value: string }
}

export async function indexedExchange(name = 'afterswing-exchange-v1'): Promise<ExchangeStore & { close: () => void }> {
  const db = await openDB<ExchangeDB>(name, 1, {
    upgrade(database) { database.createObjectStore('exchange') },
    blocking() { db.close() },
  })
  return {
    close: () => db.close(),
    read: owner => db.get('exchange', owner),
    async replace(owner, expected, value) {
      const tx = db.transaction('exchange', 'readwrite')
      async function change() {
        if (await tx.store.get(owner) !== expected) return false
        await tx.store.put(value, owner)
        return true
      }
      const [changed] = await Promise.all([change(), tx.done])
      return changed
    },
  }
}

export function temporaryExchange(): ExchangeStore {
  const rows = new Map<string, string>()
  return {
    async read(owner) { return rows.get(owner) },
    async replace(owner, expected, value) {
      if (rows.get(owner) !== expected) return false
      rows.set(owner, value)
      return true
    },
  }
}

let store: Promise<ExchangeStore> | undefined
export function exchangeStore() {
  return store ??= previewOnly ? Promise.resolve(temporaryExchange()) : indexedExchange()
}
