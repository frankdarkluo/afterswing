import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'

const web = Platform.OS === 'web'
export const storage = {
  async getItem(k: string) {
    return web ? localStorage.getItem(k) : SecureStore.getItemAsync(k)
  },
  async setItem(k: string, v: string) {
    if (web) localStorage.setItem(k, v)
    else await SecureStore.setItemAsync(k, v)
  },
  async removeItem(k: string) {
    if (web) localStorage.removeItem(k)
    else await SecureStore.deleteItemAsync(k)
  },
}
