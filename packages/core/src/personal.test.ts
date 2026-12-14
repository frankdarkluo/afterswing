import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalModel, revise, type Turn, type Evidence } from './personal.ts'

function turn(id: string, result?: Turn['result']): Turn {
  return {
    type: 'coach',
    id,
    date: '2026-12-0' + id,
    topic: '正手',
    text: '正手快球下网',
    reply: '',
    result,
    lesson: {
      id: 'early',
      cue: '落地前架好拍',
      guess: '快球时可能来不及准备。',
      how: '',
      check: '',
      card: '',
    },
  }
}
const yes = turn('1', '有帮助')
const again = turn('2', '有帮助')
const no = turn('3', '没帮助')
test('observations preserve original wording and provenance without inferring causes', () => {
  const model = personalModel(
    [
      { type: 'profile', id: 'profile', goal: '减少下网', hasCoach: false, coachNote: '旧要求' },
      { id: 't', date: yes.date, text: '修订', rawText: '原话', kind: '自练', blocks: [] },
      {
        id: 'w',
        type: 'external-training',
        source: 'other',
        externalId: '1',
        startedAt: yes.date,
        activityType: 'tennis',
        importedAt: yes.date,
        linkStatus: 'candidate',
        heartRateAvg: 148,
      },
    ],
    [{ source: 'video', id: 'clip', at: yes.date, detail: '第 2 秒转肩' }],
  )
  assert.equal(model.facts?.coachNote, undefined)
  assert.deepEqual(
    model.observations.map((o) => o.source),
    ['training', 'external-training', 'video'],
  )
  assert.equal(model.observations[0].detail, '原话')
  assert.deepEqual(model.hypotheses, [])
})
test('independent evidence supports, weakens and overturns a claim, user correction vetoes replay', () => {
  const items: Evidence[] = ['support', 'support', 'counter', 'counter'].map((_, i) => ({
    ref: String(i),
    at: '2026-12-0' + (i + 1),
    kind: i < 2 ? 'support' : 'counter',
  }))
  const belief = (e: Evidence[]) => revise('准备可能太晚', e)
  assert.equal(belief([items[0], items[0]]).status, 'candidate')
  const supported = belief(items.slice(0, 2))
  assert.equal(supported.status, 'supported')
  assert.ok(belief(items.slice(0, 3)).confidence < supported.confidence)
  assert.equal(belief(items).status, 'rejected')
  assert.equal(
    belief([...items.slice(0, 2), { ref: 'user', at: yes.date, kind: 'correction' }]).confidence,
    0,
  )
  assert.throws(() => belief([]))
})
test('strategy requires independent practiced responses within context, not repeated suggestions', () => {
  for (const other of [
    yes,
    { ...again, date: yes.date },
    { ...again, text: '正手慢球' },
    turn('2'),
    turn('2', '没做'),
    turn('2', '还不确定'),
  ])
    assert.equal(personalModel([yes, other]).strategies.length, 0)
  const m = personalModel([yes, again, again])
  assert.equal(m.responses.length, 2)
  assert.equal(m.hypotheses[0].status, 'candidate')
  assert.deepEqual(m.strategies[0].refs, ['1', '2'])
  assert.equal(personalModel([turn('1', '没做')]).responses[0].executed, false)
})
test('negative result retires an effective strategy, correction overrides positives, undo rebuilds', () => {
  const before = personalModel([yes, again])
  const after = personalModel([yes, again, no])
  assert.equal(after.strategies.length, 0)
  assert.ok(after.hypotheses[0].confidence < before.hypotheses[0].confidence)
  const corrected = personalModel([{ ...yes, rejected: true }, again])
  assert.equal(corrected.hypotheses[0].status, 'rejected')
  assert.equal(corrected.strategies.length, 0)
  assert.deepEqual(personalModel([yes, again]), before)
  assert.equal(personalModel([yes, again, no, turn('4', '有帮助'), turn('5', '有帮助')]).strategies.length, 1)
})

test('free text cannot manufacture wins and a correction can be withdrawn', () => {
  const follow = { ...turn('3'), lesson: undefined, previous: again.id, feedback: { rejected: true } }
  assert.equal(personalModel([yes, again, follow]).strategies.length, 0)
  assert.equal(personalModel([yes, { ...again, rejected: false }, follow]).strategies.length, 1)
  assert.equal(
    personalModel([yes, turn('2'), { ...follow, feedback: { result: '有帮助' } }]).strategies.length,
    0,
  )
})

test('only assessed observations with live references revise a specific claim', () => {
  const video = [1, 2].map((n) => ({
    source: 'video' as const,
    id: String(n),
    detail: '触球时刻',
    at: '2026-12-0' + n,
  }))
  const refs = video.map((v) => ({
    turnId: yes.id,
    observationId: v.id,
    source: v.source,
    kind: 'support' as const,
  }))
  assert.equal(personalModel([yes], video).hypotheses[0].status, 'candidate')
  assert.equal(personalModel([yes], video, refs).hypotheses[0].status, 'supported')
  assert.equal(personalModel([yes], video.slice(1), refs).hypotheses[0].status, 'candidate')
  const counters = refs.map((r) => ({ ...r, kind: 'counter' as const }))
  assert.equal(personalModel([yes, again], video, counters).strategies.length, 0)
})
