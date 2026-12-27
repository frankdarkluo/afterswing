import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acceptTrainingPlan, draftTrainingPlan, isUncuedPlan, outcomeFields, outcomeMatchesPlan, recordTrainingOutcome,
  repeatTrainingPlan, startTrainingPlan, trainingOutcome, trainingPlan, uncuedTrainingPlan,
} from './trainingPlan.ts'
import { publicCards } from './library.ts'

const draft = draftTrainingPlan({
  id: 'plan', technicalCardId: 'fh-05', context: 'fixed', dominantHand: 'right', cameraAngle: 'rear',
  evidenceRefs: ['clip:1'],
})
const identity = { id: 'outcome', trainingId: 'retest', date: '2026-12-20' }

test('计划来自已知技术卡，左手使用镜像说明；空目标、错卡、错误数量和重复引用均不落档', () => {
  assert.equal(draft.cue, publicCards.find(c => c.id === 'fh-05')!.cue)
  assert.deepEqual([draft.sets, draft.ballsPerSet, draft.status, draft.revision], [2, 10, 'draft', 1])
  const left = draftTrainingPlan({ ...draft, technicalCardId: 'fh-02', dominantHand: 'left', instruction: undefined })
  assert.match(left.instruction, /右手/)
  for (const patch of [
    { technicalCardId: 'fh-99' }, { technicalCardId: 'bh-02' }, { sets: 0 }, { sets: 2.1 }, { sets: 11 },
    { ballsPerSet: -1 }, { ballsPerSet: 101 }, { objective: ' ' }, { cue: '' }, { successCriteria: '' },
    { context: 'missing' }, { cameraAngle: 'sky' }, { evidenceRefs: ['x', 'x'] }, { verified: true },
  ]) assert.equal(trainingPlan.safeParse({ ...draft, ...patch }).success, false)
})

test('只有实际编辑才增加版本；采纳、开练和复测不改写原计划或复制证据', () => {
  assert.throws(() => startTrainingPlan(draft))
  assert.throws(() => recordTrainingOutcome(draft, { ...identity, attempts: 6 }))
  const accepted = acceptTrainingPlan(draft, {
    ...draft, id: 'other', revision: 35, evidenceRefs: [], technicalCardId: 'fh-03', status: 'completed',
    sets: 3, ballsPerSet: 8, cue: '先架拍', objective: '从容一点', context: 'moving', cameraAngle: 'side',
  })
  assert.deepEqual(accepted, {
    ...draft, revision: 2, status: 'accepted', sets: 3, ballsPerSet: 8, cue: '先架拍',
    objective: '从容一点', context: 'moving', cameraAngle: 'side',
  })
  assert.deepEqual(acceptTrainingPlan(accepted, { cue: ' 先架拍 ' }), accepted)
  const started = startTrainingPlan(accepted)
  assert.equal(started.status, 'in_progress')
  assert.throws(() => acceptTrainingPlan(started, { sets: 4 }))
  const done = recordTrainingOutcome(started, { ...identity, attempts: 20, successfulAttempts: 0 })
  assert.equal(done.plan.status, 'completed')
  assert.equal(done.outcome.planRevision, 2)
  assert.equal(done.outcome.successfulAttempts, 0)
  assert.ok(outcomeMatchesPlan(done.plan, done.outcome))
  assert.throws(() => repeatTrainingPlan(done.plan, done.plan.id))
  assert.deepEqual(repeatTrainingPlan(done.plan, 'next'), {
    ...accepted, id: 'next', revision: 1, status: 'draft', evidenceRefs: [],
  })
  assert.equal(draft.status, 'draft')
  assert.equal(accepted.status, 'accepted')
})

test('无提示复测另建一组可编辑草稿，不复用原口令、证据或成绩，也不循环生成', () => {
  const accepted = acceptTrainingPlan(draft, {
    objective: '维持定点深球', successCriteria: '落在指定的后场区域', ballsPerSet: 15,
    instruction: '每球默念旧口令', verificationMethod: '记下旧口令是否奏效',
  })
  const { plan } = recordTrainingOutcome(accepted, { ...identity, attempts: 30, successfulAttempts: 20 })
  const next = uncuedTrainingPlan(plan, 'new')
  assert.deepEqual(next, {
    ...plan, id: 'new', status: 'draft', revision: 1, sets: 1, evidenceRefs: [],
    cue: '无提示复测', instruction: next.instruction, verificationMethod: next.verificationMethod,
  })
  assert.doesNotMatch(next.instruction + next.verificationMethod, /旧口令/)
  assert.deepEqual(plan.evidenceRefs, ['clip:1'])
  assert.equal(acceptTrainingPlan(next, { ballsPerSet: 8 }).ballsPerSet, 8)
  assert.ok(isUncuedPlan({ ...draft, cue: '无提示复测' }))
  for (const invalid of [accepted, { ...next, status: 'completed' }, { ...plan, context: 'unknown' },
    { ...plan, cameraAngle: 'unknown' }] as const) assert.throws(() => uncuedTrainingPlan(invalid, 'other'))
  assert.throws(() => uncuedTrainingPlan(plan, plan.id))
})

test('实测不从计划填球数，有感受但没数球仍能记；没做单列，矛盾结果与不完整分母不能保存', () => {
  const plan = acceptTrainingPlan(draft)
  for (const fields of [
    {}, { userNotes: '没记' }, { attempts: 0 }, { attempts: 10000 }, { attempts: 1.1 }, { attempts: -3 },
    { successfulAttempts: 0 }, { attempts: 2, successfulAttempts: -1 }, { attempts: 3, successfulAttempts: 4 },
    { attempts: 2, userFeedback: '没做' }, { userFeedback: '没做', successfulAttempts: 0 }, { userFeedback: '好' },
  ]) {
    assert.equal(outcomeFields.safeParse(fields).success, false)
    assert.equal(trainingOutcome.safeParse({ ...identity, planId: plan.id, planRevision: 1, visualEvidenceRefs: [], ...fields }).success, false)
  }
  const skipped = recordTrainingOutcome(plan, { ...identity, userFeedback: '没做', userNotes: '下雨' })
  assert.equal(skipped.plan.status, 'skipped')
  assert.equal(skipped.outcome.attempts, undefined)
  const retried = recordTrainingOutcome(skipped.plan, { ...identity, userFeedback: '还不确定' })
  assert.equal(retried.plan.status, 'completed')
  assert.equal(retried.outcome.successfulAttempts, undefined)
  assert.equal(outcomeMatchesPlan(retried.plan, skipped.outcome), false)
  assert.equal(outcomeMatchesPlan(retried.plan, { ...retried.outcome, planRevision: 2 }), false)
  assert.equal(outcomeMatchesPlan(retried.plan, { ...retried.outcome, planId: 'other' }), false)
  assert.equal(trainingOutcome.safeParse({ ...retried.outcome, date: '2026-02-30' }).success, false)
})
