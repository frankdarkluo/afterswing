import { useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { previewOnly } from '../ui/design'
import { storage } from '../training/data/storage'
import { CoachInputError, type PublicSettings } from '@afterswing/core/coaching/api.ts'

// This permission belongs to the device and notebook owner, not to the synced profile.
// A UUID identifies exactly one save of the connection, even if only its key changed.
export function useCoachAccess(owner: string, config: PublicSettings | null, bind: () => Promise<string>) {
  const key = 'afterswing.coach-access.v1.' + owner
  const [grant, setGrant] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const updating = useRef(false)
  const enabled = grant === 'local' || (!!grant && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(grant))
  const shared = !!(enabled && config?.enabled && config.scope && grant === config.scope)
  useEffect(() => {
    if (previewOnly) {
      setGrant(null)
      return
    }
    let live = true
    storage.getItem(key).then(
      (value) => { if (live) setGrant(value) },
      () => {
        if (!live) return
        setGrant(null)
        setError('无法读取授权，暂不使用训练记忆。')
      },
    )
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      live = false
      setGrant(event.newValue)
      setError('')
    }
    if (Platform.OS === 'web') window.addEventListener('storage', sync)
    return () => {
      live = false
      if (Platform.OS === 'web') window.removeEventListener('storage', sync)
    }
  }, [key])

  async function change(to: 'off' | 'local' | 'model') {
    if (updating.current || grant === undefined) return
    if (to === 'model' && (!enabled || !config?.enabled || previewOnly)) return
    updating.current = true
    setBusy(true)
    setError('')
    try {
      const next = to === 'model' ? await bind() : to === 'local' ? 'local' : null
      if (!previewOnly) {
        if (next) await storage.setItem(key, next)
        else await storage.removeItem(key)
      }
      setGrant(next)
    } catch {
      // A failed revocation must not keep authorizing requests in this session.
      if (to !== 'model') setGrant(null)
      setError('授权未保存。请检查连接和本机存储，重试后再离开。')
    } finally {
      updating.current = false
      setBusy(false)
    }
  }

  async function verify() {
    if (!shared) return
    // Check again after unlocking the vault. A second tab may have just revoked access.
    const latest = await storage.getItem(key).catch(() => null)
    if (latest !== grant) {
      setGrant(latest)
      throw new CoachInputError('训练档案授权已更改，请重新提问。')
    }
  }
  return { enabled, shared, change, error, verify, busy: busy || grant === undefined }
}
