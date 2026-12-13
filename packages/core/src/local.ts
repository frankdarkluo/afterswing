// The row and its outgoing change must commit together. Retrying a send uses
// the original change ID. An acknowledgement must only remove that change.
export type Change<T> = { changeId: string; id: string; data: T | null }
export const schema = `
  CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pending (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, change_id TEXT UNIQUE NOT NULL, id TEXT NOT NULL,
    body TEXT
  );`
export function statements<T>({ id, changeId, data }: Change<T>): [string, ...string[]][] {
  const body = JSON.stringify(data)
  if (data === null)
    return [
      ['DELETE FROM entries WHERE id=?', id],
      ['DELETE FROM pending WHERE id=?', id],
      ['INSERT INTO pending(change_id,id) VALUES(?,?)', changeId, id],
    ]
  return [
    ['INSERT OR REPLACE INTO entries(id,body) VALUES(?,?)', id, body],
    ['INSERT INTO pending(change_id,id,body) VALUES(?,?,?)', changeId, id, body],
  ]
}
export interface Queue<T> {
  first(): Promise<Change<T> | undefined>
  acknowledge(changeId: string): Promise<void>
}
export async function drain<T>(queue: Queue<T>, send: (change: Change<T>) => Promise<{ changeId: string }>) {
  for (;;) {
    const item = await queue.first()
    if (!item) return
    const receipt = await send(item)
    if (receipt.changeId !== item.changeId) throw Error('同步回执不匹配')
    await queue.acknowledge(item.changeId)
  }
}
