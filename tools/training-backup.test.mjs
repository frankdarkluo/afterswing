import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { activityReply } from '../core/training/activity.ts'
import { runTraining } from '../core/training/planRuns.ts'
import { practiceLines, practiceName, recordedServes, summarize } from '../core/training/training.ts'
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

test('球记只备份本人确认的练项、普通正文、实练组量和进界样本，不备份计划与本机感受', async () => {
  const row = runTraining(randomUUID(), '2026-12-27', [
    { focus: '正手上旋', status: '完成', actual: 20, sets: 2, reps: 10, situation: '移动喂球' },
    { focus: '双反准备', status: '练过', note: '私密感受', noteType: '个人感受' },
    { focus: '二发入区', status: '调整', actual: 30, serves: [{ type: '二发', counted: 10, hits: 7 }] },
    { focus: '截击拍面', status: '跳过' },
  ], '本人主动写的球记')
  const file = trainingBackup([row])
  assert.doesNotMatch(await file.text(), /私密感受|noteType|计划|训练包|trainingId|instruction|截击拍面/)
  const [restored] = await readTrainingBackup(file)
  assert.deepEqual(restored, row)
  assert.deepEqual(restored.blocks.map(b => [b.balls, b.hits]), [[10, undefined], [10, undefined], [10, 7], [20, undefined]])
  assert.deepEqual(restored.practiced, [{ category: 'bh', tag: 'bh.two_handed' }])
  assert.throws(() => trainingBackup([{ ...row, practiced: [{ category: 'fh', note: '本机感受' }] }]))
})

test('同场比赛和对拉按分项备份；解除关联后有数和没数的练习仍可查', async () => {
  const date = '2026-12-27'
  const original = runTraining(randomUUID(), date, [
    { focus: '二发入区', situation: '比赛', status: '调整', actual: 30, serves: [{ type: '二发', counted: 10, hits: 7 }] },
    { focus: '正手上旋', situation: '对拉', status: '调整', actual: 55 },
    { focus: '双反准备', situation: '比赛', status: '练过' },
  ], '')
  const [restored] = await readTrainingBackup(trainingBackup([original]))
  assert.deepEqual(restored, original)
  assert.deepEqual(restored.blocks.map(b => b.match), [true, true, undefined])
  assert.equal(restored.practiced[0].match, true)
  assert.match(practiceName(restored.practiced[0]), /比赛.*练过，没数/)
  assert.match(recordedServes([restored])[0], /比赛.*7\/10（70%）/)
  assert.equal(summarize([restored]).balls, 85)
  assert.deepEqual(summarize([restored]).byKind, { 混合练习: 1 })
  assert.match(practiceLines(restored).join('\n'), /比赛 30 球 · 对拉 55 球.*练过，没数.*7\/10/s)
  const ask = q => activityReply([restored], date, [], q)
  assert.match(ask('今天比赛练了几球？'), /30 球/)
  assert.match(ask('今天比赛二发进界率多少？'), /7\/10（70%）/)
  assert.match(ask('今天比赛反手练了几球？'), /练过，未记球数/)
  assert.match(ask('今天对拉练了几球？'), /55 球/)
  assert.doesNotMatch(ask('今天自练二发进界率多少？'), /7\/10|70%/)
  assert.doesNotMatch(ask('今天自练练了几球？'), /85 球|30 球|55 球/)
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
