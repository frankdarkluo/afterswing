import { edit, guest, type Row, type Store } from './replica.ts'
import type { Entry } from '@afterswing/core'

export interface Queries {
  runAsync(sql: string, ...params: (string | number)[]): Promise<unknown>
  getAllAsync<T>(sql: string, ...params: (string | number)[]): Promise<T[]>
}
type Transaction = (work: (tx: Queries) => Promise<void>) => Promise<void>
export async function sqliteStore(db: Queries, transaction: Transaction, uuid: () => string): Promise<Store> {
  await transaction(async (tx) => {
    await tx.runAsync(
      'CREATE TABLE IF NOT EXISTS replicas(owner TEXT,id TEXT,body TEXT NOT NULL,PRIMARY KEY(owner,id))',
    )
    await tx.runAsync('CREATE TABLE IF NOT EXISTS cursors(owner TEXT PRIMARY KEY,revision INTEGER NOT NULL)')
    // Move legacy local records and unsent deletes into guest space, never assume ownership.
    const legacy = await tx.getAllAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='entries'",
    )
    if (!legacy.length) return
    const records = await tx.getAllAsync<{ id: string; body: string }>(
      'SELECT id,body FROM entries ORDER BY rowid',
    )
    const pending = await tx.getAllAsync<{ id: string; change_id: string; body: string | null }>(
      'SELECT * FROM pending ORDER BY seq',
    )
    const ids = new Map(pending.map((p) => [p.id, p.change_id]))
    let created = Date.now() - records.length
    for (const { id, body } of records) {
      const row = edit(guest, id, JSON.parse(body) as Entry, ids.get(id) ?? uuid(), created++)
      await tx.runAsync('INSERT INTO replicas VALUES(?,?,?)', guest, id, JSON.stringify(row))
    }
    for (const p of pending)
      if (p.body === null && p.change_id === ids.get(p.id)) {
        const row = edit(guest, p.id, null, p.change_id, Date.now())
        await tx.runAsync('INSERT OR IGNORE INTO replicas VALUES(?,?,?)', guest, p.id, JSON.stringify(row))
      }
    await tx.runAsync('DROP TABLE pending')
    await tx.runAsync('DROP TABLE entries')
  })
  return {
    async rows(owner) {
      return (await db.getAllAsync<{ body: string }>('SELECT body FROM replicas WHERE owner=?', owner)).map(
        (r) => JSON.parse(r.body) as Row,
      )
    },
    async update(owner, id, change) {
      await transaction(async (tx) => {
        const [existing] = await tx.getAllAsync<{ body: string }>(
          'SELECT body FROM replicas WHERE owner=? AND id=?',
          owner,
          id,
        )
        const old: Row | undefined = existing && JSON.parse(existing.body)
        const next = change(old)
        if (next && next !== old) {
          if (next.owner !== owner || next.id !== id) throw Error('Invalid key')
          await tx.runAsync('INSERT OR REPLACE INTO replicas VALUES(?,?,?)', owner, id, JSON.stringify(next))
        }
      })
    },
    async cursor(owner) {
      return (
        (await db.getAllAsync<{ revision: number }>('SELECT revision FROM cursors WHERE owner=?', owner))[0]
          ?.revision ?? 0
      )
    },
    async advance(owner, n) {
      await db.runAsync(
        'INSERT INTO cursors VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET revision=max(revision,excluded.revision)',
        owner,
        n,
      )
    },
  }
}
