import { openDatabaseAsync } from 'expo-sqlite'
import { randomUUID } from 'expo-crypto'
import { sqliteStore } from './sqlite'

async function open() {
  const db = await openDatabaseAsync('afterswing.db')

  // Exclusive Expo transactions use a separate connection. Serialize writers without
  // holding a transaction open across network requests.
  let tail = Promise.resolve()
  return sqliteStore(
    db,
    (work) => {
      const next = tail.then(() => db.withExclusiveTransactionAsync((tx) => work(tx)))
      tail = next.catch(() => {})
      return next
    },
    randomUUID,
  )
}
export const database = open()
