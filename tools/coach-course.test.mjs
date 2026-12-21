import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backhandDemoFor, publicCards, readExercise } from '../core/coaching/library.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachInput, coachRecall, guardedAdvice, notebookAdvice, personalReply } from '../core/memory/recall.ts'
import { heldReferences } from '../core/memory/skillDecision.ts'
import { diaryReply } from '../core/memory/diary.ts'
import { changePractice, createRallyIndex, decidePractice, practiceReason, practiceReply, rulesOut } from '../core/memory/practiceDecision.ts'
import { calendarHistory, comparisonDraft, initialPair } from '../frontend/src/calendar/review.ts'

const today = '2026-12-20'
const [a, b, c, d, e] = ['15', '16', '17', '18', '19'].map(day => '2026-12-' + day)
const row = (text, date = a, id = date) => ({ id, text, rawText: 'PRIVATE-OLD', date, kind: '比赛', blocks: [] })
const memory = (notes, turns = [], index = createRallyIndex()) =>
  ({ notes: index(notes), recall: coachRecall(personalModel([...notes, ...turns], today), true) })
const pick = (m, q, history = [], dismissed = []) => decidePractice(m, today, history, q, dismissed)
const vote = (plan, day, result, id = day) =>
  cardFeedback({ checkId: plan.checkId, hasPractice: true }, plan.tags.join(' · '), result, id, day)
const ask = topic => `结合我的${topic}笔记，今天怎么练？`
const scenes = [
  ['发球', '二发抛球不稳', '二发不敢放开挥', 'sv-01', 'sv-20', /发球区中间/, /第二球/],
  ['截击', '反手截击引拍太大', '反手截击手腕乱翻', 'vo-01', 'vo-03', /轻挡/, /拍面.*方向/],
  ['放小球', '放小球总是被看穿', '放小球总是太深', 'dr-01', 'dr-04', /第一跳/, /第二跳/],
  ['战术', '比赛被动时还在硬抢攻', '相持中过早变直线', 'tc-01', 'tc-02', /等到球短/, /三拍/],
]

for (const [topic, earlier, latest, from, to, firstCue, nextCue] of scenes) {
  test(`${topic}: editing one note changes the drill; the calendar can narrow the same question to two original sources`, () => {
    const q = ask(topic)
    const index = createRallyIndex()
    const before = memory([row(earlier)], [], index)
    const old = pick(before, q)
    assert.equal(practiceReply(old, before, q).check.reference, from)
    const notes = [row(earlier, '2026-11-22'), row(`PRIVATE：${latest}。`)]
    const after = memory(notes, [], index)
    assert.equal(practiceReply(old, after, q), undefined)
    const plan = pick(after, q)
    const reply = practiceReply(plan, after, q)
    assert.equal(reply.check.reference, to)
    assert.match(reply.text, /11 月 22 日.*12 月 15 日/)
    assert.match(reply.text, firstCue)
    assert.doesNotMatch(JSON.stringify(plan) + reply.text, /PRIVATE|有帮助|没帮助|确诊/)
    assert.equal(pick(undefined, q), undefined)
    assert.equal(practiceReply(plan, undefined, q), undefined)
    const topicSeries = calendarHistory(notes, today).recent.find(s => s.name === topic)
    const ids = initialPair(topicSeries)
    const comparison = comparisonDraft(topicSeries, ids.map(id => notes.find(n => n.id === id)))
    const history = [{ role: 'user', text: comparison }, { role: 'assistant', text: '不读回答', privateRead: true, calendarIds: ids }]
    const follow = '那今天怎么练？'
    const more = memory([...notes, row(earlier, c)], [], index)
    assert.equal(pick(more, follow, history).checkId, plan.checkId)
    assert.notEqual(pick(more, q).checkId, plan.checkId)
    for (const edited of [[notes[0]], [notes[0], row(latest, a, 'other')], [...notes, row(earlier, a, 'duplicate')]]) {
      assert.equal(pick(memory(edited), follow, history), undefined)
      assert.match(diaryReply(edited, today, follow, history), /回日历/)
    }
  })

  test(`${topic}: try again, stay, change, retire or restore the exact drill, without teaching the provider`, () => {
    const notes = [row(latest)]
    const q = `${topic}，继续练还是换个练法？`
    const index = createRallyIndex()
    const withVotes = turns => memory(notes, turns, index)
    const plan = pick(withVotes([]), q)
    const rate = (day, value = '有帮助') => vote(plan, day, value)
    const run = turns => {
      const m = withVotes(turns)
      const next = pick(m, q)
      return { next, ...practiceReply(next, m, q), why: practiceReason(next, m, '为什么这样练？') }
    }
    const one = rate(a)
    const wins = [one, rate(b)]
    for (const result of ['没做', '还不确定']) {
      const only = run([rate(b, result)])
      assert.equal(only.check.id, plan.checkId)
      assert.doesNotMatch(only.text, /有帮助|没帮上忙|换个办法/)
      assert.equal(run([...wins, rate(c, result)]).next.progress.kind, 'keep')
    }
    const retry = run([one, { ...one, id: 'same-day' }])
    assert.equal(retry.next.progress.kind, 'retry')
    assert.doesNotMatch(retry.text, /两天|都觉得/)
    const keep = run(wins.toReversed())
    assert.equal(keep.check.id, plan.checkId)
    assert.match(keep.text, /12 月 15 日.*12 月 16 日.*先不换/)
    assert.match(keep.text, firstCue)
    const loss = rate(c, '没帮助')
    const changed = run([...wins, loss])
    assert.equal(changed.check.reference, to)
    assert.notEqual(changed.check.id, plan.checkId)
    assert.match(changed.text, /12 月 17 日.*换个办法/)
    assert.match(changed.why, nextCue)
    const other = vote(changed.next, d, '有帮助')
    assert.equal(run([one, other]).next.progress.kind, 'retry')
    assert.equal(run([...wins, other, vote(changed.next, e, '有帮助')]).check.id, changed.check.id)
    assert.equal(run([...wins, loss, rate(d)]).check.id, changed.check.id)
    assert.equal(run([...wins, loss, rate(d), rate(e)]).check.id, plan.checkId)
    const both = [...wins, loss, vote(changed.next, d, '没帮助')]
    assert.equal(run(both).check, undefined)
    assert.equal(changePractice(changed.next, withVotes(both), []).checkId, undefined)
    for (const correction of ['暂时不适用', '和我的情况不符。']) {
      const veto = rate(c, correction)
      assert.equal(run([...wins, veto]).check, undefined)
      assert.equal(!!run([...wins, veto, rate(d), rate(e)]).check, correction === '暂时不适用')
    }
    const local = withVotes(wins)
    assert.match(personalReply(local.recall, [], `我之前哪些${topic}练法有帮助？`), new RegExp(keep.check.cue))
    assert.equal(practiceReply(keep.next, withVotes([one]), q), undefined)
    assert.doesNotMatch(JSON.stringify(wins), /PRIVATE|rawText|笔记|reference|why/)
    assert.deepEqual(coachInput(local.recall, [], q), coachInput(memory([]).recall, [], q))
    assert.deepEqual(coachRecall(personalModel([...notes, ...both], today)), memory([]).recall)
  })
}

test('only an adjacent personal offer can answer “continue or switch?” without a subject or a write', () => {
  const m = memory([row('二发不敢挥')])
  const plan = pick(m, ask('发球'))
  const offer = [{ role: 'user', text: ask('发球') },
    { role: 'assistant', text: '', decision: plan, checkId: plan.checkId }]
  const follow = '接下来该坚持还是换个练法？'
  for (const [answer, lead, expected] of [
    ['有帮助', /照样再试/, plan.checkId], ['没帮助', /换个办法/, plan.checkId + 'b'],
    ['还不确定', /说不准/, plan.checkId], ['没做', /还没试/, plan.checkId],
    ['和我的情况不符。', /先不沿用/, undefined],
  ]) {
    const history = [...offer, { role: 'user', text: answer }, { role: 'assistant', text: '', acknowledged: true }]
    for (const q of [follow, '二发还要继续吗？', '我已经练了三次，还要坚持吗？']) {
      const next = pick(m, q, history)
      assert.notEqual(next, plan)
      assert.equal(next.checkId, expected)
      assert.match(practiceReply(next, m, q).text, lead)
      assert.equal(next.progress, undefined)
    }
    assert.equal(pick(m, '一发还要继续吗？', history)?.checkId, undefined)
    assert.equal(pick(m, follow, [...history, { role: 'user', text: '目标' },
      { role: 'assistant', privateRead: true, text: '二发不敢挥' }]), undefined)
  }
  assert.equal(m.recall.ratings.length, 0)
})

test('explicit sides, match format, current observations and withdrawals outrank earlier results', () => {
  const rows = [row('一发总发不进'), row('二发不敢挥', b), row('反手截击手腕乱翻', c),
    row('半截击打到拍框', d), row('双打中路球总是没人接', e)]
  const m = memory(rows)
  assert.equal(pick(m, ask('一发')).checkId, 'sv-watch-21')
  assert.equal(pick(m, '结合训练日记，今天二发怎么练？').checkId, 'sv-watch-20')
  assert.equal(pick(m, ask('今天的二发'))?.checkId, undefined)
  const volley = pick(m, ask('常规截击'))
  assert.equal(volley.checkId, 'vo-watch-03')
  assert.equal(backhandDemoFor('vo-03', volley.tags.join(' ')).id, 'vo.backhand')
  assert.equal(pick(m, ask('半截击')).checkId, 'vo-watch-07')
  assert.equal(pick(m, ask('正手截击'))?.checkId, undefined)
  assert.equal(pick(m, ask('单打战术'))?.checkId, undefined)
  assert.equal(pick(m, ask('双打战术')).checkId, 'tc-watch-05')
  assert.equal(pick(m, '网前截击总下网怎么练？')?.checkId, undefined)
  const correction = '我不是反手截击拍面不稳，是引拍太大，怎么练？'
  assert.ok(rulesOut(volley, correction))
  assert.equal(pick(m, correction).checkId, 'vo-watch-01')
  assert.equal(pick(m, '这次二发主要是上旋刷不起来，怎么练？').checkId, 'sv-watch-18')
  assert.equal(pick(memory([]), '比赛策略怎么练？')?.checkId, undefined)
  for (const q of ['二发练完手腕疼，怎么练？', '没球场，二发怎么练？', '二发我只想吐槽，别告诉我怎么练。',
    '我不想继续练二发了。', '不要再继续练二发了。', '我不想再继续练二发了，现在只想聊聊。',
    '别查我的日记，二发怎么练？', '搭档的二发不敢挥，怎么练？']) assert.equal(pick(m, q), undefined, q)
  assert.equal(pick({ ...m, instruction: '教练让二发先不要练' }, ask('二发')), undefined)
  assert.equal(pick({ ...m, condition: '手腕疼' }, ask('发球')), undefined)
})

test('a named date range or a change from half to standard volley resets the previous offer', () => {
  const m = memory([row('二发抛球不稳', '2026-11-23'), row('反手截击拍面不稳', a),
    row('半截击碰到拍框', b), row('二发不敢挥拍', d)])
  const justOffered = text => {
    const decision = pick(m, text)
    return [{ role: 'user', text }, { role: 'assistant', text: '', decision, checkId: decision.checkId }]
  }
  const half = justOffered(ask('半截击'))
  assert.equal(half[1].checkId, 'vo-watch-07')
  assert.equal(pick(m, '常规截击还要继续吗？', half).checkId, 'vo-watch-03')
  const nov = justOffered(ask('上个月的二发'))
  assert.equal(nov[1].checkId, 'sv-watch-01')
  for (const q of ['本月二发还要继续吗？', '这周二发要继续练吗？'])
    assert.equal(pick(m, q, nov).checkId, 'sv-watch-20')
})

test('a previous saved check can stand alone; unknown or tied contexts do not earn either side a vote', () => {
  const note = row('反手截击手腕乱翻')
  const plan = pick(memory([note]), ask('反手截击'))
  const saved = [vote(plan, a, '有帮助'), vote(plan, b, '有帮助')]
  const m = memory([], saved)
  for (const q of ['反手截击，继续练还是换个练法？', '之前练了几次，反手截击该继续吗？',
    '我之前练的那个反手截击，我是不是要继续练？']) {
    const d = pick(m, q)
    assert.equal(d.checkId, plan.checkId)
    assert.match(practiceReply(d, m, q).text, /比赛.*12 月 15 日.*12 月 16 日.*先不换/)
  }
  assert.equal(pick(m, '练习时反手截击该继续吗？')?.checkId, undefined)
  const both = memory([], [...saved, { ...saved[1], text: '截击 · 正手 · 比赛', id: 'tie' }])
  assert.equal(pick(both, '我的截击还要继续吗？')?.checkId, undefined)
  assert.equal(pick(both, '正手截击还需要继续练吗？').progress.kind, 'retry')
  assert.equal(pick(both, '反手截击还需要继续练吗？').progress.kind, 'keep')
})

test('a strategy question with no diary still gets the right public tactical card rather than a stroke demo', () => {
  for (const [q, id] of [['正手相持过早变直线怎么练？', 'tc-02'], ['双打中路球没人接怎么办？', 'tc-05'],
    ['对手站网前时该不该放小球？', 'dr-05']]) {
    assert.equal(notebookAdvice(q, []).reference.id, id)
    assert.ok(readExercise(id, '图解看哪里？', false, false).length > 50)
    assert.equal(readExercise(id, '具体怎么练？', false, false).includes('待验证'), false)
    assert.ok(publicCards.some(card => card.id === id))
  }
})

test('a saved correction prevents a bare symptom from reopening the same direction, even after reload', () => {
  const m = memory([row('反手截击手腕乱翻')])
  const plan = pick(m, ask('截击'))
  const veto = vote(plan, b, '和我的情况不符。')
  const held = heldReferences(memory([], [veto]).recall)
  const symptom = '反手截击手腕不稳'
  assert.equal(notebookAdvice(symptom, []).reference.id, 'vo-03')
  assert.notEqual(notebookAdvice(symptom, [], undefined, held).reference?.id, 'vo-03')
  assert.notEqual(guardedAdvice(undefined, [], symptom, held).cardId, 'vo-03')
  assert.equal(guardedAdvice(undefined, [], '正手截击手腕不稳', held), undefined)
  assert.deepEqual(heldReferences(memory([], [vote(plan, b, '没帮助')]).recall), [])
  assert.deepEqual(heldReferences(coachRecall(personalModel([veto], today))), [])
})
