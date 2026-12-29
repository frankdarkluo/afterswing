import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import {
  actualSituation, copyBlock, schema, session, statements, drain, summarize, trainingLabel, weeklyRates, strokes, tagChoices,
} from './training.ts'

const group = { category: 'fh', tag: 'fh.flat', method: '喂球', balls: 10, hits: 7 } as const
const row = session.parse({
  id: randomUUID(),
  kind: '自练',
  date: '2026-12-13',
  minutes: 30,
  text: '',
  blocks: [group],
})
test('技术分类和练习组边界', () => {
  assert.equal(Object.keys(strokes).length, 13)
  for (const patch of [
    { tag: 'sv.flat' },
    { hits: 11 },
    { hits: -1 },
    { balls: 0 },
    { feel: 6 },
    { balls: 1.5 },
  ]) {
    assert.equal(session.safeParse({ ...row, blocks: [{ ...group, ...patch }] }).success, false)
  }
  assert.ok(!session.safeParse({ ...row, date: '2026-02-30' }).success)
  assert.ok(!session.safeParse({ ...row, blocks: [] }).success)
})
test('挑高新练习只选正反手；旧标签不丢失、不推断左右、不合并统计', () => {
  const sides = [
    ['lb.forehand', '正手挑高'],
    ['lb.backhand', '反手挑高'],
  ]
  const legacy = [
    ['lb.defensive', '防守挑高'],
    ['lb.topspin', '上旋挑高'],
  ]
  const category = 'lb'
  assert.deepEqual(tagChoices({ category }), sides)
  for (const [tag] of sides) {
    const current = { ...group, category, tag }
    assert.deepEqual(tagChoices(current), sides)
    assert.deepEqual(copyBlock(current), current)
  }
  for (const [tag, label] of legacy) {
    const old = { ...group, category, tag }
    assert.equal(strokes.lb.tags[tag], label)
    assert.deepEqual(tagChoices(old), [...sides, [tag, label]])
    assert.deepEqual(copyBlock(old), { category, method: group.method, balls: 10, hits: 7 })
    assert.equal(old.tag, tag)
    assert.ok(!session.safeParse({ ...row, blocks: [{ ...group, tag }] }).success)
  }
  const tags = [...sides, ...legacy].map(([tag]) => tag)
  const blocks = tags.map((tag) => ({ ...group, category, tag, balls: 20 }))
  const saved = session.parse({ ...row, blocks })
  assert.deepEqual(saved.blocks, blocks)
  assert.deepEqual(weeklyRates([saved]).map((r) => r.tag), tags)
})
test('按类型汇总，练习组不增加场次', () => {
  assert.deepEqual(summarize([row, { ...row, kind: '对拉', blocks: [group, group] }]), {
    days: 1,
    count: 2,
    minutes: 60,
    balls: 30,
    byKind: { 自练: 1, 对拉: 1 },
  })
})
test('同周同条件满 20 球才显示，未填写不记作失误', () => {
  const extra = {
    ...row,
    blocks: [
      { ...group, hits: undefined },
      { ...group, method: '对墙' as const },
      { ...group, tag: 'fh.topspin' },
    ],
  }
  const rows = [row, extra, { ...row, date: '2026-12-14' }]
  assert.deepEqual(weeklyRates(rows), [])
  const [rate] = weeklyRates([...rows, { ...row, date: '2026-12-07', blocks: [{ ...group, hits: 0 }] }])
  assert.equal(rate.rate, 35)
  assert.equal(rate.balls, 20)
})
test('单项比赛、混合和旧记录按实练区分，不从自练总类反推条件', () => {
  const game = { category: 'sv', serve: '二发', match: true, balls: 10, hits: 5 } as const
  assert.equal(trainingLabel({ ...row, blocks: [game] }), '比赛')
  assert.equal(trainingLabel({ ...row, blocks: [game, group] }), '混合练习')
  assert.equal(actualSituation(row, game), '比赛')
  assert.equal(actualSituation(row, { category: 'sv' }), undefined)
  assert.equal(actualSituation({ kind: '比赛' }, { category: 'sv' }), '比赛')
  assert.deepEqual(weeklyRates([{ ...row, blocks: [game, game] }]), [])
})
test('SQLite 写入及待发变更同事务回滚，删除清理旧内容', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(schema)
  function apply(changeId: string, data: typeof row | null) {
    db.exec('BEGIN')
    try {
      for (const [sql, ...args] of statements({ changeId, id: row.id, data })) db.prepare(sql).run(...args)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  apply('1', row)
  assert.throws(() => apply('1', { ...row, text: '不能覆盖' }))
  assert.equal(db.prepare('SELECT body FROM entries').get()?.body, JSON.stringify(row))
  apply('2', null)
  assert.equal(db.prepare('SELECT * FROM entries').get(), undefined)
  const pending = db.prepare('SELECT * FROM pending').all()
  assert.equal(pending.length, 1)
  assert.equal(pending[0].body, null)
  db.close()
})
test('丢失或错误回执不能移除队首，重试沿用原 ID 且按序发送', async () => {
  const items = ['one', 'two'].map((changeId) => ({ changeId, id: row.id, data: row }))
  const queue = {
    first: async () => items[0],
    acknowledge: async (id: string) => {
      assert.equal(items.shift()?.changeId, id)
    },
  }
  await assert.rejects(
    drain(queue, async () => {
      throw Error('offline')
    }),
  )
  await assert.rejects(drain(queue, async () => ({ changeId: 'two' })))
  const sent: string[] = []
  await drain(queue, async (c) => {
    sent.push(c.changeId)
    return c
  })
  assert.deepEqual(sent, ['one', 'two'])
  assert.equal(items.length, 0)
})
