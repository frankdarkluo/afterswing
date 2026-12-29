import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { exchangeState, type PackSettings } from '../coaching/planExchange.ts'
import { HeldDrill, planPack } from '../coaching/planPack.ts'
import { runRevision, runTraining, type RunItem } from '../training/planRuns.ts'
import { session, type Block, type Training } from '../training/training.ts'
import { isRetired, planHistory } from './planHistory.ts'

const today = '2026-12-27'
const target: PackSettings = { cardId: 'fh-17', situation: '对拉', minutes: 20, practice: false, profile: false, visual: false }
const spin = { category: 'fh', tag: 'fh.topspin', method: '对拉' } as const
const balls = (...counts: number[]) => ({ blocks: counts.map(balls => ({ ...spin, balls })) })
type Sample = Pick<Training, 'blocks' | 'practiced'> | Pick<RunItem, 'status' | 'actual' | 'sets' | 'reps'>

// A linked exercise records “练过” even if the journal already has an exact count.
function retest(samples: Sample[], options = target, duplicate = false) {
  const item = { ...planPack(options, today).draft.exercises[0], situation: options.situation }
  const entries: Training[] = []
  const runs = samples.map((sample, i) => {
    const date = `2026-12-${[23, 25, 26][i]}`
    const linked = 'blocks' in sample
    const result: RunItem = { focus: item.focus, situation: item.situation, feedback: i ? '有帮助' : '没帮助',
      ...linked ? { status: '练过' } : sample }
    const row = linked ? session.parse({ id: randomUUID(), date, kind: '自练', text: '原球记', ...sample })
      : runTraining(randomUUID(), date, [result], '')
    entries.push(row)
    return { date, trainingId: row.id, revision: runRevision(row), ...(linked && { linked }),
      items: duplicate ? [result, { ...result, feedback: undefined }] : [result] }
  })
  const { plans } = exchangeState.parse({ plans: [{ id: randomUUID(), date: runs[0].date, minutes: options.minutes,
    source: 'local', items: duplicate ? [item, { ...item, instruction: '直线练习。' }] : [item], runs }] })
  const history = planHistory({ ...options, notes: true }, plans, today, item, entries)
  const draft = () => planPack(options, today, { owner: 'local', entries, visuals: [] }, plans)
  assert.equal(isRetired(item, plans, today, entries), history.retired(item))
  return { held: history.retired(item), history, draft }
}

test('关联的 34 球差评不能被 2 球和 3 球的好评抵消；不给材料也拦截原练法', () => {
  const { held, history, draft } = retest([balls(34), balls(2), balls(3)])
  assert.equal(held, true)
  assert.equal(history.mode, 'change')
  assert.throws(draft, HeldDrill)
  const yes = retest([balls(34), balls(34), balls(34)])
  assert.equal(yes.held, false)
  assert.equal(yes.history.mode, 'uncued')
  assert.deepEqual(yes.draft().memory, { facts: {}, evidence: [] })
})

test('实际总量、分组和普通没数分开比较，不从计划的 2×10 推断实练组型', () => {
  const grouped = { status: '完成', actual: 20, sets: 2, reps: 10 } as const
  const total = { status: '调整', actual: 20 } as const
  const uncounted = { status: '练过' } as const
  assert.equal(retest([balls(20), total, balls(20)]).held, false)
  assert.equal(retest([balls(20), grouped, grouped]).held, true)
  assert.equal(retest([{ status: '完成', actual: 20 }, grouped, grouped]).held, true)
  assert.equal(retest([balls(10, 10), grouped, grouped]).held, false)
  assert.equal(retest([balls(10, 10), balls(5, 5, 5, 5), balls(5, 5, 5, 5)]).held, true)
  assert.equal(retest([uncounted, uncounted, uncounted]).held, false)
  assert.equal(retest([uncounted, balls(20), balls(20)]).held, true)
})

test('缺量、项目或实际情境无法核实时仍保留关联评价，不用它解除否决', () => {
  const ambiguous: Pick<Training, 'blocks' | 'practiced'>[] = [
    { blocks: [] }, { blocks: [], practiced: [spin] }, { blocks: [{ category: 'fh', method: '对拉', balls: 20 }] },
    { blocks: [{ ...spin, method: undefined, balls: 20 }] }, { blocks: [{ ...spin, match: true, balls: 20 }] },
    { blocks: [{ ...spin, tag: 'fh.flat', balls: 20 }] }, { ...balls(20), practiced: [spin] }, balls(8, 12),
  ]
  for (const row of ambiguous) {
    const { held, history } = retest([row, row, row])
    assert.equal(held, true, JSON.stringify(row))
    assert.match(JSON.stringify(history.evidence), /本人评价：有帮助/)
    assert.equal(retest([balls(20), row, balls(20)]).held, true)
  }
  assert.equal(retest([balls(20), balls(20), balls(20)], target, true).held, true)
  const other: Block = { category: 'bh', tag: 'bh.two_handed', balls: 40, method: '对拉' }
  const mixed = { blocks: [...balls(20).blocks, other, { ...spin, method: '喂球' as const, balls: 7 }] }
  assert.equal(retest([balls(20), mixed, balls(20)]).held, false)
})

test('关联发球按实发类型和实际量比，不把进界数当剂量；回位的次与轮不能互认', () => {
  const serve: PackSettings = { ...target, cardId: 'sv-20', situation: '自练' }
  const sample = (serve: Block['serve'], hits: number) => ({
    blocks: [{ category: 'sv', tag: 'sv.first_second', serve, balls: 20, hits, method: '自练' as const }],
  })
  const second = sample('二发', 12)
  assert.equal(retest([second, sample('二发', 8), sample('二发', 0)], serve).held, false)
  assert.equal(retest([second, sample('一发', 12), second], serve).held, true)
  const split = { blocks: [{ ...second.blocks[0], balls: 10, hits: 7 }, { ...second.blocks[0], balls: 10, hits: undefined }] }
  assert.equal(retest([split, split, split], serve).held, true)
  const recovery: PackSettings = { ...target, cardId: 'fw-05', situation: '自练' }
  const returns = (unit: '次' | '轮', amount = 10) => ({
    blocks: [], practiced: [{ category: 'fw', tag: 'fw.recovery', method: '自练' as const, unit, amount }],
  })
  const ten = returns('次')
  assert.equal(retest([ten, ten, ten], recovery).held, false)
  assert.equal(retest([ten, returns('轮'), ten], recovery).held, true)
  assert.equal(retest([ten, returns('次', 5), ten], recovery).held, true)
})

test('旧版同一模板也按实际总量比较，没记数量不补计划数', () => {
  const plan = { cue: '看弧线。', instruction: '瞄准中路。', sets: 2, reps: 10,
    successCriteria: '高出网带一拍。', verificationMethod: '看弧线。' }
  function held(...totals: (number | undefined)[]) {
    const { plans } = exchangeState.parse({ plans: totals.map((attempts, i) => ({
      id: randomUUID(), date: '2026-12-22', minutes: 20, source: 'external', cardId: 'fh-17', situation: '对拉', plan,
      outcome: { date: `2026-12-${23 + i}`, attempts, userFeedback: i ? '有帮助' : '没帮助' },
    })) })
    return isRetired(plans[0].items[0], plans, today)
  }
  assert.equal(held(34, 2, 3), true)
  assert.equal(held(undefined, 20, 20), true)
  assert.equal(held(34, 34, 34), false)
})
