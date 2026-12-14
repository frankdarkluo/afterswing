import { openDatabaseAsync } from 'expo-sqlite'
import { randomUUID } from 'expo-crypto'
import { schema, statements } from '@afterswing/core'
import type { Entry } from './types'

async function open() {
  const db = await openDatabaseAsync('afterswing.db')
  await db.execAsync(schema)
  // Existing installations predate the sync columns. ALTERs are intentionally
  // additive so upgrading never replaces the user's local notebook.
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(entries)')
  if (!columns.some((column) => column.name === 'server_version')) {
    await db.execAsync('ALTER TABLE entries ADD COLUMN server_version INTEGER NOT NULL DEFAULT 0')
  }
  return db
}
const database = open()
export async function list(): Promise<Entry[]> {
  const db = await database
  const rows = await db.getAllAsync<{ body: string }>('SELECT body FROM entries ORDER BY rowid')
  return rows.map((row) => JSON.parse(row.body))
}
export type PendingChange = {
  changeId: string
  id: string
  data: Entry | null
  baseVersion: number
  attempts: number
  retryAt: number
}

export async function write(id: string, data: Entry | null) {
  const db = await database
  const previous = await db.getFirstAsync<{ server_version: number }>(
    'SELECT server_version FROM entries WHERE id=?',
    id,
  )
  const change = {
    id,
    changeId: randomUUID(),
    data,
    baseVersion: previous?.server_version ?? 0,
  }
  await db.withExclusiveTransactionAsync(async (tx) => {
    for (const [sql, ...args] of statements(change)) await tx.runAsync(sql, ...args)
  })
}

export async function pendingChanges(now = Date.now()): Promise<PendingChange[]> {
  const db = await database
  const rows = await db.getAllAsync<{
    change_id: string
    id: string
    body: string | null
    base_version: number
    attempts: number
    retry_at: number
  }>(
    `SELECT change_id,id,body,base_version,attempts,retry_at
       FROM pending
      WHERE retry_at<=?
      ORDER BY seq`,
    now,
  )
  return rows.map((row) => ({
    changeId: row.change_id,
    id: row.id,
    data: row.body === null ? null : (JSON.parse(row.body) as Entry),
    baseVersion: row.base_version,
    attempts: row.attempts,
    retryAt: row.retry_at,
  }))
}

export async function acknowledge(changeId: string, id: string, serverVersion: number) {
  const db = await database
  await db.withExclusiveTransactionAsync(async (tx) => {
    const pending = await tx.getFirstAsync<{ change_id: string }>(
      'SELECT change_id FROM pending WHERE id=?',
      id,
    )
    if (!pending || pending.change_id !== changeId) return
    await tx.runAsync('UPDATE entries SET server_version=? WHERE id=?', serverVersion, id)
    await tx.runAsync('DELETE FROM pending WHERE id=? AND change_id=?', id, changeId)
  })
}

export async function defer(changeId: string, id: string, attempts: number, retryAt: number) {
  const db = await database
  await db.runAsync(
    'UPDATE pending SET attempts=?,retry_at=? WHERE id=? AND change_id=?',
    attempts,
    retryAt,
    id,
    changeId,
  )
}

export async function cursor() {
  const db = await database
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM sync_state WHERE key='cursor'",
  )
  return Number(row?.value ?? 0)
}

export async function applyRemotePage(
  records: { id: string; data: Entry | null; serverVersion: number }[],
  nextCursor: number,
) {
  const db = await database
  await db.withExclusiveTransactionAsync(async (tx) => {
    for (const remote of records) {
      const pending = await tx.getFirstAsync<{ change_id: string }>(
        'SELECT change_id FROM pending WHERE id=?',
        remote.id,
      )
      // Never silently overwrite a local user change that has not reached the server.
      if (pending) continue
      if (remote.data) {
        await tx.runAsync(
          `INSERT INTO entries(id,body,server_version) VALUES(?,?,?)
           ON CONFLICT(id) DO UPDATE SET body=excluded.body,server_version=excluded.server_version`,
          remote.id,
          JSON.stringify(remote.data),
          remote.serverVersion,
        )
      } else {
        await tx.runAsync('DELETE FROM entries WHERE id=?', remote.id)
      }
    }
    // Cursor advances in the same transaction as the complete page.
    await tx.runAsync(
      `INSERT INTO sync_state(key,value) VALUES('cursor',?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
      String(nextCursor),
    )
  })
}
