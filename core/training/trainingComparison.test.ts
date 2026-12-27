import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acceptTrainingPlan, draftTrainingPlan, recordTrainingOutcome, repeatTrainingPlan, type OutcomeFields,
} from '../coaching/trainingPlan.ts'
import { offsetDay } from './training.ts'
import { compareOutcomes, ineffectivePlans, outcomeSummary, planInsight } from './trainingComparison.ts'

// Synthetic examples only. A recorded rating and a measured score are deliberately independent.
const draft = draftTrainingPlan({
  id: 'source', technicalCardId: 'fh-05', context: 'fixed', cameraAngle: 'rear', dominantHand: 'right',
})
const today = '2026-12-20'
function run(n: number, fields: OutcomeFields, date = offsetDay(today, n - 5)) {
  const plan = acceptTrainingPlan(repeatTrainingPlan(draft, `p${n}`))
  return recordTrainingOutcome(plan, { id: `o${n}`, trainingId: `t${n}`, date, ...fields })
}
const first = run(1, { attempts: 20, successfulAttempts: 8, userFeedback: '有帮助', userNotes: '仓促' })
const second = run(2, { attempts: 20, successfulAttempts: 13, userFeedback: '有帮助', userNotes: '比较从容' })
const loss = run(3, { userFeedback: '没帮助' })

test('明确记录的练前基线只提供分数；差值是百分点，非法/倒序/同日及没做的结果不比较', () => {
  const baseline = { date: first.outcome.date, attempts: 20, successfulAttempts: 8 }
  const diff = compareOutcomes(baseline, second.outcome, 'baseline')
  assert.equal(diff?.kind, 'baseline')
  assert.equal(diff.delta, 25)
  assert.deepEqual(diff.before, baseline)
  assert.deepEqual(diff.after, { date: second.outcome.date, attempts: 20, successfulAttempts: 13 })
  assert.equal(diff.change, '多达标 5 球，达标率高 25 个百分点')
  assert.ok(diff.text.includes(diff.change))
  assert.equal(compareOutcomes(second.outcome, baseline), undefined)
  assert.equal(compareOutcomes(baseline, baseline), undefined)
  assert.equal(compareOutcomes(baseline, { date: today, attempts: 5, successfulAttempts: 0 })?.delta, -40)
  assert.match(outcomeSummary({ attempts: 9999, successfulAttempts: 1 }), /<0\.1%/)
  assert.match(outcomeSummary({ attempts: 9999, successfulAttempts: 9998 }), />99\.9%/)
  for (const patch of [
    { date: '2026-02-30' }, { attempts: 0 }, { attempts: 10.5 }, { successfulAttempts: undefined },
    { successfulAttempts: 25 }, { successfulAttempts: -1 }, { userFeedback: '没做' },
  ] as const) assert.equal(compareOutcomes({ ...baseline, ...patch }, second.outcome), undefined)
})

test('两个训练日的明确好评才晋升；分数只算同标尺的实际结果，不把多打的球说成提升', () => {
  const rated = planInsight([second, first], second.plan, today)
  assert.deepEqual(rated.trend, { kind: 'keep', days: [first.outcome.date, second.outcome.date] })
  assert.deepEqual(rated.refs, ['t1', 't2'])
  assert.equal(rated.latest?.userNotes, '比较从容')
  assert.match(rated.comparison!, /8\/20.*40%.*13\/20.*65%.*5 球.*25 个百分点/)
  assert.equal(rated.scoreComparison?.kind, 'previous')
  assert.equal(rated.scoreComparison?.change, '多达标 5 球，达标率高 25 个百分点')
  assert.match(rated.suggestion, /不念口令/)
  const changed = run(2, { attempts: 40, successfulAttempts: 12, userNotes: '挺有帮助' })
  const actual = planInsight([first, changed], draft, today)
  assert.equal(actual.trend?.kind, 'retry')
  assert.match(actual.comparison!, /达标率低 10 个百分点/)
  assert.doesNotMatch(actual.comparison!, /多达标|少达标/)
  assert.equal(actual.scoreComparison?.change, '达标率低 10 个百分点')
  const noFeedback = run(3, { attempts: 10, successfulAttempts: 10 })
  assert.equal(planInsight([changed, noFeedback], draft, today).trend, undefined)
})

test('未执行的本次计划不认领历史对照或好评，过期或缺结果时也不推荐', () => {
  const rows = [first, second]
  for (const status of ['accepted', 'in_progress', 'skipped'] as const) {
    const pending = { ...draft, status }
    const result = planInsight(rows, pending, today)
    assert.equal(result.latest?.id, status === 'skipped' ? undefined : second.outcome.id)
    assert.equal(result.scoreComparison, undefined)
    assert.equal(result.comparison, undefined)
    assert.equal(result.trend, undefined)
    assert.deepEqual(result.refs, [])
    assert.doesNotMatch(result.suggestion, /有帮助|再试|提高|不念口令/)
    assert.equal(planInsight([...rows, loss], pending, today).blocked, true)
  }
  for (const result of [
    planInsight(rows, { ...draft, status: 'completed' }, today),
    planInsight(rows, second.plan, offsetDay(second.outcome.date, 91)),
  ]) {
    assert.equal(result.blocked, true)
    assert.equal(result.scoreComparison, undefined)
    assert.doesNotMatch(result.suggestion, /再试|不念口令/)
  }
})

test('回看旧结果只对照当时的上一天，不把后来的成绩算到旧记录或没做的计划上', () => {
  const newer = run(4, { attempts: 25, successfulAttempts: 21 })
  const skipped = run(5, { userFeedback: '没做' })
  const all = [newer, skipped, first, second]
  assert.equal(planInsight(all, first.plan, today).comparison, undefined)
  assert.match(planInsight(all, second.plan, today).comparison!, /8\/20.*13\/20/)
  assert.equal(planInsight(all, skipped.plan, today).comparison, undefined)
  assert.equal(planInsight(all, draft, today).latest?.id, newer.outcome.id)
  assert.equal(planInsight(all, draft, offsetDay(today, 91)).latest, undefined)
})

test('跳过、还不确定、未知达标数均不记作失败；明确零与没数分开', () => {
  const skipped = run(3, { userFeedback: '没做' })
  const unknown = run(4, { userFeedback: '还不确定' })
  assert.equal(planInsight([skipped], draft, today).trend?.kind, 'skipped')
  assert.equal(planInsight([unknown], draft, today).trend?.kind, 'uncertain')
  const result = planInsight([first, second, skipped, unknown], draft, today)
  assert.equal(result.trend?.kind, 'keep')
  assert.equal(result.blocked, false)
  assert.equal(result.comparison, undefined)
  assert.equal(planInsight([first, second, skipped], draft, today).latest?.id, 'o2')
  const missing = run(3, { attempts: 20 })
  assert.equal(planInsight([second, missing], draft, today).comparison, undefined)
  assert.doesNotMatch(outcomeSummary(missing.outcome), /0\/20|%/)
  const zero = run(3, { attempts: 20, successfulAttempts: 0 })
  assert.match(planInsight([first, zero], draft, today).comparison!, /0\/20.*0%.*低 40 个百分点/)
})

test('重复导入、同场多段、同日多场、未来时间、不匹配的修订均不能补票或拼出对照', () => {
  const duplicate = (patch: Partial<typeof second.outcome>) => ({ ...second, outcome: { ...second.outcome, ...patch } })
  for (const invalid of [
    first, duplicate({ trainingId: 't1' }), duplicate({ id: 'o1' }), duplicate({ date: first.outcome.date }),
    duplicate({ date: '2026-12-21' }), duplicate({ planId: 'unused' }), duplicate({ planRevision: 2 }),
    duplicate({ successfulAttempts: 32 }), { ...second, plan: { ...second.plan, status: 'skipped' as const } },
  ]) {
    const result = planInsight([invalid, first], draft, today)
    assert.equal(result.trend?.kind, 'retry')
    assert.equal(result.comparison, undefined)
  }
  const revised = { plan: { ...second.plan, revision: 2, objective: '新目标' } }
  for (const rows of [[first, second, revised], [revised, first, second]]) {
    assert.equal(planInsight(rows, draft, today).trend?.kind, 'retry')
  }
})

test('机位、目标、喂球、手、技术、练法或判定变化时从头记录，未知条件不拼接', () => {
  for (const patch of [
    { context: 'moving' }, { context: 'rally' }, { context: 'match' }, { cameraAngle: 'side' },
    { dominantHand: 'left' }, { technicalCardId: 'fh-03' }, { successCriteria: '过网' }, { objective: '增加旋转' },
    { cue: '先转肩' }, { instruction: '只做引拍' }, { verificationMethod: '移动后再打' }, { sets: 3 },
  ] as const) {
    const result = planInsight([first, second, loss], { ...draft, ...patch }, today)
    assert.equal(result.latest, undefined)
    assert.equal(result.trend, undefined)
    assert.equal(result.blocked, false)
  }
  for (const patch of [{ context: 'unknown' }, { cameraAngle: 'unknown' }] as const) {
    const rows = [first, second].map(r => ({ ...r, plan: { ...r.plan, ...patch } }))
    const result = planInsight(rows, rows[1].plan, today)
    assert.equal(result.trend, undefined)
    assert.equal(result.comparison, undefined)
  }
})

test('同日反例优先，再积累两个不同反馈日才恢复；纠正不被好评冲掉，撤销后按仍在的来源重算', () => {
  const same = run(4, { userFeedback: '有帮助' }, loss.outcome.date)
  const retry = run(4, { userFeedback: '有帮助' })
  const again = run(5, { userFeedback: '有帮助' })
  for (const rows of [[loss, same], [same, loss], [loss, retry]]) {
    const held = planInsight([first, second, ...rows], draft, today)
    assert.equal(held.trend?.kind, 'switch')
    assert.equal(held.blocked, true)
    assert.deepEqual(held.refs, ['t3'])
  }
  const recovered = [first, second, loss, retry, again]
  const veto = planInsight(recovered, draft, today, new Set(['fh-05']))
  assert.equal(veto.trend?.kind, 'veto')
  assert.equal(veto.blocked, true)
  assert.deepEqual(planInsight(recovered, draft, today).refs, ['t4', 't5'])
  assert.equal(planInsight([first, second, loss, retry], draft, today).blocked, true)
  assert.equal(planInsight([first, second], draft, today).trend?.kind, 'keep')
})

test('批量排除按练法去重；一个情境恢复不使另一情境的否定过期', () => {
  const failed = run(2, { userFeedback: '没帮助' })
  const moving = { ...failed, plan: { ...failed.plan, context: 'moving' as const } }
  const rows = [run(1, { userFeedback: '没帮助' }), moving, loss]
  assert.deepEqual(ineffectivePlans(rows, today).map(p => p.context).sort(), ['fixed', 'moving'])
  const restored = [...rows, run(4, { userFeedback: '有帮助' }), run(5, { userFeedback: '有帮助' })]
  assert.deepEqual(ineffectivePlans(restored.reverse(), today).map(p => p.context), ['moving'])
  assert.deepEqual(ineffectivePlans([moving, { plan: { ...moving.plan, revision: 2 } }], today), [])
})

test('最近一次好评第 90 天仍有效，第 91 天不优先；旧差评不因时间或补录排序失效', () => {
  const day = second.outcome.date
  assert.equal(planInsight([first, second], draft, offsetDay(day, 90)).trend?.kind, 'keep')
  const expired = offsetDay(day, 91)
  assert.equal(planInsight([first, second], draft, expired).trend, undefined)
  assert.equal(planInsight([loss, first, second], draft, expired).blocked, true)
  const fresh = run(4, { userFeedback: '有帮助' }, expired)
  assert.equal(planInsight([fresh, first, second], draft, expired).trend?.kind, 'keep')
})
