import { previewOnly } from '../design'
import { openDB, type DBSchema } from 'idb'
import type { Entry } from './types'
interface Journal extends DBSchema {
  entries: {
    key: string
    value: { data: Entry; updated: number; serverVersion: number }
    indexes: { updated: number }
  }
  pending: {
    key: string
    value: {
      changeId: string
      id: string
      data: Entry | null
      baseVersion: number
      attempts: number
      retryAt: number
    }
  }
  syncState: { key: string; value: string }
}

export type PendingChange = {
  changeId: string
  id: string
  data: Entry | null
  baseVersion: number
  attempts: number
  retryAt: number
}
// Open a disposable first-run experience without reading or changing the regular notebook.
const preview = new Map<string, Entry>()
// Separate preview database. Never upgrade or overwrite the standalone journal.
const database = previewOnly
  ? null
  : openDB<Journal>('afterswing-expo', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('entries')) {
          db.createObjectStore('entries').createIndex('updated', 'updated')
        }
        if (!db.objectStoreNames.contains('pending')) db.createObjectStore('pending')
        if (!db.objectStoreNames.contains('syncState')) db.createObjectStore('syncState')
      },
    })
export async function list(): Promise<Entry[]> {
  if (!database) return [...preview.values()]
  const db = await database
  return (await db.getAllFromIndex('entries', 'updated')).map((row) => row.data)
}
export async function write(id: string, data: Entry | null) {
  if (!database) {
    preview.delete(id)
    if (data) preview.set(id, data)
    return
  }
  const db = await database
  const tx = db.transaction(['entries', 'pending'], 'readwrite')
  const previous = await tx.objectStore('entries').get(id)
  const changeId = crypto.randomUUID()
  if (data) {
    await tx.objectStore('entries').put(
      { data, updated: Date.now(), serverVersion: previous?.serverVersion ?? 0 },
      id,
    )
  } else {
    await tx.objectStore('entries').delete(id)
  }
  await tx.objectStore('pending').put(
    {
      changeId,
      id,
      data,
      baseVersion: previous?.serverVersion ?? 0,
      attempts: 0,
      retryAt: 0,
    },
    id,
  )
  await tx.done
}

export async function pendingChanges(now = Date.now()): Promise<PendingChange[]> {
  if (!database) return []
  const db = await database
  const rows = await db.getAll('pending')
  return rows.filter((row) => row.retryAt <= now)
}

export async function acknowledge(changeId: string, id: string, serverVersion: number) {
  if (!database) return
  const db = await database
  const tx = db.transaction(['entries', 'pending'], 'readwrite')
  const pending = await tx.objectStore('pending').get(id)
  if (!pending || pending.changeId !== changeId) {
    await tx.done
    return
  }
  const row = await tx.objectStore('entries').get(id)
  if (row) {
    await tx.objectStore('entries').put({ ...row, serverVersion }, id)
  }
  await tx.objectStore('pending').delete(id)
  await tx.done
}

export async function defer(changeId: string, id: string, attempts: number, retryAt: number) {
  if (!database) return
  const db = await database
  const pending = await db.get('pending', id)
  if (!pending || pending.changeId !== changeId) return
  await db.put('pending', { ...pending, attempts, retryAt }, id)
}

export async function cursor() {
  if (!database) return 0
  const db = await database
  return Number((await db.get('syncState', 'cursor')) ?? 0)
}

export async function applyRemotePage(
  records: { id: string; data: Entry | null; serverVersion: number }[],
  nextCursor: number,
) {
  if (!database) return
  const db = await database
  const tx = db.transaction(['entries', 'pending', 'syncState'], 'readwrite')
  for (const remote of records) {
    // Never silently overwrite a local user change that has not reached the server.
    if (await tx.objectStore('pending').get(remote.id)) continue
    if (remote.data) {
      await tx.objectStore('entries').put(
        { data: remote.data, updated: Date.now(), serverVersion: remote.serverVersion },
        remote.id,
      )
    } else {
      await tx.objectStore('entries').delete(remote.id)
    }
  }
  // Cursor advances in the same transaction as the whole page.
  await tx.objectStore('syncState').put(String(nextCursor), 'cursor')
  await tx.done
}
