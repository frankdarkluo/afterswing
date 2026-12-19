import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  personalModel as replay,
  revise,
  practiceContext,
  type Turn,
  type Evidence,
  type Profile,
  type StrategyRevision,
} from './personal.ts'

// The fixtures are December workouts, regardless of the date on the test runner.
const personalModel = (entries: Parameters<typeof replay>[0], day = '2026-12-18') => replay(entries, day)

function turn(id: string, result?: Turn['result']): Turn {
  return {
    type: 'coach',
    id,
    date: '2026-12-0' + id,
    topic: '正手',
    text: '正手快球下网',
    reply: '',
    result,
    respondedOn: result ? '2026-12-0' + id : undefined,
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
  const model = personalModel([
    { type: 'profile', id: 'profile', goal: '减少下网', hasCoach: false, coachNote: '旧要求' },
    { id: 't', date: yes.date, text: '修订\n视频 · 1.2 秒　转肩', rawText: '原话', kind: '自练', blocks: [] },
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
  ])
  assert.equal(model.facts?.coachNote, undefined)
  assert.deepEqual(
    model.observations.map((o) => o.source),
    ['training', 'video', 'external-training'],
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
  assert.equal(belief([items[0], items[0]]).status, 'open')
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
    { ...again, respondedOn: yes.date },
    { ...again, text: '正手慢球' },
    turn('2'),
    turn('2', '没做'),
    turn('2', '还不确定'),
  ])
    assert.equal(personalModel([yes, other]).strategies.length, 0)
  const m = personalModel([yes, again, again])
  assert.equal(m.responses.length, 2)
  assert.equal(m.hypotheses[0].status, 'open')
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

const notes = ['a', 'b'].map((id) => ({
  id,
  kind: '自练' as const,
  date: yes.date,
  blocks: [],
  text: '视频 · 1.2 秒　转肩',
}))
const assessments = notes.map((row) => ({
  source: 'video' as const,
  observationId: row.id + '@1.2',
  kind: 'support' as const,
  reviewedBy: 'user' as const,
}))
const reviewed = { ...yes, evidence: 'a', assessments }
test('the local-day cutoff precedes evidence scoring, recovery and undo, but follows deletion', () => {
  const today = '2026-12-18', tomorrow = '2026-12-19'
  const rows = [reviewed, again, notes[0], { ...notes[1], date: tomorrow }]
  assert.equal(personalModel(rows, today).hypotheses[0].status, 'open')
  assert.equal(personalModel(rows, tomorrow).hypotheses[0].status, 'supported')
  assert.deepEqual(personalModel([...rows, { id: 'b', deleted: true }], tomorrow), personalModel(rows, today))
  const follow = { ...turn('3'), previous: yes.id, lesson: undefined, feedback: { rejected: true } }
  const pending = { ...yes, rejected: false, correctedOn: tomorrow }
  const before = JSON.stringify(pending)
  assert.equal(personalModel([pending, again, follow], today).strategies.length, 0)
  assert.equal(personalModel([pending, again, follow], tomorrow).strategies.length, 1)
  assert.equal(JSON.stringify(pending), before)
  const revision: StrategyRevision = {
    id: 'later', at: tomorrow, via: '已经变了', reason: '现在相反', refs: [yes.id, again.id],
  }
  const withPause = [yes, { ...again, revisions: [revision] }]
  assert.equal(personalModel(withPause, today).strategies.length, 1)
  assert.equal(personalModel(withPause, tomorrow).strategies.length, 0)
})

test('only assessed observations with live references revise a specific claim', () => {
  assert.equal(personalModel([yes, ...notes]).hypotheses[0].status, 'open')
  const supported = personalModel([reviewed, ...notes])
  assert.equal(supported.hypotheses[0].status, 'supported')
  assert.equal(supported.hypotheses[0].score, 80)
  const removed = personalModel([reviewed, ...notes, { id: 'a', deleted: true }])
  assert.equal(removed.hypotheses[0].score, 60)
  assert.equal(removed.responses[0].trainingId, undefined)
  assert.deepEqual(
    removed.hypotheses[0].evidence.map((e) => e.ref),
    ['turn:1', 'video:b@1.2'],
  )
  assert.deepEqual(
    removed.observations.map((o) => o.sourceRecordId),
    ['b', 'b'],
  )
  const counters = assessments.map((a) => ({ ...a, kind: 'counter' as const }))
  const rejected = personalModel([{ ...reviewed, assessments: counters }, ...notes])
  assert.equal(rejected.hypotheses[0].status, 'rejected')
  assert.equal(
    personalModel([{ ...reviewed, assessments: counters }, ...notes, { id: 'a', deleted: true }])
      .hypotheses[0].status,
    'open',
  )
  assert.deepEqual(personalModel([{ ...reviewed, rejected: true }, ...notes, reviewed]), supported)
  assert.equal(personalModel([{ ...reviewed, rejected: true }, ...notes]).hypotheses[0].score, 0)
})
test('one workout cannot multiply support through duplicate assessment or training and video', () => {
  const linked = {
    ...reviewed,
    assessments: [
      ...assessments,
      ...assessments,
      { ...assessments[0], source: 'training' as const, observationId: 'a' },
    ],
  }
  assert.equal(personalModel([linked, notes[0], notes[0]]).hypotheses[0].score, 60)
  assert.equal(
    personalModel([linked, { ...notes[0], text: '移除片段' }]).hypotheses[0].evidence.some((e) =>
      e.ref.startsWith('video:'),
    ),
    false,
  )
})
test('profile updates are authoritative and switching off a coach invalidates the instruction', () => {
  const old: Profile = {
    id: 'profile',
    type: 'profile',
    goal: '正手',
    hasCoach: true,
    coachNote: '先转肩',
    ntrp: '3.0',
  }
  const current = { ...old, goal: '二发', ntrp: '3.5', hasCoach: false }
  const facts = personalModel([old, yes, current]).facts
  assert.equal(facts?.coachNote, undefined)
  assert.equal(facts?.goal, '二发')
  assert.equal(facts?.ntrp, '3.5')
  assert.equal(personalModel([old, { id: 'profile', deleted: true }]).facts, undefined)
})
test('canonical replay survives reload, equal dates, reordered distinct records and removed feedback', () => {
  const entries = [again, reviewed, ...notes, no]
  const before = JSON.stringify(entries)
  const m = personalModel(entries)
  assert.deepEqual(personalModel(JSON.parse(before).reverse()), m)
  assert.equal(JSON.stringify(entries), before)
  assert.deepEqual(
    personalModel([...entries, { id: no.id, deleted: true }]),
    personalModel(entries.slice(0, -1)),
  )
  assert.equal(personalModel([...entries, { ...no, result: undefined }]).strategies.length, 1)
  assert.equal(personalModel([...entries, turn('3', '没做')]).strategies.length, 1)
})
test('strategy uses distinct feedback dates and the cue, drill and check, independently of the guessed cause', () => {
  const newer = { ...again, lesson: { ...again.lesson!, id: 'different', guess: '另一种可能' } }
  assert.equal(personalModel([yes, newer]).strategies.length, 1)
  for (const key of ['cue', 'how', 'check'])
    assert.equal(
      personalModel([yes, { ...newer, lesson: { ...newer.lesson, [key]: '修改' } }]).strategies.length,
      0,
    )
  assert.equal(personalModel([yes, { ...again, respondedOn: undefined }]).strategies.length, 0)
  for (const result of [undefined, '还不确定', '没做'] as const)
    assert.equal(personalModel([yes, again, turn('3', result)]).strategies.length, 1)
})
test('same-day failure dominates wins, repeated failures on one day count only once', () => {
  const loss = { ...no, respondedOn: again.respondedOn }
  const latest = turn('4', '有帮助')
  const entries = [yes, again, loss, latest, { ...loss, id: 'again' }]
  const m = personalModel(entries)
  assert.equal(m.strategies.length, 0)
  assert.equal(m.hypotheses[0].score, 30)
  assert.deepEqual(m, personalModel([...entries].reverse()))
})
test('context preserves a raw fallback and separates wall, court, match, training, speed and second serve', () => {
  assert.equal(practiceContext('逆风抛球'), '逆风抛球')
  for (const pair of [
    ['正手对墙', '正手球场'],
    ['练习二发快球', '比赛二发快球'],
    ['二发慢球', '一发慢球'],
    ['无场地', '球场'],
  ])
    assert.notEqual(practiceContext(pair[0]), practiceContext(pair[1]))
})
test('strategy corrections retain original wins and provenance, supersession allows fresh trials', () => {
  const revision: StrategyRevision = {
    id: 'r1',
    at: no.date,
    reason: '暂时不适用',
    refs: ['1', '2'],
    via: '已经变了',
  }
  const revised = { ...again, revisions: [revision] }
  const m = personalModel([yes, revised])
  assert.equal(m.history[0].status, 'superseded')
  assert.equal(m.strategies.length, 0)
  assert.deepEqual(
    m.responses.map((r) => r.result),
    ['有帮助', '有帮助'],
  )
  assert.equal(m.hypotheses[0].score, 40)
  assert.deepEqual(personalModel([revised]).history[0].refs, ['2'])
  const fresh = [turn('4', '有帮助'), turn('5', '有帮助')]
  assert.deepEqual(personalModel([yes, revised, ...fresh]).strategies[0].refs, ['4', '5'])
  const rejected = personalModel([
    yes,
    { ...again, revisions: [{ ...revision, reason: '这条判断本来就不对' }] },
    ...fresh,
  ])
  assert.equal(rejected.history[0].status, 'rejected')
  assert.equal(rejected.strategies.length, 0)
})
test('scores clamp, replayed references cannot outvote a correction', () => {
  const refs: Evidence[] = Array.from({ length: 10 }, (_, i) => ({
    ref: String(i),
    kind: 'support',
    at: yes.date,
  }))
  assert.equal(revise('可能偏晚', refs).score, 95)
  assert.equal(
    revise(
      '可能偏晚',
      refs.map((e) => ({ ...e, kind: 'ineffective' })),
    ).score,
    5,
  )
  assert.equal(revise('可能偏晚', [{ ...refs[0], kind: 'correction' }, ...refs]).score, 0)
})

test('withdrawal of an explicit negative follow-up restores the earlier preference without a duplicate trial', () => {
  const trial = turn('3')
  const negative = { ...turn('4'), previous: trial.id, lesson: undefined, feedback: { result: '没帮助' } }
  const m = personalModel([yes, again, trial, negative])
  assert.equal(m.strategies.length, 0)
  assert.equal(m.responses.at(-1)?.result, '没帮助')
  assert.ok(m.hypotheses[0].evidence.some((e) => e.ref === 'response:4'))
  assert.deepEqual(
    personalModel([yes, again, trial, negative, { id: negative.id, deleted: true }]),
    personalModel([yes, again, trial]),
  )
})

test('a stale external link cannot outlive the local training or supply a vote', () => {
  const fact = {
    type: 'external-training' as const,
    source: 'other' as const,
    id: 'watch',
    externalId: 'session',
    importedAt: yes.date,
    startedAt: yes.date,
    activityType: 'tennis',
    linkedTrainingId: 'a',
    linkStatus: 'linked' as const,
  }
  const t = {
    ...yes,
    evidence: 'a',
    assessments: [
      {
        source: 'external-training' as const,
        observationId: 'watch',
        kind: 'support' as const,
        reviewedBy: 'coach' as const,
      },
    ],
  }
  const m = personalModel([fact, t, notes[0], { id: 'a', deleted: true }])
  const o = m.observations[0]
  assert.ok(o.source === 'external-training')
  assert.equal(o.detail.linkedTrainingId, undefined)
  assert.equal(m.hypotheses[0].score, 40)
  assert.equal(fact.linkedTrainingId, 'a')
})
