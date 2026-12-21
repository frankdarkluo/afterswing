import { test } from 'node:test'
import assert from 'node:assert/strict'
import { declinedOffers } from '../core/coaching/library.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachInput, coachRecall, guardedAdvice } from '../core/memory/recall.ts'

const back = '快球反手截击手腕不稳，怎么练？'
const trial = (result, day = '2026-12-17') =>
  cardFeedback({ cardId: 'vo-03', hasPractice: true }, back, result, day, day)
const saved = (...rows) => coachRecall(personalModel(rows, '2026-12-19'))

test('a private veto protects the matching offer, not a different side, pace, topic or intent', () => {
  for (const result of ['和我的情况不符。', '没帮助', '暂时不适用']) {
    const recall = saved(trial(result))
    const reply = guardedAdvice(recall, [], back, [])
    assert.ok(reply.hasPractice && reply.cardId !== 'vo-03' && !reply.fallback)
    for (const other of [back.replace('反手', '正手'), back.replace('快球', '慢球'), '二发双误',
      '只记录，' + back, back + '手腕疼', '上次反手截击哪些练法没帮助？']) {
      assert.equal(guardedAdvice(recall, [], other, []), undefined, other)
    }
  }
  for (const result of ['有帮助', '没做', '还不确定']) {
    assert.equal(guardedAdvice(saved(trial(result)), [], back, []), undefined)
  }
  const rule = cardFeedback({ cardId: 'sv-20', hasPractice: true }, '二发双误', '没帮助', 'serve', '2026-12-17')
  assert.equal(guardedAdvice(saved(rule), [], '发球抛球不稳', []), undefined)
})

test('restoring a method after two new positive days does not undo an explicit correction', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-19T12:00:00') })
  const wins = [trial('有帮助', '2026-12-18'), trial('有帮助', '2026-12-19')]
  assert.equal(guardedAdvice(saved(trial('没帮助'), ...wins), [], back, []), undefined)
  const veto = trial('这条建议不对。')
  assert.ok(guardedAdvice(saved(veto, ...wins), [], back, []))
  assert.equal(guardedAdvice(saved(veto, { id: veto.id, deleted: true }), [], back, []), undefined)
})

test('a session-only rejection switches drills or offers a neutral observation without a retry', () => {
  const ask = '遇到深球，双反怎么提前准备？'
  const history = [
    { role: 'user', text: ask }, { role: 'assistant', text: '先转肩', cardId: 'bh-02' },
    { role: 'user', text: '和我的情况不符。' }, { role: 'assistant', acknowledged: true, text: '先放下。' },
  ]
  const held = declinedOffers(history, '换个练法')
  assert.equal(coachInput(undefined, history, '换个练法', []).cards[0].id, 'bh-02')
  const observation = guardedAdvice(undefined, history, '换个练法', held)
  assert.match(observation.text, /换个观察点/)
  assert.ok(!observation.fallback && !observation.cardId)
  const other = guardedAdvice(undefined, history, '双反引拍太大，来不及。', held)
  assert.equal(other.cardId, 'bh-05')
  assert.ok(other.hasPractice && !other.fallback)
  assert.equal(guardedAdvice(undefined, history, '发球抛球不稳', held), undefined)
  assert.equal(guardedAdvice(undefined, [], ask, []), undefined)
})
