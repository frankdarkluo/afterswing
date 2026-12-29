import { openDB, type DBSchema } from 'idb'
import { edit, guest, type Row, type Store } from './replica.ts'
import type { Entry } from '@afterswing/core'
import type { VisualAsset, VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { archiveShots, participates, recordShots } from '@afterswing/core/memory/shotArchive.ts'
import { checkedAsset, needsVisualUpdate, reviseJournal, VisualEditError } from './visualJournal.ts'

// v3 stores a single asset at [owner, training]. Extra shots use a longer key
// in the same out-of-line store, so looking at one never loads the whole video.
type FrameKey = [string, string] | [string, string, string]
const frameKey = (r: VisualRecord, shotId: string): FrameKey => r.episode?.id === shotId
  ? [r.ownerScope, r.trainingId] : [r.ownerScope, r.trainingId, shotId]

interface Journal extends DBSchema {
  entries: { key: string; value: { data: Entry; updated: number }; indexes: { updated: number } }
  replicas: { key: [string, string]; value: Row; indexes: { owner: string } }
  cursors: { key: string; value: number }
  reviews: { key: [string, string]; value: VisualRecord; indexes: { owner: string } }
  frames: { key: FrameKey; value: VisualAsset }
}
export async function indexedStore(
  uuid: () => string,
  name = 'afterswing-expo',
): Promise<Store & { close: () => void }> {
  const db = await openDB<Journal>(name, 3, {
    upgrade(database, version, _newVersion, tx) {
      database.createObjectStore('reviews', { keyPath: ['ownerScope', 'trainingId'] }).createIndex('owner', 'ownerScope')
      database.createObjectStore('frames')
      if (version >= 2) return
      const replicas = database.createObjectStore('replicas', { keyPath: ['owner', 'id'] })
      replicas.createIndex('owner', 'owner')
      database.createObjectStore('cursors')
      if (version === 1) {
        // Requests in this versionchange transaction commit together, or the v1 store survives.
        tx.objectStore('entries')
          .index('updated')
          .getAll()
          .then((items) => {
            for (const { data, updated } of items)
              void replicas.add(edit(guest, data.id, data, uuid(), updated))
            database.deleteObjectStore('entries')
          })
          .catch(() => tx.abort())
      }
    },
    blocking() {
      db.close()
    },
  })
  return {
    close: () => db.close(),
    rows: (owner) => db.getAllFromIndex('replicas', 'owner', owner),
    async snapshot(owner) {
      const tx = db.transaction(['replicas', 'reviews'])
      const [rows, visuals] = await Promise.all([
        tx.objectStore('replicas').index('owner').getAll(owner),
        tx.objectStore('reviews').index('owner').getAll(owner),
      ])
      return { rows, visuals }
    },
    async readVisual(owner, id, revision, episodeId, attachment = false) {
      const tx = db.transaction(['replicas', 'reviews', 'frames'])
      const key: [string, string] = [owner, id]
      const row = await tx.objectStore('replicas').get(key)
      const meta = await tx.objectStore('reviews').get(key)
      if (!row?.data || !('blocks' in row.data) || row.conflict || !meta?.episode ||
          meta.date !== row.data.date || meta.sourceRevision !== revision)
        throw new VisualEditError('这次训练已更改或删除，请重新选择。')
      const slot = recordShots(meta).find(s => s.episode.id === (episodeId ?? meta.episode!.id))
      if (!slot || (attachment && !archiveShots([meta]).some(s => s.id === episodeId && s.enabled && !s.withdrawn)))
        throw new VisualEditError('这拍已变化、移除或不参与分析。')
      const asset = checkedAsset(await tx.objectStore('frames').get(frameKey(meta, slot.episode.id)), owner, id, slot.episode)
      if (asset.clip.date !== row.data.date)
        throw new VisualEditError('画面与记录不符，请重新核对。')
      if (!participates(slot.episode)) asset.clip.enabled = false
      return asset
    },
    async update(owner, id, change, visual) {
      const tx = db.transaction(['replicas', 'reviews', 'frames'], 'readwrite')
      const notes = tx.objectStore('replicas'), reviews = tx.objectStore('reviews'), frames = tx.objectStore('frames')
      const key: [string, string] = [owner, id]
      try {
        const old = await notes.get(key)
        const next = change(old)
        if (!next || (next === old && !visual)) return await tx.done
        if (next.id !== id || next.owner !== owner) throw Error('Invalid key')
        if (visual || needsVisualUpdate(old, next)) {
          const all = await reviews.index('owner').getAll(owner)
          const { writes, assets } = await reviseJournal(all, next, visual, uuid, (r, e) => frames.get(frameKey(r, e.id)))
          for (const record of writes.values()) await reviews.put(record)
          if (!next.data || next.conflict?.deleted) await reviews.delete(key)
          const before = all.find(r => r.trainingId === id)
          const after = writes.get(id)
          if (!next.data || next.conflict?.deleted || (before?.episode && after && !after.episode)) {
            await frames.delete(IDBKeyRange.bound(key, [...key, []]))
          } else if (after?.episode) {
            const remaining = new Set(recordShots(after).map(s => s.episode.id))
            // Promoting the next shot after a deletion reuses the v3 first key.
            if (before && before.episode?.id !== after.episode.id && !assets.has(after.episode.id)) {
              const promoted = await frames.get(frameKey(before, after.episode.id))
              assets.set(after.episode.id, checkedAsset(promoted, owner, id, after.episode.id))
            }
            for (const { episode } of before?.otherShots ?? [])
              if (!remaining.has(episode.id) || episode.id === after.episode.id)
                await frames.delete(frameKey(before!, episode.id))
            for (const [shotId, asset] of assets) await frames.put(asset, frameKey(after, shotId))
          }
        }
        if (next !== old) await notes.put(next)
        await tx.done
      } catch (error) {
        try { tx.abort() } catch { /* IndexedDB may already have aborted after a quota error. */ }
        await tx.done.catch(() => {})
        throw error
      }
    },
    async cursor(owner) {
      return (await db.get('cursors', owner)) ?? 0
    },
    async advance(owner, n) {
      const tx = db.transaction('cursors', 'readwrite')
      if (((await tx.store.get(owner)) ?? 0) < n) await tx.store.put(n, owner)
      await tx.done
    },
  }
}
