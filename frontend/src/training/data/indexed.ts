import { openDB, type DBSchema } from 'idb'
import { edit, guest, type Row, type Store } from './replica.ts'
import type { Entry } from '@afterswing/core'

interface Journal extends DBSchema {
  entries: { key: string; value: { data: Entry; updated: number }; indexes: { updated: number } }
  replicas: { key: [string, string]; value: Row; indexes: { owner: string } }
  cursors: { key: string; value: number }
}
export async function indexedStore(
  uuid: () => string,
  name = 'afterswing-expo',
): Promise<Store & { close: () => void }> {
  const db = await openDB<Journal>(name, 2, {
    upgrade(database, version, _newVersion, tx) {
      const replicas = database.createObjectStore('replicas', { keyPath: ['owner', 'id'] })
      replicas.createIndex('owner', 'owner')
      database.createObjectStore('cursors')
      if (version === 1) {
        // Requests in this versionchange transaction commit together, or the v1 store survives.
        tx.objectStore('entries')
          .index('updated')
          .getAll()
          .then((items) => {
            for (const { data, updated } of items)
              void replicas.add(edit(guest, data.id, data, uuid(), updated))
            database.deleteObjectStore('entries')
          })
          .catch(() => tx.abort())
      }
    },
    blocking() {
      db.close()
    },
  })
  return {
    close: () => db.close(),
    rows: (owner) => db.getAllFromIndex('replicas', 'owner', owner),
    async update(owner, id, change) {
      const tx = db.transaction('replicas', 'readwrite')
      const old = await tx.store.get([owner, id])
      const next = change(old)
      if (next && next !== old) {
        if (next.id !== id || next.owner !== owner) throw Error('Invalid key')
        await tx.store.put(next)
      }
      await tx.done
    },
    async cursor(owner) {
      return (await db.get('cursors', owner)) ?? 0
    },
    async advance(owner, n) {
      const tx = db.transaction('cursors', 'readwrite')
      if (((await tx.store.get(owner)) ?? 0) < n) await tx.store.put(n, owner)
      await tx.done
    },
  }
}
