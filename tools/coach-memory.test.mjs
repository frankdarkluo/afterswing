import assert from 'node:assert/strict'
import { test } from 'node:test'
import { personalModel } from '../core/memory/personal.ts'
import { lessons } from '../core/coaching/notebook.mjs'
import { cardFeedback, coachInput, coachRecall, notebookAdvice, sharedGoal } from '../core/memory/recall.ts'
import { starters } from '../core/coaching/starters.ts'

const profile = {
  id: 'profile', type: 'profile', goal: '二发减少双误', frequency: '每周 2–3 次',
  hand: '左手', backhand: '双反', ntrp: 'private-level', coachNote: 'private-direction',
}
const question = '遇到深球，双反怎么提前准备？'
const offer = { cardId: 'bh-02', hasPractice: true, text: 'private-reply' }
const date = (day) => `2026-12-${String(day).padStart(2, '0')}`
const reaction = (day, result) => cardFeedback(offer, question + 'private-question', result, `trial-${day}`, date(day))
function permit(entries) {
  const model = personalModel(entries)
  return { model, entries, recall: coachRecall(model), profile: entries.find((e) => e.type === 'profile') }
}
const ask = (entries, text = question) => coachInput(permit(entries).recall, [], text)
const local = (entries, text = question) => notebookAdvice(text, [], permit(entries))

test('local access is optional; a current follow-up works without unlocking previous workouts', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  assert.equal(notebookAdvice('今天练什么？', []).lesson, undefined)
  assert.match(notebookAdvice('我的目标是什么？', []).reply, /开启对话记忆/)
  assert.equal(local([profile], '今天练什么？').lesson.card, 'sv-20')
  assert.equal(local([profile], '我每周打几次？').reply, '你在档案里记的是：每周 2–3 次。')
  assert.match(local([profile], '我的打球习惯是什么？').reply, /左手、双反、每周 2–3 次/)
  assert.match(local([profile], '我的训练目标是什么？').reply, /二发减少双误/)
  assert.equal(local([profile], '我的目标是双反遇深球不再来不及，怎么练？').lesson.card, 'bh-02')
  assert.equal(local([profile], '反手来不及').lesson.card, 'bh-02')
  const single = { ...profile, backhand: '单反' }
  assert.equal(local([single], '反手来不及').reference.practice, false)
  assert.equal(local([single], question).lesson.card, 'bh-02', 'explicit request wins')
  assert.ok(!ask([single], '反手来不及').cards[0].practice)
  assert.match(local([{ ...profile, hasCoach: true }], '今天练什么？').reply, /private-direction/)
  assert.match(local([profile], '手腕疼，我的目标是什么？').reply, /先停/)
  const first = { ...notebookAdvice(question, []), id: 'first', date: date(1) }
  assert.equal(notebookAdvice('和我的情况不符。', [first]).feedback.rejected, true)
  assert.ok(!notebookAdvice('今天呢？', []).lesson)
})

test('a factual question does not inherit the previous exercise or its feedback', () => {
  const { recall } = permit([profile, reaction(1, '没帮助')])
  const previous = [{ role: 'user', text: question }, { role: 'assistant', ...offer }]
  for (const text of ['我的目标是什么？', '我每周打几次？', '我是单反还是双反？']) {
    const { cards, summary } = coachInput(recall, previous, text)
    assert.deepEqual(cards, [])
    assert.deepEqual(summary, recall.facts)
  }
})

test('handedness follows consent in public cues, fallback details, and the built-in coach', () => {
  const text = '反手挑高，单手怎样把球送深？'
  const left = ask([profile], text).cards[0]
  assert.equal(left.cue, '右手放开，左手送高')
  assert.match(left.localCue, /右手先扶拍喉/)
  assert.equal(local([profile], text).reply, left.cue)
  assert.equal(coachInput(undefined, [], text).cards[0].cue, '左手放开，右手送高')
})

test('after an ineffective drill, an observation about footwork can lead to a different exercise', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const { recall } = permit([profile, reaction(1, '没帮助')])
  const history = [
    { role: 'user', text: question },
    { role: 'assistant', text: '球落地时，你还在调整脚步，还是已经站稳？', options: ['还在调整脚步', '已经站稳'] },
  ]
  assert.equal(coachInput(recall, [], question).cards.length, 0)
  assert.equal(coachInput(recall, history, '还在调整脚步').cards[0].id, 'fw-04')
  assert.ok(!coachInput(recall, history, '已经站稳').cards.some((card) => card.id === 'bh-02'))
})

test('ambiguous text cannot retire a drill or correct an old suggestion across a newer answer', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const prior = { ...notebookAdvice(question, []), id: 'prior', date: date(1) }
  for (const text of ['我还没用过这个练习。', '还不确定有没有帮助', '双反总是来不及，我没用力。']) {
    const reply = { ...local([prior], text), id: 'reply', date: date(2) }
    assert.equal(reply.feedback, undefined)
    assert.deepEqual(permit([prior, reply]).recall.hints, [])
  }
  const card = { ...local([prior], '反手切削怎么打？'), id: 'slice', date: date(2) }
  assert.ok(card.reference)
  const clarification = local([prior, card], '和我的情况不符。')
  assert.equal(clarification.feedback, undefined)
  assert.equal(clarification.previous, undefined)
  assert.match(clarification.reply, /哪一条建议/)
  assert.equal(local([prior], '和我的情况不符。').feedback, undefined, 'nothing on screen in a new chat')
  assert.equal(notebookAdvice('和我的情况不符。', [prior], permit([prior])).feedback.rejected, true)
  assert.equal(reaction(2, '没帮助？'), undefined)
})

test('a retrospective remembers speed-specific wins without reviving a failed recommendation', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const fast = '双反快球来不及', slow = '双反慢球来不及'
  const wins = [1, 2].map((i) => ({
    ...notebookAdvice(fast, []), id: String(i), date: date(i), respondedOn: date(i), result: '有帮助',
  }))
  const failed = local(wins, slow)
  assert.doesNotMatch(failed.reply, /有帮助|相同条件/)
  const rows = [...wins, { ...failed, id: '3', date: date(3), respondedOn: date(3), result: '没帮助' }]
  const query = '之前哪些练法有帮助？'
  assert.match(ask(rows, query).summary.helpful[0], /快球.*转肩/)
  assert.match(local(rows, query).reply, /快球.*转肩/)
  assert.ok(!ask(rows, slow).cards.some((c) => c.id === 'bh-02'))
  assert.equal(ask(rows, fast).cards[0].id, 'bh-02')
})

test('model feedback stores a public exercise and fixed tags only; unknown and untried are not votes', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const helped = reaction(1, '刚才这个练习，有帮助。')
  assert.doesNotMatch(JSON.stringify(helped), /private-/)
  assert.equal(helped.source, 'card-feedback')
  assert.equal(helped.result, '有帮助')
  assert.equal(cardFeedback(offer, question, '不是没帮助', 'id', date(2)), undefined)
  assert.equal(cardFeedback({ ...offer, cardId: 'invalid' }, question, '没帮助', 'id', date(2)), undefined)
  assert.equal(cardFeedback({ ...offer, hasPractice: false }, question, '没帮助', 'id', date(2)), undefined)
  const trial = [helped, { ...helped, id: 'same-day' }, reaction(2, '刚才这个练习我还没做。'),
    reaction(3, '刚才这个练习，还不确定。')]
  assert.deepEqual(ask(trial).summary, {})
  assert.equal(permit(trial).model.hypotheses.length, 0)
  assert.ok(ask([...trial, reaction(4, '刚才这个练习，有帮助。')]).summary.helpful[0].includes('转肩'))
  assert.equal(ask([...trial, { ...helped, id: 'again', respondedOn: date(4) }], '二发总双误').summary.helpful, undefined)
})

test('correction, ineffective feedback and superseded strategy have distinct consequences across providers', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const wins = [reaction(1, '刚才这个练习，有帮助。'), reaction(2, '刚才这个练习，有帮助。')]
  assert.equal(ask(wins, '今天练什么？').cards[0].id, 'bh-02')
  assert.equal(local(wins, '今天练什么？').lesson.card, 'bh-02')
  const veto = reaction(3, '和我的情况不符。')
  assert.equal(veto.result, undefined)
  assert.equal(veto.lesson.guess, '')
  assert.ok(local(wins).reply.includes('帮助'))
  for (const [item, kind] of [[veto, 'corrected'], [reaction(3, '没帮助'), 'ineffective']]) {
    const entries = JSON.parse(JSON.stringify([...wins, item]))
    const input = ask(entries)
    assert.deepEqual(Object.keys(input.summary), [kind])
    assert.ok(input.summary[kind][0].includes('转肩'))
    assert.ok(!input.cards.some((c) => c.id === 'bh-02'))
    assert.notEqual(local(entries).lesson.card, 'bh-02')
    assert.ok(!starters(permit(entries).model).some((s) => s.topic === 'backhand'))
    assert.equal(ask([...entries, { id: item.id, deleted: true }]).cards[0].id, 'bh-02')
  }
  const fresh = [reaction(4, '刚才这个练习，有帮助。'), reaction(5, '刚才这个练习，有帮助。')]
  assert.ok(!ask([...wins, veto, ...fresh]).summary.helpful)
  const pause = { ...veto, revisions: [{ ...veto.revisions[0], reason: '暂时不适用' }] }
  assert.ok(ask([...wins, pause, fresh[0]]).summary.corrected)
  assert.ok(ask([...wins, pause, ...fresh]).summary.helpful)
})

test('neither a raw practiceContext fallback nor synced replacement wording can enter the summary', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const turn = {
    type: 'coach', id: 'private-id', reply: 'private-reply', text: '反手很赶，private-question',
    topic: '反手', lesson: lessons.bhReady, date: date(1), rejected: true, reflection: 'private-reflection',
  }
  const entries = [
    { ...profile, hasCoach: true, condition: 'private-condition' }, turn,
    { id: 'training', date: date(1), text: '视频 · 1.2 秒 private-note', kind: '上课', blocks: [] },
  ]
  const summary = ask(entries).summary
  assert.match(summary.corrected[0], /转肩可能晚了/)
  assert.doesNotMatch(JSON.stringify(summary), /private-|视频|2026/)
  assert.ok(!ask(entries, '正手怎么接快球？').summary.corrected)
  for (const field of ['cue', 'how', 'check', 'guess', 'id']) {
    const forged = { ...turn, lesson: { ...turn.lesson, [field]: 'private-insert' } }
    assert.deepEqual(ask([forged]).summary, {})
  }
  assert.equal(sharedGoal('🎾'.repeat(80)), '🎾'.repeat(72))
  assert.deepEqual(ask([{ ...profile, frequency: 'private-value', hand: 'other' }]).summary,
    { backhand: '双反', goal: profile.goal })
})

test('same-situation evidence is recalled after reload, but not for a different pace or after a fresh decline', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const shots = [1, 2].map((n) => ({
    id: String(n), type: 'coach', lesson: lessons.early, date: date(n), respondedOn: date(n),
    result: '有帮助', text: '正手快球下网', topic: '正手', reply: '',
  }))
  assert.match(ask(shots, '正手快速对拉时来不及').summary.helpful[0], /落地前架好拍/)
  assert.equal(ask(shots, '正手慢球下网').summary.helpful, undefined)
  assert.equal(ask(shots, '之前哪些练法有帮助？').cards.length, 0)
  const serve = { cardId: 'sv-20', hasPractice: true }
  const serveWins = [1, 2].map((n) => cardFeedback(serve, profile.goal, '刚才这个练习，有帮助。', String(n), date(n)))
  const { recall } = permit([profile, ...serveWins])
  const q = '今天练什么？'
  assert.equal(coachInput(recall, [], q).cards[0].id, 'sv-20')
  const history = [
    { role: 'user', text: q }, { role: 'assistant', text: '挥到底。', ...serve },
    { role: 'user', text: '和我的情况不符。' }, { role: 'assistant', text: '好。' },
  ]
  const retry = coachInput(recall, history, q)
  assert.ok(!retry.summary.helpful && !retry.cards.some((c) => c.id === serve.cardId))
  assert.equal(history[0].text, q)
  assert.match(coachInput(recall, [], q).summary.helpful[0], /二发/)
  assert.equal(coachInput(undefined, [], q).summary, undefined)
})
