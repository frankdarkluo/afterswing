import { randomUUID } from 'expo-crypto'
import { previewOnly } from '../../ui/design'

import { indexedStore } from './indexed'
import type { Row, Store } from './replica'

function temporary(): Store {
  const rows = new Map<string, Row>()
  return {
    async rows(owner) {
      return [...rows.values()].filter((row) => row.owner === owner)
    },
    async update(owner, id, change) {
      const key = owner + ':' + id
      const next = change(rows.get(key))
      if (next) rows.set(key, next)
    },
    async cursor() {
      return 0
    },
    async advance() {},
  }

}
export const database: Promise<Store> = previewOnly ? Promise.resolve(temporary()) : indexedStore(randomUUID)
