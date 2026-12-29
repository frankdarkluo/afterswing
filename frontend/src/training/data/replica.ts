import { normalizeExternalTrainingFact, playFrequencies, session, type Entry } from '@afterswing/core'
import type { VisualAsset, VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import type { VisualEdit } from './visualJournal.ts'

export const guest = 'local'
export type Kind = 'training' | 'profile' | 'coach' | 'external-training'
export type Remote = {
  user_id: string
  entity_id: string
  entity_type: Kind
  change_id: string
  revision: number
  created_ms: number
  deleted: boolean
  payload: Entry | null
}
type Pending = {
  changeId: string
  createdAt: number
  attemptCount: number
  nextAttemptAt: number
  lastError?: 'unavailable'
  replaces: string[]
}
// Inline outbox. The payload and delete flag are data and data===null on this same row.
// Later edits replace unsent snapshots, retaining IDs for racing/lost acknowledgements.
export type Row = {
  owner: string
  id: string
  kind: Kind
  created: number
  revision: number
  data: Entry | null
  pending?: Pending
  conflict?: Remote
}
export type Update = (before: Row | undefined) => Row | undefined
export interface Store {
  rows(owner: string): Promise<Row[]>
  update(owner: string, id: string, change: Update, visual?: VisualEdit): Promise<void>
  // Only the Web notebook has these local-only tables. Sync always sees Row[], never the extra data.
  snapshot?(owner: string): Promise<{ rows: Row[]; visuals: VisualRecord[] }>
  readVisual?(owner: string, trainingId: string, revision: number, episodeId?: string, attachment?: boolean): Promise<VisualAsset>
  cursor(owner: string): Promise<number>
  advance(owner: string, revision: number): Promise<void>
}
export interface Cloud {
  push(row: Row): Promise<{ ack: string; revision: number } | { conflict: Remote }>
  pull(owner: string, after: number): Promise<Remote[]>
}

export function edit(
  owner: string,
  id: string,
  data: Entry | null,
  changeId: string,
  now: number,
  old?: Row,
): Row {
  if (data && data.id !== id) throw Error('记录编号不一致')
  const p = old?.pending
  return {
    owner,
    id,
    kind: data
      ? 'type' in data
        ? data.type
        : 'training'
      : (old?.kind ?? (id === 'profile' ? 'profile' : 'training')),
    created: old?.created ?? now,
    revision: old?.revision ?? 0,
    data,
    conflict: old?.conflict,
    pending: {
      changeId,
      createdAt: now,
      attemptCount: 0,
      nextAttemptAt: 0,
      replaces: p ? [...p.replaces, ...(p.attemptCount ? [p.changeId] : [])] : [],
    },
  }
}
export function visible(rows: Row[]) {
  return rows
    .filter((r) => r.data && !r.conflict?.deleted)
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
    .map((r) => r.data!)
}

function fromRemote(r: Remote): Row {
  return {
    owner: r.user_id,
    id: r.entity_id,
    kind: r.entity_type,
    created: r.created_ms,
    revision: r.revision,
    data: r.payload,
  }
}
export function resolve(row: Row, keepLocal: boolean, changeId: string, now: number) {
  const other = row.conflict
  if (!other) throw Error('冲突已更新')
  if (!keepLocal) return fromRemote(other)
  if (other.deleted) throw Error('不能恢复已删除的记录')
  return edit(row.owner, row.id, row.data, changeId, now, fromRemote(other))
}

function merge(old: Row | undefined, r: Remote): Row {
  if (!old) return fromRemote(r)
  if ((old.conflict?.revision ?? old.revision) >= r.revision) return old
  const p = old.pending
  if (!p || p.changeId === r.change_id || (old.data === null && r.deleted)) return fromRemote(r)
  if (p.replaces.includes(r.change_id)) {
    return { ...old, revision: r.revision, pending: { ...p, replaces: [], nextAttemptAt: 0 } }
  }
  // A tombstone hides even an offline edit. The unsent text stays in conflict review.
  return { ...old, conflict: r }
}
function validPayload(r: Remote) {
  if (r.deleted === true) return r.payload === null
  const data = r.payload
  if (r.deleted !== false || !data || data.id !== r.entity_id) return false
  if (r.entity_type === 'training') return session.safeParse(data).success
  if (!('type' in data) || data.type !== r.entity_type) return false
  if (data.type === 'external-training') {
    try {
      // Reuse the provider's checks without replacing the persisted local ID.
      normalizeExternalTrainingFact(data, data.importedAt)
      return (
        ['apple-health', 'health-connect', 'huawei-health', 'xiaomi-health', 'other'].includes(data.source) &&
        Number.isFinite(Date.parse(data.importedAt)) &&
        (!data.linkStatus || ['linked', 'candidate', 'unlinked'].includes(data.linkStatus)) &&
        (data.linkStatus !== 'linked' || typeof data.linkedTrainingId === 'string')
      )
    } catch {
      return false
    }
  }
  if (data.type === 'profile')
    return (
      data.id === 'profile' &&
      typeof data.goal === 'string' &&
      (data.frequency === undefined || playFrequencies.includes(data.frequency)) &&
      (data.coachNote === undefined || typeof data.coachNote === 'string')
    )
  return (
    data.type === 'coach' &&
    typeof data.text === 'string' &&
    typeof data.reply === 'string' &&
    (!data.lesson ||
      ['id', 'cue', 'how', 'check', 'guess', 'card'].every(
        (k) => typeof data.lesson?.[k as keyof typeof data.lesson] === 'string',
      ))
  )
}
async function receive(store: Store, owner: string, r: Remote, after: number) {
  if (
    r.user_id !== owner ||
    !Number.isSafeInteger(r.revision) ||
    r.revision <= after ||
    !r.entity_id ||
    !Number.isSafeInteger(r.created_ms) ||
    !r.change_id ||
    !validPayload(r)
  )
    throw Error('Invalid sync row')
  await store.update(owner, r.entity_id, (old) => merge(old, r))
}
export async function synchronize(store: Store, owner: string, cloud: Cloud, now = Date.now(), retryFailed = false) {
  if (owner === guest) return
  // Explicit retries can skip backoff, but never take over a request still in flight.
  const due = (p: Pending) => p.nextAttemptAt <= now || (retryFailed && p.lastError === 'unavailable')
  for (const { id, pending, conflict } of await store.rows(owner)) {
    if (!pending || conflict || !due(pending)) continue
    let sending: Row | undefined
    await store.update(owner, id, (old) => {
      if (
        !old?.pending ||
        old.conflict ||
        old.pending.changeId !== pending.changeId ||
        !due(old.pending)
      )
        return old
      // Persist the attempt before starting network I/O, including across a process crash.
      const attemptCount = old.pending.attemptCount + 1
      sending = {
        ...old,
        pending: {
          ...old.pending,
          attemptCount,
          lastError: undefined,
          nextAttemptAt: now + Math.min(300000, 1000 * 2 ** Math.min(9, attemptCount)),
        },
      }
      return sending
    })
    if (!sending) continue
    try {
      const reply = await cloud.push(sending)
      if ('conflict' in reply) {
        if (reply.conflict.entity_id !== id) throw Error('Wrong record')
        await receive(store, owner, reply.conflict, 0)
        continue
      }
      if (
        reply.ack !== pending.changeId ||
        !Number.isSafeInteger(reply.revision) ||
        reply.revision <= sending.revision
      )
        throw Error('Wrong acknowledgement')
      await store.update(owner, id, (old) => {
        if (!old?.pending || old.conflict || old.revision >= reply.revision) return old
        if (old.pending.changeId === reply.ack)
          return { ...old, revision: reply.revision, pending: undefined }
        if (old.pending.replaces.includes(reply.ack))
          return { ...old, revision: reply.revision, pending: { ...old.pending, replaces: [] } }
        return old
      })
    } catch (e) {
      await store.update(owner, id, (old) =>
        old?.pending?.changeId === pending.changeId && old.pending.attemptCount === sending?.pending?.attemptCount
          ? { ...old, pending: { ...old.pending, lastError: 'unavailable' } }
          : old,
      )
      throw e
    }
  }
  // A push receipt must never advance the pull cursor past another device's changes.
  let after = await store.cursor(owner)
  for (;;) {
    const page = await cloud.pull(owner, after)
    if (!page.length) return
    for (const remote of page) {
      await receive(store, owner, remote, after)
      after = remote.revision
    }
    await store.advance(owner, after)
  }
}
