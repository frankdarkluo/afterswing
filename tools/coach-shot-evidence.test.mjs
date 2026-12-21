import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publicCards } from '../core/coaching/library.ts'
import { courtQuestions, prompts, starterCard } from '../core/coaching/questions.ts'
import { savedCheck } from '../core/coaching/rallyCheck.ts'
import { changePractice, createRallyIndex, decidePractice, practiceReason, practiceReply } from '../core/memory/practiceDecision.ts'
import { personalModel } from '../core/memory/personal.ts'
import { coachRecall } from '../core/memory/recall.ts'
import { shotEvidence } from '../core/memory/shotEvidence.ts'

const note = text => shotEvidence(text, 'note')
const ask = text => shotEvidence(text, 'question')

test('dated observations yield one public card and a short, fixed description, never the private words', () => {
  const cases = {
    'sv-01': '发球抛球总是飘', 'sv-03': '发球抛歪了还硬打', 'sv-10': '发球落地后站不稳',
    'sv-18': '二发上旋刷不起来', 'sv-20': '今天二发不敢挥', 'sv-21': '一发总是发不进',
    'vo-01': '反手截击引拍太大', 'vo-02': '正手截击击球点靠后', 'vo-03': '截击手腕乱翻',
    'vo-04': '截击时脚停住等球', 'vo-05': '第一拍截击后没还原',
    'vo-06': '网前截击放短太深，球飞到了发球线', 'vo-07': '半截击经常打到拍框', 'vo-08': '反手截击两手挤在一起',
    'dr-01': '放小球总被对手看穿', 'dr-02': '放短时拍面不稳', 'dr-03': '反手放小球击球点太靠后',
    'dr-04': '网前落地后放小球总是太深', 'dr-05': '对手已经站在网前，我还硬放小球',
    'tc-01': '比赛被动时还硬抢攻', 'tc-02': '相持中过早变直线', 'tc-03': '中性球只会打回去',
    'tc-04': '打完短球没有跟进', 'tc-05': '双打中路球两个人都让了',
  }
  const today = '2026-12-20'
  const recall = coachRecall(personalModel([], today), true)
  const methods = new Set()
  for (const [card, text] of Object.entries(cases)) {
    assert.ok(publicCards.some(c => c.id === card), card)
    const result = note(`12月13日 PRIVATE：${text}。`)
    assert.equal(result?.family, card.slice(0, 2), text)
    assert.equal(result?.card, card, text)
    assert.ok(result.observed && !result.ambiguous, text)
    assert.doesNotMatch(result.observed, /[。！？!?]$|PRIVATE|\d/)
    assert.deepEqual(result, note(text))
    assert.equal(ask(`${text}，今天怎么练？`)?.card, card, text)

    const topic = { sv: '发球', vo: '截击', dr: '放小球', tc: '战术' }[result.family]
    const question = `结合我的${topic}日记，今天怎么练？`
    const memory = { recall, notes: createRallyIndex()([{ id: card, text, date: today, kind: '比赛' }]) }
    const first = decidePractice(memory, today, [], question)
    assert.ok(first?.checkId, text)
    const next = changePractice(first, memory, [])
    for (const d of [first, next]) {
      const { check } = practiceReply(d, memory, question)
      assert.equal(check.reference, card)
      assert.equal(check.topic, topic)
      assert.equal(savedCheck(check.id).how, check.how)
      assert.equal(savedCheck(check.id).check, check.check)
      assert.match(check.how, /\d/)
      assert.ok(check.check && !check.guess && !methods.has(check.id))
      methods.add(check.id)
    }
    assert.notEqual(practiceReason(first, memory, '为什么？'), practiceReason(next, memory, '为什么？'))
  }
  assert.equal(methods.size, 48)
  for (const id of ['sv-watch-99', 'foo-watch-01', 'tc-watch-02bc', 'vo-01', '__proto__'])
    assert.equal(savedCheck(id), undefined)
})

test('a family, a technical question and a report are not interchangeable', () => {
  for (const [q, family] of [
    ['结合我的反手截击笔记，今天怎么练？', 'vo'], ['发球要继续练还是换练法？', 'sv'],
    ['结合我的放小球记录怎么练？', 'dr'], ['比赛策略今天练什么？', 'tc'],
    ['结合训练笔记，今天发球怎么练？', 'sv'], ['二发是继续练还是换练法？', 'sv'], ['今天准备练一下截击，怎么练？', 'vo'],
  ]) assert.deepEqual(ask(q), { family }, q)
  for (const [q, card] of [
    ['半截击怎么练？', 'vo-07'], ['网前截放怎么练？', 'vo-06'], ['二发如何减少双误？', 'sv-20'],
    ['截击怎么缩短引拍？', 'vo-01'], ['怎样稳住放小球的拍面？', 'dr-02'], ['双打中路怎么分？', 'tc-05'],
    ['今天比赛策略我想练练过早变直线', 'tc-02'],
  ]) assert.deepEqual(ask(q), { family: card.slice(0, 2), card }, q)
  for (const text of ['我二发总双误，继续练还是换练法？', '二发不敢挥，怎么练？']) {
    const current = ask(text)
    assert.equal(current.card, 'sv-20')
    assert.ok(current.observed)
  }
  assert.equal(note('今天练了半截击。')?.card, undefined)
  assert.equal(note('下次练习怎样减少双误。')?.observed, undefined)
  assert.equal(ask('比赛总是急着变直线，怎么练？').card, 'tc-02')
  assert.ok(ask('我二发抛球不稳怎么练？').observed)
})

test('public starters narrow a search, not an assertion from the player or an instruction to stop', () => {
  for (const q of [...Object.values(prompts), ...Object.values(courtQuestions)]) {
    const card = starterCard(q)
    if (/^(sv|vo|dr|tc)-/.test(card)) assert.deepEqual(ask(q), { family: card.slice(0, 2), card }, q)
  }
  assert.equal(ask('截击，怎样让拍面更稳？').card, 'vo-03')
  for (const q of ['我的二发总出界，怎么练？', '二发老是下网，是继续练还是换练法？', '发球架拍时拍面朝天，怎么练？']) {
    assert.deepEqual(ask(q), { family: 'sv', ambiguous: true }, q)
  }
})

test('groundstrokes, returns, attributed and uncertain claims cannot manufacture evidence', () => {
  for (const text of ['接发球总来不及', '接一发打不进', '接二发时对方双误', '正手抛球练习',
    '打到了发球线', '底线反手击球点靠后', '正手一发力就飞', '今天比赛输了']) assert.equal(note(text), undefined, text)
  for (const text of ['我的搭档发球抛球总不稳', '我朋友最近二发总双误', '教练跟我说截击时拍面不稳',
    '如果二发总是双误怎么办？', '我截击是不是引拍太大了？', '我放小球可能太深', '半截击和放小球总打框',
    '对手截击拍面不稳', '我截击拍面不稳，发球又双误。', '视频 · 半截击打框。\n反手击球太晚了',
    '我截击引拍太大，拍面也不稳', '以前截击拍面不稳，现在好了。', '球友告诉我发球抛球不稳',
    '教练：二发不敢挥。', '看视频「二发总双误」', '这次教练没说我二发双误', '放小球时我站得太靠后',
    '我特别害怕二发双误', '这次二发没有一次双误', '今天说到如何防止双误', '二发零双误']) {
    assert.equal(note(text)?.card, undefined, text)
    assert.equal(note(text)?.observed, undefined, text)
  }
})

test('an opponent’s error is not the player’s; their position can still describe our own drop shot', () => {
  for (const text of ['单打首盘我保住了所有发球局。第二盘人家连送三个双误，白送了我一局。',
    '双打最后两分我们专往他们俩中间送，中路两次都让，这招挺赚。',
    '换边那会儿我负责接发，轮到他发球就连续双误。我自己的二发反而稳了。']) {
    assert.equal(note(text)?.observed, undefined, text)
    assert.equal(ask(`${text}怎么练？`)?.observed, undefined, text)
  }
  assert.equal(note('第二盘对方站在网前了，我还在底线放小球。').card, 'dr-05')
  assert.equal(note('放小球总是被人家看穿。').card, 'dr-01')
  assert.equal(note('双打我和搭档都让了中路球。').card, 'tc-05')
})

test('effects belong to the exercise in progress, not a skipped or unrelated one', () => {
  for (const text of ['整堂课根本没练放小球，别又记成放小球下网了，我只是跟人聊了两句。',
    '半截击根本没试过，碰到拍框那次不是这组。', '先接了几篮深球，三个全下网。最后改练放小球，六个全过了。',
    '放小球十个都过了，后来换成接深球，连着下网。', '今天放小球不错。之后接了六个深球，一半下网。']) {
    assert.equal(note(text)?.observed, undefined, text)
    assert.equal(ask(`${text}怎么练？`)?.observed, undefined, text)
  }
  assert.equal(note('先接深球，三次都下网了。后来改练放小球，弹得太高。').card, 'dr-04')
  assert.equal(note('二发连续两次双误，你说那组练习我还没做。').card, 'sv-20')
  assert.equal(note('二发连续两次双误，我还没做你说的练习。').card, 'sv-20')
  assert.equal(note('反手截击，第一板还行，下一板脚下没回得来。').card, 'vo-05')
})

test('the second ball in a basket is not proof of a second serve', () => {
  for (const text of ['发第二个球我就怂了，挥到一半就收着，只敢推过去。', '练发球，第二个球只敢推。',
    '发球的时候不敢挥。', '发球一紧张就只敢推。后来才换成练二发。', '练发球时不敢挥，后面我才换成练二发。']) {
    assert.equal(note(text)?.observed, undefined, text)
    assert.equal(ask(`${text}怎么练？`)?.card, undefined, text)
  }
  assert.equal(note('二发的时候我很犹豫，最后只敢推过去。').card, 'sv-20')
})

test('a resolved issue cannot negate the next observation after a comma', () => {
  for (const text of ['反手放小球不再放深了，都是挂网。', '放短现在不太深了,还是下网。']) {
    for (const result of [note(text), ask(`${text}怎么练？`)]) {
      assert.deepEqual(result?.avoid, ['dr-04'], text)
      assert.equal(result.card, 'dr-02', text)
      assert.equal(result.observed, '放小球没过网', text)
    }
  }
  assert.equal(note('双打中间的球，都让了。').card, 'tc-05')
  assert.equal(note('发球抛球，还是总偏。').card, 'sv-01')
})

test('dismissal, recovery and uncertainty block fallback; a different current observation survives correction', () => {
  for (const text of ['二发已经不再双误了', '截击引拍已经不大了', '发球抛球现在很稳',
    '放小球不再被看穿', '撤回上次说的半截击总打框', '我不确定是不是过早变直线',
    '发球抛球已经稳定了', '双误的问题已经解决', '二发敢挥了', '二发双误少了',
    '截击手腕没有乱翻', '放小球没下网', '放短已经不太深了', '截击时手腕完全不会乱翻',
    '今天比赛被动时没有强攻', '我今天没有过早变直线', '我二发没有出现连续双误',
    '今天没有引拍过大，网前截击不错', '反手截击没有触球点靠后', '今天半截击没有打到拍框']) {
    const result = note(text)
    assert.ok(result?.ambiguous || result?.avoid?.length, text)
    assert.equal(result?.observed, undefined, text)
    assert.equal(result?.card, undefined, text)
  }
  const now = note('我截击不是引拍太大，而是拍面不稳。')
  assert.deepEqual(now.avoid, ['vo-01'])
  assert.equal(now.card, 'vo-03')
  assert.match(now.observed, /拍面/)
  for (const text of ['我今天二发抛球已经稳定了，但一紧张就双误', '抛球没有问题了，二发反而不敢挥拍']) {
    for (const result of [note(text), ask(`${text}，应该继续练还是换练法？`)]) {
      assert.equal(result.card, 'sv-20', text)
      assert.deepEqual(result.avoid, ['sv-01'], text)
      assert.doesNotMatch(result.observed, /抛球/)
    }
  }
})

test('ordinary variants stay on the same card without assigning general tennis difficulties', () => {
  for (const [text, card] of [
    ['抛球总偏', 'sv-01'], ['一发命中率太低', 'sv-21'], ['反手截击时脚没跟上', 'vo-04'],
    ['半截击又打到了拍框', 'vo-07'], ['截击放短总偏长', 'vo-06'], ['反手截击时，扶拍手一直放不开', 'vo-08'],
    ['发球线截击时拍面不稳', 'vo-03'], ['放小球击球点总靠后', 'dr-03'],
    ['我在网前落地之后放短太深了', 'dr-04'], ['我放了个短球被看穿了', 'dr-01'],
    ['防守时还在强攻', 'tc-01'], ['打完短球，我没有跟进', 'tc-04'], ['双打中路经常都没人接', 'tc-05'],
  ]) assert.equal(note(text)?.card, card, text)
})

test('improvement and explicit denials cannot revive a past issue; not improving is different', () => {
  for (const text of ['抛球现在不飘了', '抛球比之前稳定多了', '今天二发一次双误都没有', '二发双误的问题最近改善了',
    '我二发以前总双误，现在能挥开了', '截击引拍不会太大了', '半截击打框的情况好转了',
    '放小球不容易被看穿了', '过去放短都太深，最近浅了很多', '上个月被动时总强攻，现在不抢了',
    '双打中路两人都抢的情况少了很多']) {
    for (const result of [note(text), ask(text + '，今天怎么练？')]) {
      assert.ok(result?.ambiguous || result?.avoid?.length, text)
      assert.equal(result.card, undefined, text)
      assert.equal(result.observed, undefined, text)
    }
  }
  assert.equal(note('截击引拍过大一直没有改善').card, 'vo-01')
  assert.equal(note('我之前总双误，现在是二发抛球不稳').card, 'sv-01')
  assert.equal(note('我和教练练习时，自己发现二发不敢挥').card, 'sv-20')
  for (const text of ['教练认为我二发抛球不稳', '老师判断截击引拍太大', '同伴总是双误',
    '教练说我发球抛球不稳，我自己看到二发不敢挥']) assert.equal(note(text)?.observed, undefined, text)
})

test('deny the miss, not the failed attempt to fix it or a symptom phrased in the negative', () => {
  for (const [gone, ongoing, card] of [
    ['二发已经不双误了', '二发还没改掉双误', 'sv-20'],
    ['二发终于不双误了', '二发并没有改掉双误', 'sv-20'],
    ['二发终于改掉双误了', '二发双误一直没能解决', 'sv-20'],
    ['二发不再不敢挥了', '二发不敢挥了', 'sv-20'],
    ['二发不怎么双误了', '二发并不敢挥', 'sv-20'],
    ['抛球不再不稳了', '抛球不稳了', 'sv-01'],
    ['半截击不打框了', '半截击还在打框', 'vo-07'],
    ['截击手腕不乱翻了', '截击手腕还没能改掉乱翻', 'vo-03'],
    ['截击拍面已经稳定了', '截击拍面并不稳', 'vo-03'],
    ['放小球不下网了', '放小球还是不过网', 'dr-02'],
    ['放小球不容易挂网了', '放小球还是挂网', 'dr-02'],
    ['比赛被动时不强攻了', '比赛被动时还是强攻', 'tc-01'],
  ]) {
    for (const result of [note(gone), ask(`${gone}，怎么练？`)]) {
      assert.deepEqual(result?.avoid, [card], gone)
      assert.equal(result.card, undefined, gone)
      assert.equal(result.observed, undefined, gone)
    }
    for (const result of [note(ongoing), ask(`${ongoing}，怎么练？`)]) {
      assert.equal(result?.card, card, ongoing)
      assert.ok(result.observed, ongoing)
    }
  }
  assert.deepEqual(ask('二发怎么才能不双误？'), { family: 'sv', card: 'sv-20' })
  assert.deepEqual(ask('二发不双误了还要继续练吗？'), { family: 'sv', avoid: ['sv-20'] })
  assert.deepEqual(note('二发想改掉双误的毛病'), { family: 'sv' })
  assert.deepEqual(note('二发以前老双误，终于不双误了，还是抛球不稳。'),
    { family: 'sv', avoid: ['sv-20'], card: 'sv-01', observed: '抛球不稳' })
  assert.deepEqual(note('二发之前不双误，现在又双误了'), note('二发又双误了'))
})

test('keep distinct serves, court formats, sides and net shots from borrowing each other’s evidence', () => {
  for (const q of ['截击怎么练？', '常规截击怎么练？', '普通截击还要继续吗？']) assert.deepEqual(ask(q), { family: 'vo' })
  assert.deepEqual(ask('二发还要继续吗？'), { family: 'sv' })
  assert.deepEqual(ask('结合我的单打战术笔记，怎么练？'), { family: 'tc' })
  assert.equal(ask('结合我的半截击记录怎么练？').card, 'vo-07')
  assert.equal(ask('结合我截放的笔记，怎么练？').card, 'vo-06')
  assert.equal(ask('放小球落点偏深，怎么练？').card, 'dr-04')
  assert.equal(note('放小球太深了，落到发球区后面').card, 'dr-04')
  assert.equal(ask('截击拍面不稳，还总下网怎么练？').card, 'vo-03')
  for (const text of ['网前截击总下网', '常规截击总打框', '普通截击太深', '一发不敢挥', '一二发都抛球不稳', '一发和二发抛球都飘',
    '单打战术，中路球没人接', '单打和双打战术都急着变直线', '截放太深和半截击打框',
    '半截击和普通截击都打框', '正手截击引拍大，反手截击拍面不稳']) {
    for (const result of [note(text), ask(text + '怎么练？')]) {
      assert.ok(result?.ambiguous, text)
      assert.equal(result.card, undefined, text)
    }
  }
})
