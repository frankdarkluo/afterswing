import { openDatabaseAsync } from 'expo-sqlite'
import { randomUUID } from 'expo-crypto'
import { schema, statements } from '@afterswing/core'
import type { Entry } from './types'

async function open() {
  const db = await openDatabaseAsync('afterswing.db')
  await db.execAsync(schema)
  return db
}
const database = open()
export async function list(): Promise<Entry[]> {
  const db = await database
  const rows = await db.getAllAsync<{ body: string }>('SELECT body FROM entries ORDER BY rowid')
  return rows.map((row) => JSON.parse(row.body))
}
export async function write(id: string, data: Entry | null) {
  const db = await database
  const change = { id, changeId: randomUUID(), data }
  await db.withExclusiveTransactionAsync(async (tx) => {
    for (const [sql, ...args] of statements(change)) await tx.runAsync(sql, ...args)
  })
}
