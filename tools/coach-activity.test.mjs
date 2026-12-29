import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityClarification, activityReply, isServeLookup } from '../core/training/activity.ts'
import { feedbackWindow } from '../core/training/dates.ts'

const today = '2026-12-18' // Friday, dates are the player's local calendar days.
const block = (category, balls, hits, tag, method = '喂球') => ({ category, balls, hits, method, tag, note: 'private-block' })
const row = (date, minutes, ...blocks) => ({
  id: `private-${date}`, date, kind: '自练', minutes, blocks, text: 'private-note 写过截击 500 球',
  rawText: 'private-raw', partner: 'private-name', place: 'private-court', rival: 'private-opponent',
})
const sessions = [
  row('2026-12-19', 120, block('vo', 900, 850)), // Future records aren't evidence of practice.
  row('2026-12-14', 50, block('vo', 10, 7, 'vo.backhand'), block('dr', 12, 0, 'dr.forehand')),
  row('2026-12-17', undefined, block('vo', 10, 9, 'vo.backhand'), block('vo', 8)),
  row('2026-12-17', 30, block('bh', 30, 21, 'bh.two_handed', '对墙'), block('vo', 20, 10, 'vo.half_volley', '发球机')),
  row('2026-12-13', 25, block('sv', 24, 22), block('vo', 20, 6, 'vo.backhand')),
  row('2026-12-12', 15, block('dr', 10, 8, 'dr.backhand')),
  row('2026-12-11', 60, block('vo', 40, 14, 'vo.drop_volley')),
]
const history = (...questions) => questions.flatMap((text) => [
  { role: 'user', text }, { role: 'assistant', text: 'private-answer 练了9999分钟，正手9999球' },
])
const ask = (q, ...previous) => activityReply(sessions, today, history(...previous), q)

test('feedback uses the same local calendar as the training log; a missing date is not an unsupported one', () => {
  assert.deepEqual(feedbackWindow('上个月我试过什么？', '2024-03-01'), { start: '2024-02-01', end: '2024-02-29' })
  assert.deepEqual(feedbackWindow('上个星期的反馈', '2026-01-05'), { start: '2025-12-29', end: '2026-01-04' })
  assert.deepEqual(feedbackWindow('过去 7 天', today), { start: '2026-12-12', end: today })
  assert.deepEqual(feedbackWindow('这周二发的练法呢？', today), { start: '2026-12-14', end: today })
  for (const q of ['上周三', '上上个月', '最近一个月', '上周和本周', '前几天', '昨天之前', '去年'])
    assert.equal(feedbackWindow(q, today), 'unsupported', q)
  for (const q of ['以前呢？', '上次呢？', '哪两天？', '后来呢？']) assert.equal(feedbackWindow(q, today), undefined, q)
})

test('weekly summaries separate days from records and distinguish partial minutes from zero', () => {
  const q = '我这周练了多久？'
  assert.match(ask(q), /80 分钟.*1 条.*时长/)
  assert.match(ask('本周我一共上场几次？'), /3 条.*2 天/)
  assert.match(ask('我这周上了几次场？'), /3 条.*2 天/)
  assert.match(ask('本周我打了几场比赛？'), /还没有比赛记录/)
  assert.match(ask('那上周呢？', q), /上周.*100 分钟/)
  assert.match(ask('过去七天累计练了多长时间？'), /120 分钟/)
  assert.match(ask('昨天打球打了几分钟？'), /30 分钟.*1 条/)
  assert.match(ask('我最近一次打球是哪天？'), /2026-12-17/)
  assert.match(ask('我上次练放小球是什么时候？'), /2026-12-14/)
  const missing = activityReply([row(today)], today, [], q)
  assert.match(missing, /没.*时长/)
  assert.doesNotMatch(missing, /0 分钟/)
  assert.match(ask('我今天打了几次球？'), /没有.*记录/)
})

test('calendar months include leap day and year rollover, but not future rows or adjacent weekly samples', () => {
  const rows = ['2023-12-01', '2023-12-31', '2024-01-01', '2024-01-31', '2024-02-01',
    '2024-02-29', '2024-03-01', '2024-03-02'].map((date, i) =>
    row(date, i + 1, block('vo', 20, i + 1, 'vo.half_volley')))
  const recap = (q, ...prior) => activityReply(rows, '2024-03-01', history(...prior), q)
  const q = '我这个月半截击练了几球？'
  assert.match(recap(q), /本月.*半截击.*20 球/)
  assert.match(recap('那上个月呢？', q), /上月.*半截击.*40 球/)
  assert.match(recap('上个月都练了什么？'), /上月.*半截击 40 球/s)
  assert.match(recap('本月练了多久？'), /本月.*7 分钟/)
  assert.match(recap('上个月半截击进球率是多少？'), /2024-02-26.*6\/20.*2024-01-29.*5\/20/s)
  assert.match(activityReply(rows, '2024-01-01', [], '上月训练多久？'), /上月.*3 分钟/)
  assert.match(activityReply(undefined, today, history(q), '那上个月呢？'), /开启对话记忆/)
})

test('unsupported time ranges or compound training log requests ask for a narrower scope on device', () => {
  for (const q of ['我最近一个月打了多少球？', '过去一个月一共练了多久？', '上个月十五号练了几球？',
    '上月8日打了多久？', '上个月某天练了几球？', '上个月的最后一天练了什么？', '上上个月我练了几次？', '上周三练了几球？',
    '我今年总共练了几次？', '最近30天的截击命中率是多少？', '本月和上月都练了哪几项？',
    '去年我记过哪些分项？', '本周半截击和放小球练了几球？', '上周发球和截击各练了多少球？', '这周喂球和对墙共打了几球？']) {
    assert.equal(ask(q), undefined, q)
    assert.match(activityClarification(q), /一个.*时段.*一项.*[？?]$/, q)
  }
  for (const q of ['我这个月练了几次？', '本月进球率是多少？', '我最近练了什么？', '那上个月呢？',
    '上个月我练了什么有效的方法？', '昨天打了几次电话？', '最近一个月我打了几次电话？',
    '我每周练习几次？', '上个月一般一周练了几次？', '最近一个月应该练几球？', '明天练了几球比较好？',
    '上周发球和截击分别怎么练？', '以前有哪些练法有帮助？', '上个月三号练了几球后手腕痛',
    '只记录：上月3号打了几球', '上个月3号练了几球才合适？', '这个月我练几球？'])
    assert.equal(activityClarification(q), undefined, q)
})

test('a training recap lists only recorded exercises on the latest day or requested period', () => {
  const latest = ask('我最近一次都练了哪几项？')
  assert.match(latest, /2026-12-17 当天.*双反 30 球.*半截击 20 球.*反手截击 10 球.*截击（未细分） 8 球/s)
  assert.equal(ask('我上次打了些什么？'), latest)
  assert.doesNotMatch(latest, /正手放小球|private-|500|900|分钟/)
  const q = '我本周都练了什么？'
  const week = ask(q)
  assert.match(week, /本周.*反手截击 20 球.*正手放小球 12 球.*另有 1 项/s)
  assert.doesNotMatch(week, /未细分|private-|500|900|分钟/)
  const earlier = ask('那上周呢？', q)
  assert.equal(earlier, ask('我上周练了哪些项目？'))
  assert.match(earlier, /上周.*截击放小球 40 球.*反手放小球 10 球/s)
  assert.match(ask('最近 7 天练了什么？'), /过去 7 天.*反手截击 40 球/s)
  assert.match(ask('那半截击呢？', q), /半截击 20 球/)
})

test('a recap respects revoked access, deleted and incomplete logs without reading the note', () => {
  const q = '上次练了什么？'
  assert.match(activityReply(undefined, today, [], q), /开启对话记忆/)
  assert.match(activityReply(undefined, today, history(q), '那上周呢？'), /开启对话记忆/)
  assert.match(activityReply(sessions.filter((s) => s.date !== '2026-12-17'), today, [], q), /2026-12-14.*正手放小球 12 球/s)
  assert.match(activityReply([], today, [], q), /还没有训练记录/)
  const unstructured = activityReply([row(today, 80)], today, [], q)
  assert.match(unstructured, /没有.*分项/)
  assert.doesNotMatch(unstructured, /private-|截击|球|80/)
  const partial = activityReply([...sessions, row(today, 80)], today, [], '这周打了些什么？')
  assert.match(partial, /另有 1 条.*没.*分项/)
  assert.doesNotMatch(partial, /private-|500|分钟/)
})

test('structured exercise blocks, not mentions, answer scoped follow-ups without reusing private text', () => {
  const q = '过去 7 天一共练了几球？'
  assert.match(ask(q), /144 球/)
  assert.match(ask('截击呢？', q), /68 球/)
  assert.match(ask('进了多少球？', q, '截击呢？'), /32 球.*8 球.*没/)
  assert.match(ask('那上周呢？', q, '截击呢？'), /60 球/)
  assert.match(ask('上周发球练了几球？'), /24 球/)
  assert.match(ask('上周二发练了几球？'), /不能单独统计/)
  assert.match(ask('那放小球呢？', q, '截击呢？'), /22 球/)
  assert.match(ask('我本周的放小球进了多少球？'), /进了 0 球/)
  assert.match(ask('我这周练了几球反手？'), /30 球/)
  assert.match(ask('这周反手截击练了几球？'), /20 球/)
  assert.match(ask('上周截击放小球练了多少球？'), /40 球/)
  assert.match(ask('本周半截击练了几球？'), /20 球/)
  assert.match(ask('上周截击练了多久？'), /整场.*不能|不能.*整场/)
  const absent = activityReply([row(today, 45)], today, [], '我今天截击打了多少球？')
  assert.match(absent, /没/)
  assert.doesNotMatch(absent, /500|0 球|private-/)
  assert.doesNotMatch(ask('进球率呢？', q, '截击呢？'), /9999|private-/)
})

test('net aliases pick a recorded motion, not every volley or groundstroke drop', () => {
  const rows = [row(today, 45,
    block('vo', 50, 25, 'vo.forehand'), block('vo', 20, 18, 'vo.half_volley', '发球机'),
    block('vo', 30, 18, 'vo.drop_volley'), block('dr', 22, 8, 'dr.backhand'))]
  const count = (q, ...previous) => activityReply(rows, today, history(...previous), q)
  for (const name of ['截击放短', '网前放短', '网前放小球', '截击放小球', '截放小球', '截放', '上网放短'])
    assert.match(count(`本周${name}打了几球？`), /截击放小球.*30 球/, name)
  assert.match(count('本周半凌空打了几球？'), /半截击.*20 球/)
  assert.match(count('那半截呢？', '本周截击放短打了几球？'), /半截击.*20 球/)
  assert.match(count('那截放小球呢？', '本周半截打了几球？'), /截击放小球.*30 球/)
  assert.match(count('本周发球机喂球的半截击进球率呢？'), /发球机.*90%/)
  assert.match(count('本周反手放短练了几球？'), /反手放小球.*22 球/)
  assert.match(count('本周反手截击放小球练了几球？'), /截击放小球.*不分正反手/)
  assert.match(count('那正手呢？', '本周半截击练了几球？'), /半截击.*不分正反手/)
  assert.match(count('那昨天呢？', '本周反手半截击练了几球？'), /半截击.*不分正反手/)
})

test('a short change of side preserves the shot, feed and dates until explicitly changed', () => {
  const q = '本周喂球的正手截击练了几球？'
  assert.match(ask('那反手呢？', q), /反手截击.*喂球.*20 球/)
  assert.match(ask('那上周呢？', q, '那反手呢？'), /上周.*反手截击.*喂球.*20 球/)
  assert.match(ask('那上周的反手呢？', q), /上周.*反手截击.*喂球.*20 球/)
  assert.match(ask('那正手呢？', '这周放小球打了几球？'), /正手放小球.*12 球/)
  assert.match(ask('那反手呢？', '上周正手放短练了几球？'), /反手放小球.*10 球/)
  assert.match(ask('那反手练了几球？', '本周正手练了几球？'), /反手.*30 球/)
  assert.match(ask('上周放小球打了几球？', q), /放小球.*10 球/)
  assert.match(ask('那上周呢？', '本周一发和二发练了几球？'), /没有.*一发和二发/)
})

test('rates need 20 scored balls in the same calendar week, tag and feed', () => {
  const q = '过去 7 天截击的命中率是多少？'
  const reply = ask(q)
  assert.match(reply, /反手截击.*喂球.*80%/)
  assert.match(reply, /反手截击.*喂球.*30%/)
  assert.match(reply, /半截击.*发球机.*50%/)
  assert.match(reply, /2026-12-07/)
  assert.match(reply, /2026-12-14/)
  const sparse = [
    row('2026-12-13', 30, block('vo', 10, 7)),
    row('2026-12-14', 30, block('vo', 10, 7), block('vo', 20), block('vo', 10, 8, 'vo.forehand'),
      block('vo', 10, 4, undefined, '发球机'), block('vo', 30, 10, undefined, '其他')),
  ]
  const withheld = activityReply(sparse, today, [], q)
  assert.doesNotMatch(withheld, /%/)
  assert.match(withheld, /20 球/)
  assert.match(activityReply([row(today, 20, block('dr', 25))], today, [], '今天放小球进了几个？'), /没.*进球/)
})

test('实发进界率只加同项同情境的统计样本；零进界和未统计分开，不借抛球、接发或旧目标', () => {
  const sample = { category: 'sv', tag: 'sv.first_second', serve: '二发', balls: 10, hits: 7 }
  const other = row(today, 30, block('sv', 30, 15, 'sv.toss'), block('sv', 30, 12), block('rt', 30, 21, 'rt.second'))
  const uncounted = row(today, 20, { ...sample, balls: 20, hits: undefined })
  const current = [other, uncounted, row(today, 15, sample)]
  const zero = row('2026-12-16', 10, { ...sample, balls: 5, hits: 0 })
  const weekly = '本周二发进界率多少？'
  for (const question of [weekly, '今天二发进界率多少？', '这周发球入界率是多少？']) {
    const result = activityReply(current, today, [], question)
    assert.match(result, /7\/10（70%）/)
    assert.doesNotMatch(result, /7\/30|15\/30|12\/30|21\/30|抛球|接发/)
    assert.match(activityReply([other, uncounted], today, [], question), /没.*统计/)
  }
  assert.match(activityReply([other], today, [], '今天发球进界率多少？'), /没.*统计/)
  assert.match(activityReply([zero], today, [], weekly), /0\/5（0%）/)
  assert.match(activityReply([...current, zero], today, [], weekly), /7\/15（46.7%）/)
  assert.match(activityReply([...current, zero], today, history(weekly), '那今天呢？'), /7\/10（70%）/)
  assert.doesNotMatch(activityReply([row(today, 20, { ...sample, method: '自练' })], today, [], '本周二发命中率多少？'), /%/)
})

test('一发、二发、未区分与实际情境分别计数，不把整场自练推断为每组实际条件', () => {
  const second = { category: 'sv', tag: 'sv.first_second', serve: '二发', balls: 10, hits: 7 }
  const mixed = row(today, 40, second, { ...second, match: true, hits: 5 },
    { ...second, method: '自练', hits: 9 }, { ...second, serve: '一发', hits: 6 }, { ...second, serve: '未区分', hits: 4 })
  const ask = question => activityReply([mixed], today, [], question)
  const all = ask('本周发球进界率多少？')
  assert.match(all, /情境未记.*7\/10/)
  assert.match(all, /比赛.*5\/10/)
  assert.match(all, /自练.*9\/10/)
  assert.match(all, /一发.*6\/10/)
  assert.match(all, /未区分.*4\/10/)
  assert.doesNotMatch(ask('本周一二发进界率多少？'), /4\/10/)
  assert.match(ask('本周比赛二发进界率？'), /5\/10/)
  assert.doesNotMatch(ask('本周比赛二发进界率？'), /7\/10|9\/10|4\/10|6\/10/)
  assert.match(ask('今天自练二发进界率？'), /9\/10/)
  assert.doesNotMatch(ask('今天自练二发进界率？'), /7\/10|5\/10|4\/10|6\/10/)
})

test('本机进界率查阅服从授权、明确拒绝和日历选篇边界', () => {
  const q = '本周二发进界率多少？'
  const entries = [row(today, 10, { category: 'sv', serve: '二发', balls: 10, hits: 7 })]
  assert.ok(isServeLookup([], q))
  assert.ok(isServeLookup(history(q), '那上周呢？'))
  for (const wording of ['今天实发进界率？', '本周 二发进 界率 多少？', '今天二发进界率如何？']) {
    assert.ok(isServeLookup([], wording), wording)
    assert.match(activityReply(entries, today, [], wording), /7\/10/)
  }
  const bare = '我的二发进界率多少？'
  assert.ok(isServeLookup([], bare))
  assert.match(activityReply(entries, today, [], bare), /哪段时间/)
  assert.match(activityReply(entries, today, history(bare), '本周'), /7\/10/)
  for (const other of ['本周接二发进界率多少？', '本周二发命中率？', '本周二发进界率怎么提高？', '昨天上旋发球练了几球？',
    '昨天我试过提前蹬地，这组二发进界率呢？', '这周二发进界率的原话？'])
    assert.equal(isServeLookup([], other), false, other)
  assert.match(activityReply(undefined, today, [], q), /开启对话记忆/)
  for (const prefix of ['别查我的笔记。', '请不要记录。', '只记录：', '我的手腕疼。']) {
    assert.equal(isServeLookup([], prefix + q), false)
    assert.equal(activityReply(entries, today, [], prefix + q), undefined)
  }
  const ids = ['first', 'second']
  for (const reply of [activityReply(entries, today, [], q, ids),
    activityReply(entries, today, [{ role: 'assistant', text: '', privateRead: true, calendarIds: ids }], q)]) {
    assert.match(reply, /两篇|日历/)
    assert.doesNotMatch(reply, /7\/10|70%|private-/)
  }
})

test('revocation, fresh data and unrelated turns break stale answers; training questions stay with the coach', () => {
  const h = history('这周练了几球？', '那截击呢？')
  assert.match(activityReply(undefined, today, h, '那上周呢？'), /开启对话记忆/)
  assert.match(activityReply([], today, h, '那上周呢？'), /没有/)
  assert.equal(ask('那上周呢？', '这周练了几球？', '正手怎么练？'), undefined)
  for (const q of ['我平时一周打几次球？', '我每周打几次？', '明天应该练多久？', '今天打几球比较好？',
    '上周发球练了几球之后肩膀痛', '只记录：今天打了几球', '我上次试了什么？', '上次没帮助的练法有哪些？',
    '上周我纠正了哪条建议？', '截击要怎么练？', '今天训练目标是什么？', '这周天气怎么样？', '下次打球是哪天？',
    '上周三练了几球？', '过去一个月一共练了多久？', '昨天打了几次电话？',
    '今年总共练了几次？', '这两周一共练了几球？', '本周周末练了几次？', '上周和本周一共打了几球？',
    '本周半截击和放小球练了几球？', '上周发球和截击各练了多少球？', '这周喂球和对墙共打了几球？', '本周正反手放小球打了几球？',
    '那今天练啥？', '那截击怎么打？', '那半截击的握拍呢？', '那反手如何发力？',
    '我最近练了什么？', '我上次试了什么？', '上次练了什么有效的练法？', '这周应该练什么？', '我本周练什么？',
    '上周和本周都练了什么？', '上次和昨天练了什么？', '本周上次练了些什么？', '上周发球和截击练了什么？',
    '只记录上次练了什么', '上次练了什么？现在手腕痛', '本周谁陪我练了什么？']) {
    assert.equal(activityReply(sessions, today, h, q), undefined, q)
  }
})
