import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalModel } from '../core/memory/personal.ts'
import { lessons, advise } from '../core/coaching/notebook.mjs'
import { coachInput, coachRecall, notebookAdvice, personalReply } from '../core/memory/recall.ts'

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

const fast = { id: 'note', date: '2026-12-16', kind: '自练', text: '正手打快球时下网', blocks: [] }
const slow = { ...history[0], date: '2026-12-17', text: '正手慢球下网', result: undefined }
function rally(entries, text = '正手又下网了') {
  const model = personalModel(entries)
  return notebookAdvice(text, [], { entries, model, recall: coachRecall(model) })
}

test('the latest compatible day sets the pace, not the order or source of a backfilled note', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  for (const rows of [[fast, slow], [slow, fast]]) {
    const newerTurn = rally(rows)
    assert.equal(newerTurn.lesson.id, 'height')
    assert.equal(newerTurn.question, null)
    assert.equal(newerTurn.evidence, undefined)
  }
  const newerNote = rally([{ ...fast, date: '2026-12-18' }, slow])
  assert.equal(newerNote.lesson.id, 'early')
  assert.equal(newerNote.evidence, fast.id)
  const neutral = { ...fast, id: 'other', text: '正手练了半小时' }
  for (const rows of [[fast, neutral], [neutral, fast]]) assert.equal(rally(rows).evidence, fast.id)
  const explicit = rally([fast], '正手慢球下网')
  assert.equal(explicit.lesson.id, 'height')
  assert.equal(explicit.question, null)
  assert.equal(explicit.evidence, undefined)
})

test('missing, expired, future or contradictory pace prompts a check, without expiring a veto', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const old = { ...history[2], date: '2025-12-17', question: '慢球也下网吗？' }
  assert.equal(rally([{ ...fast, date: '2026-09-19' }]).lesson.id, 'early')
  for (const rows of [
    [old], [{ ...fast, date: '2026-09-18' }], [{ ...fast, date: '2026-12-19' }], [{ ...fast, date: undefined }],
    [{ ...fast, text: '正手喂球下网' }], [{ ...fast, text: '正手截击打快球下网' }],
    [{ ...fast, text: '正手下网，反手快球来不及' }], [{ ...fast, text: '正手打快球时手腕痛' }],
    [fast, { ...slow, date: fast.date }], [{ ...slow, date: fast.date }, fast], [{ ...fast, text: '正手快球、慢球都练了' }],
  ]) {
    const reply = rally(rows)
    assert.match(reply.question, /慢球/)
    assert.equal(reply.evidence, undefined)
  }
  assert.match(rally([fast], '比赛时正手又下网了').question, /慢球/)
  assert.match(rally([fast], '正手下网，手腕疼').reply, /先停/)
  assert.notEqual(rally([{ ...old, rejected: true }, fast], '正手快球下网').lesson.id, 'early')
  assert.match(notebookAdvice('正手又下网了', []).question, /慢球/)
})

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

test('later feedback restores a cue, not a different drill, regardless of when the suggestions synced', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const wins = history.slice(0, 2).map((r, i) => ({ ...r, respondedOn: `2026-12-${16 + i}` }))
  const loss = { ...wins[0], id: 'older-loss', date: '2026-12-10', result: '没帮助', respondedOn: '2026-12-11' }
  for (const rows of [[...wins, loss], [loss, ...wins]]) {
    const result = rally(rows, loss.text)
    assert.equal(result.lesson.id, 'height')
    assert.match(result.reply, /2 天反馈/)
    assert.equal(rally([...rows, { ...wins[1], respondedOn: '2026-12-19' }], loss.text).lesson.id, 'early')
    assert.equal(rally([...rows, { ...loss, respondedOn: '2026-12-19' }], loss.text).lesson.id, 'height')
    assert.notEqual(notebookAdvice('没帮助', rows).lesson?.id, 'height')
  }
})

test('a year of feedback can change one situation without rewriting another one or exporting its evidence', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const baseline = history.slice(0, 2).map((r, i) => ({
    ...r, date: `2025-12-${18 + i}`, respondedOn: `2025-12-${18 + i}`, reflection: 'private-note',
  }))
  const slow = history.slice(0, 2).map((r) => ({ ...r, id: 'slow-' + r.id, text: '正手慢球下网' }))
  const loss = { ...history[0], id: 'summer', date: '2026-07-02', respondedOn: '2026-07-05', result: '没帮助' }
  const rows = [...baseline, ...slow, loss, ...history.slice(0, 2).map((r) => ({ ...r, id: 'fresh-' + r.id }))]
  const recall = (entries) => coachRecall(personalModel(entries))
  const plan = (entries, q = loss.text) => coachInput(recall(entries), [], q)
  assert.equal(plan(baseline).summary.helpful, undefined)
  assert.match(personalReply(recall(baseline), [], '以前哪些练法有效？'), /2025-12-19.*最近还没复试/)
  assert.ok(plan(rows).summary.helpful)
  const removed = [...rows, { id: 'fresh-2', deleted: true }]
  assert.ok(plan(removed).summary.ineffective)
  assert.match(personalReply(recall(removed), [], '以前哪些练法没帮助？'), /2026-07-05.*2026-12-01.*有帮助/s)
  const noRetrial = [...removed, { id: 'fresh-1', deleted: true }]
  assert.match(personalReply(recall(noRetrial), [], '哪些练法不再管用了？'), /2025-12-18.*2026-07-05/s)
  assert.deepEqual(plan(removed, slow[0].text), plan(slow, slow[0].text))
  assert.doesNotMatch(JSON.stringify(plan(removed)), /private-|202[56]-|fresh-|summer/)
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
