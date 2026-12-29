import type { SQLiteDatabase } from 'expo-sqlite'
import type { ExchangeStore } from './exchangeJournal.ts'

export async function sqliteExchange(db: Pick<SQLiteDatabase, 'runAsync' | 'getFirstAsync'>): Promise<ExchangeStore> {
  await db.runAsync('CREATE TABLE IF NOT EXISTS exchange(owner TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)')
  return {
    async read(owner) {
      return (await db.getFirstAsync<{ body: string }>('SELECT body FROM exchange WHERE owner=?', owner))?.body
    },
    async replace(owner, expected, value) {
      // A single conditional statement compares and writes atomically, even on first save.
      const result = expected === undefined
        ? await db.runAsync('INSERT INTO exchange VALUES(?,?) ON CONFLICT(owner) DO NOTHING', owner, value)
        : await db.runAsync('UPDATE exchange SET body=? WHERE owner=? AND body=?', value, owner, expected)
      return result.changes === 1
    },
  }
}

let store: Promise<ExchangeStore> | undefined
export function exchangeStore() {
  const { openDatabaseAsync }: typeof import('expo-sqlite') = require('expo-sqlite')
  return store ??= openDatabaseAsync('afterswing-exchange-v1.db').then(sqliteExchange)
}
