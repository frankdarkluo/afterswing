import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import type { ExchangeState } from '@afterswing/core/coaching/planExchange.ts'
import { previewOnly } from '../../ui/design'
import { selectedOwner } from './cloud'
import { ExchangeChanged, readExchange, saveExchange, type ExchangeSnapshot } from './exchangeJournal'
import { exchangeStore } from './exchangeStore'

const empty: ExchangeState = { plans: [] }

export function useExchange(owner: string) {
  const [loaded, set] = useState<ExchangeSnapshot | null>()
  const [busy, wait] = useState(false)
  const writing = useRef(false)
  const active = useRef<string>(undefined)
  const generation = useRef(0)
  const channel = useRef<BroadcastChannel>(undefined)
  const current = loaded?.owner === owner ? loaded : undefined

  const checkOwner = useCallback(async () => {
    if ((!previewOnly && await selectedOwner() !== owner) || active.current !== owner)
      throw Error('请重新确认当前账号。')
  }, [owner])

  const refresh = useCallback(async () => {
    const request = ++generation.current
    try {
      const db = await exchangeStore()
      await checkOwner()
      const next = await readExchange(db, owner)
      await checkOwner()
      if (generation.current !== request) throw new ExchangeChanged()
      set(old => old?.owner === owner && old.raw === next.raw ? old : next)
      return next
    } catch (error) {
      if (generation.current === request && active.current === owner) set(null)
      throw error instanceof ExchangeChanged ? error : Error('无法读取计划，请检查本机存储和账号。')
    }
  }, [checkOwner, owner])

  useEffect(() => {
    active.current = owner
    const reload = () => void refresh().catch(() => {})
    if (!previewOnly && Platform.OS === 'web') {
      // Only invalidate; no plan contents or permissions travel between tabs.
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          channel.current = new BroadcastChannel('afterswing.exchange.' + owner)
          channel.current.onmessage = reload
        } catch { /* Some browsers only allow the focus fallback. */ }
      }
      window.addEventListener('focus', reload)
    }
    reload()
    return () => {
      active.current = undefined
      ++generation.current
      channel.current?.close()
      channel.current = undefined
      if (!previewOnly && Platform.OS === 'web') window.removeEventListener('focus', reload)
    }
  }, [owner, refresh])

  async function verify() {
    if (!current || writing.current) throw new ExchangeChanged()
    const next = await refresh()
    if (next.raw !== current.raw || writing.current) throw new ExchangeChanged()
  }

  async function save(next: ExchangeState) {
    if (!current || writing.current) throw new ExchangeChanged()
    writing.current = true
    wait(true)
    try {
      const db = await exchangeStore()
      await checkOwner()
      // Compare against the render that supplied the action, not a newer background refresh.
      const saved = await saveExchange(db, current, next)
      channel.current?.postMessage('refresh')
      await checkOwner()
      ++generation.current
      set(saved)
    } catch (error) {
      if (active.current === owner) await refresh().catch(() => {})
      throw error instanceof ExchangeChanged ? error : Error('无法确认计划已保存，请检查本机存储和账号。')
    } finally {
      writing.current = false
      if (active.current === owner) wait(false)
    }
  }

  return { state: current?.state ?? empty, ready: !!current, failed: loaded === null, busy, save, verify }
}
