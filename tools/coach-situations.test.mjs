import assert from 'node:assert/strict'
import { test } from 'node:test'
import { multipleSets, normalizedSituation, practiceTags } from '../core/feedback/context.mjs'
import { asksWhy, changePractice, createRallyIndex, decidePractice, practiceReason, practiceReply } from '../core/memory/practiceDecision.ts'
import { diaryReply } from '../core/memory/diary.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachInput, coachRecall, shareableHint } from '../core/memory/recall.ts'

const today = '2026-12-20'
const note = (text, date = '2026-12-17', kind = '比赛') => ({ id: 'n' + date, text, date, kind, blocks: [], rawText: 'OLD-PRIVATE' })
const memory = (notes, turns = [], index = createRallyIndex()) =>
  ({ notes: index(notes), recall: coachRecall(personalModel([...notes, ...turns], today), true) })
const rate = (day, tags, result = '有帮助', id = 'bh-watch-prep') =>
  cardFeedback({ hasPractice: true, checkId: id }, tags, result, 'vote' + day, day)
const practice = '平时反手对拉'
const lastMonth = [rate('2026-11-18', practice), rate('2026-11-19', practice)]
const old = note('平时对拉练习时，反手引拍晚了。', '2026-11-17', '对拉')
const match = note('平时对拉反手提前转肩挺管用，可比赛一到第二盘就又跟不上。两盘球速差不多，最先乱的是脚步，不是转肩。')
const ask = '结合我的反手笔记，今天怎么练？'
const why = '为什么今天建议我这样练，而不是继续上个月的练法？'

function respond(m, q = ask, history = [], dismissed = []) {
  const d = decidePractice(m, today, history, q, dismissed)
  const answer = d && practiceReply(d, m, q)
  return {
    d, check: answer?.check, text: answer?.text,
    history: [...history, { role: 'user', text: q },
      { role: 'assistant', text: '不读机器人的回答', decision: d, checkId: answer?.check?.id }],
  }
}

test('ordinary rallies and the second set keep separate advice, even across short follow-ups', () => {
  const m = memory([old, match], lastMonth)
  const game = respond(m, '今天比赛第二盘反手又慢半拍，怎么练？')
  assert.equal(game.check.id, 'bh-watch-feet')
  assert.deepEqual(game.d.tags, ['反手', '比赛', '第二盘'])
  assert.match(game.text, /第二盘.*脚步/s)
  assert.doesNotMatch(game.text, /先不换练法|准备动作慢了半拍|连续两天/)
  const reason = practiceReason(game.d, m, why)
  assert.match(reason, /11 月 1[89] 日.*对拉.*有帮助.*第二盘/s)
  assert.doesNotMatch(reason, /没看到记录|没帮助|其实是接着练/)
  const regular = respond(m, '那平时对拉呢？', game.history)
  assert.equal(regular.check.id, 'bh-watch-prep')
  assert.equal(regular.d.progress.kind, 'keep')
  assert.match(regular.text, /11 月 18 日.*11 月 19 日.*先不换练法/)
  assert.deepEqual(regular.d.tags, ['反手', '练习', '对拉'])
  const back = respond(m, '那比赛第二盘呢？', regular.history)
  assert.equal(back.check.id, game.check.id)
  assert.deepEqual(back.d.tags, game.d.tags)
  const answered = respond(m, '球一落地，我还在找位置。还是这组吗？', back.history)
  assert.equal(answered.check.id, 'bh-watch-adjust')
  assert.equal(answered.check.reference, 'fw-04')
  assert.deepEqual(answered.d.tags, game.d.tags)
  assert.doesNotMatch(answered.text, /是不是还在找位置/)
  assert.match(practiceReason(answered.d, m, '为啥？'), /最后两步/)
  const dismissed = [{ card: back.check.id, tags: back.d.tags }]
  assert.notEqual(respond(m, '我已经站稳了，继续练还是换个练法？', back.history, dismissed).check?.id, game.check.id)
  assert.equal(respond(m, '那平时呢？', back.history, dismissed).d.progress.kind, 'keep')
  assert.equal(m.recall.ratings.length, 2, 'asking or changing conditions is not a vote')
})

test('one entry, two settings: no borrowing a success, failure, symptom, or speaker from the other clause', () => {
  const change = '反手以前对拉引拍晚了，提前准备挺有用的，但比赛第二盘再提前也没用，还是跟不上。'
  for (const [notes, question] of [
    [[old, note(change)], ask],
    [[old], change + '下次我到底该怎么练？'],
    [[old], '反手平时对拉有用，打比分一到第二盘就不管用了，怎么办？'],
  ]) {
    const m = memory(notes, lastMonth)
    const r = respond(m, question)
    assert.ok(r.check && ['bh-watch-pace', 'bh-watch-contrast'].includes(r.check.id), question)
    assert.deepEqual(r.d.tags, ['反手', '比赛', '第二盘'])
    assert.doesNotMatch(r.text, /准备动作慢了|先不换|没帮上忙|两天都/)
    assert.equal(r.d.progress, undefined)
    assert.equal(m.recall.ratings.length, 2)
  }
  for (const s of ['第二盘反手并没有跟不上对方。', '上个月第二盘反手最先乱的是脚步，这周已经好多了。',
    '他跟我说自己第二盘反手脚步先乱了。', '我和球友练了反手。第二盘他脚步先乱了，不是我。',
    '以前第二盘反手引拍晚，现在已经不晚了。', '第二盘反手跟不上吗？', '如果比赛第二盘反手脚步先乱了怎么办？']) {
    assert.equal(respond(memory([note(s)])).check, undefined, s)
  }
  for (const qualifier of ['也不能跟上', '还没做，谈不上有帮助']) {
    const first = respond(memory([note(`平时反手对拉我${qualifier}，比赛第二盘先乱的是脚下。`)]))
    assert.equal(first.check.id, 'bh-watch-feet')
    assert.doesNotMatch(first.text, /还行|有帮助|挺顺/)
  }
  assert.equal(respond(memory([note('我和搭档对拉，反手引拍晚了。')])).check.id, 'bh-watch-prep')
})

test('follow corrections and observed events across punctuation, without upgrading tentative explanations', () => {
  for (const [text, watch] of [
    ['第二盘反手又跟不上。不是脚步先乱，是引拍太晚。', 'prep'],
    ['第二盘反手跟不上，一开始我以为是引拍晚了，后来发现球落地时我还在找位置。', 'adjust'],
    ['第二盘反手脚步先乱了。球一落地，我还在找位置。', 'adjust'],
    ['比赛第二盘反手慢半拍，不是转肩，是脚下先乱了。', 'feet'],
    ['反手第二盘不是转肩晚了是我脚步先乱', 'feet'],
    ['反手第二盘先乱的不是脚步是引拍', 'prep'],
    ['反手第二盘又赶不上了，可能是脚步先乱。', 'pace'],
  ]) assert.equal(respond(memory([note(text)])).check?.id, `bh-watch-${watch}`, text)
  const m = memory([match])
  const read = '回顾我这两个月的反手笔记。'
  const history = [{ role: 'user', text: read }, { role: 'assistant', privateRead: true, text: diaryReply([match], today, read) }]
  const first = respond(m, '那我今天到底该怎么练？', history)
  assert.equal(first.check.id, 'bh-watch-feet')
  assert.ok(asksWhy('为啥这次不一样？'))
  assert.ok(asksWhy('为什么这次换了？'))
  assert.ok(asksWhy('为啥不接着练上个月那套了？'))
  assert.equal(respond(m, '下次练什么？', first.history).check.id, first.check.id)
  assert.equal(respond(m, '那平时呢？', [...first.history, { role: 'user', text: '发球' }, { role: 'assistant', text: '公开回复' }]).d, undefined)
  const dictated = memory([note('反手第一盘还行第二盘脚下先乱了')])
  assert.deepEqual(respond(dictated, '结合反手笔记，第二盘怎么练？').d.tags, ['反手', '比赛', '第二盘'])
})

test('only evidence for this situation can change the next practice; source edits and withdrawals invalidate both views', () => {
  const index = createRallyIndex()
  const both = note('平时对拉我的反手引拍晚了；但比赛第二盘反手先乱的是脚步。')
  const m = memory([both], lastMonth, index)
  const first = respond(m, '结合我的反手笔记，平时对拉怎么练？')
  const second = respond(m, '结合我的反手笔记，比赛第二盘怎么练？')
  assert.equal(first.check.id, 'bh-watch-prep')
  assert.equal(second.check.id, 'bh-watch-feet')
  assert.doesNotMatch(JSON.stringify(second.d), /OLD-PRIVATE|平时对拉我的/)
  const newer = memory([note('比赛第二盘反手引拍太晚。')], lastMonth, index)
  for (const result of [first, second]) {
    assert.equal(practiceReply(result.d, newer, ask), undefined)
    assert.equal(practiceReply(result.d, undefined, ask), undefined)
    assert.ok(!respond(newer, '那比赛第二盘呢？', result.history).check)
    assert.ok(!respond(undefined, '那平时呢？', result.history).check)
    for (const q of ['别再看我日记，那平时呢？', '我先不练球了。', '我今天手腕疼，还是这组吗？'])
      assert.equal(respond(m, q, result.history).d, undefined)
  }
  assert.deepEqual(coachInput(m.recall, [], '二发双误怎么办？'), coachInput(memory([]).recall, [], '二发双误怎么办？'))
})

test('a new problem changes the next plan in the open conversation, not the explanation for the old one', () => {
  for (const [topic, first, later, before, after] of [
    ['反手', '比赛第二盘反手脚步先乱', '比赛第二盘反手脚下稳了，拉拍太迟。', 'bh-watch-feet', 'bh-watch-prep'],
    ['二发', '二发又双误', '二发没有再双误，抛球总偏。', 'sv-watch-20', 'sv-watch-01'],
    ['反手截击', '反手截击后摆太大', '反手截击不是后摆大，是触球点太靠后。', 'vo-watch-01', 'vo-watch-02'],
    ['反手放小球', '反手放小球太深', '反手放小球不再放深了，都是挂网。', 'dr-watch-04', 'dr-watch-02'],
    ['单打战术', '单打防守时还在强攻', '单打相持中过早变直线。', 'tc-watch-01', 'tc-watch-02'],
  ]) {
    const rows = [note(first)], index = createRallyIndex()
    const prev = memory(rows, [], index)
    const a = respond(prev, `翻翻我的${topic}笔记，今天练什么？`)
    assert.equal(a.check.id, before)
    const whyBefore = practiceReason(a.d, prev, '为什么？')
    const m = memory([...rows, note(later, today)], [], index)
    for (const q of ['那我今天练什么？', '这组还要继续练吗？', `${topic}还要继续练吗？`])
      assert.equal(respond(m, q, a.history).check?.id, after, `${topic} / ${q}`)
    assert.equal(practiceReason(a.d, m, '为什么？'), whyBefore)
  }
  const m = memory([match, note('平时反手对拉引拍慢。', '2026-12-19', '对拉')], lastMonth)
  const a = respond(m, '今天比赛第二盘反手怎么练？')
  assert.equal(respond(m, '今天怎么练？', a.history).check.id, 'bh-watch-feet')
  const expired = decidePractice(m, '2027-12-20', a.history, '今天怎么练？')
  assert.ok(!expired || expired.hold)
})

test('a follow-up respects a newly logged objection or recovery, but not an unrelated first serve', () => {
  const index = createRallyIndex()
  const first = note('二发又双误。', '2026-12-17', '其他')
  const wins = ['2026-11-18', '2026-11-19'].map(day => rate(day, '二发', '有帮助', 'sv-watch-20'))
  const a = respond(memory([first], wins, index), '结合我的二发笔记，今天怎么练？')
  assert.equal(a.d.progress.kind, 'keep')
  for (const [latest, expected] of [
    ['二发又双误，二发找中间不管用。', 'sv-watch-20b'],
    ['二发双误的问题已经解决。', undefined],
    ['比赛一发进得太少。', 'sv-watch-20'],
  ]) {
    const m = memory([first, note(latest, '2026-12-19', '其他')], wins, index)
    for (const q of ['这组还要继续练吗？', '二发还要继续练吗？']) {
      const b = respond(m, q, a.history)
      assert.equal(b.check?.id, expected, latest)
      if (expected !== a.check.id) assert.doesNotMatch(b.text, /先不换练法|两天都|都觉得/)
      if (!expected) assert.ok(b.d.hold)
      if (expected === 'sv-watch-20b') assert.match(practiceReason(b.d, m, why), /11 月 19 日.*有帮助.*12 月 19 日.*找中间.*没帮上忙/)
    }
    assert.equal(respond(m, '二发抛球总偏，是继续练还是换练法？', a.history).check.id, 'sv-watch-01')
    assert.equal(respond(m, '反手还要继续练吗？', a.history).check, undefined)
  }
  const m = memory([first], [...wins, rate('2026-12-19', '二发', '没帮助', 'sv-watch-20')], index)
  const switched = respond(m, '二发还要继续练吗？', a.history)
  assert.equal(switched.check?.id, 'sv-watch-20b')
  assert.match(practiceReason(switched.d, m, why), /11 月 19 日.*有帮助.*12 月 19 日.*没帮上忙/)
})

test('a backfilled objection changes the next decision, not a prior explanation or a narrower lookup', () => {
  for (const [topic, issue, cue, first, other] of [
    ['平时二发', '又双误', '二发找中间', 'sv-watch-20', 'sv-watch-20b'],
    [practice, '引拍晚了', '落地时看引拍', 'bh-watch-prep', 'bh-watch-contrast'],
  ]) {
    const index = createRallyIndex()
    const latest = note(`${topic}，${issue}。`, '2026-12-19', '其他')
    const wins = ['2026-11-18', '2026-11-19'].map(day => rate(day, topic, '有帮助', first))
    const initial = memory([latest], wins, index)
    const plan = respond(initial, `结合我的${topic}笔记，今天怎么练？`)
    assert.equal(plan.check.id, first)
    const explanation = practiceReason(plan.d, initial, why)
    const last = respond(initial, `结合我上次的${topic}笔记，怎么练？`)
    const loss = note(`${topic}，${issue}，${cue}没用了。`, '2026-12-18', '其他')
    const synced = memory([latest, loss], wins, index)
    const next = respond(synced, '这组还继续练吗？', plan.history)
    assert.equal(next.check.id, other)
    assert.match(practiceReason(next.d, synced, why), /12 月 18 日.*没帮上忙/)
    assert.equal(practiceReason(plan.d, synced, why), explanation)
    assert.equal(respond(synced, '这组还继续练吗？', last.history).check.id, first)
  }
})

test('a same-day disagreement asks once instead of claiming that an unedited note changed', () => {
  for (const [topic, issue, cue] of [
    ['平时二发', '又双误', '二发找中间'], [practice, '引拍晚了', '落地时看引拍'],
  ]) {
    const line = `${topic}，${issue}。`
    const a = note(`${line}${cue}没用了。`, '2026-12-14', '其他')
    const b = { ...a, id: 'more', text: line }
    for (const notes of [[a, b], [b, a]]) {
      const m = memory([...notes, note(line, '2026-12-19', '其他')])
      const r = respond(m, `翻翻我的${topic}日记，怎么练？`)
      assert.ok(!r.check && !r.d.progress)
      assert.match(r.text, /哪一组/)
      assert.equal(practiceReason(r.d, m, '为什么？'), r.text)
    }
  }
})

test('feedback on a different exercise cannot erase the reason for switching', () => {
  const latest = note('平时二发又双误。', '2026-12-19', '其他')
  const loss = note('平时二发双误，二发找中间没用了。', '2026-12-14', '其他')
  for (const result of ['没做', '还不确定', '有帮助']) {
    const day = result === '有帮助' ? '2026-11-26' : '2026-12-18'
    const m = memory([loss, latest], [rate(day, '平时二发', result, 'sv-watch-20b')])
    const r = respond(m, '结合平时二发笔记，今天怎么练？')
    assert.equal(r.check.id, 'sv-watch-20b')
    assert.match(practiceReason(r.d, m, '为什么？'), /12 月 14 日.*二发找中间.*没帮上忙/)
  }
})

test('only fixed diary windows survive a change of day or a clarification', () => {
  const index = createRallyIndex()
  const first = note('二发又双误。', '2026-12-12', '其他')
  const loss = note('二发双误，二发找中间没用。', '2026-12-19', '其他')
  const initial = memory([first], [], index)
  const again = '这组还要继续练吗？'
  const tomorrow = memory([first, loss], [], index)
  for (const q of ['上周二发怎么练？', '看我上次的二发笔记，怎么练？']) {
    const a = respond(initial, q)
    assert.equal(respond(tomorrow, again, a.history).check.id, 'sv-watch-20')
  }
  const d = decidePractice(initial, '2026-12-18', [], '结合我的二发笔记，今天怎么练？')
  assert.equal(respond(tomorrow, again, [{role: 'assistant', decision: d, checkId: d.checkId}]).check.id, 'sv-watch-20b')
  const ambiguous = { ...first, text: '发第二个球我就有点怂，只敢推过去。' }
  const m = memory([ambiguous], [], index)
  const confirmed = respond(m, '是同一分的二发。', respond(m, '结合我上周的二发笔记，怎么练？').history)
  assert.equal(respond(memory([ambiguous, loss], [], index), again, confirmed.history).check.id, 'sv-watch-20')
})

test('check an alternative for synced objections and never backdate a later vote into an old explanation', () => {
  const index = createRallyIndex()
  const latest = note('二发又双误。', '2026-12-19', '其他')
  const q = '结合我的二发笔记，今天怎么练？'
  const a = respond(memory([latest], [], index), q)
  const m = memory([latest, note('二发双误，把两次都当二发没用。', '2026-12-18', '其他')], [], index)
  assert.ok(changePractice(a.d, m, [])?.hold)
  assert.ok(respond(m, '这组没用，还继续练吗？', a.history).d.hold)
  const rows = [latest, note('二发双误，二发找中间没用。', '2026-12-18', '其他')]
  const initial = memory(rows, [], index)
  const b = respond(initial, q)
  const prior = practiceReason(b.d, initial, '为什么？')
  const rated = memory(rows, [rate('2026-12-19', '二发', '有帮助', 'sv-watch-20')], index)
  assert.equal(practiceReason(b.d, rated, '为什么？'), prior)
  const retry = respond(rated, q)
  assert.match(practiceReason(retry.d, rated, '为什么？'), /又觉得有用/)
  assert.equal(practiceReply(retry.d, initial, q), undefined)
})

test('the most recent relevant exercise last month need not have its own diary or be this month’s pick', () => {
  const rows = [note('二发上旋刷不出来。', '2026-12-18', '其他')]
  const votes = ['2026-11-03', '2026-11-04', '2026-11-26', '2026-11-28'].map((day, i) =>
    rate(day, '二发', '有帮助', i < 2 ? 'sv-watch-18' : 'sv-watch-20'))
  for (const previous of [votes, votes.slice(-2), votes.toReversed()]) {
    const m = memory(rows, previous), a = respond(m, '结合我的二发笔记，今天怎么练？')
    const text = practiceReason(a.d, m, why)
    assert.match(text, /11 月 28 日.*二发找中间.*有帮助.*12 月 18 日.*上旋/)
    assert.doesNotMatch(text, /没看到记录|接着练|照原样练/)
    assert.doesNotMatch(practiceReason(a.d, m, why, '2027-01-01'), /11 月/)
  }
  const m = memory([note('反手截击后摆太大。', '2026-12-18', '其他')],
    [rate('2026-11-29', '截击', '有帮助', 'vo-watch-01')])
  const a = respond(m, '参考反手截击的笔记，今天练什么？')
  assert.equal(a.d.progress, undefined)
  assert.doesNotMatch(practiceReason(a.d, m, why), /有帮助|接着练/)
})

test('a dictated result before a practice question overrides old praise only for the current offer', () => {
  for (const [topic, issue, id, next] of [
    ['反手', '反手脚步先乱了', 'bh-watch-feet', 'bh-watch-contrast'],
    ['二发', '二发总双误', 'sv-watch-20', 'sv-watch-20b'],
  ]) {
    const where = `比赛第二盘${topic}`
    const wins = ['2026-11-20', '2026-12-13'].map(day => rate(day, where, '有帮助', id))
    const m = memory([note(`比赛第二盘${issue}`)], wins)
    const a = respond(m, `${where}继续练吗？`)
    assert.equal(a.d.progress.kind, 'keep')
    for (const q of ['我试了没用，还要继续练吗？', '我试了没用还要继续练吗？', '我试过没帮助还继续练下去吗',
      '这组没帮助要不要换个练法？', '我试了没用怎么练？']) {
      const b = respond(m, q, a.history)
      assert.equal(b.check?.id, next, q)
      assert.equal(b.d.declined, id, q)
      assert.doesNotMatch(b.text, /这次先不换|都觉得/)
    }
    for (const q of ['我试了没用吗还要继续练吗？', '假如我试了没用还要继续练吗？', '这组不是没用还要继续练吗？',
      '我没用过还要继续练吗？', '我朋友说试了没用还要继续练吗？', '我搭档试了没用还要继续练吗？',
      '上个月我试了没用还要继续练吗？', '第一盘试了没用还要继续练吗？']) {
      const b = respond(m, q, a.history)
      assert.equal(b.d?.declined, undefined, q)
      assert.notEqual(b.check?.id, next, q)
    }
    assert.equal(m.recall.ratings.length, 2)
    assert.equal(respond(m, `${where}继续练吗？`).d.progress.kind, 'keep')
  }
})

test('a spoken objection changes the drill, not the history; don’t reverse the other setting or either unknown', () => {
  for (const [topic, issue, objection, id] of [
    ['二发', '二发又双误', '二发找中间对我真没用，又连着双误', 'sv-watch-20'],
    ['反手截击', '反手截击引拍太大', '反手截击缩小后摆那个办法我试了，没帮助', 'vo-watch-01'],
    ['放小球', '放小球太深', '放小球看第一跳没用，还是放深了', 'dr-watch-04'],
    ['双打', '双打中路没人接', '双打中路先说好那套不适合我俩，中路还是没人接', 'tc-watch-05'],
  ]) {
    const votes = lastMonth.map((_, i) => rate(`2026-11-1${i + 8}`, topic, '有帮助', id))
    const m = memory([note(issue, '2026-12-17', '其他')], votes)
    const next = respond(m, `${objection}，今天怎么练？`)
    assert.equal(next.check?.id, id + 'b', topic)
    assert.equal(next.d.progress, undefined)
    assert.equal(m.recall.ratings.length, 2)
  }
  const m = memory([old, match], lastMonth)
  const second = respond(m)
  const ordinary = respond(m, '那平时对拉呢？', second.history)
  const mixed = respond(m, '比赛第二盘那组没帮助，平时这组有用。', ordinary.history)
  assert.equal(mixed.d.declined, 'bh-watch-feet')
  assert.equal(mixed.check, undefined)
  assert.deepEqual(mixed.d.tags, second.d.tags)
  const veto = [{ card: mixed.d.declined, tags: mixed.d.tags, ineffective: true }]
  assert.equal(respond(m, '平时对拉呢？', mixed.history, veto).d.progress.kind, 'keep')
  assert.equal(respond(m, '那比赛第二盘呢？', mixed.history, veto).check.id, 'bh-watch-contrast')
  const swap = respond(m, '没用，平时对拉有用，比赛就没用，怎么练？', second.history)
  assert.equal(swap.check.id, 'bh-watch-contrast')
  assert.match(swap.text, /平时对拉.*留着.*第二盘.*换个办法/)
  for (const text of ['这组不是没用，还要继续练吗？', '我没用力，还是这组吗？', '这组没用吗？还要继续练吗？'])
    assert.notEqual(respond(m, text, ordinary.history).d?.declined, 'bh-watch-prep')
})

test('a later note explicitly limits an exercise to practice even after two old match wins', () => {
  for (const [topic, words, check] of [
    ['二发', '平时二发找中间很管用，比赛第二盘一点用也没有，又连着双误了。', 'sv-watch-20'],
    ['反手截击', '平时反手截击只转肩很有用，比赛第二盘不管用了，后摆又太大。', 'vo-watch-01'],
    ['反手放小球', '平时反手放小球看第一跳挺管用，比赛第二盘就没用了，还是太深。', 'dr-watch-04'],
    ['双打战术', '第一盘双打中路先说好管用，第二盘不管用了，中路还是没人接。', 'tc-watch-05'],
    ['反手', '平时对拉反手落地时看引拍挺有帮助的，一打比赛第二盘就没用了，仍然引拍太晚。', 'bh-watch-prep'],
  ]) {
    const days = ['2026-11-18', '2026-11-19']
    const wins = days.map(day => rate(day, `比赛第二盘${topic}`, '有帮助', check))
    const m = memory([note(words)], wins)
    const a = respond(m, `结合我的${topic}笔记，比赛第二盘怎么练？`)
    assert.equal(a.check?.id, topic === '反手' ? 'bh-watch-contrast' : check + 'b', topic)
    assert.doesNotMatch(a.text, /先不换练法|两天都|都觉得|刚才/)
    assert.equal(m.recall.ratings.length, 2)
    assert.equal(m.recall.hints[0].kind, 'helpful')
  }
  const wins = ['2026-11-18', '2026-11-19'].map(day => rate(day, '比赛第二盘二发', '有帮助', 'sv-watch-20'))
  const unclear = memory([note('二发平时有用，比赛第二盘就没用了。')], wins)
  assert.ok(!respond(unclear, '二发比赛第二盘还要继续吗？').check)
})

test('a diary objection stays with its own setting whichever clause comes first', () => {
  for (const [topic, match, practice, id, alternative, regular] of [
    ['二发', '比赛第二盘二发还是双误，二发找中间不管用', '平时二发抛球总偏', 'sv-watch-20', 'sv-watch-20b', 'sv-watch-01'],
    ['反手', '比赛第二盘反手脚步先乱，落地时看站位没帮助', '平时反手引拍太晚', 'bh-watch-feet', 'bh-watch-contrast', 'bh-watch-prep'],
    ['反手截击', '比赛第二盘反手截击只转肩没用，后摆还是太大', '平时反手截击拍面不稳', 'vo-watch-01', 'vo-watch-01b', 'vo-watch-03'],
    ['二发', '比赛第二盘二发找中间不管用', '平时二发抛球总偏', 'sv-watch-20', undefined, 'sv-watch-01'],
  ]) {
    const wins = ['2026-11-18', '2026-11-19'].map(day => rate(day, `比赛第二盘${topic}`, '有帮助', id))
    for (const line of [`${match}；${practice}。`, `${practice}；${match}。`]) {
      const m = memory([note(line)], wins)
      const game = respond(m, `比赛第二盘${topic}还要继续练吗？`)
      assert.equal(game.check?.id, alternative, line)
      assert.ok(alternative ? game.d.recent.unsuitable === id : game.d.hold)
      if (alternative) assert.match(practiceReason(game.d, m, why), /11 月 19 日.*有帮助.*12 月 17 日.*第二盘.*没帮上忙/)
      assert.equal(respond(m, `结合我的${topic}日记，平时怎么练？`).check?.id, regular, line)
      assert.equal(m.recall.ratings.length, 2)
    }
  }
})

test('the second ball needs a clarification, never an assumed double fault or a saved note', () => {
  const index = createRallyIndex()
  const m = memory([note('发第二个球我就有点怂，只敢推过去。')], [], index)
  const pending = respond(m, '参考我的二发日记，今天怎么练？')
  assert.match(pending.text, /同一分.*二发.*还是.*第二个球/)
  assert.ok(!pending.check && !pending.d.tags.includes('二发'))
  const yes = respond(m, '是同一分的二发。', pending.history)
  assert.equal(yes.check.id, 'sv-watch-20')
  assert.ok(yes.d.tags.includes('二发'))
  assert.doesNotMatch(yes.text, /双误|undefined/)
  for (const answer of ['是练发球的第二个球。', '不确定。', '对。', '不是二发。']) {
    const response = respond(m, answer, pending.history)
    assert.ok(response.text && !response.check, answer)
  }
  assert.equal(m.recall.ratings.length, 0)
  const deleted = memory([], [], index)
  assert.equal(practiceReply(yes.d, deleted, ''), undefined)
  assert.ok(!respond(deleted, '是二发。', pending.history).check)
})

test('reuse the player’s specific correction on the very next plan, without turning it into a saved rating', () => {
  for (const [text, q, correction, expected] of [
    ['二发不敢挥', '结合二发笔记，怎么练？', '你判断错了，二发我一直都敢挥拍，是抛球总偏。', 'sv-watch-01'],
    ['反手截击手腕乱翻', '结合反手截击笔记，怎么练？', '你判断错了，反手截击拍面很稳，是后摆太长。', 'vo-watch-01'],
    ['反手脚步先乱', ask, '我已经站稳了，是反手拉拍太迟。', 'bh-watch-prep'],
  ]) {
    const m = memory([note(text)])
    const a = respond(m, q)
    const history = [...a.history, { role: 'user', text: correction }, { role: 'assistant', text: '', acknowledged: true }]
    const next = respond(m, '下次练什么？', history)
    assert.equal(next.check?.id, expected)
    assert.doesNotMatch(next.text, /有什么不同|我还拿不准/)
    assert.ok(!JSON.stringify(next.d).includes(correction))
    assert.equal(m.recall.ratings.length, 0)
  }
})

test('a calendar pair cannot grow after a follow-up, a change of drill or a receipt', () => {
  const a = note('比赛时二发抛球不稳。', '2026-12-14'), b = note('比赛二发不敢挥。', '2026-12-16')
  const m = memory([a, b, note('平时练习二发抛球不稳。', '2026-12-19', '自练')])
  const history = [{ role: 'user', text: `对照${a.date}和${b.date}的发球笔记` },
    { role: 'assistant', text: '', privateRead: true, calendarIds: [a.id, b.id] }]
  const initial = respond(m, '今天怎么练？', history)
  const receipt = [...initial.history, { role: 'user', text: '没帮助' }, { role: 'assistant', text: '', acknowledged: true }]
  const changed = changePractice(initial.d, m, [])
  for (const h of [respond(m, '还是这组吗？', initial.history).history, respond(m, '今天怎么练？', receipt).history,
    [...initial.history, { role: 'user', text: '换个练法' }, { role: 'assistant', text: '', decision: changed, checkId: changed.checkId }]]) {
    assert.ok(h.at(-1).decision.pinned)
    const next = respond(m, '那平时练习呢？', h)
    assert.ok(next.d.pinned && !next.check)
    assert.doesNotMatch(next.text, /12 月 19 日/)
  }
})

test('an explicit correction changes the setting before reusing an offer, not the saved votes', () => {
  const id = 'sv-watch-20'
  const m = memory([], [
    rate('2026-11-22', '比赛第二盘二发', '有帮助', id),
    rate('2026-11-29', '比赛第二盘二发', '有帮助', id),
    rate('2026-12-18', '平时二发', '没帮助', id),
  ])
  const game = respond(m, '比赛第二盘二发还要继续练吗？')
  assert.equal(game.d.progress.kind, 'keep')
  for (const history of [[], game.history]) {
    for (const q of ['不是比赛，是平时二发还要继续练吗？', '我不是问比赛，我想问平时二发还要继续练吗？']) {
      const next = respond(m, q, history)
      assert.equal(next.check.id, id + 'b')
      assert.equal(next.d.progress.kind, 'switch')
      assert.match(next.text, /平时.*12 月 18 日.*没帮上忙/)
      assert.doesNotMatch(next.text, /比赛|先不换/)
    }
    assert.ok(!respond(m, '不是第二盘，是第一盘，二发还要继续练吗？', history).check)
  }
  assert.equal(m.recall.ratings.length, 3)
})

test('only replace a clear correction along one axis, not a comparison, guess or third-party report', () => {
  for (const [old, current] of [['慢球', '快球'], ['喂球', '对拉']]) {
    const m = memory([], [rate('2026-12-16', old + '反手截击', '有帮助', 'vo-watch-01'),
      rate('2026-12-18', current + '反手截击', '没帮助', 'vo-watch-01')])
    const first = respond(m, `${old}反手截击还要继续练吗？`)
    const q = `不是${old}，而是${current}。`
    assert.deepEqual(practiceTags(q), [current])
    assert.equal(respond(m, q, first.history).check.id, 'vo-watch-01b')
  }
  for (const q of ['平时有用，比赛却没用。', '不是比赛，是平时吗？', '不是快球，是喂球。',
    '不是比赛，是平时搭档说的。', '如果不是比赛，是平时呢？', '不是比赛，是平时，还是我记错了？'])
    assert.equal(normalizedSituation(q), q)
})

test('a third set and a deciding set have independent votes, including after a short change of scope', () => {
  const id = 'sv-watch-20'
  const m = memory([], [
    rate('2026-12-15', '第二盘二发', '有帮助', id), rate('2026-12-16', '第2盘二发', '有帮助', id),
    rate('2026-12-18', '第三盘二发', '没帮助', id), rate('2026-12-19', '决胜盘二发', '有帮助', id),
  ])
  const game = respond(m, '第二盘二发还要继续练吗？')
  assert.equal(game.d.progress.kind, 'keep')
  const unclear = respond(m, '那第3盘和决胜盘还要继续练吗？', game.history)
  assert.ok(!unclear.check && !unclear.d.progress)
  assert.match(unclear.text, /哪一盘/)
  const third = respond(m, '那第3盘呢？', unclear.history)
  assert.equal(third.check.id, id + 'b')
  assert.match(third.text, /第三盘.*12 月 18 日.*没帮上忙/)
  assert.equal(respond(m, '那决胜盘呢？', third.history).d.progress.kind, 'retry')
  for (const q of ['那第四盘呢？', '那第5盘呢？']) assert.ok(!respond(m, q, game.history).check)
  assert.equal(respond(m, '第一盘正常，但第二盘二发又连着双误，还要继续练吗？', third.history).d.progress.kind, 'keep')
  assert.equal(respond(m, '第二盘正常，但第三盘二发又连着双误，还要继续练吗？', game.history).d.progress.kind, 'switch')
})

test('read only the requested set and split one dictated account at a genuine change of set', () => {
  const m = memory([note('第3盘反手引拍太晚决胜盘脚步先乱了。'), note('第4盘他反手引拍太晚。', '2026-12-19')])
  assert.equal(respond(m, '结合我的第三盘反手笔记，今天怎么练？').check.id, 'bh-watch-prep')
  assert.equal(respond(m, '结合我的决胜盘反手笔记，今天怎么练？').check.id, 'bh-watch-feet')
  assert.ok(!respond(m, '结合我的第四盘反手笔记，今天怎么练？').check)
  const notes = [note('第3盘反手引拍太晚。'), note('决胜盘反手脚步先乱了。', '2026-12-19')]
  const review = diaryReply(notes, today, '回顾我的第三盘反手笔记。')
  assert.match(review, /第3盘/)
  assert.doesNotMatch(review, /决胜盘/)
})

test('set-specific evidence on public cards stays local; spelling variants do not count as different sets', () => {
  const empty = memory([]).recall
  for (const [i, label] of ['第一盘', '第二盘', '第三盘', '第四盘', '第五盘', '决胜盘'].entries()) {
    const alias = i < 5 ? `第${i + 1}盘` : label
    assert.deepEqual(practiceTags(alias + '，' + label), ['比赛', label])
    assert.equal(multipleSets(alias + '，' + label), false)
    const q = `${alias}反手截击手腕乱翻`
    const row = cardFeedback({ cardId: 'vo-03', hasPractice: true }, q, '没帮助', 'saved', '2026-12-19')
    const { recall } = memory([], [row])
    assert.equal(shareableHint(recall.hints[0]), false)
    assert.deepEqual(coachInput(recall, [], q), coachInput(empty, [], q))
  }
  assert.deepEqual(practiceTags('第三盘和决胜盘'), ['比赛'])
})
