import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { focuses, isServe } from '../coaching/planCatalog.ts'
import type { SavedPlan } from '../coaching/planExchange.ts'
import { activityReply } from './activity.ts'
import {
  availableRuns, personalRating, planRun, runGroups, runItem, runMatchesPlan, runRevision, runSummary, runTraining,
  type PlanRun, type RunItem,
} from './planRuns.ts'
import { session, summarize, weeklyRates } from './training.ts'

const date = '2026-12-27'
const strokes: RunItem[] = [
  { focus: '正手上旋', status: '练过', note: '本机感受，不进球记' },
  { focus: '双反准备', status: '跳过' },
  { focus: '连续截击', status: '调整', actual: 5 },
  { focus: '侧旋发球', status: '调整', actual: 30, note: '本机教练反馈', noteType: '教练反馈',
    serves: [{ type: '一发', counted: 10, hits: 7 }] },
]

test('教练和 AI 的分项备注都不是本人评价，只有单独给的评价算数', () => {
  for (const noteType of ['教练反馈', 'AI 假设']) {
    const item = runItem.parse({ focus: '正手上旋', status: '练过', note: '有帮助', noteType })
    assert.equal(personalRating(item), undefined)
    assert.equal(personalRating({ ...item, feedback: '没帮助' }), '没帮助')
    assert.doesNotMatch(JSON.stringify(runTraining(randomUUID(), date, [item], '')), /教练反馈|AI 假设|有帮助/)
  }
})

test('同项可同时保留三份意见；不改球记、不重复来源，跳过不留任何意见', () => {
  const base = { focus: '正手上旋', status: '练过' } as const
  const words = { noteType: '个人感受', note: '站得更稳。', coachNote: '有帮助', aiNote: '没帮助' } as const
  const item = runItem.parse({ ...base, ...words })
  assert.deepEqual(item, { ...base, ...words })
  assert.equal(personalRating(item), undefined)
  const id = randomUUID()
  assert.deepEqual(runTraining(id, date, [item], ''), runTraining(id, date, [base], ''))
  for (const [noteType, field] of [['教练反馈', 'coachNote'], ['AI 假设', 'aiNote']] as const) {
    const old = { ...base, note: '旧备注', noteType }
    assert.deepEqual(runItem.parse(old), old)
    assert.ok(!runItem.safeParse({ ...old, [field]: '同一来源' }).success)
    assert.ok(!runItem.safeParse({ ...base, status: '跳过', [field]: '不该保留' }).success)
    for (const text of ['  ', '字'.repeat(501)]) assert.ok(!runItem.safeParse({ ...base, [field]: text }).success)
  }
})

test('每项可独立练过、跳过、调整，不把未数、空挥、轮次、计划或私密感受当成实打球数', () => {
  const row = runTraining(randomUUID(), date, strokes, '本人球记')
  assert.equal(row.text, '本人球记')
  assert.doesNotMatch(JSON.stringify(row), /本机|教练|双反|调整|instruction|minutes|trainingId/)
  assert.deepEqual(row.practiced, [
    { category: 'fh', tag: 'fh.topspin' }, { category: 'vo', unit: '轮', amount: 5 },
  ])
  assert.deepEqual(row.blocks, [
    { category: 'sv', tag: 'sv.slice', serve: '一发', balls: 10, hits: 7 },
    { category: 'sv', tag: 'sv.slice', serve: '未区分', balls: 20 },
  ])
  assert.deepEqual(summarize([row]), { count: 1, days: 1, minutes: 0, balls: 30, byKind: { 自练: 1 } })
  const ask = (question: string) => activityReply([row], date, [], question)!
  assert.match(ask('今天正手练了几球？'), /练过，未记球数/)
  assert.match(ask('我今天正手练了几次？'), /1 条记录/)
  assert.match(ask('今天都练了什么？'), /正手.*练过，没数.*截击.*5 轮/s)
  assert.match(ask('今天反手练了几球？'), /没有/)
  assert.match(ask('今天发球练了几球？'), /30 球/)
  assert.match(ask('今天一发进界率多少？'), /7\/10（70%）/)
  assert.doesNotMatch(ask('今天二发进界率多少？'), /70%|7\/10/)
  assert.match(runSummary(strokes[3]), /实打 30 球.*一发进界 7\/10（70%）/)
  assert.doesNotMatch(runSummary(strokes[3]), /教练|本机/)
  assert.deepEqual(weeklyRates([row]), [])
  const repeated = runTraining(randomUUID(), date, strokes, '')
  assert.deepEqual(weeklyRates([row, repeated]), [])
  assert.match(activityReply([row, repeated], date, [], '今天都练了什么？')!, /截击.*10 轮/)
  const solo = runTraining(randomUUID(), date, [{ ...strokes[3], situation: '自练' }], '')
  assert.deepEqual(weeklyRates([row, solo, { ...solo, id: randomUUID() }]).map(r => [r.serve, r.balls, r.hits, r.rate]),
    [['一发', 20, 14, 70]])
})

test('公开练习都能记，不把抛球、落地或接发当发球专项；只有实发可统计进界', () => {
  for (const { label: focus, unit, reps: actual } of focuses) {
    const done = { focus, status: '完成' as const, actual }
    const row = runTraining(randomUUID(), date, [done], '')
    assert.equal(row.text, focus)
    assert.equal(summarize([row]).balls, unit === '球' ? actual : 0, focus)
    const type = focus === '一发入区' ? '一发' : '二发'
    const serves = [{ type, counted: 1, hits: 0 }]
    assert.equal(runItem.safeParse({ ...done, serves }).success, isServe(focus), focus)
    const uncounted = runTraining(randomUUID(), date, [{ focus, status: '练过' }], '')
    assert.equal(uncounted.practiced?.length, 1)
    assert.deepEqual(uncounted.blocks, [])
  }
  assert.throws(() => runTraining(randomUUID(), date, [{ focus: '正手上旋', status: '跳过' }], ''))
  const toss = runTraining(randomUUID(), date, [{ focus: '发球抛球', status: '调整', actual: 8 }], '')
  assert.deepEqual(toss.practiced, [{ category: 'sv', tag: 'sv.toss', unit: '次', amount: 8 }])
  assert.ok(!session.safeParse({ ...toss, blocks: [{ category: 'sv', tag: 'sv.toss', serve: '一发', balls: 5 }] }).success)
})

test('专项分母仅含实际统计过的发球；不能重叠、重复或超量，零进界不等于没统计', () => {
  const first = { type: '一发' as const, counted: 10, hits: 0 }
  const second = { type: '二发' as const, counted: 10, hits: 9 }
  const all = { type: '未区分' as const, counted: 10, hits: 8 }
  const scored: RunItem = { focus: '平击发球', situation: '自练', status: '调整', actual: 20, serves: [first, second] }
  assert.match(runSummary(scored), /一发进界 0\/10（0%）.*二发进界 9\/10（90%）/)
  const row = runTraining(randomUUID(), date, [scored], '')
  const rates = weeklyRates([row, { ...row, id: randomUUID() }])
  assert.deepEqual(rates.map(r => [r.serve, r.rate]), [['一发', 0], ['二发', 90]])
  assert.match(activityReply([row], date, [], '今天二发练了几球？')!, /10 球/)
  const partial = runTraining(randomUUID(), date, [{ ...scored, actual: 30 }], '')
  for (const q of ['今天一发和二发进界率多少？', '今天一二发进界率多少？']) {
    const reply = activityReply([partial], date, [], q)!
    assert.match(reply, /一发.*0\/10（0%）.*二发.*9\/10（90%）/s)
    assert.doesNotMatch(reply, /未区分|9\/30|9\/20/)
  }
  for (const patch of [
    { actual: 19 }, { actual: 0 }, { actual: 1.5 }, { actual: 10000 }, { status: '练过' }, { status: '跳过' },
    { focus: '二发入区', serves: [first] }, { focus: '一发入区', serves: [all] },
    { serves: [first, first] }, { serves: [first, all] }, { serves: [all, second] },
    { serves: [{ ...first, hits: 11 }] }, { serves: [{ ...first, counted: 0 }] },
    { serves: [{ ...first, hits: -1 }] }, { serves: [{ ...first, counted: 2.5 }] },
    { serves: [{ ...first, hits: undefined }] }, { successCriteria: '目标区' },
  ]) assert.equal(runItem.safeParse({ ...scored, ...patch }).success, false, JSON.stringify(patch))
})

test('确认两组就写两组，改为总量不补分组；实际来球只取本人明确选择', () => {
  const base: RunItem = { focus: '正手上旋', status: '完成', sets: 2, reps: 10, actual: 20 }
  assert.deepEqual(runGroups([base]).blocks, [
    { category: 'fh', tag: 'fh.topspin', balls: 10 }, { category: 'fh', tag: 'fh.topspin', balls: 10 },
  ])
  const first: RunItem = { ...base, situation: '定点喂球' }
  const other: RunItem = { ...base, situation: '移动喂球', status: '调整', sets: 3, actual: 30 }
  const session = runTraining(randomUUID(), date, [first, other], '')
  assert.deepEqual(session.blocks.map(b => b.method), ['定点喂球', '定点喂球', '移动喂球', '移动喂球', '移动喂球'])
  assert.equal(summarize([session]).balls, 50)
  const ask = (question: string) => activityReply([session], date, [], question)!
  assert.match(ask('今天正手定点喂球练了几球？'), /20 球/)
  assert.match(ask('今天正手移动喂球练了几球？'), /30 球/)
  assert.match(ask('今天正手喂球练了几球？'), /50 球/)
  assert.match(runSummary(other), /移动喂球.*3 组 × 10 球.*30 球/)
  const total: RunItem = { focus: '正手上旋', status: '调整', actual: 31 }
  assert.deepEqual(runGroups([total]).blocks.map(b => b.balls), [31])
  const sampled = runGroups([{ ...strokes[3], sets: 3, reps: 10 }])
  assert.deepEqual(sampled.blocks.map(b => [b.balls, b.hits]), [[10, 7], [20, undefined]])
  for (const change of [
    { actual: 19 }, { sets: undefined }, { status: '练过' }, { status: '跳过' }, { reps: 1.5 },
    { sets: 101, actual: 1010 }, { situation: '不明' }, { focus: '二发入区', situation: '对墙' },
  ]) assert.equal(runItem.safeParse({ ...base, ...change }).success, false)
})

test('同名项目按位置核对；重复执行可分场，改写或删除来源后不再使用旧结果', () => {
  const base = { focus: '正手上旋', instruction: '打斜线', sets: 2, reps: 10, situation: '对拉' as const }
  const plan: SavedPlan = {
    id: randomUUID(), date: '2026-12-25', minutes: 20, source: 'local',
    items: [base, { ...base, sets: 1, instruction: '打直线' }],
  }
  const items: RunItem[] = [
    { focus: base.focus, status: '完成', actual: 20 }, { focus: base.focus, status: '完成', actual: 10 },
  ]
  const row = runTraining(randomUUID(), date, items, '今天练过')
  const prior = { ...row, id: randomUUID(), date: '2026-12-26' }
  const run: PlanRun = { date, items, trainingId: row.id, revision: runRevision(row) }
  const link: PlanRun = { ...run, date: prior.date, trainingId: prior.id, revision: runRevision(prior), linked: true }
  assert.ok(planRun.safeParse(run).success)
  assert.ok(runMatchesPlan(run, plan.items))
  assert.equal(runMatchesPlan(run, [...plan.items].reverse()), false)
  assert.equal(runMatchesPlan(run, [base]), false)
  const saved = { ...plan, runs: [link, run] }
  assert.deepEqual(availableRuns(saved, [row, prior], date), [run, link])
  assert.deepEqual(availableRuns(saved, [row, prior], prior.date), [link])
  assert.deepEqual(availableRuns(saved, [row], date), [run])
  assert.deepEqual(availableRuns(saved, [], date), [])
  assert.deepEqual(availableRuns(saved, [{ ...row, text: '撤回' }, { ...prior, blocks: [] }], date), [])
  const reordered = Object.fromEntries(Object.entries(row).reverse()) as typeof row
  assert.equal(runRevision(row), runRevision(reordered))
})

test('旧关联只兼容普通编辑器原样补写的 rawText，不能忽略原文、正文、球数、日期或其他字段变化', () => {
  const item = { focus: '正手上旋', instruction: '打斜线', sets: 2, reps: 10, situation: '对拉' as const }
  const items: RunItem[] = [{ focus: item.focus, status: '完成', situation: '对拉', actual: 20, note: '没帮助' }]
  const row = runTraining(randomUUID(), date, items, '今天练过')
  const resaved = { ...row, rawText: row.text }
  const run = { date, items, trainingId: row.id, revision: runRevision(row) }
  const plan: SavedPlan = { id: randomUUID(), date, minutes: 20, source: 'local', items: [item], runs: [run] }
  assert.notEqual(runRevision(row), runRevision(resaved))
  assert.deepEqual(availableRuns(plan, [resaved], date), [run])
  const linked = { ...run, linked: true as const }
  assert.deepEqual(availableRuns({ ...plan, runs: [linked] }, [resaved], date), [linked])
  for (const changed of [
    { ...resaved, text: '已更正', rawText: '已更正' }, { ...resaved, rawText: '曾经的原文' },
    { ...resaved, date: '2026-12-26' }, { ...resaved, blocks: [{ ...row.blocks[0], balls: 21 }] },
    { ...resaved, place: '新场地' },
  ]) assert.deepEqual(availableRuns(plan, [changed], date), [])
  for (const previous of [resaved, { ...row, rawText: '曾经的原文' }])
    assert.deepEqual(availableRuns({ ...plan, runs: [{ ...run, revision: runRevision(previous) }] }, [row], date), [])
})

test('练法评价是个人选择，可和教练转述并存，不写入球记，跳过不能评价', () => {
  const item: RunItem = { focus: '正手上旋', status: '练过', note: '教练说转肩充分。', noteType: '教练反馈' }
  const id = randomUUID()
  const before = runTraining(id, date, [item], '')
  for (const feedback of ['有帮助', '没帮助', '还不确定'] as const) {
    const rated = runItem.parse({ ...item, feedback })
    assert.equal(rated.feedback, feedback)
    assert.deepEqual(runTraining(id, date, [rated], ''), before)
    assert.equal(runSummary(rated), runSummary(item))
    assert.ok(!runItem.safeParse({ focus: item.focus, status: '跳过', feedback }).success)
  }
  for (const feedback of ['没做', '已经变了', '同意', 1, true])
    assert.ok(!runItem.safeParse({ ...item, feedback }).success)
})
