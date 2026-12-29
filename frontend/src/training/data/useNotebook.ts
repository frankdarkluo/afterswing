import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { previewOnly } from '../../ui/design'
import { database } from './store'
import { edit, guest, resolve, synchronize, visible, type Row } from './replica'
import { restoreMissingTrainings } from './backup'
import { cloud } from './cloud'
import type { Entry, Training } from '@afterswing/core'
import type { VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import type { ArchiveShot } from '@afterswing/core/memory/shotArchive.ts'
import { readShotFrames, VisualEditError, type VisualEdit } from './visualJournal'

export function useNotebook(owner: string) {
  const [{ rows, visuals }, setRows] = useState<{ rows: Row[]; visuals: VisualRecord[] }>({ rows: [], visuals: [] })
  const [status, report] = useState('')
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)
  const queued = useRef<'auto' | 'retry' | null>(null)
  const generation = useRef(0)
  const changes = useRef<BroadcastChannel | null>(null)
  const refresh = useCallback(async () => {
    const version = ++generation.current
    const db = await database
    const next = db.snapshot ? await db.snapshot(owner) : { rows: await db.rows(owner), visuals: [] }
    if (generation.current === version) {
      setRows(next)
      setReady(true)
    }
  }, [owner])
  // In particular, a guest with the profile and coach in separate tabs has no cloud poll.
  // Invalidate the snapshot only; never broadcast an entry or a permission.
  useEffect(() => {
    if (previewOnly || Platform.OS !== 'web' || typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('afterswing.notebook.' + owner)
    changes.current = channel
    channel.onmessage = () => void refresh().catch(() => report('读取本机记录失败'))
    return () => {
      changes.current = null
      channel.close()
    }
  }, [owner, refresh])
  const sync = useCallback(async (retryFailed = false) => {
    if (owner === guest) return
    if (running.current) {
      if (retryFailed || !queued.current) queued.current = retryFailed ? 'retry' : 'auto'
      return
    }
    running.current = true
    try {
      await synchronize(await database, owner, cloud, Date.now(), retryFailed)
      report('已检查云端更新')
    } catch {
      report('暂时无法同步。本机记录已保留，稍后会重试。若登录失效，请重新登录。')
    } finally {
      running.current = false
      await refresh().catch(() => report('读取本机记录失败'))
      if (queued.current) {
        const retry = queued.current === 'retry'
        queued.current = null
        void sync(retry)
      }
    }
  }, [owner, refresh])
  useEffect(() => {
    refresh()
      .then(() => sync())
      .catch(() => setFailed(true))
    if (owner === guest) return
    const reconnect = () => void sync(true)
    if (Platform.OS === 'web') window.addEventListener('online', reconnect)
    const timer = setInterval(() => void sync(), 15000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void sync()
    })
    return () => {
      clearInterval(timer)
      if (Platform.OS === 'web') window.removeEventListener('online', reconnect)
      sub.remove()
    }
  }, [refresh, sync, owner])
  async function afterEdit() {
    changes.current?.postMessage('refresh')
    await refresh()
    void sync()
  }
  const readVisual = useCallback(async (record: VisualRecord) => {
    const db = await database
    if (!db.readVisual || owner !== record.ownerScope) throw new VisualEditError('此处无法查阅本机画面。')
    return db.readVisual(owner, record.trainingId, record.sourceRevision, record.episode?.id)
  }, [owner])
  const readShot = useCallback(async (shot: ArchiveShot) => readShotFrames(await database, owner, shot), [owner])
  // Recheck the source before copying or accepting a pack. A suspended browser
  // tab may still be displaying a record deleted on a different screen.
  const readPlanSource = useCallback(async () => {
    const db = await database
    const snapshot = db.snapshot ? await db.snapshot(owner) : { rows: await db.rows(owner), visuals: [] }
    if (snapshot.rows.some(row => row.owner !== owner || row.conflict)) throw new StaleEdit()
    return { owner, entries: visible(snapshot.rows), visuals: snapshot.visuals }
  }, [owner])
  async function write(id: string, data: Entry | null, expected: Entry | undefined, visual?: VisualEdit) {
    const db = await database
    if (visual && !db.readVisual) throw new VisualEditError('此处无法保存本机复盘。')
    await db.update(owner, id, (old) => {
      // Compare the actual value the editor saw, not a revision that may change on ACK.
      if (old?.conflict || JSON.stringify(old?.data ?? undefined) !== JSON.stringify(expected))
        throw new StaleEdit()
      if (old?.data === null) throw new StaleEdit()
      if (old && JSON.stringify(old.data) === JSON.stringify(data)) return old
      return edit(owner, id, data, randomUUID(), Date.now(), old)
    }, visual)
    await afterEdit()
  }
  async function importGuest() {
    if (owner === guest) return
    const db = await database
    // Explicit, non-destructive copy. Never overwrite an existing account row or tombstone.
    for (const r of await db.rows(guest))
      if (r.data)
        await db.update(owner, r.id, (old) => old ?? edit(owner, r.id, r.data, randomUUID(), r.created))
    await afterEdit()
  }
  async function restoreTrainings(items: Training[]) {
    if (previewOnly || Platform.OS !== 'web' || owner !== guest) throw Error('Restore unavailable')
    try {
      return await restoreMissingTrainings(await database, owner, items, randomUUID)
    } finally {
      // A storage error can leave a prefix committed. Show it even on an interrupted restore.
      await afterEdit()
    }
  }
  function receipt(note: Training) {
    const row = rows.find(r => r.id === note.id)
    if (row?.conflict) return '同步有冲突 · 请到「我的」核对'
    if (JSON.stringify(row?.data) !== JSON.stringify(note)) return '记录已变化 · 请重新查看'
    return row?.pending || !row?.revision ? '已保存 · 待同步' : '已同步'
  }
  async function decide(row: Row, local: boolean) {
    await (
      await database
    ).update(owner, row.id, (current) => {
      if (
        !current ||
        current.conflict?.revision !== row.conflict?.revision ||
        current.pending?.changeId !== row.pending?.changeId
      )
        throw new StaleEdit()
      return resolve(current, local, randomUUID(), Date.now())
    })
    await afterEdit()
  }
  return {
    entries: useMemo(() => visible(rows), [rows]),
    visuals,
    readVisual,
    readShot,
    readPlanSource,
    ready,
    failed,
    write,
    sync,
    decide,
    status,
    importGuest,
    restoreTrainings,
    receipt,
    conflicts: rows.filter((r) => r.conflict),
    pending: rows.filter((r) => r.pending && !r.conflict).length,
  }
}
export class StaleEdit extends Error {}
