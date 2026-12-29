import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { runRevision, runTraining, type RunItem } from '../training/planRuns.ts'
import { exchangeState, type PackSettings } from './planExchange.ts'
import { planPack } from './planPack.ts'

const date = '2026-12-27'
type Target = Pick<PackSettings, 'cardId' | 'situation'>
const settings = (first: Target, ...more: Target[]): PackSettings =>
  ({ ...first, more, minutes: 20, profile: false, practice: true, visual: false })
const spin = { cardId: 'fh-17', situation: '定点喂球' } as const
const prep = { cardId: 'fh-05', situation: '定点喂球' } as const
const depth = { cardId: 'fh-03', situation: '对拉' } as const

function record(targets: Target[], results: RunItem[], linked = false, legacy = false) {
  const draft = planPack({ ...settings(targets[0], ...targets.slice(1)), practice: false }, date)
  const items = draft.draft.exercises.map((item, index) => ({ ...item, situation: targets[index].situation }))
  const row = runTraining(randomUUID(), date, results, '')
  if (legacy) for (const b of [...row.blocks, ...row.practiced ?? []]) delete b.match
  const runs = [{ date, trainingId: row.id, revision: runRevision(row), ...(linked && { linked }),
    items: linked ? results.map(({ focus, situation, note }) => ({ focus, situation, note, status: '练过' })) : results }]
  const { plans } = exchangeState.parse({ plans: [{ id: randomUUID(), source: 'local', date, minutes: 20, items, runs }] })
  const source = { owner: 'local', entries: [row], visuals: [] }
  return (target: Target, more: Target[] = [], unlinked = false) =>
    planPack(settings(target, ...more), date, source, unlinked ? [] : plans).memory.evidence.map(e => e.text).join('\n')
}

test('另一重点覆盖正手深度的两组，不会吃掉同场正手准备对应的 11 个定点喂球', () => {
  for (const situation of [undefined, '对拉'] as const) {
    const read = record([depth, spin], [
      { focus: '正手深度', situation, status: '调整', actual: 20, sets: 2, reps: 10 },
      { focus: '正手上旋', situation: '定点喂球', status: '调整', actual: 11 },
    ])
    assert.match(read(prep), /11 球/)
    for (const text of [read(prep, [depth]), read(depth, [prep])]) {
      assert.equal(text.match(/11 球/g)?.length, 1)
      assert.equal(text.match(/20 球/g)?.length, 1)
      assert.equal(text.match(/2 组 × 10 球/g)?.length, 1)
      if (!situation) assert.match(text, /实际情境未记/)
    }
  }
})

test('未数练习按独立分项去重，关联已有球记不抢占其统计；明确拒绝不能从邻近重点绕回', () => {
  const feed: RunItem = { focus: '正手上旋', situation: '定点喂球', status: '调整', actual: 11 }
  const other: RunItem = { focus: '正手深度', status: '练过' }
  for (const linked of [false, true]) {
    const read = record([depth, spin], [other, feed], linked)
    assert.equal(read(prep, [depth, spin]).match(/11 球/g)?.length, 1)
    assert.equal(read(spin, [depth, prep]).match(/11 球/g)?.length, 1)
    const blocked = record([depth, spin], [other, { ...feed, note: '这项不要外发。' }], linked)
    assert.doesNotMatch(blocked(prep, [depth]), /11 球|不要外发/)
  }
})

test('保留、解除计划关联都按实际分项读比赛二发、没数双反和对拉，不按计划目标补情境', () => {
  const serve = { cardId: 'sv-20', situation: '自练' } as const
  const bh = { cardId: 'bh-02', situation: '比赛' } as const
  const read = record([serve, spin, bh], [
    { focus: '二发入区', status: '调整', actual: 30, situation: '比赛', serves: [{ type: '二发', hits: 7, counted: 10 }] },
    { focus: '正手上旋', status: '调整', actual: 55, situation: '对拉' },
    { focus: '双反准备', status: '练过', situation: '比赛' },
  ])
  for (const unlinked of [false, true]) {
    assert.equal(read(serve, [], unlinked), '')
    const match = read({ ...serve, situation: '比赛' }, [], unlinked)
    assert.equal(match.match(/7\/10（70%）/g)?.length, 1)
    assert.match(match, /比赛/)
    assert.doesNotMatch(match, /自练|55 球/)
    assert.match(read(bh, [], unlinked), /比赛.*练过，没数/)
    assert.match(read({ ...spin, situation: '对拉' }, [], unlinked), /55 球/)
  }
})

test('旧球记缺比赛标记：有原执行时不从自练包绕回，解除后不猜当时是比赛', () => {
  const serve = { cardId: 'sv-20', situation: '自练' } as const
  const match = { ...serve, situation: '比赛' } as const
  const read = record([serve, spin], [
    { focus: '二发入区', status: '调整', actual: 30, situation: '比赛', serves: [{ type: '二发', hits: 7, counted: 10 }] },
    { focus: '正手上旋', status: '调整', actual: 55, situation: '对拉' },
  ], false, true)
  assert.match(read(match), /比赛.*7\/10/)
  assert.equal(read(serve), '')
  assert.equal(read(match, [], true), '')
  assert.doesNotMatch(read(serve, [], true), /比赛|自练/)
})
