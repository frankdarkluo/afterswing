import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advise, feedbackFor, route } from '../core/coaching/notebook.mjs'
import { askModel, defaultModel, google, safety } from '../core/coaching/api.ts'
import { practiceFeedback, publicCards, shortlist } from '../core/coaching/library.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { cardFeedback, notebookAdvice } from '../core/memory/recall.ts'
import { personalModel } from '../core/memory/personal.ts'
import { bothSides, declinesPractice } from '../core/feedback/intent.mjs'

const prompt = '正手快球下网'
const first = { ...notebookAdvice(prompt, []), date: '2026-12-01', id: 'first' }

test('injury language stops the built-in coach, fallback, and model before any request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected model request'))
  const model = { enabled: true, provider: 'gemini', base: google, model: defaultModel, key: 'test-only' }
  for (const symptom of [
    '手腕麻木', '右肩肿胀', '昨天拉伤了', '脚踝肿了', '肩膀有点不舒服', '手腕有点麻', '我的胳膊肿了',
    '我今天有点不舒服', 'Aching elbow', 'Wrist feels numb', 'My wrist aches after hitting',
  ]) {
    const q = `${prompt}，${symptom}。`
    const reply = notebookAdvice(q, [])
    assert.match(reply.reply, /先停|暂停/, q)
    assert.ok(!reply.lesson && !reply.reference && !reply.feedback)
    assert.equal(advise(prompt, [], { condition: symptom }).lesson, undefined)
    assert.deepEqual(shortlist(publicCards, [], q), [])
    assert.equal(localAdvice(shortlist(publicCards, [], q), q).safety, true)
    assert.equal((await askModel(model, [], q)).safety, true)
    assert.deepEqual(await route(symptom, 'test-only'), {})
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('training language is distinct from a report of discomfort', () => {
  for (const text of [
    '这个练法不适合我', '两边都不适用', '我还不适应快球', '今天打得很痛快', '反手换握拍有点麻烦',
    '这个配色看着不舒服', 'painting a tennis court', 'My coach teaches the backhand',
  ]) {
    assert.equal(safety(text), null)
    assert.doesNotMatch(advise(`${prompt}，${text}。`, []).reply, /先停|暂停/)
  }
  assert.equal(safety('这条建议不适合我，手腕还是不适。')?.safety, true)
  assert.equal(safety('刚才打得很痛快，但手腕有点麻。')?.safety, true)
  assert.equal(safety('我的手腕痛快一个月了。')?.safety, true)
})

test('a direct correction retires the offered cue without inventing a failed attempt', () => {
  assert.equal(first.lesson.card, 'fh-05')
  for (const text of ['这条建议不对。', '不是这样。', '这个判断错了。', '这条判断不准确。', '和我的情况不符。', '两边都不适用。']) {
    assert.equal(practiceFeedback(text), '纠正', text)
    const reply = notebookAdvice(text, [first])
    assert.equal(reply.previous, first.id)
    assert.deepEqual(reply.feedback, { rejected: true }, text)
    assert.notEqual(reply.lesson?.card, first.lesson.card)
    const saved = cardFeedback({ cardId: first.lesson.card, hasPractice: false }, prompt, text, 'id', first.date)
    assert.ok(saved.revisions?.length)
    assert.equal(saved.result, undefined)
  }
  assert.deepEqual(feedbackFor('上次练了好几遍，没帮助', first), { result: '没帮助' })
  assert.equal(notebookAdvice('这条建议不对。', []).feedback, undefined)
})

test('negations, questions and feedback about another drill cannot revise the last cue', () => {
  for (const text of [
    '不是没帮助。', '这条建议不是不对。', '这个练习有没有帮助？', '不对吗？', '如果没帮助怎么办？',
    '别的练法没帮助。', '我没用力。', '他判断错了。', '我还不确定有没有用。', '手腕肿胀，没帮助。',
    '我没说准备不晚。', '是不是准备不晚？', '只记录：准备够早，还是下网。',
  ]) {
    assert.equal(practiceFeedback(text, true), undefined, text)
    assert.equal(declinesPractice(text), false, text)
    assert.equal(feedbackFor(text, first), undefined, text)
  }
  for (const text of ['还不确定', '没做']) {
    assert.equal(practiceFeedback(text), undefined)
    assert.equal(feedbackFor(text, { question: '球落在哪里？' }), undefined)
    assert.equal(practiceFeedback(text, true), text)
  }
  assert.equal(feedbackFor('不是准备晚', { lesson: { id: 'height' } }), undefined)
  assert.deepEqual(feedbackFor('不是准备晚', first), { rejected: true })
})

test('only explicit feedback on both sides broadens the correction', () => {
  for (const text of [
    '两边都不适用。', '两侧均不适合我', '这条建议正反手都不对。', '正手和反手都不适用。', '和我的情况不符。两边都不适用。',
  ]) {
    assert.equal(bothSides(text), true, text)
    assert.equal(practiceFeedback(text), '纠正', text)
  }
  for (const text of ['这条建议不对。', '正反手都练过。', '两边都不适用吗？', '不是两边都不适用。'])
    assert.equal(bothSides(text), false, text)
})

test('a correction with new details blocks the old cue but still needs an answer', () => {
  const text = '这条建议不对，肩已经转好了，是球太贴身。'
  assert.equal(practiceFeedback(text, true), undefined)
  assert.equal(declinesPractice(text), true)
  assert.deepEqual(feedbackFor(text, first), { rejected: true })
  const question = '遇到深球，双反怎么提前准备？'
  const [offer] = shortlist(publicCards, [], question)
  assert.equal(offer.id, 'bh-02')
  const history = [{ role: 'user', text: question }, { role: 'assistant', text: offer.cue, cardId: offer.id }]
  const next = shortlist(publicCards, history, text)
  assert.equal(next[0].id, 'bh-03')
  assert.ok(!next.some((c) => c.id === offer.id))
})

test('inferred praise alone cannot earn a lasting preference', () => {
  const rows = [1, 2].flatMap((day) => {
    const trial = { ...first, id: `trial-${day}`, date: `2026-12-0${day}` }
    const response = notebookAdvice('这个练法很有帮助。', [trial])
    assert.deepEqual(response.feedback, { result: '有帮助' })
    return [trial, { ...response, id: `comment-${day}`, date: trial.date }]
  })
  assert.deepEqual(personalModel(rows).strategies, [])
})
