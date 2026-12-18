import * as SecureStore from 'expo-secure-store'
import type { Connection } from '@afterswing/core/coaching/api.ts'

// Native only. Metro picks vault.web.ts for the browser.
export function vault(owner: string) {
  const name = 'afterswing.coach.' + owner
  return {
    async read(): Promise<Connection | null> {
      const value = await SecureStore.getItemAsync(name)
      return value ? JSON.parse(value) : null
    },
    async save(value: Connection) {
      await SecureStore.setItemAsync(name, JSON.stringify(value), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      })
    },
    async remove() {
      await SecureStore.deleteItemAsync(name)
    },
  }
}
