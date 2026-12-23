import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { indexedStore } from '../frontend/src/training/data/indexed.ts'
import { edit, guest, visible } from '../frontend/src/training/data/replica.ts'
import { readTrainingBackup, restoreMissingTrainings, trainingBackup } from '../frontend/src/training/data/backup.ts'

const note = () => ({
  id: randomUUID(), date: '2026-12-20', kind: '自练', text: '调整后\n视频 · 3.25 秒', rawText: '最初的记录',
  minutes: 65, feel: 3, place: '室内', partner: '陪练',
  practice: { topic: 'rally', alternate: false, result: '还不确定' },
  blocks: [{ category: 'fh', method: '发球机', balls: 12, hits: 7, feel: 4, note: '第一组' }],
})

test('a training file round-trips only the visible notes and keeps their original IDs and fields', async () => {
  const entries = [note(), { ...note(), kind: '比赛', score: '6:4', rival: '对手' }]
  const file = trainingBackup(entries)
  assert.equal(file.type, 'application/json')
  const json = JSON.parse(await file.text())
  assert.deepEqual(Object.keys(json).sort(), ['exportedAt', 'format', 'trainings', 'version'])
  assert.deepEqual(await readTrainingBackup(file), entries)
  assert.throws(() => trainingBackup([{ ...note(), owner: randomUUID() }]))
  assert.throws(() => trainingBackup([{ ...note(), type: 'coach', reply: '不属于训练笔记' }]))
})

test('reject the entire backup before restoring malformed, duplicate or oversized records', async () => {
  const first = note()
  const base = JSON.parse(await trainingBackup([first]).text())
  const file = (patch) => new Blob([JSON.stringify({ ...base, ...patch })])
  const second = note()
  for (const patch of [
    { format: 'journal' }, { version: '1' }, { exportedAt: '2026-02-30T00:00:00.000Z' },
    { owner: guest }, { trainings: [] },
  ]) await assert.rejects(readTrainingBackup(file(patch)))
  for (const patch of [
    { id: first.id }, { id: 'profile' }, { date: '2026-02-30' }, { kind: '未知' }, { text: 3 },
    { type: 'profile' }, { practice: { ...second.practice, credentials: 'unknown' } },
    { blocks: [{ ...second.blocks[0], hits: 13 }] }, { blocks: [{ ...second.blocks[0], extra: 1 }] },
  ]) await assert.rejects(readTrainingBackup(file({ trainings: [first, { ...second, ...patch }] })))
  const unknown = { ...second, blocks: [{ category: 'unknown', tag: 'fh.topspin', balls: 1 }] }
  await assert.rejects(readTrainingBackup(file({ trainings: [first, unknown] })), { name: 'ZodError' })
  await assert.rejects(readTrainingBackup(new Blob(['{'])))
  for (const [trainings, reason] of [
    [Array(10_001).fill(null), /10,000 条训练笔记/],
    [[{ ...second, blocks: Array(1001).fill(second.blocks[0]) }], /1,000 组练习/],
  ]) {
    await assert.rejects(readTrainingBackup(file({ trainings })), reason)
    assert.throws(() => trainingBackup(trainings), reason)
  }
  await assert.rejects(readTrainingBackup({ size: 10 * 1024 * 1024 + 1, arrayBuffer: assert.fail }), /10 MB/)
  let writes = 0
  const store = { update: () => { writes++ } }
  await assert.rejects(restoreMissingTrainings(store, guest, [first, { ...second, date: 'bad' }], randomUUID))
  await assert.rejects(restoreMissingTrainings(store, randomUUID(), [first], randomUUID))
  assert.equal(writes, 0)
})

test('guest restore never overwrites edits, tombstones, conflicts or another partition; interrupted writes retry safely', async (t) => {
  const db = await indexedStore(randomUUID, randomUUID())
  t.after(() => db.close())
  const owner = randomUUID()
  const items = [note(), note(), note(), note(), note()]
  const [edited, deleted, conflict, fresh] = items
  for (const item of [edited, deleted, conflict]) {
    await db.update(guest, item.id, () => ({
      ...edit(guest, item.id, item === deleted ? null : { ...item, text: '新版' }, randomUUID(), 1),
      ...(item === conflict && { conflict: { deleted: true, revision: 2 } }),
    }))
  }
  await db.update(owner, fresh.id, () => edit(owner, fresh.id, { ...fresh, text: '账号笔记' }, randomUUID(), 2))
  const before = await db.rows(guest)
  let writes = 0
  const interrupted = { rows: db.rows, update: (user, id, change) => db.update(user, id, old => {
    if (!old && ++writes === 2) throw Error('storage full')
    return change(old)
  }) }
  await assert.rejects(restoreMissingTrainings(interrupted, guest, items, randomUUID), /storage full/)
  assert.equal((await db.rows(guest)).length, before.length + 1)
  assert.equal(await restoreMissingTrainings(db, guest, items, randomUUID), 1)
  const after = await db.rows(guest)
  assert.equal(await restoreMissingTrainings(db, guest, items, randomUUID), 0)
  assert.deepEqual(await db.rows(guest), after)
  assert.deepEqual(after.filter(r => before.some(b => b.id === r.id)), before)
  assert.deepEqual(visible(after).find(row => row.id === fresh.id), fresh)
  assert.equal(visible(await db.rows(owner))[0].text, '账号笔记')
})

test('case variants of the same UUID cannot duplicate notes or revive tombstones, even with concurrent restores', async (t) => {
  const db = await indexedStore(randomUUID, randomUUID())
  t.after(() => db.close())
  const first = { ...note(), id: 'aaaabbbb-cccc-4123-8abc-123456789abc' }
  const upper = { ...first, id: first.id.toUpperCase() }
  assert.throws(() => trainingBackup([first, upper]), /Duplicate/)
  assert.deepEqual(await readTrainingBackup(trainingBackup([upper])), [upper])
  const deleted = { ...note(), id: 'BBBBAAAA-CCCC-4123-8ABC-123456789ABC' }
  await db.update(guest, deleted.id, () => edit(guest, deleted.id, null, randomUUID(), 1))
  assert.equal(await restoreMissingTrainings(db, guest, [{ ...deleted, id: deleted.id.toLowerCase() }], randomUUID), 0)
  const inserted = await Promise.all([first, upper].map(item => restoreMissingTrainings(db, guest, [item], randomUUID)))
  assert.equal(inserted[0] + inserted[1], 1)
  assert.equal(await restoreMissingTrainings(db, guest, [upper], randomUUID), 0)
  assert.deepEqual(visible(await db.rows(guest)), [first])
})
