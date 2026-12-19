import { test } from 'node:test'
import assert from 'node:assert/strict'
import { personalModel } from '../core/memory/personal.ts'
import { lessons } from '../core/coaching/notebook.mjs'
import { declinedOffers, originalQuestion } from '../core/coaching/library.ts'
import { cardFeedback, coachInput, coachRecall, notebookAdvice, personalReply } from '../core/memory/recall.ts'
import { starters } from '../core/coaching/starters.ts'
import { askModel, google, defaultModel } from '../core/coaching/api.ts'

const quote = (text, cardId) => [{ role: 'user', text }, { role: 'assistant', text: '模拟答复', cardId, hasPractice: true }]
const decline = (text) => [{ role: 'user', text }, { role: 'assistant', text: '先放下', acknowledged: true }]
const gap = Array.from({ length: 8 }, () => quote('发球抛球不稳', 'sv-01')).flat()
const fore = '正手截击手腕不稳，怎么练？'
const back = '反手截击手腕不稳，怎么练？'
const half = '半截击总打到拍框，怎么练？'
const retired = '这条建议不对。'
function saved(entries) {
  const model = personalModel(entries)
  return { entries, model, recall: coachRecall(model) }
}
function trial(question, date, feedback = '有帮助', cardId = 'vo-03') {
  return cardFeedback({ cardId, hasPractice: true }, question, feedback, `${question}-${date}`, date)
}
const ids = (history, question, recall) => coachInput(recall, history, question).cards.map((c) => c.id)

// Only the local decision sees the whole thread. Nothing about the rejected turn is added to the prompt.
test('a dismissed offer survives topic changes and the model window, but not a new chat', async (t) => {
  const history = [...quote(half, 'vo-07'), ...decline(retired), ...gap]
  for (const recall of [undefined, saved([]).recall]) {
    assert.deepEqual(ids(history, half, recall), [])
    assert.deepEqual(ids([], half, recall), ['vo-07'])
    assert.deepEqual(ids(history, '网前截击放短太深', recall), ['vo-06'])
    assert.deepEqual(ids([...quote('二发双误', 'vo-07'), ...decline(retired), ...gap], half, recall), ['vo-07'])
  }
  let payload
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    payload = JSON.parse(JSON.parse(init.body).contents[0].parts[0].text)
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"text":"观察第一跳。"}' }] } }] })
  })
  await askModel({ provider: 'gemini', base: google, model: defaultModel, enabled: true, key: 'test-only' }, history,
    half + '再说说。', undefined, [])
  assert.equal(payload.recent.length, 6)
  assert.ok(payload.recent.every((m) => Object.keys(m).join() === 'role,text'))
  assert.doesNotMatch(JSON.stringify(payload.recent), /半截击|不对|先放下/)
})

test('one card can serve different sides, paces, feeds, locations, matches and serves', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  for (const [q, other, card] of [
    [back, fore, 'vo-03'], ['反手放小球手腕不稳', '正手放小球手腕不稳', 'dr-02'],
    ['快球' + half, '慢球' + half, 'vo-07'], ['喂球时' + half, '对拉时' + half, 'vo-07'],
    ['在球场' + half, '对墙' + half, 'vo-07'], ['比赛时' + half, '训练时' + half, 'vo-07'],
    ['一发抛球不稳', '二发抛球不稳', 'sv-01'],
  ]) {
    for (const feedback of [retired, '没帮助']) {
      const history = [...quote(q, card), ...decline(feedback), ...gap]
      const { recall } = saved([trial(q, '2026-12-01', feedback, card)])
      for (const [chat, data] of [[history, undefined], [[], recall]]) {
        assert.ok(!ids(chat, q, data).includes(card), q)
        assert.ok(ids(chat, other, data).includes(card), other)
      }
    }
  }
  for (const feedback of ['两边都不适用。', '正反手都不对。']) {
    const history = [...quote(back, 'vo-03'), ...decline(feedback), ...gap]
    const { recall } = saved([trial(back, '2026-12-01', feedback)])
    for (const q of [back, fore]) {
      assert.ok(!ids(history, q).includes('vo-03'))
      assert.ok(!ids([], q, recall).includes('vo-03'))
    }
  }
})

test('only same-side wins combine, and a short change of side does not inherit a veto', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [trial(back, '2026-12-01'), trial(fore, '2026-12-02')]
  assert.equal(saved(rows).model.strategies.length, 0)
  const known = saved([...rows, trial(fore, '2026-12-03'), trial(back, '2026-12-04', retired)])
  assert.equal(known.model.strategies.length, 1)
  assert.match(coachInput(known.recall, [], fore).summary.helpful[0], /正手/)
  assert.ok(!coachInput(known.recall, [], back).summary.helpful)
  assert.match(personalReply(known.recall, [], '上次反手截击有没有帮助？'), /有帮助/)
  assert.match(personalReply(known.recall, [], '我之前正手截击有哪些有效练法？'), /正手/)
  assert.doesNotMatch(personalReply(known.recall, [], '我之前正手截击有哪些有效练法？'), /没有区分|反手/)
  const history = [...quote(back, 'vo-03'), ...decline(retired)]
  assert.equal(ids(history, '那正手呢？')[0], 'vo-03')
  assert.equal(notebookAdvice(fore, [], known).reference.id, 'vo-03')
  const both = saved([...rows, trial(fore, '2026-12-03'), trial(back, '2026-12-05', '两边都不适用')])
  assert.ok(!coachInput(both.recall, [], fore).summary.helpful)
  assert.notEqual(notebookAdvice(fore, [], both).reference?.id, 'vo-03')
})

const old = ['2026-08-31', '2026-09-01'].map((date) => ({
  type: 'coach', id: date, date, text: '正手快球下网', topic: '正手', lesson: lessons.height,
  reply: '', respondedOn: date, result: '有帮助',
}))
test('local days 90 and 91 separate current advice from history; checking or skipping does not refresh it', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T23:59:00') })
  const q = old[0].text
  const data = saved(old)
  const priority = (data) => coachInput(data.recall, [], q).summary.helpful
  assert.ok(priority(data))
  assert.equal(notebookAdvice(q, [], data).lesson.id, 'height')
  assert.match(starters(data.model)[0].question, /过网高度/)
  t.mock.timers.tick(60_000)
  for (const result of ['还不确定', '没做', undefined]) {
    const skipped = saved([...old, { ...old[0], id: 'again', date: '2026-12-01', respondedOn: '2026-12-01', result }])
    assert.equal(priority(skipped), undefined)
    assert.equal(notebookAdvice(q, [], skipped).lesson.id, 'early')
    assert.doesNotMatch(starters(skipped.model)[0].question, /过网高度/)
  }
  assert.equal(priority(data), undefined)
  assert.equal(notebookAdvice(q, [], data).lesson.id, 'early')
  assert.deepEqual(ids([], '今天练什么？', data.recall), [])
  assert.equal(notebookAdvice('今天练什么？', [], data).lesson, undefined)
  const review = '以前哪些练法对我有帮助？'
  assert.match(personalReply(data.recall, [], review), /最近还没复试/)
  assert.match(personalReply(data.recall, quote(review), '哪两天？'), /08-31.*09-01/)
  assert.ok(personalReply(data.recall, quote(review), '怎么做？').includes(lessons.height.how))
  const fresh = { ...old[0], id: 'new', date: '2026-12-01', respondedOn: '2026-12-01' }
  assert.ok(priority(saved([...old, fresh])))
  assert.equal(priority(saved([...old, fresh, { id: 'new', deleted: true }])), undefined)
})

test('time alone never reverses a correction; a loss or revision needs two new helpful days', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T10:00:00') })
  const older = ['2026-01-01', '2026-02-01'].map((d) => trial(half, d, '有帮助', 'vo-07'))
  const veto = trial(half, '2026-03-01', retired, 'vo-07')
  const pause = { ...veto, revisions: [{ ...veto.revisions[0], reason: '暂时不适用', via: '已经变了' }] }
  const fresh = ['2026-12-12', '2026-12-13'].map((d) => trial(half, d, '有帮助', 'vo-07'))
  for (const item of [veto, pause, trial(half, '2026-03-01', '没帮助', 'vo-07')]) {
    const rows = [...older, item, fresh[0], { ...fresh[0], id: 'repeat' }]
    assert.deepEqual(ids([], half, saved(rows).recall), [])
    assert.equal(!!coachInput(saved([...rows, fresh[1]]).recall, [], half).summary.helpful, item !== veto)
    assert.ok(coachInput(saved([...rows, { id: item.id, deleted: true }]).recall, [], half).summary.helpful)
  }
})

test('a generic goal-based offer keeps its original side without sending or filing the goal as feedback', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const data = saved([{ id: 'profile', type: 'profile', goal: '反手截击手腕不稳，PRIVATE-goal' }])
  const q = '今天练什么？'
  const first = notebookAdvice(q, [], data)
  const card = coachInput(data.recall, [], q).cards[0]
  assert.equal(first.reference.id, 'vo-03')
  assert.equal(first.reference.offerContext, card.offerContext)
  assert.match(card.offerContext, /反手/)
  const messages = [...quote(q, card.id), ...decline(retired)]
  messages[1].offerContext = card.offerContext
  const held = declinedOffers(messages, q)
  assert.ok(!coachInput(data.recall, messages, q, held).cards.some((c) => c.id === card.id))
  assert.notEqual(notebookAdvice(q, [first], data, held).reference?.id, card.id)
  assert.equal(coachInput(data.recall, messages, fore, held).cards[0].id, card.id)
  const entry = trial(originalQuestion(messages, 1), '2026-12-18', retired)
  assert.match(entry.text, /反手/)
  assert.doesNotMatch(JSON.stringify(entry), /PRIVATE|模拟|今天练什么/)
  assert.ok(!ids([], back, saved([entry]).recall).includes(card.id))
  assert.equal(ids([], fore, saved([entry]).recall)[0], card.id)
})

test('side changes retain pace, unknown-side history is not a preference, and the court constraint is temporary', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const history = [...quote('慢球喂球时' + back, 'vo-03'), ...quote('那正手呢？', 'vo-03'), ...decline(retired)]
  const held = declinedOffers(history, fore)
  assert.deepEqual(held[0].tags, ['正手', '慢球', '喂球', '稳定性'])
  assert.ok(!ids(history, '慢球喂球时' + fore).includes('vo-03'))
  assert.equal(ids(history, '比赛时正手截击快球手腕不稳')[0], 'vo-03')
  const general = saved(['2026-12-12', '2026-12-13'].map((d) => trial('截击时手腕不稳', d)))
  assert.doesNotMatch(notebookAdvice(back, [], general).reply, /之前帮到/)
  assert.match(coachInput(general.recall, [], back).summary.helpful[0], /未区分正反手/)
  const limited = { ...notebookAdvice('在家没场地，半截击怎么练？', []), id: 'limited', date: '2025-01-01' }
  assert.equal(notebookAdvice(half, [limited], saved([limited])).reference, undefined)
  assert.equal(notebookAdvice(half, [], saved([limited])).reference.id, 'vo-07')
})

test('a temporary pause is neither an injury, an attempted drill nor a permanent veto', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const data = saved(old)
  const request = old[0].text
  const pause = { ...notebookAdvice('这个练法暂时不适用。', old, data), id: 'pause', date: '2026-11-20' }
  assert.deepEqual(pause.feedback, { paused: true })
  assert.equal(pause.lesson, undefined)
  const paused = saved([...old, pause])
  assert.equal(paused.model.history[0].status, 'superseded')
  assert.equal(paused.model.responses.length, 2)
  assert.ok(!paused.model.hypotheses.some((h) => h.status === 'rejected'))
  assert.notEqual(notebookAdvice(request, [], paused).lesson.card, old[0].lesson.card)
  assert.equal(saved([...old, pause, { id: pause.id, deleted: true }]).model.strategies.length, 1)
  const held = trial(fore, '2026-12-01', '这组暂时不适合我。')
  assert.equal(held.result, undefined)
  assert.equal(held.revisions[0].reason, '暂时不适用')
  const rows = [held, trial(fore, '2026-12-05')]
  assert.ok(!ids([], fore, saved(rows).recall).includes('vo-03'))
  assert.equal(ids([], fore, saved([...rows, trial(fore, '2026-12-06')]).recall)[0], 'vo-03')
})

test('two new positive days can restore a narrower situation, never a different one or a hard veto', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const slow = '慢球' + back, fast = '快球' + back
  for (const result of ['没帮助', '暂时不适用', retired]) {
    const rows = [trial(back, '2026-12-01', result), trial(slow, '2026-12-02')]
    assert.ok(!ids([], slow, saved(rows).recall).includes('vo-03'))
    const { recall } = saved([...rows, trial(slow, '2026-12-03')])
    assert.equal(ids([], slow, recall).includes('vo-03'), result !== retired)
    assert.ok(!ids([], fast, recall).includes('vo-03'))
    assert.equal(ids([], fore, recall)[0], 'vo-03')
  }
})
