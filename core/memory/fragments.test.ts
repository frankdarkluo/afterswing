import assert from 'node:assert/strict'
import { test } from 'node:test'
import { privateLookup } from '../coaching/grounding.ts'
import type { Training } from '../training/training.ts'
import { diaryReply } from './diary.ts'
import { evidenceWindow, verifyProposal } from './proposals.ts'

const today = '2026-12-22'
const entry = (text: string, day = 17, id = `${day}`): Training =>
  ({ id, date: `2026-12-${day}`, kind: '自练', text, blocks: [] })
const ask = (rows: Training[], q: string, ...picks: number[]) =>
  verifyProposal(evidenceWindow(rows, today, q)!, q, today, 'locate', picks)!
const rate = '我上次二发的发进率是多少？'
const visit = entry('我在硬地练了二发，发进 7/10，感觉很轻松。')

test('each assertion has original offsets, even after a quoted player and a repeated outcome', () => {
  const text = '🎾 球友说：“我练了截击，进界 6/10。”我在网前练了截击，教练在底线给我喂慢球，想把落点打深一点，我感觉没那么赶，进界 6/10。轮到小军，进界 9/10。'
  const q = '上次我练截击，教练怎么喂球的？我什么感觉，进界几个？'
  const res = ask([entry(text)], q, 1)
  assert.equal(res.sources.length, 1)
  const [{ fragments, feeling, goal, count }] = res.sources
  assert.equal(feeling, '我感觉没那么赶')
  assert.equal(goal, '回深')
  assert.deepEqual(count, { metric: '进界', hits: 6, total: 10 })
  assert.equal(fragments.result![0].start, text.lastIndexOf('进界 6/10'))
  assert.equal(fragments.subject![0].text, '我')
  assert.equal(Object.keys(fragments).length, 6)
  for (const spans of Object.values(fragments)) for (const part of spans)
    assert.equal(text.slice(part.start, part.end), part.text)
  assert.doesNotMatch(JSON.stringify(res), /小军|9\/10|球友|prose|blocks/)
  assert.equal(diaryReply([entry(text)], today, q), res.text)
})

test('no training fact can come from a spectator, a wish, hearsay, or a different day', () => {
  for (const text of ['我儿子二发，10个进了7个。', '我给女儿记了二发，十个进了七个。', '我还没打过二发。',
    '昨天，我练了二发，10个进7个。', '明天，我练二发，10个进7个。', '假如我练二发，发进7/10呢？',
    '我在场边看同事练了二发，发进7/10。', '我准备下回练二发，目标是7/10。', '教练说：我练二发，发进7/10。']) {
    assert.deepEqual(ask([entry(text)], rate, 1).sources, [], text)
    assert.doesNotMatch(diaryReply([entry(text)], today, rate)!, /7\/10|七个|70%|你试了/, text)
  }
  assert.deepEqual(ask([visit], '我儿子上次二发的发进率是多少？', 1).sources, [])
})

test('a disputed score does not invalidate the movement, license a guess, or surface in the metadata', () => {
  for (const end of ['，才算合格', '，是队友的数据', '，发进数是搭档的成绩', ' 只是目标', '，命中数记错了']) {
    const text = `我练了二发，感觉很轻松，发进7/10${end}。`
    const res = ask([entry(text)], rate, 1)
    assert.equal(res.status, 'partial', text)
    assert.match(res.text, /练了二发.*轻松/, text)
    assert.doesNotMatch(JSON.stringify(res), /7\/10|70%|队友|搭档/, text)
    assert.equal(res.sources[0].fragments.result, undefined)
  }
  const correction = entry('昨天二发的数字记错了，应该是进了3个。今天我练了正手。', 18)
  const fixed = ask([visit, correction], rate, 1)
  assert.equal(fixed.sources[0].corrected, true)
  assert.doesNotMatch(fixed.text, /7\/10|3个|70%/)
  assert.deepEqual(ask([visit, entry('更正：12月17日二发是队友的，不是我的。', 17, 'edit')], rate, 1).sources, [])
  assert.match(ask([visit, entry('昨天正手数字记错了。', 18)], rate, 1).text, /70%/)
})

test('a new player, group, method, quote or block interrupts attribution; same-day unrelated notes do not', () => {
  for (const next of ['轮到王宁，', '第二组，', '后来换成了另一组，', '接下来我练正手，', '搭档说：', '改练了一发，']) {
    const text = `我练了二发，感觉轻松。${next}发进9/10。`
    const res = ask([entry(text), entry('练了反手。', 17, 'other')], rate, 1)
    assert.match(res.text, /练了二发.*轻松/, next)
    assert.doesNotMatch(JSON.stringify(res), /9\/10|90%/, next)
  }
  const long = { ...entry('今天上课。'.repeat(26) + '我练了二发。'), blocks: [{ category: 'sv', balls: 10, note: '发进9/10。' }] }
  assert.equal(evidenceWindow([long], today, rate)!.packet.length, 0)
  const reply = diaryReply([long], today, rate)!
  assert.match(reply, /练了二发/)
  assert.doesNotMatch(reply, /9\/10|90%/)
  assert.doesNotMatch(diaryReply([{ ...long, text: long.text + '别留这段。' }], today, rate)!, /练了二发/)
})

test('equipment or feed changes allow a factual delta, not a conclusion about what worked', () => {
  const a = entry('我练了双反直线，球机开快档，进框4/10。')
  const b = entry('我练了双反直线，球机开慢档，进框7/10。', 21)
  const q = '两次练双反直线，进框多了几个？能确定是练法有用吗？'
  const res = ask([b, a], q, 2, 1)
  assert.equal(res.comparison, 'changed')
  assert.match(res.text, /快档.*4\/10.*慢档.*7\/10.*多了 3 个.*变了.*不能.*原因/)
  assert.doesNotMatch(res.text, /进步|更有效|证明/)
  assert.equal(diaryReply([b, a], today, q), res.text)
  assert.deepEqual(ask([a, b], '我练双反直线开慢档时，进框几个？', 1).sources, [])
  assert.ok(privateLookup(q))
})

test('the unit, target, denominator and serve have separate gates before arithmetic', () => {
  const q = '前后两次我二发发进率差多少？'
  for (const [a, b, question] of [
    ['我练二发，发进了7个。', '我练二发，发进6/10。', q],
    ['我练二发，发进7/10，只算外角。', '我练二发，发进6/10，只算内角。', q],
    ['我在室内练一发，发进7/10。', '我在室外练二发，发进6/10。', '前后两次我发球发进率差多少？'],
    ['我练正手，目标是进左框，命中7/10。', '我练正手，目标是进右框，命中8/10。', '我两次练正手，命中率差多少？'],
  ]) {
    const res = ask([entry(a), entry(b, 18)], question, 1, 2)
    assert.equal(res.comparison, 'unavailable', a)
    assert.doesNotMatch(res.text, /百分|%|多了|少了/, a)
  }
  for (const text of ['我发了10个二发，进了7个。', '我二发练了十个，进了七个。', '我练了二发发进7/10。'])
    assert.match(ask([entry(text)], rate, 1).text, /70%/, text)
  assert.doesNotMatch(ask([entry('我练了正手，过网7/10。')], '我上次正手下网率多少？', 1).text, /%/)
})

test('a practice nickname stays literal and scoped to its owner and occurrence', () => {
  const notes = [entry('我在红土上练正手，试了“转钥匙”，感觉有点别扭。'),
    entry('小李试了“转钥匙”，发进了8个。', 19), entry('我在硬地练反手，试了“转钥匙”，手感顺了。', 21)]
  const q = '我在红土上试过“转钥匙”吗？当时什么感觉？'
  const reply = ask(notes, q, 1)
  assert.match(reply.text, /红土.*正手.*转钥匙.*别扭/)
  assert.doesNotMatch(reply.text, /反手|发进|手腕|说明|更有效/)
  for (const i of [2, 3]) assert.deepEqual(ask(notes, q, i).sources, [])
  assert.equal(diaryReply(notes, today, q), reply.text)
})

test('the first and most recent lookup cannot recover a disallowed actor, threshold or retracted figure', () => {
  for (const when of ['第一次', '上次']) {
    const q = `我${when}二发发进了几个？`
    for (const text of ['我给女儿记了二发，10个进了7个。', '我准备，我练了二发，发进7/10。',
      '我练了二发，发进7/10，才算合格。', '我练了二发，感觉轻松。王宁也打了一筐，发进7/10。',
      '我练了二发，发进7个。刚才写的是王宁的数字。', '我练二发，发进7/10。这个数据后来发现记反了。']) {
      assert.doesNotMatch(diaryReply([entry(text)], today, q)!, /7\/10|7 个|70%/, text)
    }
    const text = '我二发前拍了两下，发进了7/10，感觉还挺稳，那个数字后来记错了。'
    const reply = diaryReply([entry(text)], today, `我${when}二发前拍两下，发进几个，手感呢？`)!
    assert.match(reply, /拍两下.*挺稳.*更正/)
    assert.doesNotMatch(reply, /7\/10/)
  }
  assert.ok(privateLookup('我二发发进率是多少？'))
  assert.match(diaryReply([visit], today, '我二发发进率是多少？')!, /70%/)
})

test('negative or corrected clauses leave unrelated claims usable, without leaking disputed spans', () => {
  const rows = [entry('我没练正手，我练了二发，发进7/10。后来我试了正手，回深5/10。更正：正手数字记错了。')]
  assert.match(ask(rows, rate, 1).text, /70%/)
  assert.doesNotMatch(ask(rows, '上次正手回深几个？', 1).text, /5\/10/)
  const corrected = ask([entry('我练了二发10个，进了7个。数字记错了。')], rate, 1)
  assert.match(corrected.text, /练了二发.*更正/)
  assert.doesNotMatch(JSON.stringify(corrected.sources), /10个|7个|70%/)
  const feeling = ask([entry('我练了二发，发进7/10，感觉很轻松。那是王宁的感受。')], rate, 1)
  assert.match(feeling.text, /70%/)
  assert.doesNotMatch(JSON.stringify(feeling.sources), /轻松|王宁/)
})

test('the local comparison uses only the two named days, and sees both a new drill and a change in feed', () => {
  const a = entry('我照平时的节奏打双反直线，发球机开快档，10球里4球进框。')
  const b = entry('我试着球一过网就转肩打双反直线，这组机器用慢档，10个进框7个。', 21)
  const reply = diaryReply([a, b], today, '双反直线改成早点转肩那组，多进了几个？能说都是早转肩的功劳吗？')!
  assert.match(reply, /快档.*慢档.*多了 3 个.*条件也变了.*不能.*原因/)
  const other = { ...entry('', 18), get text(): string { return assert.fail('read a third day') } }
  const q = '12月17日和12月21日，我二发的发进率差多少个百分点？'
  const left = entry('我练了二发，发进4/10，只算外角。')
  const right = entry('我练了二发，发进7/10，只算内角。', 21)
  const incomparable = diaryReply([left, other, right], today, q)!
  assert.match(incomparable, /4\/10.*7\/10.*不能直接比较/)
  assert.doesNotMatch(incomparable, /百分点|%/)
})

test('a rally length is a direct report, not a rate or a count of successes', () => {
  const a = entry('我在硬地练了反手斜线，最长连了9拍。')
  const b = entry('我在硬地练了反手斜线，最多连着打进12拍。', 18)
  const res = ask([a, b], '两次我练反手斜线，最长各连了几拍？', 1, 2)
  assert.match(res.text, /9拍.*12拍/)
  assert.ok(res.sources.every(s => !s.count && s.fragments.result?.length))
  assert.doesNotMatch(ask([a, b], '两次我练反手斜线，进界率差多少？', 1, 2).text, /%|百分点/)
})
