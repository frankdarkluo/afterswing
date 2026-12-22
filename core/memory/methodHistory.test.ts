import assert from 'node:assert/strict'
import { test } from 'node:test'
import { methodCheckIn, revisit, revisitReply } from '../coaching/revisit.ts'
import { offsetDay, type Training, type Turn } from '../training/training.ts'
import { experienceReply } from './experience.ts'
import { methodHistory, methodHolds, methodPaused, methodReply, type MethodMessage } from './methodHistory.ts'
import { personalModel } from './personal.ts'
import { createRallyIndex } from './practiceEvidence.ts'
import { coachRecall } from './recall.ts'

const today = '2026-12-22'
const note = (text: string, date = '2026-12-01', id = date): Training => ({ text, date, id, kind: '自练', blocks: [] })
const user = (text: string): MethodMessage => ({ role: 'user', text })
const heard = '教练建议我接快一发时缩短引拍。'
const plan = '下次我打算在练习时接快一发试试缩短引拍。'
const tried = '我在练习时接快一发，试了缩短引拍。'
const positive = '我在练习时接快一发，试了缩短引拍，感觉更从容。'
const stopped = '练习时接快一发，以后别再推荐缩短引拍了。'
const resume = '我改主意了，练习时接快一发我愿意重新练缩短引拍。'
const topic = '今天我在练习时接快一发又有点赶了'
const alternative = '接快一发还有什么可以试？'
const timeline = (...rows: Training[]) => methodHistory(rows, today)
const history = timeline(note(tried))
const check = (extra: Partial<Parameters<typeof methodCheckIn>[0]> = {}) =>
  methodCheckIn({ history, today, question: topic, ...extra })

test('mentions, intentions, actual attempts and preferences are independent, not votes or a progression', () => {
  const rows = [note(heard, '2026-03-03'), note(plan, '2026-05-10'), note(tried), note(stopped, '2026-12-05'),
    note(positive, '2026-12-10')]
  const h = timeline(...rows.toReversed())
  assert.deepEqual(h.mentions.map(t => t.kind), ['提过', '想试'])
  assert.deepEqual(h.attempts.map(t => [t.kind, t.answered]), [['试过', false], ['试过', true]])
  assert.deepEqual(h.limits.map(t => t.kind), ['搁置'])
  assert.deepEqual(methodHolds(h).map(t => t.card), ['rt-01'])
  assert.match(methodReply(h, '接快一发缩短引拍，我只是听说过还是真的做过？', today)!, /3 月 3 日.*提过.*12 月 10 日.*试过.*放下/)
  assert.match(methodReply(h, '五月我想试哪些练法？', today)!, /5 月 10 日.*想试.*没找到/)
  assert.equal(methodReply(h, alternative, today), undefined)
  assert.equal(personalModel(rows, today).responses.length, 0)
  assert.doesNotMatch(JSON.stringify(h), /教练建议|我打算|更从容/)
})

test('an untried idea is only an option on request, not a prescription or a negative assertion', () => {
  const h = timeline(note(heard))
  assert.match(methodReply(h, alternative, today)!, /提过.*缩短引拍.*还没找到/)
  assert.doesNotMatch(methodReply(h, alternative, today)!, /你没练|你没试|先练|试三球|下组|有效/)
  assert.equal(methodReply(h, alternative, today, new Set(['rt-01'])), undefined)
  let calls = 0
  const blocked = () => { calls++; return new Set(['rt-01']) }
  assert.equal(methodReply(h, topic, today, blocked), undefined)
  assert.equal(methodReply(h, '别读笔记，' + alternative, today, blocked), undefined)
  assert.equal(calls, 0)
  assert.equal(methodReply(h, alternative, today, blocked), undefined)
  assert.equal(calls, 1)
  assert.equal(methodReply(h, '接慢一发还有什么可以试？', today), undefined)
  assert.equal(methodReply(h, alternative, today, undefined, [user(stopped)]), undefined)
  for (const q of [topic, '给我一组练习', '听说缩短引拍有用吗？', '我想试缩短引拍，怎么练？',
    '我以前提过的“缩短引拍”是什么意思？', '我手腕疼，' + alternative, '别查我的球记，' + alternative])
    assert.equal(methodReply(h, q, today), undefined, q)
  for (const s of [heard, plan]) assert.equal(check({ history: timeline(note(s)) }), undefined)
  assert.match(methodReply(timeline(note(plan)), alternative, today)!, /想试.*缩短引拍/)
  assert.match(methodReply(undefined, '以前我只听说过哪些练法？', today)!, /不能查看/)
})

test('rebuild only from authorized, current text and block notes; no legacy, quoted or other-player intentions', () => {
  const row = note(tried)
  const entries = timeline(row, { ...row, rawText: tried, text: '视频 · 1 秒 · ' + tried,
    blocks: [{ category: 'rt', balls: 10, note: heard }] },
    note('教练建议他接快一发缩短引拍。', '2026-12-02'), note(plan, '2026-12-23'), note(positive, '2026-02-29'))
  assert.equal(entries.attempts.length, 0)
  assert.deepEqual(entries.mentions.map(t => t.kind), ['提过'])
  for (const s of ['王宁想试缩短引拍。', '我妈说她不想再练缩短引拍。', '王宁以后不想再练缩短引拍。',
    '我从没说过不想再练缩短引拍。', '我以为自己不想再练缩短引拍。',
    '搭档说：“我想试试缩短引拍。”', '我不确定要不要再练缩短引拍。', '不记这句话，' + stopped,
    '别翻我的笔记，' + tried, '如果接快一发练缩短引拍，我可能会试试。']) {
    assert.deepEqual(timeline(note(s)), timeline(), s)
  }
  assert.deepEqual(timeline(row, { id: row.id, deleted: true } as unknown as Training), timeline())
})

test('a match veto and an actual counted attempt can coexist in one sentence', () => {
  const h = timeline(note('我试了二发前拍两下，发进 7/10，但比赛以后别让我再拍。'))
  const [event] = h.attempts
  assert.ok(event.answered)
  assert.ok(!event.tags.includes('比赛'))
  assert.equal(methodPaused(event, h), false)
  assert.equal(methodPaused({ ...event, tags: ['二发', '拍2下', '比赛'] }, h), true)
  assert.equal(methodPaused({ ...event, tags: ['二发', '拍3下', '比赛'] }, h), false)
  assert.match(methodReply(h, '二发前拍两下，我是真的试过还是只听说过？', today)!, /试过.*二发前拍两下.*比赛.*先放下/)
})

test('a day off expires, a standing refusal survives good results, only an explicit change of mind lifts it', () => {
  const temporary = '今天练习时接快一发，先不练缩短引拍了。'
  assert.equal(methodHolds(timeline(note(temporary, today))).length, 1)
  assert.deepEqual(methodHolds(timeline(note(temporary))), [])
  assert.match(methodReply(history, '暂时不练缩短引拍', today)!, /先不推荐/)
  const stop = note(stopped, '2026-03-02')
  const later = note(resume, '2026-12-18')
  const unchanged = [stop, note(positive), note(positive, '2026-12-15')]
  for (const text of [resume.replace('快一发', '慢一发'), resume.replace('练习时', '比赛时'),
    '我不确定能不能重新练缩短引拍。', '搭档说愿意重新练缩短引拍。', '练习时接快一发，我又试了缩短引拍。']) {
    assert.equal(methodHolds(timeline(...unchanged, note(text, later.date))).length, 1, text)
  }
  for (const same of [[stop, { ...later, date: stop.date }], [{ ...later, date: stop.date }, stop]])
    assert.equal(methodHolds(timeline(...same)).length, 1)
  assert.deepEqual(methodHolds(timeline(...unchanged, later)), [])
  assert.ok(methodHolds(timeline(note('以后别再推荐缩短引拍了。'), later)).length)
  assert.equal(timeline(...unchanged, later).attempts.length, 2)
  const h = timeline(...unchanged)
  assert.deepEqual(methodHolds(h, [user(resume)]), [])
  assert.equal(methodHolds(h, [{ role: 'assistant', text: resume }]).length, 1)
  assert.equal(methodHolds(h).length, 1)
})

test('local recommendation respects reactivation without turning the reopened method into another vote', () => {
  const sessions = [note(positive), note(stopped, '2026-12-05'), note(positive, '2026-12-08')]
  const ask = () => experienceReply({ notes: createRallyIndex(today)(sessions), methods: methodHistory(sessions, today),
    recall: coachRecall(personalModel(sessions, today)) }, today, [], '练习时接快一发还要不要缩短引拍？')?.text
  assert.match(ask()!, /先不重复/)
  sessions.push(note(resume, '2026-12-11'))
  assert.match(ask()!, /沿用/)
  assert.deepEqual(personalModel(sessions, today).strategies, [])
})

test('days 14–90: ask once for a relevant missing outcome, without assuming a result', () => {
  const visit = check()!
  assert.match(visit.ask, /12 月 1 日.*缩短引拍.*感觉.*？$/)
  assert.equal((visit.ask.match(/？/g) ?? []).length, 1)
  assert.doesNotMatch(visit.ask, /成绩|有效|稳了|推荐|有进步/)
  assert.match(visit.key, /^[0-9a-f]{16}$/)
  assert.notEqual(check({ history: timeline(note(tried, '2026-12-01', 'unrelated')) })?.key, visit.key)
  assert.equal(check({ history: timeline(note(tried)), asked: [visit.key] }), undefined)
  for (const d of [0, 13, 14, 21, 90, 91]) {
    const date = offsetDay(today, -d)
    assert.equal(!!check({ history: timeline(note(tried, date)) }), d >= 14 && d <= 90, date)
  }
  const changed = timeline(note(positive))
  assert.equal(changed.attempts[0].key, visit.key)
  assert.equal(check({ history: changed }), undefined)
  assert.equal(check({ history: timeline(note(tried), note(tried, '2026-12-04')), asked: [visit.key] }), undefined)
  assert.equal(check({ history: timeline(note(tried), note(tried, '2026-12-01', 'other')) }), undefined)
})

test('a request, another player or situation, current emotion, or revoked access takes priority without reading history', () => {
  const unreadable = new Proxy(history, { get() { throw Error('unexpected private read') } })
  for (const q of ['王宁练习接快一发还是有点赶', '我朋友练习接快一发还是有点赶', '给我一个口令，' + topic,
    '我手腕疼，' + topic, '这次别记住，' + topic, '别查我的球记，' + topic, '我只想吐槽，' + topic,
    topic + '，下组怎么练？', topic + '，我只想让你听听', '我今天练习时接快一发又进步了！'])
    assert.equal(check({ history: unreadable, question: q }), undefined, q)
  const irrelevant = [topic.replace('快一发', '慢一发'), topic.replace('快一发', '快二发'), topic.replace('练习', '比赛'),
    topic.replace('有点赶了', '双误了'), '最近练习时接快一发', '练习时接快一发又打框了']
  for (const q of irrelevant) assert.equal(check({ question: q }), undefined, q)
  assert.equal(check({ history: undefined }), undefined)
  assert.equal(check({ suspended: true }), undefined)
  assert.equal(check({ plan: { focus: 'serve', revisitOn: '2026-12-19' } }), undefined)
  assert.equal(check({ plan: { focus: 'return', visit: { result: '没做' } } }), undefined)
  assert.equal(check({ blocked: new Set(['rt-01']) }), undefined)
})

test('an existing result or correction closes a loose end; a missing or unrelated goal is not invented', () => {
  for (const tail of ['我感觉没那么赶了。', '回深 6/10。', '挺好。', '还不确定。', '想让回球深一点。', '想找到节奏。']) {
    const h = timeline(note(tried + tail))
    assert.equal(h.attempts.length, 1, tail)
    assert.equal(check({ history: h }), undefined, tail)
  }
  for (const correction of ['更正，昨天接快一发不是我练的，是搭档练的。', '更正，昨天的成绩记错了。'])
    assert.equal(check({ history: timeline(note(tried), note(correction, '2026-12-02')) }), undefined, correction)
  assert.equal(check({ history: timeline(note(tried), note(positive, '2026-12-18')) }), undefined)
  const turn: Turn = { id: 'coach', type: 'coach', date: '2026-11-01', text: '练习接快一发', reply: '',
    reference: { id: 'rt-01', practice: true }, result: '还不确定', respondedOn: '2026-12-15' }
  assert.equal(check({ turns: [turn] }), undefined)
  assert.ok(check({ turns: [{ ...turn, text: '接慢一发' }] }))
  assert.equal(check({ recent: [user('接快一发我试过缩短引拍，没帮助。')] }), undefined)
})

test('a later personal reflection closes only the matching question, without adding an attempt or a vote', () => {
  const later = (text: string) => timeline(note(tried), note(text, '2026-12-05'))
  const result = '我在练习时接快一发，缩短引拍没帮助。'
  for (const text of [result, '上次练习时接快一发缩短引拍，我感觉更从容。']) {
    const h = later(text)
    assert.deepEqual(h, { ...history, attempts: [{ ...history.attempts[0], open: false }] })
    assert.equal(check({ history: h }), undefined)
  }
  for (const text of [result.replace('快', '慢'), result.replace('缩短引拍', '退半步'),
    '王宁在练习时接快一发，缩短引拍没帮助。', '搭档说：' + result, '如果' + result,
    '别记这句，' + result, '我手腕疼，' + result, '只记不分析，' + result])
    assert.ok(check({ history: later(text) }), text)
})

test('muting a question is not a rejection of the drill; a later trial cannot silently unmute it', () => {
  const mute = '练习时接快一发，以后别再提醒我缩短引拍了。'
  const h = timeline(note(mute, '2026-01-01'), note(tried))
  assert.deepEqual(h.limits.map(t => t.kind), ['停问'])
  assert.equal(check({ history: h }), undefined)
  assert.deepEqual(methodHolds(h), [])
  assert.equal(check({ recent: [user('以后别再追问我了。')] }), undefined)
  assert.ok(check({ recent: [user('以后别再追问我二发了。')] }))
  for (const text of ['关于缩短引拍，以后别再问我了。', '拜托别再问我了。', '以后别再追问我了，可以吗？']) {
    assert.match(methodReply(history, text, today)!, /不再追问/)
    assert.equal(check({ recent: [user(text)] }), undefined)
    assert.equal(check({ history: timeline(note(tried), note(text, '2026-12-05')) }), undefined)
  }
  for (const text of ['如果别再问我了，可以吗？', '王宁说以后别再问我了，可以吗？', '关于退半步，以后别再问我了。'])
    assert.ok(check({ recent: [user(text)] }), text)
  const open = timeline(note(mute, '2026-01-01'), note(tried), note('练习时接快一发，可以继续问我缩短引拍了。', '2026-12-10'))
  assert.ok(check({ history: open }))
  const plan = { focus: 'backhand' as const, revisitOn: '2026-12-18' }
  assert.deepEqual(revisit({ plan, sessions: [], question: '反手又有点赶', today,
    history: timeline(note('反手以后别再追问我了。')) }), {})
})

test('a keyed answer resolves only its own action, including methods without a card', () => {
  const h = timeline(note('练习时我试了二发前拍两下。'))
  const q = '今天练习时二发又双误了'
  const visit = check({ history: h, question: q })!
  assert.equal(visit.offer, undefined)
  const recent: MethodMessage[] = [user(q), { role: 'assistant', text: visit.ask, checkIn: { key: visit.key } }]
  const objection = '试了，我不想再练这招。'
  assert.match(methodReply(h, objection, today, undefined, recent)!, /先不推荐/)
  assert.equal(methodPaused(h.attempts[0], h, [...recent, user(objection)]), true)
  assert.equal(methodPaused(h.attempts[0], h, [...recent, user('别再追问我了。')]), false)
  assert.equal(methodPaused(h.attempts[0], h, [...recent, user('比赛时我不想再练这招。')]), false)
  assert.equal(methodPaused(h.attempts[0], h, [...recent, user('换个话题'), user(objection)]), false)
  assert.equal(methodPaused(h.attempts[0], timeline(), [...recent, user(objection)]), false)
})

test('short replies are not ratings, and liking the result does not invite another recommendation', () => {
  const visit = check()!
  const recent: MethodMessage[] = [user(topic), { role: 'assistant', text: visit.ask, checkIn: visit }]
  const boundary = '有帮助，但是我以后不想再练这招了'
  assert.match(methodReply(history, boundary, today, undefined, recent)!, /帮上忙.*不推荐/)
  for (const q of [boundary, '不想再练缩短引拍']) {
    const holds = methodHolds(history, [...recent, user(q)])
    assert.deepEqual(holds.map(t => t.card), ['rt-01'])
    assert.deepEqual(holds[0].tags, history.attempts[0].tags)
  }
  for (const q of ['感觉一般', '没数', '说不好', '没感觉', '我在练习时接快一发缩短引拍，没感觉。'])
    assert.match(revisitReply(q, true)!, /不急着下结论/)
  assert.match(revisitReply('那次挺管用。', true)!, /不错/)
  assert.match(revisitReply('第三回合接回五个', true)!, /不凭.*数字/)
  assert.equal(revisitReply('第三回合接回五个'), undefined)
  for (const q of ['别留这句，第三回合接回五个', '教练觉得那组挺有用。', '我手腕疼，没感觉', '第三回合接回五个，怎么练？'])
    assert.equal(revisitReply(q, true), undefined, q)
  assert.deepEqual(history.limits, [])
})

test('an unfamiliar named exercise is evidence of a name, not a reason to suggest or prompt it', () => {
  const h = timeline(note('我在练习时试了「兔子跳」。'))
  assert.match(methodReply(h, '我试过「兔子跳」还是只听说过？', today)!, /12 月 1 日.*试过.*兔子跳/)
  assert.doesNotMatch(methodReply(h, '我试过「风火轮」还是只听说过？', today)!, /兔子跳/)
  assert.equal(methodReply(h, '还有什么练法可以试？', today), undefined)
  assert.equal(check({ history: h }), undefined)
})

test('named exercises keep their own history without inventing a card or another player’s preference', () => {
  const rows = ['我听说过「小门」。', '我想试试「小门」。', '我试过「小门」，感觉挺稳。',
    '我以后不想再练「小门」了。', '我试过「木桶」。', '搭档说：“我愿意重新练小门。”']
    .map((text, i) => note(text, `2026-12-${11 + i}`))
  const h = timeline(...rows)
  assert.deepEqual(h.mentions.map(t => t.kind), ['提过', '想试'])
  assert.match(methodReply(h, '我试过「小门」还是只听说过？', today)!, /11 日.*提过.*13 日.*试过.*14 日.*放下/)
  assert.doesNotMatch(methodReply(h, '我搁置过「木桶」吗？', today)!, /小门|先放下/)
  assert.deepEqual(methodHolds(h), [])
  assert.equal(methodReply(timeline(rows[1]), '还有什么练法可以试？', today), undefined)
  assert.deepEqual(timeline(...rows, note('我愿意重新练「小门」。', '2026-12-17')).limits, [])
})
