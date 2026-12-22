import assert from 'node:assert/strict'
import test from 'node:test'
import { createRehearsal } from '../backend/local/harness.mjs'
import { languageHabits, languageView } from '../core/memory/language.ts'
import { offsetDay } from '../core/training/training.ts'
import { experiment } from './coach-harness.mjs'

const today = '2026-12-21'
const turn = (question, mode = 'recall') => ({ question, mode, today, source: 'synthetic' })
const note = (day, text) => ({ date: offsetDay(today, -day), id: `internal-${day}`, text, kind: '自练', blocks: [] })
const answer = value => ({ id }) => ({ id, ended: true, raw: JSON.stringify(value) })
const first = note(7, '我接快一发试了缩短引拍，接回4/10。')
const second = note(2, '我接快一发又试了缩短引拍，接回8/10。')
const question = turn('接快一发缩短引拍，两次接回比例差多少？')
function host(sessions, value) {
  const state = { sessions }
  return createRehearsal({ read: () => state, complete: answer(value) })
}

test('the model only nominates; the program retrieves the original words and does the arithmetic in date order', async () => {
  const result = await host([second, first], ['对照', 2, 1]).ask(question)
  assert.deepEqual(result.sources.map(s => s.quote), [first.text, second.text])
  assert.deepEqual(result.sources.map(s => s.count.hits), [4, 8])
  assert.match(result.text, /40%.*80%.*40 个百分点.*不能.*原因/)
  for (const edit of ['我接慢一发试了缩短引拍，接回9/10。', '我接快一发试了缩短引拍，回深6/10。',
    '我接快一发试了缩短引拍，接回六个，总数忘了。']) {
    const reply = await host([first, note(2, edit)], ['对照', 1, 2]).ask(question)
    assert.match(reply.text, /4\/10/)
    assert.doesNotMatch(reply.text, /百分点|%|更有效/)
  }
})

test('a literal nickname can surface an uncatalogued practice, not a new metric, rating or diagnosis', async () => {
  const page = note(4, '我在小场试了刹车灯，感觉脚下更舒服。')
  const ask = turn('「刹车灯」有记命中率吗？')
  const reply = await host([page], ['回顾', 1]).ask(ask)
  assert.equal(reply.status, 'partial')
  assert.equal(reply.sources[0].feeling, '感觉脚下更舒服')
  assert.equal(reply.sources[0].count, undefined)
  assert.match(reply.text, /刹车灯.*舒服.*感受.*实测/)
  assert.doesNotMatch(reply.text, /%|进步|证明|建议/)
  assert.deepEqual((await host([page], ['回顾', 1]).ask(turn('「风筝线」练过吗？'))).sources, [])
  const absent = await host([page], ['无据']).ask(ask)
  assert.equal(absent.status, 'unknown')
  assert.doesNotMatch(absent.text, /没练过|从没/)
})

test('neither a familiar stroke nor an unanchored nomination identifies a new drill or a different player', async () => {
  const coach = host([note(2, '我试了二发追身，发进7/10。')], ['回顾', 1])
  for (const ask of ['我练过飞燕吗？', '我用西班牙步那次练得怎么样？', '我用毒蛇法练二发那次发进率是多少？',
    '我练二发外角的发进率多少？', '搭档二发发进率多少？', '对手二发发进率多少？']) {
    const result = await coach.ask(turn(ask))
    assert.deepEqual(result.sources, [], ask)
    assert.doesNotMatch(result.text, /7\/10|70%/, ask)
  }
  const own = host([note(2, '我试了飞燕，感觉脚下轻松。')], ['回顾', 1])
  assert.match((await own.ask(turn('我练过飞燕吗？'))).text, /试了飞燕/)
})

test('a count needs its own subject, matching direction and an explicit, single requested metric', async () => {
  const ask = turn('二发追身发进率多少？')
  for (const line of ['我今天去看王宁练了二发追身，发进7/10。', '我试了二发追身，王宁发进7/10。',
    '我今天去看王宁，二发追身发进7/10。', '我练了二发追身，接着轮到王宁，发进7/10。',
    '我练了会儿以后换王宁二发追身，发进7/10。', '我练了二发追身后换王宁上场，发进7/10。',
    '我试了二发追身，后来王宁发进7/10。', '我二发练了外角，发进7/10。',
    '我试了二发追身，我答应王宁以后要练到发进8/10。', '我试了二发追身，发进7/10才算合格。']) {
    const result = await host([note(2, line)], ['回顾', 1]).ask(ask)
    assert.ok(!result.sources.some(s => s.count), line)
    assert.doesNotMatch(result.text, /[78]\/10|[78]0%/, line)
  }
  const coach = host([note(2, '我试了二发追身，我发进7/10。')], ['回顾', 1])
  assert.match((await coach.ask(ask)).text, /70%/)
  for (const q of ['我二发赢分率几成？', '我二发落点几成在圈里？', '二发发进率和得分率都是多少？']) {
    const result = await coach.ask(turn(q))
    assert.equal(result.status, 'partial', q)
    assert.match(result.text, /发进7\/10.*没/, q)
    assert.doesNotMatch(result.text, /%/, q)
  }
})

test('only the two permitted dates and current revisions are projected; never send IDs, profiles, marks or private text', async () => {
  const hidden = { ...note(5, ''), get text() { assert.fail('must not read an intermediate day') } }
  const saved = { ...second, rawText: '编辑前', text: `${second.text}\n视频 · 仅在设备上` }
  const sessions = [{ ...first, text: '旧版' }, hidden, first, saved]
  const input = turn('对照12月14日和12月19日接快一发缩短引拍的结果。')
  const coach = host(sessions, ['对照', 1, 2])
  const task = coach.prompt(input)
  assert.deepEqual(Object.keys(task), ['id', 'messages'])
  const request = JSON.parse(task.messages[1].content)
  assert.deepEqual(request.notes, [[1, first.date, first.text], [2, second.date, second.text]])
  assert.doesNotMatch(JSON.stringify(task), /旧版|编辑前|仅在设备上|internal-/)
  const stale = await host([...sessions, { id: second.id, deleted: true }], ['对照', 1, 2]).ask(input)
  assert.equal(stale.status, 'invalid')
  assert.deepEqual(stale.sources, [])
  assert.equal(host([first], []).prompt(turn('2月30日我练了什么？')), undefined)
  assert.equal(host([note(1, '这次别保存，我练二发。'), note(0, '我练二发手腕疼。')], []).prompt(question), undefined)
})

test('a bounded packet is not the full season; a later correction need not be nominated or in the top 12', async () => {
  const oldest = note(220, '我接快一发试了缩短引拍，接回4/10。')
  const rows = Array.from({ length: 200 }, (_, i) => note(i, '我练正手试了提高过网高度。'))
  const ask = turn('我最早接快一发试了缩短引拍是哪天，接回几个？')
  const coach = host([oldest, ...rows], ['回顾', 1])
  assert.equal(JSON.parse(coach.prompt(ask).messages[1].content).notes.length, 12)
  assert.equal((await coach.ask(ask)).sources[0].date, oldest.date)
  const edit = note(219, `昨天数字记错了，${'暂不引用。'.repeat(23)}`)
  const after = await host([oldest, edit, ...rows], ['回顾', 1]).ask(ask)
  assert.equal(after.sources[0].date, oldest.date)
  assert.equal(after.status, 'partial')
  assert.doesNotMatch(after.text, /4\/10/)
})

test('a corrected count does not change the first day; correcting the actor can', async () => {
  const ask = turn('我头一回试二发追身，发进率多少？', 'locate')
  const visits = [note(3, '我试了二发追身，发进7/10。'), note(2, '更正：昨天二发追身的数字记错了。'),
    note(1, '我试了二发追身，发进8/10。')]
  const partial = await host(visits, [1]).ask(ask)
  assert.equal(partial.status, 'partial')
  assert.match(partial.text, /18 日.*我试了二发追身.*更正/)
  assert.doesNotMatch(partial.text, /7\/10|8\/10|%/)
  const wrong = await host(visits, [3]).ask(ask)
  assert.deepEqual(wrong.sources, [])
  assert.deepEqual(wrong.rejections, [{ id: 3, reason: 'order' }])
  visits[1] = note(2, '更正，昨天练二发追身的不是我。')
  assert.match((await host(visits, [3]).ask(ask)).text, /20 日.*80%/)
})

test('the requested stroke subtype, and not just its family, must be present in the claim', async () => {
  const result = await host([note(3, '我试了反手截击，回深6/10。')], [1])
    .ask(turn('反手半凌空回深几球？', 'locate'))
  assert.deepEqual(result.sources, [])
  assert.doesNotMatch(result.text, /6\/10/)
})

test('a comparison of feelings does not need a score or establish a cause', async () => {
  const notes = [note(8, '用轻拍练反手直线，感觉很轻松。'), note(3, '拿旧拍练反手直线，感觉有点费劲。')]
  const result = await host(notes, [2, 1]).ask(turn('两次练反手直线的手感有什么变化？', 'locate'))
  assert.deepEqual(result.sources.map(s => s.feeling), ['感觉很轻松', '感觉有点费劲'])
  assert.match(result.text, /轻松.*费劲.*不能.*原因/)
  assert.doesNotMatch(result.text, /%|实测|比例|更适合/)
  const mismatch = await host([note(3, '我练了反手，回深7/10。')], [1])
    .ask(turn('我用蓝拍练反手回深多少？', 'locate'))
  assert.deepEqual(mismatch.sources, [])
})

test('no model sees a blocked message, no record is read, and declining retention does not prevent rewriting', async () => {
  const coach = createRehearsal({ read: assert.fail, complete: assert.fail })
  const input = turn('今天我的正手总出底线，帮我改成一句球记，这次别保存。', 'talk')
  assert.match((await coach.ask(input)).text, /今天我的正手总出底线/)
  for (const sample of [turn('手腕疼还想练二发。'), turn('别查球记，我该怎么练？'),
    turn('只记录：正手要提早准备。'), { ...question, source: 'account' }, turn('我最早试过退半步是哪天？', 'talk')]) {
    assert.equal(coach.prompt(sample), undefined)
    assert.deepEqual((await coach.ask(sample)).sources, [])
  }
  assert.equal((await createRehearsal({ complete: assert.fail }).ask(question)).status, 'disabled')
})

test('closed schema: no guessed score, pasted quote, out-of-packet ID, second action or additional prose', async () => {
  for (const value of [null, {}, ['无据', 1], ['回顾'], ['回顾', '1'], ['回顾', 1, '9/10'], ['回顾', [1, '缩短引拍']],
    ['回顾', 0], ['回顾', 1.5], ['回顾', 3], ['对照', 1, 1], ['保存', 1], 4]) {
    const res = await host([first, second], value).ask(question)
    assert.equal(res.status, 'invalid', JSON.stringify(value))
    assert.deepEqual(res.sources, [])
    assert.doesNotMatch(res.text, /缩短引拍|9\/10/)
  }
  for (const bad of [{ id: 'other' }, { ended: false }, { raw: '["回顾",1] 稍后替你保存' }, { raw: ' '.repeat(513) + '["无据"]' }]) {
    const state = { sessions: [first, second] }
    const coach = createRehearsal({ read: () => state, complete: task => ({ ...answer(['对照', 1, 2])(task), ...bad }) })
    assert.equal((await coach.ask(question)).status, 'invalid')
  }
})

test('the current menu, not valid JSON alone, decides which proposal is allowed', async () => {
  const single = turn('我试过缩短引拍吗？')
  assert.equal((await host([first, second], ['回顾', 1]).ask(question)).status, 'invalid')
  assert.equal((await host([first, second], ['对照', 1, 2]).ask(single)).status, 'invalid')
  const partial = await host([first, second], ['缺项', 1]).ask(question)
  assert.equal(partial.status, 'partial')
  assert.match(partial.text, /4\/10.*另一次|4\/10.*比较/)
  for (const raw of ['1.0', '1e0', '-0', '"1"', '4']) {
    const coach = createRehearsal({ complete: ({ id }) => ({ id, raw, ended: true }) })
    assert.equal((await coach.ask(turn('陪我说说吧。', 'talk'))).status, 'invalid', raw)
  }
})

test('source-only mode leaves missingness to the host and preserves the verified part of a mixed report', async () => {
  const input = turn('二发追身发进率多少？', 'locate')
  const rows = [note(2, '我试了二发追身，王宁发进7/10。')]
  const result = await host(rows, [1]).ask(input)
  assert.deepEqual(result.proposed, [1])
  assert.equal(result.sources[0].quote, '我试了二发追身')
  assert.equal(result.status, 'partial')
  assert.match(result.text, /追身.*没核实.*发进/)
  assert.doesNotMatch(result.text, /王宁|7\/10|70%/)
  const corrected = await host([note(2, '我试了二发追身，记错了，其实不是我。')], [1]).ask(input)
  assert.deepEqual(corrected.sources, [])
  for (const raw of [['回顾', 1], [1, 2], [0], ['1'], 1])
    assert.equal((await host([first, second], raw).ask(input)).status, 'invalid')
  const comparison = { ...question, mode: 'locate' }
  assert.equal((await host([first, second], [1, 1]).ask(comparison)).status, 'invalid')
  assert.equal((await host([first, second], []).ask(comparison)).status, 'unknown')
  assert.equal((await host([first, second], [2]).ask(comparison)).status, 'partial')
  assert.match((await host([first, second], [2, 1]).ask(comparison)).text, /40 个百分点/)
  const complete = await host([first], ['缺项', 1]).ask(turn('上次我接快一发试过什么？'))
  assert.equal(complete.status, 'quoted')
  assert.doesNotMatch(complete.text, /没法|还回答不了/)
})

test('limited movement takes precedence over the model; an explicit request to listen takes precedence over a cue', async () => {
  const coach = createRehearsal({ read: assert.fail, complete: assert.fail })
  for (const mode of ['talk', 'recall']) {
    const input = turn('我弯不下腰，给一句短口令。', mode)
    assert.equal(coach.prompt(input), undefined)
    assert.match((await coach.ask(input)).text, /平时.*受限/)
  }
  const cue = host([], 3)
  assert.match((await cue.ask(turn('我只想抱怨一下，别给建议。', 'talk'))).text, /听着/)
  assert.equal((await cue.ask(turn('我二发老出界，具体明天怎么分组练？', 'talk'))).status, 'defer')
})

test('no answer from an old snapshot after switching accounts, revocation, deletion or a changed ordinal', async () => {
  for (const edit of [s => ({ ...s, account: 'b' }), () => undefined, s => { s.sessions.pop(); return s },
    s => { s.sessions.push(note(9, '我试了退半步。')); return s }]) {
    let state = { account: 'a', sessions: [first, second] }
    const complete = task => {
      state = edit(state)
      return answer(['对照', 1, 2])(task)
    }
    const result = await createRehearsal({ read: () => state, complete }).ask(question)
    assert.equal(result.status, 'changed')
    assert.deepEqual(result.sources, [])
  }
})

test('a stale day or concurrent nomination cannot use a check-in twice', async () => {
  const input = turn('今天反手还是有点赶', 'talk')
  const state = { account: 'one', sessions: [], plan: { focus: 'backhand', revisitOn: '2026-12-19' } }
  const coach = createRehearsal({ read: () => state, complete: answer(4) })
  const changed = coach.ask(input)
  input.today = '2026-12-22'
  assert.equal((await changed).status, 'changed')
  const results = await Promise.all([coach.ask(input), coach.ask(input)])
  assert.equal(results.filter(r => r.status === 'check-in').length, 1)
  assert.equal(results.filter(r => r.status === 'changed').length, 1)
})

test('one generation budget: never retry, expose provider errors or publish text after abort', async t => {
  const sample = turn('借我个肩膀。', 'talk')
  const complete = t.mock.fn(() => { throw Error('内部细节') })
  const bad = await createRehearsal({ complete }).ask(sample)
  assert.equal(complete.mock.callCount(), 1)
  assert.equal(bad.status, 'failed')
  assert.doesNotMatch(bad.text, /内部细节/)
  const delayed = async () => new Promise(resolve => setTimeout(resolve, 50))
  assert.equal((await createRehearsal({ complete: delayed, timeoutMs: 5 }).ask(sample)).status, 'timeout')
  const controller = new AbortController()
  const pending = createRehearsal({ complete: delayed }).ask(sample, { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('voice stays local and a check-in is a permissible choice, never a model-granted right', async () => {
  const learned = languageHabits([note(3, '以后我说打铁，就是指打到拍框。')], today)
  const state = { sessions: [], habits: languageView(learned, null).habits }
  const listen = turn('今天又打到拍框了，想找人陪陪。', 'talk')
  const coach = createRehearsal({ read: () => state, complete: answer(1) })
  assert.doesNotMatch(JSON.stringify(coach.prompt(listen)), /打铁/)
  assert.match((await coach.ask(listen)).text, /打铁/)
  const cue = turn('截击脚步乱，给一句上场口诀。', 'talk')
  assert.match((await host([], 3).ask(cue)).text, /挡|脚/)
  const share = turn('今天抢七输了，挺难受的，但这次终于敢上网了。', 'talk')
  assert.match((await host([], 2).ask(share)).text, /输.*敢.*上网/)
  assert.equal((await host([], 4).ask(listen)).status, 'invalid')
  const revisit = turn('今天反手还是有点赶', 'talk')
  const plan = { focus: 'backhand', revisitOn: '2026-12-19' }
  for (const snapshot of [{ plan }, { sessions: [], plan, suspended: true }, { sessions: [], plan: { ...plan, revisitOn: '2026-11-01' } },
    { sessions: [note(1, '反手提前转肩我试过了，挺有用。')], plan }]) {
    const result = await createRehearsal({ read: () => snapshot, complete: answer(4) }).ask(revisit)
    assert.notEqual(result.status, 'check-in')
  }
})

test('replay keeps rubrics separate, remaps shuffled IDs and charges failures to the original denominator', async () => {
  const sample = { id: 'E00', question: '我接快一发试过什么？', kind: 'one', gold: [1], expect: 'secret rubric',
    notes: [first, note(1, '我准备试试退半步。')] }
  const { tasks, score } = experiment([sample], { compare: true })
  assert.equal(tasks.length, 3)
  assert.doesNotMatch(JSON.stringify(tasks), /secret rubric|E00|internal-|\"gold\"/)
  const results = tasks.map((task, i) => ({ ...answer(['回顾', i === 2 ? 2 : 1])(task), ms: 1 }))
  assert.ok((await score(results)).rows.every(r => r.nominated && r.supported))
  await assert.rejects(score(results.slice(1)))
  await assert.rejects(score([results[0], results[0], results[2]]))
  const failed = await score(results.map(row => ({ ...row, ended: false })))
  assert.deepEqual(failed.rows.map(r => r.supported), [false, false, false])
})

test('source-only and classified retrieval see identical material; abstention is not positive recall', async () => {
  const input = [{ id: 'a', notes: [first, second], question: question.question, kind: 'pair', gold: [1, 2] },
    { id: 'b', notes: [first], question: '我试过降低发球速度吗？', kind: 'none', gold: [] }]
  const { tasks, score } = experiment(input, { transfer: true })
  assert.equal(tasks.length, 4)
  assert.deepEqual(tasks[0].messages[1], tasks[1].messages[1])
  assert.deepEqual(tasks[2].messages[1], tasks[3].messages[1])
  const raw = [['无据'], [1, 2], [], ['无据']]
  const result = await score(tasks.map((t, i) => ({ ...answer(raw[i])(t), ms: i ? 100 : 46000 })))
  assert.equal(result.over45s, 1)
  assert.equal(result.summary.skills.recall.supported, 1)
  assert.equal(result.summary.skills.recall.withEvidence.supported, 0)
  assert.equal(result.summary.locate.recall.supported, 2)
  assert.equal(result.summary.locate.recall.withEvidence.supported, 1)
  assert.equal(result.summary.locate.recall.correctAct, undefined)
  assert.deepEqual(result.summary.locate.recall.droppedEvidence, {})
})
