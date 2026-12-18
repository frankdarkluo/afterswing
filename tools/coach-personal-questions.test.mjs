import assert from 'node:assert/strict'
import { test } from 'node:test'
import { personalModel } from '../core/memory/personal.ts'
import { lessons } from '../core/coaching/homeLessons.ts'
import { cardFeedback, coachInput, coachRecall, notebookAdvice, personalReply } from '../core/memory/recall.ts'

const profile = {
  id: 'profile', type: 'profile', goal: '减少二发双误', hand: '左手', backhand: '双反', frequency: '每周 2–3 次',
  hasCoach: true, coachNote: 'private-coach', years: 'private-years', ntrp: 'private-level',
}
const recall = (...entries) => coachRecall(personalModel(entries))
const history = (...questions) => questions.flatMap((text) => [
  { role: 'user', text }, { role: 'assistant', text: 'private-answer' },
])
const trial = (cardId, shot, day, result = '有帮助') => cardFeedback(
  { cardId, hasPractice: true }, shot + ' private-question', result === '纠正' ? '和我的情况不符。'
    : result === '没做' ? '刚才这个练习我还没做。' : `刚才这个练习，${result}。`,
  `private-${cardId}-${day}`, `2026-12-0${day}`,
)

test('personal questions use recorded facts, not the previous exercise or a guessed missing field', () => {
  const data = recall(profile)
  for (const [question, expected] of [
    ['你还记得我现在的训练目标吗？', /减少二发双误/], ['我之前定了什么目标来着？', /减少二发双误/],
    ['我用左手还是右手打球？', /左手/], ['我平时一周会打几次网球？', /每周 2–3 次/],
    ['我反手是单手还是双手？', /双反/], ['我的目标和习惯是什么？', /减少二发双误.*左手.*双反/s],
  ]) {
    const answer = personalReply(data, history('正手总下网'), question)
    assert.match(answer, expected, question)
    assert.doesNotMatch(answer, /private-|正手/)
    assert.match(personalReply(undefined, [], question), /开启对话记忆/)
    assert.deepEqual(coachInput(data, [], question).cards, [])
  }
  const prior = history('我的目标是什么？')
  assert.match(personalReply(data, prior, '那频率呢？'), /每周 2–3 次/)
  assert.match(personalReply(recall({ ...profile, hand: undefined }), prior, '惯用手呢？'), /还没.*持拍手/)
  assert.match(personalReply(recall(), [], '我现在的目标是什么？'), /还没.*目标/)
})

test('actual sessions, counts and dates never come from profile habits or a previous drill', () => {
  const data = recall(profile, trial('vo-01', '截击', 1), trial('vo-01', '截击', 2))
  for (const q of ['我这周练了多久？', '上周发球练了几球？', '最近一次打球是哪天？', '本周我上场几次？',
    '我上个星期打了几次？', '我过去一周打了几场球？', '我这周上了几次场？']) {
    assert.equal(personalReply(data, history('我之前试过哪些有效的方法？'), q), undefined, q)
  }
})

test('a review narrows by shot and pace, routes follow-ups to public steps and uses only live evidence', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [trial('vo-01', '截击慢球', 1), trial('vo-01', '截击慢球', 2),
    trial('bh-02', '反手快球', 3), trial('bh-02', '反手快球', 4)]
  const data = recall(...rows)
  const q = '之前哪些练习对我有用？'
  assert.match(personalReply(data, [], q), /反手.*截击/s)
  const full = history(q, '那截击呢？')
  const narrowed = personalReply(data, history(q), '那截击呢？')
  assert.match(narrowed, /截击.*慢球/)
  assert.doesNotMatch(narrowed, /反手|private-/)
  assert.match(personalReply(data, full, '怎么知道它有帮助？'), /2026-12-01.*2026-12-02/)
  assert.ok(personalReply(data, full, '这组具体怎么练？').includes(lessons.volley.instruction))
  assert.match(personalReply(data, full, '那快球呢？'), /还没有/)
  assert.match(personalReply(undefined, full, '这组具体怎么练？'), /开启对话记忆/)
  assert.equal(personalReply(data, history(q, '二发怎么减少双误？'), '那截击呢？'), undefined)
  const removed = recall(...rows, { id: rows[1].id, deleted: true })
  assert.ok(!personalReply(removed, full, '这组具体怎么练？').includes(lessons.volley.instruction))
  const summary = JSON.stringify(coachInput(data, [], '截击慢球怎么打？').summary)
  assert.ok(!summary.includes(lessons.volley.instruction))
  assert.doesNotMatch(summary, /private-|2026|days|ratings/)
})

test('a volley review, its evidence and the model summary stay on the requested motion', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const entries = [
    trial('vo-06', '截击放短', 1), trial('vo-06', '截击放短', 2),
    trial('vo-08', '反手截击', 3, '没帮助'), trial('vo-07', '半截击', 4, '纠正'),
    trial('vo-01', '截击', 5), trial('vo-01', '截击', 6),
  ]
  const data = recall(...entries)
  const latest = '上次截击放小球有没有帮助？'
  assert.match(personalReply(data, [], latest), /截击放小球.*「有帮助」/)
  assert.match(personalReply(data, history(latest), '那反手截击呢？'), /反手截击.*「没帮助」/)
  assert.match(personalReply(data, history(latest), '那半截击呢？'), /还没有/)
  assert.match(personalReply(data, [], '我之前半截击有哪些练法有帮助？'), /还没有/)
  assert.match(personalReply(data, [], '我以前否定过哪些截击放小球的做法？'), /还没有/)
  const all = '之前哪些截击练法有用？'
  assert.match(personalReply(data, [], all), /网前缩短引拍.*截击放小球/s)
  const chain = history(all, '那网前放短呢？')
  assert.match(personalReply(data, chain, '哪两天？'), /截击放小球.*12-01.*12-02/s)
  assert.match(personalReply(data, chain, '那为什么？'), /截击放小球.*12-01.*12-02/s)
  assert.match(personalReply(data, chain, '这组具体怎么练？'), /先截深一球，再放短一球/)
  assert.match(personalReply(data, chain, '那没帮助的呢？'), /还没有/)
  assert.match(personalReply(data, chain, '有没有帮助？'), /截击放小球.*「有帮助」/)
  assert.match(personalReply(data, chain, '那反手呢？'), /没有区分正反手.*截击放小球/s)
  assert.match(personalReply(data, history(all, '那反手截击呢？'), '上次呢？'), /反手截击.*「没帮助」/)
  assert.match(personalReply(recall(...entries.slice(1)), chain, '这组具体怎么练？'), /还没有/)
  for (const [q, key] of [
    ['半截击该怎么练？', 'corrected'], ['网前截击放短太远了', 'helpful'], ['反手截击时两手挤在一起', 'ineffective'],
  ]) {
    const summary = coachInput(data, [], q).summary
    assert.deepEqual(Object.keys(summary), [key], q)
    assert.equal(summary[key].length, 1, q)
  }
  assert.deepEqual(Object.keys(coachInput(data, history('我的半截击打框了'), '下一步呢？').summary), ['corrected'])
})

test('a shared drill does not prove which side the player used', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const data = recall(trial('dr-02', '放小球', 1), trial('dr-02', '放小球', 2), trial('vo-08', '反手截击', 3))
  const q = '我之前反手放小球有哪些练法有效？'
  assert.match(personalReply(data, [], q), /没[有]?区分正反手.*拍面稳/s)
  assert.match(personalReply(data, history(q), '怎么知道？'), /没[有]?区分正反手.*12-01.*12-02/s)
  assert.match(coachInput(data, [], '反手放小球怎么稳拍面？').summary.helpful[0], /未区分正反手.*拍面稳/)
  assert.match(personalReply(data, [], '上次正手截击有没有帮助？'), /还没有/)
  assert.match(personalReply(data, [], '上次反手截击有用吗？'), /反手截击.*「有帮助」/)
})

test('an unsuccessful drill, a correction and an untried drill have different meanings', () => {
  const rows = [trial('bh-02', '反手快球', 1, '没帮助'), trial('dr-04', '放小球', 2, '纠正'),
    trial('vo-01', '截击', 3, '没做'), trial('vo-01', '截击', 4, '还不确定')]
  const data = recall(...rows)
  for (const q of ['之前哪些练习没有帮助？', '上回我说没效果的是哪一招？', '我试过哪些不管用的练法？']) {
    const answer = personalReply(data, [], q)
    assert.match(answer, /没帮助.*反手/s)
    assert.doesNotMatch(answer, /放小球|截击|private-/)
    assert.deepEqual(Object.keys(coachInput(data, [], q).summary), ['ineffective'])
  }
  const corrections = personalReply(data, [], '我否定过哪些建议？')
  assert.match(corrections, /纠正.*放小球/s)
  assert.doesNotMatch(corrections, /反手|截击|private-/)
  assert.match(personalReply(data, history('我之前纠正过什么？'), '那没帮助的呢？'), /反手/)
  assert.match(personalReply(data, [], '上次我试了什么？'), /反手.*没帮助/s)
  assert.match(personalReply(data, [], '以前哪些练法有效？'), /还没有/)
  const once = recall(...rows, trial('vo-01', '截击', 5))
  assert.match(personalReply(once, [], '我最近练了什么？'), /截击.*有帮助/s)
  assert.match(personalReply(once, [], '上次练习有没有帮助？'), /截击.*有帮助/s)
  assert.equal(coachInput(once, [], '截击怎么练？').summary.helpful, undefined)
})

test('the live conversation can retire a method without silently changing the notebook', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '双反遇深球，来不及怎么办？'
  const data = recall(trial('bh-02', q, 1), trial('bh-02', q, 2))
  const review = '我的有效练法有哪些？'
  const messages = history(q, '和我的情况不符。')
  messages[1].cardId = 'bh-02'
  assert.match(personalReply(data, [], review), /转肩/)
  assert.doesNotMatch(personalReply(data, messages, review), /转肩/)
  assert.match(personalReply(data, [], review), /转肩/)
})

test('an explicit continuation uses the previous topic before a different goal without resurrecting a retired drill', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const prior = '双反来不及，遇到深球怎么办？'
  const current = [{ ...notebookAdvice(prior, []), id: 'prior', date: '2026-12-01' }]
  const entries = [{ ...profile, hasCoach: false }, ...current]
  const model = personalModel(entries), data = coachRecall(model)
  const q = '那今天接着练什么？'
  assert.equal(coachInput(data, history(prior), q).cards[0].id, 'bh-02')
  assert.equal(coachInput(data, history(prior, q), '下一步呢？').cards[0].id, 'bh-02')
  assert.equal(notebookAdvice(q, current, { model, entries, recall: data }).lesson.card, 'bh-02')
  assert.equal(coachInput(data, history(prior), '按我的目标，今天练啥？').cards[0].id, 'sv-20')
  const withdrawn = recall(...entries, trial('bh-02', '双反', 2, '纠正'))
  assert.ok(coachInput(withdrawn, history(prior), q).cards.every((c) => c.id !== 'bh-02'))
})

test('real feedback, planning, technique, safety and capture requests are not fact lookups', () => {
  for (const q of ['我之前练的那个没效果。', '上次试了没什么帮助。', '上次你说的练法很有用。', '和我的情况不符。', '刚才这个练习，没帮助。',
    '我一周应该打几次？', '我是左手，怎么打反手截击？', '我的目标是双反遇深球不再来不及，怎么练？',
    '按我的目标，下一步怎么练？', '上次没用，我今天练什么？', '怎样纠正我的发球习惯？', '什么练法对截击最有效？',
    '手肘疼，我的目标是什么？', '只记录：我的打球习惯是什么？']) {
    assert.equal(personalReply(recall(profile), history('我之前试过哪些有效的方法？'), q), undefined, q)
  }
})
