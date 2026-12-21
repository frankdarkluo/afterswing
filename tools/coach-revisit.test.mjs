import assert from 'node:assert/strict'
import test from 'node:test'
import { declinesRevisit, revisit, revisitReply } from '../core/coaching/revisit.ts'
import { feedbackTip } from '../core/feedback/intent.mjs'
import { changeVisit, consumeRevisit, openHome, toggleHomeFocus } from '../frontend/src/today/home.ts'

const pinned = '2026-12-19'
const next = '2026-12-20'
const question = '今天反手还是有点赶'
const ask = '上次你选了「落地前先转肩」，后来有机会试试吗？'
const pick = { topic: 'backhand', alternate: false }
const pin = (topic = pick.topic, alternate = false, source) => toggleHomeFocus(openHome(null), topic, alternate, source, pinned)
const check = (extra = {}) => revisit({ plan: pin(), question, today: next, sessions: [], ...extra })
const reload = state => openHome(JSON.stringify(state))

test('one local check-in on days 1–14; neither a view nor an old, missing or malformed pin consents', () => {
  const plan = pin()
  assert.equal(check({ today: pinned }), undefined)
  assert.equal(check({ today: '2026-12-18' }), undefined)
  assert.deepEqual(check({ plan: reload(plan) }), { ask })
  assert.deepEqual(check({ today: '2027-01-02' }), { ask })
  assert.deepEqual(check({ today: '2027-01-03' }), {})
  for (const state of [openHome(null), { ...plan, focus: 'bogus' }, { ...plan, alternate: 1 },
    { ...plan, sourceTurn: 'bogus' }, { ...plan, visit: { day: '2026-13-01' } },
    ...[undefined, 0, '2026-02-29', '2026-12-19T13:30:00Z'].map(revisitOn => ({ ...plan, revisitOn }))]) {
    assert.equal(check({ plan: reload(state) }), undefined)
  }
  const done = consumeRevisit(plan, plan)
  assert.equal(consumeRevisit(done, plan), done)
  assert.equal(check({ plan: reload(done) }), undefined)
  assert.equal(done.focus, pick.topic)
  assert.equal(done.visit, undefined)
  assert.ok(!JSON.stringify(done).includes(question))
})

test('reschedule a pending agreement without re-asking on the same day or reviving it after a response', () => {
  const first = changeVisit(pin(), pick, { day: '2026-12-21' }, pinned)
  assert.equal(check({ plan: first }), undefined)
  const plan = changeVisit(first, pick, { day: '2026-12-22' }, next)
  assert.equal(plan.revisitOn, next)
  assert.equal(check({ plan, today: '2026-12-21' }), undefined)
  assert.deepEqual(check({ plan: reload(plan), today: '2026-12-22' }), { ask })
  const done = consumeRevisit(plan, plan)
  assert.deepEqual(done.visit, plan.visit)
  assert.equal(changeVisit(done, pick, { day: '2026-12-24' }, next).revisitOn, undefined)
  assert.equal(changeVisit(plan, pick, {}, next).revisitOn, undefined)
  for (const result of ['有帮助', '没帮助', '还不确定', '没做']) {
    const rated = reload(changeVisit(plan, pick, { ...plan.visit, result }, next))
    assert.equal(rated.visit.result, result)
    assert.equal(rated.revisitOn, undefined)
    assert.equal(changeVisit(rated, pick, plan.visit, next).revisitOn, undefined)
  }
  const cancelled = toggleHomeFocus(plan, 'backhand')
  assert.equal(cancelled.focus, undefined)
  assert.equal(cancelled.revisitOn, undefined)
  for (const newer of [first, cancelled, pin('rally'), pin('backhand', true), { ...plan, revisitOn: '2026-12-21' }])
    assert.equal(consumeRevisit(newer, plan), newer)
})

test('nothing personal is read without permission; answering a direct request or listening comes first', () => {
  const unreadable = new Proxy([], { get() { throw Error('unexpected read') } })
  assert.equal(check({ sessions: undefined, turns: unreadable }), undefined)
  for (const q of ['想练双反', '今天反手怎么练？', '来一组双反练习', '我很沮丧，今天想练反手',
    '帮我查上周反手的笔记', '想看反手示范', '只记今天反手还是赶', '输了，反手还是赶，我只想吐槽',
    '反手时腰疼', '打反手弯不下腰', '我朋友的反手有点赶', '我搭档今天反手跟不上', '朋友说反手练了没用',
    '我队友昨天试了双反这组', '球友说别再问他双反了', '教练说他试过这组反手',
    '今天朋友反手练了挺有用', '今天对手反手跟不上', '我哥今天反手跟不上', '教练今天练了反手',
    '别翻我的笔记，反手还是有点赶', '先别拿我的笔记来分析，今天反手试了没用', '今天单反有点赶', '今天反手切削有点飘',
    '正手和反手都不稳', '截击放小球有点远', '今天正手还是赶', '没做']) {
    assert.equal(check({ question: q, turns: unreadable, sessions: unreadable }), undefined, q)
  }
  assert.equal(check({ plan: pin('serve'), question: '接二发很赶' }), undefined)
  assert.equal(check({ plan: pin('serve'), question: '一发总出界' }), undefined)
  assert.equal(check({ plan: pin('volley'), question: '半截击还不太行' }), undefined)
  assert.match(check({ plan: pin('rally'), question: '今天正手对拉还是打短' }).ask, /正手对拉更稳/)
  assert.deepEqual(check({ question: '我和搭档对拉，反手还是有点赶' }), { ask })
})

test('a brief check-in answer stays local, without another question or treating mere participation as success', () => {
  for (const q of ['还没试', '还没', '没有', '没机会', '还没有机会试', '我没空练', '没做', '还没试呢。'])
    assert.equal(revisitReply(q), '没关系，等有机会试过再聊感受。', q)
  for (const q of ['试了', '有', '我试过了。', '嗯', '有，试了一下', '练了几次'])
    assert.equal(revisitReply(q), '好，不用急着给这组下结论。', q)
  for (const q of ['试了挺有用', '试过了，蛮有用的。', '我练了几球，还挺管用', '有帮助'])
    assert.equal(revisitReply(q), feedbackTip('有帮助', true), q)
  for (const q of ['试了没啥用', '没帮助', '不适合我', '和我的情况不符。'])
    assert.equal(revisitReply(q), '好，这组先放下。', q)
  for (const q of ['还不确定', '试过了，不好说']) assert.equal(revisitReply(q), feedbackTip('还不确定', true))
  for (const q of ['别再提醒我了', '不想再被问']) assert.equal(revisitReply(q), '好，这组我就不再问了。')
})

test('a new request, a pause or a third-person report is not a short answer to a check-in', () => {
  for (const q of ['', '没做，今天双反怎么练？', '试了挺有用，再给我一组练习', '不想再被问，今天反手怎么练',
    '还没，手腕疼', '试了，膝盖不舒服', '试了，我只想吐槽', '只记我还没试', '先别拿日记来分析',
    '我搭档今天试了挺有用', '搭档说不想再被问', '教练跟我说他试过', '有没有用？', '没用力', '我不是没试过'])
    assert.equal(revisitReply(q), undefined, q)
})

test('declined reminders, corrections and results are consumed without asking or manufacturing feedback', () => {
  for (const q of ['还没试', '没有机会', '等有机会再试', '先别取消提醒', '要不要提醒我'])
    assert.equal(declinesRevisit(q), false, q)
  for (const q of ['别再提醒我了', '不再提醒', '请取消提醒', '不用再问了'])
    assert.equal(declinesRevisit(q), true, q)
  for (const q of ['别再提醒我了', '不用跟进这组反手了', '反手不是转肩的问题', '反手这组不适合我',
    '上回反手还没试过', '反手练过了，没帮助，今天怎么练']) assert.deepEqual(check({ question: q }), {}, q)
  assert.deepEqual(check({ question: '请取消提醒', today: pinned }), {})
  assert.deepEqual(check({ suspended: true }), {})
  assert.deepEqual(check({ blocked: new Set(['bh-02']) }), {})
  assert.deepEqual(check({ blocked: new Set(['sv-01']) }), { ask })
  const id = '12262026-1219-4901-8100-000000000001'
  const source = { id, date: pinned, text: '遇到快球时双反来不及', lesson: { card: 'bh-02' } }
  const plan = reload(pin('backhand', false, id))
  assert.deepEqual(check({ plan, turns: [source] }), { ask })
  assert.equal(check({ plan, turns: [source], question: '今天反手接慢球赶' }), undefined)
  for (const turns of [[], [{ ...source, rejected: true }], [{ ...source, result: '没做' }],
    [{ ...source, lesson: { card: 'fh-03' } }], [source, { ...source, id: 'other', result: '有帮助', respondedOn: next }],
    [source, { id: 'answer', date: next, text: '反手这组试过了，没什么帮助。' }]])
    assert.deepEqual(check({ plan, turns }), {})
})

test('recent current diary prose and linked exercises can answer the question, not stale originals or video marks', () => {
  const row = { date: next, text: '今天试了双反那组，没有帮助。' }
  const withNote = (note, extra) => check({ sessions: [note], ...extra })
  for (const note of [row, { ...row, text: '那组「落地前转好肩」试过了。' },
    { date: pinned, text: '双反那组还没练。' }, { date: next, text: '反手不是转肩的问题。' },
    { date: next, text: '今天去球场', practice: pick }]) {
    assert.deepEqual(withNote(Object.freeze(note)), {})
  }
  for (const note of [{ ...row, date: '2026-12-18' }, { ...row, date: '2026-12-21' },
    { ...row, rawText: row.text, text: '二发试了，管用' }, { ...row, text: '视频 · 3 秒 · 反手练了没帮助' },
    { ...row, text: '如果双反试过了没帮助呢？' }, { ...row, text: '朋友的双反练了很有效' },
    { ...row, text: '我搭档今天试了双反那组，很有效' }, { ...row, text: '球友说自己双反试了有帮助。', practice: pick },
    { ...row, text: '练了另一组', practice: { ...pick, alternate: true } }]) {
    assert.deepEqual(withNote(note), { ask })
  }
  assert.deepEqual(withNote({ ...row, text: '听到弹，停一下，试过了。' },
    { plan: pin('backhand', true), drill: '听到弹，停一下' }), {})
})

test('a deferred check-in survives reopening; a reply, cancellation or one check-in ends it', () => {
  for (const [opening, pending] of [
    ['今天反手还是有点赶，只听我说', true],
    ['反手怎么练？给我一组', true],
    ['我搭档今天试了反手那组，很有效', true],
    ['反手这组我试过了，有帮助', false],
    ['反手那组别再提醒我了', false],
  ]) {
    let plan = pin()
    function send(today, question) {
      const visit = check({ plan, today, question })
      plan = reload(visit ? consumeRevisit(plan, plan) : plan)
      return visit
    }
    assert.deepEqual(send(next, opening), pending ? undefined : {}, opening)
    assert.deepEqual(send('2026-12-21', question), pending ? { ask } : undefined, opening)
    assert.equal(send('2026-12-22', question), undefined, opening)
    assert.equal(plan.visit, undefined, opening)
  }
})

test('a follow-up question does not erase a result or turn a partner’s report into my answer', () => {
  const recorded = text => check({ sessions: [{ date: next, text }] })
  for (const text of ['反手这组试过了，没帮助，今天还要练吗？', '我反手试过了，不知道有没有帮助。',
    '我和搭档试过反手这组，有帮助。', '反手这组没用。', '反手这组我还没用过。']) {
    assert.deepEqual(check({ question: text }), {}, text)
    assert.deepEqual(recorded(text), {}, text)
    assert.deepEqual(check({ turns: [{ date: next, text }] }), {}, text)
  }
  for (const text of ['反手这组，搭档已经试过了', '我搭档刚才试了这组反手，觉得有帮助。']) {
    assert.equal(check({ question: text }), undefined, text)
    assert.deepEqual(recorded(text), { ask }, text)
  }
  for (const text of ['如果反手试过了，没帮助，还继续吗？', '这组反手有帮助？', '昨天反手没用上左手。'])
    assert.deepEqual(recorded(text), { ask }, text)
})
