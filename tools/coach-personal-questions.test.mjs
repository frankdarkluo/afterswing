import assert from 'node:assert/strict'
import { test } from 'node:test'
import { personalModel } from '../core/memory/personal.ts'
import { applyFeedback, lessons as notebookLessons } from '../core/coaching/notebook.mjs'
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

test('changing pace, side or feed replaces only that part of the review', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [trial('dr-02', '反手放小球慢球喂球', 1), trial('dr-02', '反手放小球慢球喂球', 2),
    trial('dr-02', '正手放小球快球喂球', 3), trial('dr-02', '正手放小球快球喂球', 4),
    trial('dr-02', '反手放小球快球对拉', 5), trial('dr-02', '反手放小球快球对拉', 6)]
  const data = recall(...rows)
  const q = '之前反手放小球慢球喂球有哪些练法有效？'
  const faster = history(q, '那快球呢？')
  assert.match(personalReply(data, history(q), '那快球呢？'), /还没有/)
  assert.match(personalReply(data, faster, '哪两天？'), /还没有/)
  assert.match(personalReply(data, faster, '那正手呢？'), /正手.*快球.*喂球/)
  assert.match(personalReply(data, history(q, '那快球呢？', '那对拉呢？'), '哪两天？'), /反手.*快球.*对拉.*12-05.*12-06/s)
})

test('a reversal needs two dated wins then a later loss on the same exercise, not a diagnosis', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '最近与以前哪些练法不再管用？'
  const first = trial('bh-02', '反手快球', 1), second = trial('bh-02', '反手快球', 2)
  const loss = trial('bh-02', '反手快球', 3, '没帮助')
  const other = [trial('vo-01', '截击慢球', 4), trial('vo-01', '截击慢球', 5),
    trial('bh-02', '反手快球', 6, '还不确定'), trial('bh-02', '反手快球', 7, '没做')]
  const data = recall(first, second, loss, ...other)
  for (const text of [q, '哪些练法以前有效，现在不再有效？', '以前有效，现在不管用了？']) {
    const answer = personalReply(data, [], text)
    assert.match(answer, /反手.*快球.*12-01.*12-02.*有帮助.*12-03.*没帮助/s)
    assert.doesNotMatch(answer, /截击|private-|12-06|12-07|已经失效/)
    assert.match(personalReply(undefined, [], text), /开启对话记忆/)
    assert.deepEqual(coachInput(data, [], text), { cards: [], summary: undefined })
  }
  for (const replacement of [
    { ...second, respondedOn: undefined }, { ...second, respondedOn: first.date },
    { ...second, respondedOn: loss.date }, trial('bh-02', '反手慢球', 2),
    { ...loss, respondedOn: undefined }, { id: first.id, deleted: true },
  ]) assert.match(personalReply(recall(first, second, loss, replacement), [], q), /还没有/)
  assert.match(personalReply(data, history('上次反手快球有没有帮助？'), '上次和这次？'), /12-02.*有帮助.*12-03.*没帮助/s)
  assert.match(personalReply(data, [], '我上次反手快球的反馈是什么？'), /12-03.*没帮助/s)
  assert.match(personalReply(data, history(q), '后来呢？'), /还没有/)
  assert.equal(personalReply(data, history(q, '发球怎么练？'), '后来呢？'), undefined)
})

test('an old loss survives recovery locally; feedback never reopens a correction', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '以前哪些练法没帮助？'
  const rows = [trial('vo-03', '反手截击', 1, '没帮助'), trial('vo-03', '反手截击', 2),
    trial('vo-03', '反手截击', 3), trial('dr-02', '放小球', 4), trial('dr-02', '放小球', 5)]
  const data = recall(...rows)
  assert.match(personalReply(data, [], q), /反手.*12-01.*没帮助.*12-02.*12-03.*有帮助/s)
  assert.match(personalReply(data, [], '以前没用，现在有效了？'), /12-01.*没帮助.*12-02.*12-03.*有帮助/s)
  assert.match(personalReply(data, [], '反手截击以前有效，现在有没有帮助？'), /12-03.*有帮助/s)
  const later = personalReply(data, history(q), '后来呢？')
  assert.match(later, /反手.*12-02.*12-03.*有帮助/s)
  assert.doesNotMatch(later, /放小球|private-/)
  const newest = recall(...rows, trial('bh-02', '反手快球', 7, '没帮助'))
  assert.match(personalReply(newest, history(q), '后来呢？'), /快球.*还没有/s)
  assert.doesNotMatch(personalReply(newest, history(q), '后来呢？'), /截击|12-03/)
  assert.match(personalReply(undefined, history(q), '后来呢？'), /开启对话记忆/)
  assert.match(personalReply(recall(...rows, { id: rows[0].id, deleted: true }), [], q), /还没有/)
  assert.equal(coachInput(data, [], '反手截击怎么练？').summary.ineffective, undefined)
  const veto = recall(...rows, trial('vo-03', '反手截击', 6, '纠正'))
  assert.match(personalReply(veto, history(q), '后来呢？'), /纠正|停用/)
  assert.doesNotMatch(personalReply(veto, history(q), '后来呢？'), /已恢复|可以继续/)
  assert.equal(coachInput(veto, [], '反手截击怎么练？').summary.helpful, undefined)
})

test('date filters apply to feedback days and evidence follow-ups, not the day of the suggestion', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [1, 2, 3, 4].map((i) => ({ ...trial('dr-02', '反手放小球慢球', i),
    respondedOn: ['2026-11-21', '2026-11-22', '2026-12-10', '2026-12-11'][i - 1] }))
  const data = recall(...rows, trial('vo-01', '截击', 5, '没帮助'), trial('vo-03', '反手截击', 6, '纠正'))
  const q = '上个月哪些反手放小球练法有效？'
  const evidence = personalReply(data, history(q, '那慢球呢？'), '哪两天？')
  assert.match(evidence, /11-21.*11-22/)
  assert.doesNotMatch(evidence, /12-/)
  assert.match(personalReply(data, history(q, '那上周呢？'), '哪两天？'), /12-10.*12-11/)
  assert.match(personalReply(data, history(q), '那本周呢？'), /还没有/)
  assert.match(personalReply(data, [], '上周有哪些截击练习没帮助？'), /还没有/)
  assert.match(personalReply(data, [], '本月我纠正过哪些建议？'), /反手/)
  assert.match(personalReply(data, [], '上周我纠正过哪些建议？'), /还没有/)
  assert.match(personalReply(data, [], '上周三哪些练法没帮助？'), /时段|日期/)
  assert.match(personalReply(data, [], '我上个月放小球有没有帮助？'), /11-22.*有帮助/s)
  const changed = recall(...rows, { ...trial('dr-02', '反手放小球慢球', 5, '没帮助'), respondedOn: '2026-12-16' })
  assert.match(personalReply(changed, [], '这周哪些练法不再管用了？'), /12-10.*12-11.*12-16/)
  assert.match(personalReply(changed, [], '上周哪些练法不再管用了？'), /还没有/)
})

test('repeating a question cannot move a correction; undo or deleting its source removes it', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const turn = {
    type: 'coach', id: 'old', date: '2026-11-01', topic: '反手', text: '反手快球 private-text',
    lesson: notebookLessons.back, reply: '',
  }
  const repeated = { ...turn, id: 'new', date: '2026-12-16' }
  const typed = { type: 'coach', id: 'reply', date: '2026-11-03', previous: turn.id,
    text: '不是这样', feedback: { rejected: true }, reply: '' }
  const q = '我上个月纠正过哪些建议？'
  for (const rows of [[{ ...turn, rejected: true, correctedOn: typed.date }], [turn, typed]]) {
    const data = recall(...rows, repeated)
    assert.match(personalReply(data, [], q), /11-03.*反手/)
    assert.match(personalReply(data, history(q), '那本周呢？'), /还没有/)
    assert.doesNotMatch(JSON.stringify(coachInput(data, [], '反手快球怎么练？')), /2026-|private-|changes/)
    assert.match(personalReply(recall(...rows, repeated, { ...turn, rejected: false }), [], q), /还没有/)
  }
  assert.match(personalReply(recall(turn, typed, repeated, { id: typed.id, deleted: true }), [], q), /还没有/)
  const legacy = recall({ ...turn, rejected: true })
  assert.match(personalReply(legacy, [], q), /还没有/)
  assert.match(personalReply(legacy, [], '我之前纠正了哪些建议？'), /未记日期.*反手/)
  assert.ok(coachInput(legacy, [], '反手快球怎么练？').summary.corrected)
  const pause = cardFeedback({ cardId: 'dr-02', hasPractice: true }, '反手放小球', '暂时不适用', 'pause', '2026-11-07')
  const wins = [trial('dr-02', '反手放小球', 3), trial('dr-02', '反手放小球', 4)]
  const restored = recall(pause, ...wins)
  const held = '我上个月停用过哪些练法？'
  assert.match(personalReply(restored, [], held), /11-07.*放小球/)
  assert.match(personalReply(restored, history(held), '后来呢？'), /12-03.*12-04.*有帮助/)
  assert.equal(coachInput(restored, [], '反手放小球怎么练？').summary.corrected, undefined)
  assert.match(personalReply(recall(...wins), [], held), /还没有/)
})

test('a dated undo does not silence a later objection, and a coach instruction does not discard a rating', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '遇到深球，双反怎么提前准备？'
  const source = { ...notebookAdvice(q, []), id: 'initial', date: '2026-12-01', rejected: false, correctedOn: '2026-12-10' }
  const veto = { ...notebookAdvice('这条建议不对。', [source]), id: 'veto', date: '2026-12-18' }
  const rows = [source, veto]
  assert.equal(applyFeedback(rows)[0].correctedOn, veto.date)
  assert.match(personalReply(recall(...rows), [], '我本月纠正过什么？'), /12-18.*转肩/)
  assert.ok(!coachInput(recall(...rows), [], q).cards.some((c) => c.id === source.lesson.card))
  const undone = [{ ...source, correctedOn: veto.date }, veto]
  assert.equal(applyFeedback(undone)[0].rejected, false)
  assert.match(personalReply(recall(...undone), [], '我本月纠正过什么？'), /还没有/)

  const entries = [source, { ...profile, coachNote: '双反先转肩' }]
  const model = personalModel(entries)
  const reply = notebookAdvice('没帮助', [source], { entries, model, recall: coachRecall(model) })
  assert.match(reply.reply, /按教练/)
  const recorded = { ...reply, id: 'response', date: '2026-12-18' }
  assert.match(personalReply(recall(source, recorded), [], '我之前哪些练法没帮助？'), /12-18.*没帮助/)
  assert.equal(applyFeedback([source, recorded, veto])[0].result, '没帮助')
  assert.equal(applyFeedback([source, veto, recorded])[0].rejected, true)
})

test('past good days remain readable after a loss or correction without reviving the exercise', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '我上个月哪些练法有帮助？'
  const past = [1, 2].map((i) => ({ ...trial('dr-02', '反手放小球', i), respondedOn: `2026-11-0${i}` }))
  for (const result of ['没帮助', '纠正']) {
    const changed = trial('dr-02', '反手放小球', 3, result)
    const data = recall(...past, changed, trial('vo-01', '截击', 4), trial('vo-01', '截击', 5))
    assert.match(personalReply(data, [], q), /反手.*11-01.*11-02.*有帮助.*(?:没帮助|纠正)/s)
    assert.match(personalReply(data, history(q), '哪两天？'), /11-01.*11-02/)
    const update = personalReply(data, history(q, '哪两天？'), '后来呢？')
    assert.match(update, /反手.*(?:12-03.*没帮助|纠正)/s)
    assert.doesNotMatch(update, /截击|private-/)
    assert.doesNotMatch(personalReply(data, history(q), '这组具体怎么练？'), /请搭档|截击/)
    assert.match(personalReply(recall(...past, changed, { id: past[0].id, deleted: true }), history(q), '后来呢？'), /还没有/)
    assert.equal(coachInput(data, [], '反手放小球怎么练？').summary.helpful, undefined)
  }
  const veto = trial('dr-02', '反手放小球', 3, '纠正')
  veto.revisions[0].at = '2026-11-01'
  assert.match(personalReply(recall(...past, veto), [], q), /还没有/)
  const pause = { ...veto, revisions: [{ ...veto.revisions[0], via: '已经变了', reason: '暂时不适用' }] }
  const restored = recall(...past, pause, trial('dr-02', '反手放小球', 4))
  assert.match(personalReply(restored, [], q), /还没有/)
  assert.match(personalReply(restored, [], '之前哪些练法对我有效？'), /反手/)
})

test('“以前有效，现在呢” and a short “现在” follow-up read the same drill on device', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const baseline = [3, 4].map((i) => ({ ...trial('dr-02', '反手放小球', i), respondedOn: `2026-11-0${i}` }))
  const data = recall(...baseline, trial('dr-02', '反手放小球', 1, '没帮助'), trial('dr-02', '正手放小球', 2))
  const q = '反手放小球以前有效，现在呢？'
  const previous = history('我上个月哪些练法有帮助？')
  for (const [h, text] of [[[], q], [previous, '那现在呢？'], [previous, '现在还有用吗？']]) {
    assert.match(personalReply(data, h, text), /反手.*12-01.*没帮助/s)
    assert.doesNotMatch(personalReply(data, h, text), /正手|12-02|private-/)
    assert.match(personalReply(undefined, h, text), /开启对话记忆/)
    assert.deepEqual(coachInput(data, h, text), { cards: [], summary: undefined })
  }
  const still = recall(...baseline, trial('dr-02', '反手放小球', 2))
  assert.match(personalReply(still, [], q), /12-02.*有帮助/s)
  assert.doesNotMatch(personalReply(still, [], q), /没帮助/)
  assert.match(personalReply(recall(baseline[0]), [], q), /还没有/)
  assert.equal(personalReply(data, history('发球怎么练？'), '现在还有用吗？'), undefined)
})

test('a dated feedback lookup may read uncertainty, but not turn it into a vote or a session', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const q = '我上周的反馈是什么？'
  const row = { ...trial('dr-02', '反手放小球', 3, '还不确定'), respondedOn: '2026-12-11' }
  const data = recall(row, trial('bh-02', '反手快球', 1, '没帮助'))
  assert.match(personalReply(data, [], q), /12-11.*放小球.*还不确定/s)
  assert.match(personalReply(undefined, [], q), /开启对话记忆/)
  assert.deepEqual(coachInput(data, [], q), { cards: [], summary: undefined })
  assert.match(personalReply(data, [], '上次我试了什么？'), /12-01.*没帮助/s)
  assert.match(personalReply(data, [], '我上周哪些练法有帮助？'), /还没有/)
  assert.match(personalReply(recall({ ...row, result: undefined }), [], q), /还没有/)
  const skipped = recall({ ...row, result: '没做', respondedOn: '2026-11-10' }, trial('dr-02', '反手放小球', 1))
  assert.match(personalReply(skipped, [], '我上个月哪些练习没做？'), /这段时间.*没做.*放小球/s)
  assert.match(personalReply(skipped, [], '哪些没有练过？'), /还没有/)
})

test('future ratings cannot appear as history or as a later result before that local day', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T23:59:00') })
  const rows = [1, 2].map((i) => ({ ...trial('dr-02', '反手放小球', i), respondedOn: `2026-11-0${i}` }))
  const loss = { ...trial('dr-02', '反手放小球', 3, '没帮助'), respondedOn: '2026-12-19' }
  const data = recall(...rows, loss)
  const q = '我上个月哪些练法有帮助？'
  const practice = '反手放小球怎么练？'
  assert.deepEqual(coachInput(data, [], practice), coachInput(recall(...rows), [], practice))
  assert.ok(coachInput(data, [], practice).summary.helpful)
  assert.match(personalReply(data, [], '以前哪些练法有效？'), /反手/)
  assert.doesNotMatch(personalReply(data, [], q), /12-19|没帮助/)
  assert.match(personalReply(data, history(q), '那现在呢？'), /还没有/)
  assert.match(personalReply(data, [], '上次反手放小球有没有帮助？'), /11-02.*有帮助/s)
  assert.match(personalReply(data, [], '以前哪些练法没帮助？'), /还没有/)
  const futureWin = recall(...rows, { ...loss, result: '有帮助' })
  assert.deepEqual(coachInput(futureWin, [], practice), coachInput(data, [], practice))
  assert.match(personalReply(futureWin, history('之前哪些练法有效？'), '哪两天？'), /11-01.*11-02/)
  const undated = recall({ ...loss, respondedOn: undefined })
  assert.match(personalReply(undated, [], '以前哪些练法没帮助？'), /未记日期/)
  assert.doesNotMatch(personalReply(undated, [], '以前哪些练法没帮助？'), /12-03/)
  t.mock.timers.tick(60_000)
  // Like the app, invalidate the snapshot on a change of local day, without changing a source entry.
  const tomorrow = recall(...rows, loss)
  assert.match(personalReply(tomorrow, history(q), '那现在呢？'), /12-19.*没帮助/)
  assert.ok(coachInput(tomorrow, [], practice).summary.ineffective)
  assert.equal(coachInput(tomorrow, [], practice).summary.helpful, undefined)
  assert.doesNotMatch(JSON.stringify(data), /12-19|private-/)
})

test('two identical public labels cannot merge different private practice contexts', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [1, 2, 3].map((i) => ({
    ...trial('dr-02', '放小球', i, i === 3 ? '没帮助' : '有帮助'),
    text: '放小球 private-' + i,
  }))
  const q = '之前哪些练法不再管用？'
  const data = recall(...rows)
  assert.match(personalReply(data, [], q), /还没有/)
  assert.doesNotMatch(JSON.stringify(data), /private-/)
  assert.doesNotMatch(JSON.stringify(coachInput(data, [], '放小球怎么练？')), /2026-|series|private-/)
})

test('a narrower recovery can be reviewed for that situation, not across an explicit veto', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [trial('vo-03', '反手截击慢球', 2), trial('vo-03', '反手截击慢球', 3)]
  const q = '之前哪些反手截击慢球练法有用？'
  assert.match(personalReply(recall(...rows, trial('vo-03', '反手截击', 1, '没帮助')), [], q), /反手.*慢球/)
  assert.match(personalReply(recall(...rows, trial('vo-03', '反手截击', 1, '纠正')), [], q), /还没有/)
  const later = recall(...rows, trial('vo-03', '反手截击', 4, '没帮助'))
  const prior = history('本月哪些反手截击慢球练法有用？')
  assert.match(personalReply(later, prior, '那现在呢？'), /没帮助.*条件不一定相同/)
  assert.match(personalReply(later, prior, '怎么练？'), /先不按旧建议/)
})

test('only explicit skips are recalled as untried, never a win or a missing rating', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [trial('dr-02', '放小球', 1, '没做'), trial('vo-01', '截击', 2, '还不确定'),
    trial('bh-02', '反手', 3), trial('vo-03', '反手截击', 4, '纠正')]
  for (const q of ['哪些没有练过？', '我之前哪些练习没做？', '我哪些练法还没练过？']) {
    const answer = personalReply(recall(...rows), [], q)
    assert.match(answer, /没做.*放小球/s)
    assert.doesNotMatch(answer, /反手|截击|private-/)
    assert.match(personalReply(undefined, [], q), /开启对话记忆/)
    assert.match(personalReply(recall(...rows, trial('dr-02', '放小球', 5)), [], q), /还没有/)
  }
  for (const q of ['我还没练过，有什么建议？', '手肘疼，以前哪些练法不再有效？', '只记录：哪些练法没做？'])
    assert.equal(personalReply(recall(...rows), history('哪些没有练过？'), q), undefined, q)
})

test('an unsuccessful drill, a correction and an untried drill have different meanings', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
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
    '按我的目标，下一步怎么练？', '上次没用，我今天练什么？', '明天练什么？', '这周我练啥？', '下个月试哪一组？',
    '下周先练点什么？', '怎样纠正我的发球习惯？', '什么练法对截击最有效？',
    '手肘疼，我的目标是什么？', '只记录：我的打球习惯是什么？']) {
    assert.equal(personalReply(recall(profile), history('我之前试过哪些有效的方法？'), q), undefined, q)
  }
})
