import 'react-native-url-polyfill/auto'
import { storage } from './storage'
import { Linking, Platform } from 'react-native'
import { previewOnly } from '../../ui/design'
import { guest, type Cloud, type Remote } from './replica'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
export const signInOnly = process.env.EXPO_PUBLIC_BETA_SIGN_IN_ONLY === '1'
const web = Platform.OS === 'web'
function connect(url: string, key: string) {
  if (previewOnly || key.startsWith('sb_secret_')) return null
  // Metro can omit the SDK entirely from builds without a sync project.
  const { createClient }: typeof import('@supabase/supabase-js') = require('@supabase/supabase-js')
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
const client = url && key ? connect(url, key) : null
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
  // A bookmark ending in index.html must use the same allowlisted URL as the home-screen app.
  return web ? new URL('./', location.href).href : 'afterswing://auth'
}
export async function requestEmail(email: string) {
  const invite = web && new URLSearchParams(location.search).get('invite') === '1'
  const { error } = await client!.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: callback() + (invite ? '?invite=1' : ''),
      shouldCreateUser: !signInOnly,
    },
  })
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
  if (web ? u.origin !== location.origin || u.pathname !== location.pathname : u.protocol !== 'afterswing:' || u.hostname !== 'auth')
    return
  const code = u.searchParams.get('code')
  // An expired email can return an error in the fragment without an exchange code.
  const fragment = new URLSearchParams(u.hash.slice(1))
  const rejected = (params: URLSearchParams) => params.has('error') || params.has('error_code')
  const failed = rejected(u.searchParams) || rejected(fragment)
  if (!code && !failed) return
  if (web) {
    for (const key of ['code', 'error', 'error_code', 'error_description']) u.searchParams.delete(key)
    if (rejected(fragment)) u.hash = ''
    history.replaceState(history.state, '', u.href)
  }
  if (!code || failed) throw Error('Invalid sign-in link')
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
  if (!web) void Linking.getInitialURL().then(handle).catch(failed)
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
  const auth = client?.auth
  if (!auth) return
  // The SDK clears this device first. Don't keep the account visible while remote revocation is pending.
  await new Promise<void>((resolve) => {
    const { data: { subscription } } = auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') finish()
    })
    function finish() {
      subscription.unsubscribe()
      resolve()
    }
    void auth.signOut({ scope: 'local' }).then(finish, finish)
  })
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
