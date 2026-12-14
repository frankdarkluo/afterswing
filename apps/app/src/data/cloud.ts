import 'react-native-url-polyfill/auto'
import { createClient } from '@supabase/supabase-js'
import * as SecureStore from 'expo-secure-store'
import { Linking, Platform } from 'react-native'
import { previewOnly } from '../design'
import { guest, type Cloud, type Remote } from './replica'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
const web = Platform.OS === 'web'
const storage = {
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
function connect() {
  if (previewOnly || !url || !key || key.startsWith('sb_secret_')) return null
  try {
    return createClient(url, key, {
      auth: {
        flowType: 'pkce',
        storage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  } catch {
    return null
  }
}
const client = connect()
export const configured = !!client
// Keep the local partition available offline, even if refreshing the token fails.
// Only an explicit sign-in/out switches it. A stale session cannot write as another owner.
const selection = client ? 'afterswing-owner-' + new URL(url!).hostname : 'afterswing-owner'
export async function selectedOwner() {
  if (!client) return guest
  return (await storage.getItem(selection)) || guest
}
async function select(owner: string | undefined) {
  if (!owner) throw Error('Missing account')
  await storage.setItem(selection, owner)
  return owner
}
function callback() {
  return web ? location.origin + location.pathname : 'afterswing://auth'
}
export async function requestEmail(email: string) {
  const { error } = await client!.auth.signInWithOtp({ email, options: { emailRedirectTo: callback() } })
  if (error) throw error
}
export async function verify(email: string, token: string) {
  const { data, error } = await client!.auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw error
  return select(data.session?.user.id)
}
export async function exchange(link: string | null) {
  if (!client || !link) return
  const u = new URL(link)
  if (web ? u.origin + u.pathname !== callback() : u.protocol !== 'afterswing:' || u.hostname !== 'auth')
    return
  const code = u.searchParams.get('code')
  if (!code) return
  if (web) {
    u.searchParams.delete('code')
    history.replaceState(history.state, '', u.href)
  }
  const { data, error } = await client.auth.exchangeCodeForSession(code)
  if (error) throw error
  return select(data.session?.user.id)
}
export function watchLinks(onLogin: (owner: string) => void, failed: () => void) {
  if (!client) return
  let active = true
  const handle = (link: string | null) =>
    exchange(link)
      .then((id) => {
        if (active && id) onLogin(id)
      })
      .catch(failed)
  if (web) void handle(location.href)
  else void Linking.getInitialURL().then(handle).catch(failed)
  const switchTab = (event: StorageEvent) => {
    if (event.key === selection && active) onLogin(event.newValue || guest)
  }
  if (web) window.addEventListener('storage', switchTab)
  const sub = web ? null : Linking.addEventListener('url', (e) => void handle(e.url))
  return () => {
    active = false
    sub?.remove()
    if (web) window.removeEventListener('storage', switchTab)
  }
}
async function authorize(owner: string) {
  if (!client || owner === guest || (await selectedOwner()) !== owner)
    throw Error('No authenticated notebook')
  const { data, error } = await client.auth.getSession()
  if (error || data.session?.user.id !== owner) throw Error('Sign in again')
}
export async function logout() {
  await storage.removeItem(selection)
  // Clear local session even if the refresh token is expired.
  if (client) await client.auth.signOut({ scope: 'local' }).catch(() => {})
}

function timeout() {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function')
    return AbortSignal.timeout(15000)
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 15000)
  return controller.signal
}
export const cloud: Cloud = {
  async push(row) {
    if (!client || row.owner === guest || !row.pending) throw Error('No authenticated notebook')
    await authorize(row.owner)
    const { data, error } = await client
      .rpc('apply_notebook_change', {
        p_owner: row.owner,
        p_change: row.pending.changeId,
        p_id: row.id,
        p_type: row.kind,
        p_base: row.revision,
        p_created_ms: row.created,
        p_data: row.data,
      })
      .abortSignal(timeout())
    if (error || !data) throw Error('Push unavailable')
    return data
  },
  async pull(owner, after) {
    if (!client || owner === guest) throw Error('No authenticated notebook')
    await authorize(owner)
    const { data, error } = await client
      .from('notebook_entries')
      .select('*')
      .eq('user_id', owner)
      .gt('revision', after)
      .order('revision')
      .limit(100)
      .abortSignal(timeout())
    if (error || !data) throw Error('Pull unavailable')
    return data as Remote[]
  },
}
