import { previewOnly } from '../design'
import { openDB, type DBSchema } from 'idb'
import type { Entry } from './types'
interface Journal extends DBSchema {
  entries: { key: string; value: { data: Entry; updated: number }; indexes: { updated: number } }
}
// Open a disposable first-run experience without reading or changing the regular notebook.
const preview = new Map<string, Entry>()
// Separate preview database. Never upgrade or overwrite the standalone journal.
const database = previewOnly
  ? null
  : openDB<Journal>('afterswing-expo', 1, {
      upgrade(db) {
        db.createObjectStore('entries').createIndex('updated', 'updated')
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
  if (data) await db.put('entries', { data, updated: Date.now() }, id)
  else await db.delete('entries', id)
}
