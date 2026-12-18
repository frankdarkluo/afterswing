import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalModel } from '../core/memory/personal.ts'
import { lessons, advise } from '../core/coaching/notebook.mjs'

const history = [1, 2, 3].map((n) => ({
  id: String(n),
  date: '2026-12-0' + n,
  type: 'coach',
  respondedOn: '2026-12-0' + n,
  topic: '正手',
  text: '正手快球下网',
  lesson: n === 3 ? lessons.early : lessons.height,
  result: n === 3 ? undefined : '有帮助',
}))
function ask(entries, text = '正手快球下网', profile = {}) {
  return advise(text, entries, profile, undefined, { model: personalModel(entries) })
}
test('coach retrieves a proven cue beyond the last turn only in the same context', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  assert.equal(ask(history.slice(1)).lesson.id, 'early')
  assert.equal(ask(history).lesson.id, 'height')
  assert.equal(ask(history, '正手慢球击球点太挤').lesson.id, 'space')
  assert.equal(ask(history, '正手快球受伤').lesson, undefined)
  assert.match(ask(history, '正手快球下网', { hasCoach: true, coachNote: '正手先练转肩' }).reply, /先练转肩/)
})
test('coach replaces a rejected guess, and a later failure revokes a learned preference', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  for (const update of [{ rejected: true }, { result: '没帮助' }]) {
    const latest = { ...history[0], id: '4', date: '2026-12-04', respondedOn: '2026-12-04', ...update }
    assert.equal(ask([...history, latest]).lesson.id, 'early')
  }
})

test('current observation outranks supported claim, which outranks a different proven cue', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const notes = ['a', 'b'].map((id) => ({
    id,
    date: history[0].date,
    kind: '自练',
    blocks: [],
    text: '正手快球下网',
  }))
  const assessments = notes.map((n) => ({
    source: 'training',
    observationId: n.id,
    kind: 'support',
    reviewedBy: 'coach',
  }))
  const entries = [...history.slice(0, 2), { ...history[2], assessments }, ...notes]
  assert.equal(ask(entries).lesson.id, 'early')
  assert.equal(ask(entries, '正手快球离身体太近').lesson.id, 'space')
  assert.match(ask(entries, '正手快球下网', { hasCoach: true, coachNote: '正手先练步法' }).reply, /先练步法/)
  assert.equal(
    ask(entries, '这个猜想不对', { hasCoach: true, coachNote: '正手先练步法' }).feedback.rejected,
    true,
  )
})
test('superseded and rejected cues stop driving coaching even with a recent helpful response', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  for (const reason of ['暂时不适用', '现在相反', '这条判断本来就不对']) {
    const entries = [
      history[0],
      {
        ...history[1],
        revisions: [{ id: 'rev', at: '2026-12-04', reason, via: '不准确', refs: ['1', '2'] }],
      },
    ]
    assert.equal(ask(entries).lesson.id, 'early')
    assert.doesNotMatch(ask(entries).reply, /有帮助/)
  }
})
