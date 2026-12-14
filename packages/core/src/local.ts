// The row and its outgoing change must commit together. Retrying a send uses
// the original change ID. An acknowledgement must only remove that change.
export type Change<T> = {
  changeId: string
  id: string
  data: T | null
  baseVersion?: number
  attempts?: number
  retryAt?: number
}
export const schema = `
  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    server_version INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS pending (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    change_id TEXT UNIQUE NOT NULL,
    id TEXT UNIQUE NOT NULL,
    body TEXT,
    base_version INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    retry_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sync_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`
export function statements<T>({
  id,
  changeId,
  data,
  baseVersion = 0,
}: Change<T>): [string, ...string[]][] {
  const body = JSON.stringify(data)
  // Coalesce an older unsent change for this record, but never erase a
  // pending row with the same change ID. Reusing a change ID must still hit
  // the UNIQUE constraint so the whole local transaction rolls back.
  const replacePending: [string, ...string[]][] = [
    ['DELETE FROM pending WHERE id=? AND change_id<>?', id, changeId],
  ]
  if (data === null)
    return [
      ['DELETE FROM entries WHERE id=?', id],
      ...replacePending,
      [
        'INSERT INTO pending(change_id,id,base_version) VALUES(?,?,?)',
        changeId,
        id,
        String(baseVersion),
      ],
    ]
  return [
    [
      `INSERT INTO entries(id,body,server_version) VALUES(?,?,?)
       ON CONFLICT(id) DO UPDATE SET body=excluded.body`,
      id,
      body,
      String(baseVersion),
    ],
    ...replacePending,
    [
      'INSERT INTO pending(change_id,id,body,base_version) VALUES(?,?,?,?)',
      changeId,
      id,
      body,
      String(baseVersion),
    ],
  ]
}
export interface Queue<T> {
  first(now?: number): Promise<Change<T> | undefined>
  acknowledge(changeId: string): Promise<void>
  retry?(changeId: string, attempts: number, retryAt: number): Promise<void>
}

export type RemoteRecord<T> = {
  id: string
  data: T | null
  serverVersion: number
}

export type PullPage<T> = {
  records: RemoteRecord<T>[]
  cursor: number
  hasMore: boolean
}

export function retryDelay(attempts: number) {
  return Math.min(60_000, 1_000 * 2 ** Math.min(Math.max(attempts, 0), 6))
}

export async function drain<T>(
  queue: Queue<T>,
  send: (change: Change<T>) => Promise<{ changeId: string }>,
  now = Date.now(),
) {
  for (;;) {
    const item = await queue.first(now)
    if (!item) return
    try {
      const receipt = await send(item)
      if (receipt.changeId !== item.changeId) throw Error('同步回执不匹配')
      await queue.acknowledge(item.changeId)
    } catch (error) {
      if (!queue.retry) throw error
      const attempts = (item.attempts ?? 0) + 1
      await queue.retry(item.changeId, attempts, now + retryDelay(attempts))
      return
    }
  }
}
