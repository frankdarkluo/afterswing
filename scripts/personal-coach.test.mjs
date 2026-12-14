import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalModel, practiceContext } from '../packages/core/src/personal.ts'
import { lessons, advise } from '../journal/coach.mjs'

const history = [1, 2, 3].map((n) => ({
  id: String(n),
  date: '2026-12-0' + n,
  type: 'coach',
  topic: '正手',
  text: '正手快球下网',
  lesson: n === 3 ? lessons.early : lessons.height,
  result: n === 3 ? undefined : '有帮助',
}))
function ask(entries, text = '正手快球下网', profile = {}) {
  return advise(text, entries, profile, undefined, { model: personalModel(entries), practiceContext })
}
test('coach retrieves a proven cue beyond the last turn only in the same context', () => {
  assert.equal(ask(history.slice(1)).lesson.id, 'early')
  assert.equal(ask(history).lesson.id, 'height')
  assert.equal(ask(history, '正手慢球击球点太挤').lesson.id, 'space')
  assert.equal(ask(history, '正手快球受伤').lesson, undefined)
  assert.match(ask(history, '正手快球下网', { hasCoach: true, coachNote: '正手先练转肩' }).reply, /先练转肩/)
})
test('coach replaces a rejected guess, and a later failure revokes a learned preference', () => {
  for (const update of [{ rejected: true }, { result: '没帮助' }]) {
    const latest = { ...history[0], id: '4', date: '2026-12-04', ...update }
    assert.equal(ask([...history, latest]).lesson.id, 'early')
  }
})
