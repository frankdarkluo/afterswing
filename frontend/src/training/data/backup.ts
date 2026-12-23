import { session, type Training } from '@afterswing/core'
import { edit, guest, type Store } from './replica.ts'

const format = 'afterswing-training'
export class BackupLimit extends RangeError {}

function checkSize(file: Blob) {
  if (file.size > 10 * 1024 * 1024) throw new BackupLimit('每份备份文件不能超过 10 MB')
}

// Unknown fields must not silently disappear on restore or leak into a download.
const training = session.safeExtend({
  blocks: session.shape.blocks.element.strict().array(),
  practice: session.shape.practice.unwrap().strict().optional(),
}).strict()

function validate(items: unknown): Training[] {
  if (!Array.isArray(items) || !items.length) throw Error('Invalid notebook size')
  if (items.length > 10_000) throw new BackupLimit('每份备份最多 10,000 条训练笔记')
  const ids = new Set<string>()
  return items.map(item => {
    if (!Array.isArray(item?.blocks)) throw Error('Invalid practice groups')
    if (item.blocks.length > 1000) throw new BackupLimit('每条训练笔记最多 1,000 组练习')
    const row = training.parse(item)
    const id = row.id.toLowerCase()
    if (ids.has(id)) throw Error('Duplicate training')
    ids.add(id)
    return row
  })
}

export function trainingBackup(items: Training[]) {
  const snapshot = { format, version: 1, exportedAt: new Date().toISOString(), trainings: validate(items) }
  const file = new Blob([JSON.stringify(snapshot)], { type: 'application/json' })
  checkSize(file)
  return file
}

export async function readTrainingBackup(file: Blob) {
  checkSize(file)
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
  if (data?.format !== format || data.version !== 1 || Object.keys(data).length !== 4 ||
      typeof data.exportedAt !== 'string' || new Date(data.exportedAt).toJSON() !== data.exportedAt)
    throw Error('Invalid training backup')
  return validate(data.trainings)
}

export async function restoreMissingTrainings(db: Store, owner: string, items: Training[], uuid: () => string) {
  if (owner !== guest) throw Error('Guest notebook only')
  const checked = validate(items)
  // IndexedDB keys are case-sensitive. Include old mixed-case tombstones; concurrent imports use one key.
  const existing = new Set((await db.rows(guest)).map(row => row.id.toLowerCase()))
  let added = 0
  const now = Date.now()
  for (const [index, item] of checked.entries()) {
    const id = item.id.toLowerCase()
    if (existing.has(id)) continue
    await db.update(guest, id, old => {
      if (old) return old
      added++
      return edit(guest, id, { ...item, id }, uuid(), now - index)
    })
  }
  return added
}
