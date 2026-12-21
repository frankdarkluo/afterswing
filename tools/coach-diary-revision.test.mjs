import assert from 'node:assert/strict'
import { test } from 'node:test'
import { savedCheck } from '../core/coaching/rallyCheck.ts'
import { changePractice, createRallyIndex, decidePractice, practiceReason, practiceReply } from '../core/memory/practiceDecision.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachRecall } from '../core/memory/recall.ts'

const today = '2026-12-20'
const why = '为什么今天这样练，不继续上个月的练法？'
const note = (date, text) => ({ id: date, date, text, kind: '其他', blocks: [] })
const decide = (m, q, history = []) => {
  const d = decidePractice(m, today, history, q)
  const answer = d && practiceReply(d, m, q)
  return { d, ...answer, history: [...history, { role: 'user', text: q },
    { role: 'assistant', text: '', decision: d, checkId: answer?.check?.id }] }
}

for (const [where, issue, first, other] of [
  ['平时反手对拉', '引拍晚了', 'bh-watch-prep', 'bh-watch-contrast'],
  ['平时正手对拉', '脚步先乱了', 'fh-watch-feet', 'fh-watch-contrast'],
  ['平时反手截击', '后摆太大', 'vo-watch-01', 'vo-watch-01b'],
  ['平时反手截击', '后摆太大', 'vo-watch-01b', 'vo-watch-01'],
  ['比赛第二盘二发', '又双误', 'sv-watch-20', 'sv-watch-20b'],
  ['平时反手放小球', '放得太深', 'dr-watch-04', 'dr-watch-04b'],
  ['第二盘双打战术', '中路球没人接', 'tc-watch-05', 'tc-watch-05b'],
]) {
  const words = `${where}，${issue}`
  const objection = (id, date) => note(date, `${words}，${savedCheck(id).cue}没用了。`)
  const prior = note('2026-12-06', words)
  const loss = objection(first, '2026-12-14')
  const current = note('2026-12-19', words)
  const rows = [prior, loss, current]
  const rate = (day, result = '有帮助', checkId = first, scope = where) =>
    cardFeedback({ hasPractice: true, checkId }, scope, result, checkId + day, `2026-${day}`)
  const wins = [rate('11-12'), rate('11-18')]
  const index = createRallyIndex()
  const memory = (notes = rows, votes = wins) =>
    ({ notes: index(notes), recall: coachRecall(personalModel([...notes, ...votes], today), true) })
  const ask = `结合这两个月的${where}日记，怎么练？`

  test(`${first}: a symptom returning is not evidence that the named drill worked again`, () => {
    assert.equal(decide(memory([prior]), ask).d.progress.kind, 'keep')
    const before = decide(memory([prior, loss]), ask)
    const m = memory()
    assert.doesNotMatch(practiceReason(before.d, m, why), /12 月 19 日/)
    assert.match(practiceReason(decide(m, ask).d, m, why), /12 月 14 日.*没帮上忙.*12 月 19 日/)
    for (const answer of [decide(m, ask), decide(m, `结合日记，${words}，怎么练？`),
      decide(m, '这组还继续练吗？', before.history), decide(memory(rows.toReversed()), ask)]) {
      assert.equal(answer.check?.id, other)
      assert.doesNotMatch(answer.text, /先不换|都觉得/)
      assert.match(practiceReason(answer.d, m, why), /11 月 18 日.*有帮助.*12 月 14 日.*没帮上忙/)
    }
    assert.equal(m.recall.ratings.length, 2)
    assert.equal(decide(memory(), ask.replace('这两个月', '昨天')).check.id, first)
    if (!first.endsWith('b')) assert.equal(decide(memory(rows, []), ask).check.id, other)
    const both = memory([...rows, objection(other, today)])
    assert.ok(decide(both, ask).d.hold)
    const changed = changePractice(decide(m, ask).d, m, [])
    assert.ok(!changed || changed.hold)
  })

  test(`${first}: only two distinct later successes in this situation can restore the old choice`, () => {
    const once = rate('12-16')
    for (const votes of [[rate('12-18', '没做')], [rate('12-18', '还不确定')],
      [rate('12-14'), once], [once, { ...once, id: 'duplicate' }],
      [once, rate('12-18', '有帮助', first, where.replace('平时', '比赛').replace('第二盘', '第三盘'))]]) {
      assert.equal(decide(memory(rows, [...wins, ...votes]), ask).check.id, other)
    }
    const retried = memory(rows, [...wins, once])
    assert.match(practiceReason(decide(retried, ask).d, retried, why), /12 月 14 日.*12 月 16 日.*一次/)
    const alternative = memory(rows, [...wins, rate('12-16', '有帮助', other), rate('12-18', '有帮助', other)])
    assert.match(practiceReason(decide(alternative, ask).d, alternative, why), /12 月 14 日.*12 月 16 日.*12 月 18 日/)
    const restored = memory(rows, [...wins, once, rate('12-18')])
    const recovered = decide(restored, ask)
    assert.equal(recovered.check.id, first)
    assert.deepEqual(recovered.d.progress.days, ['2026-12-16', '2026-12-18'])
    assert.match(practiceReason(recovered.d, restored, why), /12 月 14 日.*没帮上忙.*12 月 16 日.*12 月 18 日.*接着练/)
    assert.equal(practiceReply(recovered.d, memory([prior, current], [...wins, once, rate('12-18')]), ask), undefined)
    for (const changed of [[prior, current], [prior, note(loss.date, words), current]]) {
      const old = decide(memory(), ask)
      const m = memory(changed)
      assert.equal(practiceReply(old.d, m, ask), undefined)
      assert.equal(decide(m, ask).check.id, first)
    }
  })
}

test('keep objections within the selected records and the actual playing conditions', () => {
  const a = note('2026-12-06', '平时反手对拉，引拍晚了。')
  const loss = note('2026-12-14', '平时反手对拉，落地时看引拍没用。')
  const b = note('2026-12-19', '平时反手对拉，引拍还是晚了。')
  const pick = (entry, history = []) => {
    const m = { notes: createRallyIndex()([a, entry, b]), recall: coachRecall(personalModel([], today), true) }
    return decide(m, history.length ? '那今天怎么练？' : '结合这两个月的反手笔记，怎么练？', history)
  }
  const compare = row => [{ role: 'user', text: `对照${row.date}和${b.date}的反手笔记` },
    { role: 'assistant', text: '', privateRead: true, calendarIds: [row.id, b.id] }]
  assert.equal(pick(loss, compare(a)).check.id, 'bh-watch-prep')
  assert.equal(pick(loss, compare(loss)).check.id, 'bh-watch-contrast')
  for (const where of ['平时正手对拉', '比赛第二盘反手对拉', '平时反手喂球', '平时反手快球对拉'])
    assert.equal(pick(note(loss.date, `${where}，落地时看引拍没用。`)).check.id, 'bh-watch-prep')
})

test('a player can identify a drill in their own words without creating a saved rating', () => {
  for (const [where, issue, words, method, next] of [
    ['平时反手对拉', '，引拍还是晚了', '球一落地就看拍子那招没啥用', 'bh-watch-prep', 'bh-watch-contrast'],
    ['平时反手对拉', '，引拍还是晚了', '球落地看拍子这招试了好多次，还是没啥用', 'bh-watch-prep', 'bh-watch-contrast'],
    ['比赛第二盘二发', '老是双误', '照你说的瞄准发球区中间，试了三回，还是不管用', 'sv-watch-20', 'sv-watch-20b'],
    ['平时反手放小球', '总放深', '盯第一跳那招根本没帮上忙', 'dr-watch-04', 'dr-watch-04b'],
  ]) {
    const text = `${where}${issue}${method === 'sv-watch-20' ? '。' : '，'}${words}。`
    const rows = [note('2026-12-14', text), note('2026-12-19', where + issue)]
    const m = { notes: createRallyIndex()(rows), recall: coachRecall(personalModel(rows, today), true) }
    assert.equal(m.notes.sorted[1]?.unsuitable, method, words)
    const answer = decide(m, `参考我的${where}日记，怎么练？`)
    assert.equal(answer.check?.id, next, words)
    assert.match(answer.text, /12 月 14 日.*没帮上忙/)
    assert.ok(!JSON.stringify(answer).includes(words))
    assert.deepEqual(m.recall.ratings, [])
  }
})

test('unrelated complaints, uncertain effects and unused equipment are not failed drills', () => {
  const unrelated = '我二发还是双误。没用的东西太多了，不过二发找中间很有用。'
  assert.equal(createRallyIndex()([note(today, unrelated)]).sorted[0]?.card, 'sv-20')
  for (const text of [
    unrelated,
    '我二发还是双误。二发找中间很有用，换拍子没用。',
    '我二发还是双误。换拍子没帮助，但瞄准发球区中间挺好。',
    '我二发还是双误。二发找中间原先没用，不过现在二发找中间又有用了。',
    '我二发还是双误。二发找中间没用，不过现在又有用了。',
    '平时二发找中间很管用，比赛第二盘换鞋没用，还是双误了。',
    '平时反手对拉，引拍晚，落地时看引拍挺好，可惜换线没用。',
    '平时反手对拉，引拍晚，球落地看拍子和落地时看站位都没用。',
    '平时反手放小球总放深，第一跳没用。',
    '平时二发双误，瞄中间那招没用。',
    ...['没用上', '没用过', '没用力', '没有用到', '没用左手', '没用我的旧拍子', '不是没用', '不确定有没有用', '可能没用', '没用吗？']
      .map(end => `比赛二发又双误，二发找中间这招${end}。`),
  ]) {
    const notes = createRallyIndex()([note(today, text)])
    assert.ok(notes.sorted.every(n => !n.unsuitable), text)
  }
})

for (const [where, issue, a, b] of [
  ['平时二发', '又双误', 'sv-watch-20', 'sv-watch-20b'],
  ['平时反手截击', '后摆太大', 'vo-watch-01', 'vo-watch-01b'],
  ['平时反手对拉', '引拍晚了', 'bh-watch-prep', 'bh-watch-contrast'],
  ['平时反手放小球', '放得太深', 'dr-watch-04', 'dr-watch-04b'],
]) {
  const first = savedCheck(a).cue, other = savedCheck(b).cue
  const words = `${where}，${issue}`
  const ask = `参考我的${where}日记，怎么练？`
  const run = (text, previous = a) => {
    const rows = [note('2026-12-14', text), note('2026-12-19', words)]
    const votes = ['2026-11-12', '2026-11-18'].map(day =>
      cardFeedback({ hasPractice: true, checkId: previous }, where, '有帮助', day, day))
    const m = { notes: createRallyIndex()(rows), recall: coachRecall(personalModel([...rows, ...votes], today), true) }
    assert.equal(m.recall.ratings.length, 2)
    return { answer: decide(m, ask), sources: m.notes.sorted.filter(n => n.date === rows[0].date) }
  }

  test(`${where}: each reported effect belongs to its own exercise, not to the entire entry`, () => {
    for (const text of [`${first}没用了，${other}有帮助`, `${other}有用，${first}没用`, `${first}没用，不过${other}特别管用`]) {
      const { answer, sources } = run(`${words}，${text}。`)
      assert.deepEqual(sources.map(n => n.unsuitable), [a], text)
      assert.equal(answer.check?.id, b, text)
      assert.equal(answer.d.progress, undefined, 'free text never grants credit to a replacement')
    }
    for (const mark of ['，', '；', '。']) {
      const { answer, sources } = run(`${words}，${other}没用${mark}${first}也没用。`)
      assert.deepEqual(new Set(sources.map(n => n.unsuitable)), new Set([a, b]))
      assert.ok(answer.d.hold && answer.text && !answer.check)
    }
  })

  test(`${where}: a specific exercise name can carry an objection without inventing a symptom`, () => {
    for (const [failed, expected] of [[a, b], [b, a]]) {
      const { answer, sources } = run(`${where}，${savedCheck(failed).cue}没用了。`, failed)
      assert.equal(sources[0]?.unsuitable, failed)
      assert.equal(sources[0].observed ?? sources[0].fact, undefined)
      assert.equal(answer.check?.id, expected)
    }
  })
}

test('multiple exercise outcomes stay within one setting and are invalidated together after an edit', () => {
  const game = '比赛第二盘二发又双误，二发找中间有用'
  const practice = '平时二发又双误，二发找中间没用，把两次都当二发也没用'
  const index = createRallyIndex()
  const read = text => ({
    notes: index([note('2026-12-14', text), note('2026-12-19', '平时二发又双误')]),
    recall: coachRecall(personalModel([], today), true),
  })
  const ask = '结合平时二发的日记，怎么练？'
  for (const text of [`${game}；${practice}`, `${practice}；${game}`]) {
    const both = read(text)
    assert.equal(both.notes.ambiguous.size, 0)
    assert.equal(both.notes.sorted.filter(n => n.unsuitable).length, 2)
    assert.equal(decide(both, '结合比赛第二盘二发的日记，怎么练？').check.id, 'sv-watch-20')
    const held = decide(both, ask)
    assert.ok(held.d.hold && !held.check)
    const edited = read(text.replace('也没用', '有用'))
    assert.equal(practiceReply(held.d, edited, ask), undefined)
    assert.equal(decide(edited, ask).check.id, 'sv-watch-20b')
  }
})

test('a separate sentence can name two drills, but a shared hypothetical cannot reject either', () => {
  const read = phrase => createRallyIndex()([note(today, `平时反手对拉，引拍晚了。${phrase}`)])
    .sorted.flatMap(n => n.unsuitable ?? [])
  assert.deepEqual(new Set(read('落地时看引拍没用，一慢一快接两球也没用。')), new Set(['bh-watch-prep', 'bh-watch-contrast']))
  for (const phrase of ['假如落地时看引拍没用，一慢一快接两球也没用。', '教练说落地时看引拍没用。', '正手落地时看引拍没用。'])
    assert.deepEqual(read(phrase), [], phrase)
})
