import { randomUUID } from 'expo-crypto'
import { availableModels, type Connection } from '@afterswing/core/coaching/api.ts'
import { vault } from './vault'

// Only the launcher serves this marker. A bookmarked launch URL must never
// silently fall through to a saved online provider, even after the server exits.
export function launchVault(owner: string) {
  if (typeof document === 'undefined' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(location.origin)) return
  const runtime = document.querySelector<HTMLMetaElement>('meta[name="afterswing-runtime"]')?.content
  if (!runtime && !new URLSearchParams(location.search).has('launch')) return
  const slot = 'launch.' + owner
  const store = vault(slot)
  const base = location.origin + '/v1'

  async function read() {
    const binding = sessionStorage.getItem(slot)
    if (!runtime || !binding?.startsWith(runtime + ':')) return null
    const value = await store.read()
    if (value?.provider !== 'local' || value.base !== base || binding !== runtime + ':' + value.scope) return null
    return value
  }
  async function save(value: Connection) {
    if (!runtime || !value.scope || value.provider !== 'local' || value.base !== base) throw Error()
    await store.save(value)
    sessionStorage.setItem(slot, runtime + ':' + value.scope)
  }
  async function connect() {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="afterswing-launch"]')
    if (meta && runtime) {
      const key = meta.content
      meta.remove()
      if (!/^[\w-]{43}$/.test(key)) throw Error()
      const draft: Connection = { provider: 'local', base, key, enabled: true, model: '', scope: randomUUID() }
      // Authenticated readiness check only: no chat, training data or paid inference.
      const [model] = await availableModels(draft)
      await save({ ...draft, model })
      // Replace the form POST with a normal GET so reload doesn't replay the ticket.
      location.replace(location.pathname + '?coach=1&launch=ready')
      return { ...draft, model }
    }
    const value = await read()
    if (value?.enabled && !(await availableModels(value)).includes(value.model)) throw Error()
    return value
  }
  return {
    read, connect, save,
    async remove() {
      const value = await read()
      if (!value) throw Error()
      // Always forget locally, even if the process has already stopped.
      const control = new AbortController()
      const timer = setTimeout(() => control.abort(), 2500)
      try {
        await fetch(base + '/disconnect', {
          method: 'POST', headers: { Authorization: 'Bearer ' + value.key },
          redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal: control.signal,
        })
      } catch {
        // Stopping the launcher also invalidates the per-process credential.
      } finally {
        clearTimeout(timer)
      }
      await store.remove()
      sessionStorage.removeItem(slot)
    },
  }
}
