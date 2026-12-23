import assert from 'node:assert/strict'
import test from 'node:test'
import { personalModel } from '../core/training/training.ts'
import { experienceReply } from '../core/memory/experience.ts'
import { methodHistory, methodHolds } from '../core/memory/methodHistory.ts'
import { createRallyIndex, decidePractice } from '../core/memory/practiceDecision.ts'
import { cardFeedback, coachRecall, guardedAdvice } from '../core/memory/recall.ts'
import { nextCheckIn, pinVeto, readMethod, returnQuestion } from '../frontend/src/coach/checkIn.ts'
import { consumeRevisit, maxMethodKeys, openHome, toggleHomeFocus, trackMethods } from '../frontend/src/today/home.ts'

const today = '2026-12-22'
const question = '今天我在练习时接快一发又有点赶了'
const tried = { id: 'own', kind: '自练', date: '2026-12-01', text: '我在练习时接快一发，试了缩短引拍。', blocks: [] }
const heard = { ...tried, id: 'heard', date: '2026-12-02', text: '教练建议我在练习时接快一发先分腿垫步。' }
function view(sessions = [tried, heard]) {
  const court = { methods: methodHistory(sessions, today), recall: coachRecall(personalModel(sessions, today)) }
  return { court, sessions, today, question, recent: [], dismissed: [], plan: openHome(null), turns: [] }
}

test('the next visit offers an editable topic only when the latest note can guide that decision', () => {
  const note = { ...tried, date: '2026-12-20', text: '第二盘反手又跟不上了。两盘来球差不多，最先乱的是脚，不是转肩。', place: 'PRIVATE' }
  const input = (...sessions) => {
    const value = view(sessions)
    value.court.notes = createRallyIndex(today)(sessions)
    return value
  }
  const first = input(note)
  const offer = returnQuestion(first)
  assert.deepEqual(offer, { topic: '反手', question: '结合我上次的反手笔记，今天怎么练？' })
  assert.equal(decidePractice(first.court, today, [], offer.question).watch, 'feet')
  const edited = input({ ...note, text: '第二盘反手跟不上，转肩比脚步先乱。' })
  assert.deepEqual(returnQuestion(edited), offer)
  assert.equal(decidePractice(edited.court, today, [], offer.question).watch, 'prep')
  assert.equal(returnQuestion(input({ ...note, text: '反手截击手腕乱翻。' })).topic, '截击')
  assert.equal(returnQuestion({ ...first, court: undefined }), undefined)
  assert.equal(returnQuestion({ ...first, court: { ...first.court, instruction: '按上课约定练。' } }), undefined)
  for (const plan of [{ focus: 'serve' }, { pinned: 'drill' }])
    assert.equal(returnQuestion({ ...first, plan: { ...first.plan, ...plan } }), undefined)
  assert.equal(returnQuestion(input({ ...note, id: 'another' }, note)), undefined)
  for (const date of [today, '2026-12-27', '2025-12-20'])
    assert.equal(returnQuestion(input({ ...note, date })), undefined)
  for (const text of ['打得很开心！', '反手跟不上，正手挺顺。', '教练说我反手跟不上。', '我看搭档的反手跟不上，脚步先乱。',
    '第二盘反手跟不上，手腕疼。', '反手跟不上，我只想说说。', '第二盘反手跟不上，不想听建议。',
    '第二盘反手跟不上，不想问教练。', '第二盘反手跟不上，别再提醒我了。', '只记一下，第二盘反手跟不上。']) {
    assert.equal(returnQuestion(input({ ...note, id: 'new', date: '2026-12-21', text }, note)), undefined, text)
  }
})

test('a pin owns the turn even if unrelated, expired or silently answered', () => {
  const input = view()
  const pin = (topic, day = '2026-12-21') => toggleHomeFocus(input.plan, topic, false, undefined, day)
  const plan = pin('return')
  const chosen = nextCheckIn({ ...input, plan })
  assert.match(chosen.ask, /上次你选了/)
  assert.equal(chosen.key, undefined)
  assert.equal(nextCheckIn({ ...input, plan: consumeRevisit(plan, plan) }), undefined)
  assert.equal(nextCheckIn({ ...input, plan: pin('backhand') }), undefined)
  assert.deepEqual(nextCheckIn({ ...input, plan: pin('backhand', '2026-11-01') }), {})
  assert.deepEqual(nextCheckIn({ ...input, plan, question: '别再提醒我了' }), {})
})

test('a direct refusal after a pin stops only that card in that situation, not the diary method', () => {
  const input = view()
  const plan = toggleHomeFocus(input.plan, 'return', false, undefined, '2026-12-21')
  const pin = nextCheckIn({ ...input, plan })
  const veto = pinVeto(pin, '以后别再推荐这招了')
  assert.equal(veto, pin.offer)
  assert.equal(pinVeto(pin, '我不想再练这组。'), veto)
  assert.ok(guardedAdvice(undefined, [], '练习时接快一发怎么练？', [veto]))
  assert.equal(guardedAdvice(undefined, [], '练习时接慢一发怎么练？', [veto]), undefined)
  assert.equal(pinVeto(nextCheckIn(input), '以后别再推荐这招了'), undefined)
  for (const q of ['别再提醒我了', '搭档说以后别再推荐这招了', '以后别再推荐这招了？', '比赛时我不想再练这招', '这次不查日记，别再推荐这招了'])
    assert.equal(pinVeto(pin, q), undefined, q)
})

test('a diary check-in survives reload only as an owner-local receipt, never a visit or a vote', () => {
  const input = view()
  const { ask, key } = nextCheckIn(input)
  assert.match(ask, /缩短引拍.*[？?]$/)
  assert.match(key, /^[a-f0-9]{16}$/)
  const { attempts } = input.court.methods
  const done = trackMethods(input.plan, attempts, today, key)
  assert.deepEqual(done, { ...input.plan, askedMethods: [key] })
  assert.equal(trackMethods(done, attempts, today, key), done)
  assert.equal(nextCheckIn({ ...input, plan: openHome(JSON.stringify(done)) }), undefined)
  assert.equal(nextCheckIn(view()).key, key)
  assert.equal(trackMethods(done, [], today).askedMethods, undefined)
  assert.equal(trackMethods(done, attempts, '2027-03-15').askedMethods, undefined)
  assert.equal(nextCheckIn(view([heard])), undefined)
  assert.equal(nextCheckIn(view([{ ...tried, text: tried.text + '感觉更从容。' }])), undefined)
  assert.deepEqual(input.turns, [])
})

test('ignore bad receipts and defer on a full or unavailable local store instead of dropping live keys', () => {
  const input = view()
  const key = nextCheckIn(input).key
  const open = askedMethods => openHome(JSON.stringify({ section: 'focus', askedMethods }))
  assert.deepEqual(open([key, key, {}, '缩短引拍', null, 1]).askedMethods, [key])
  assert.equal(open({ key }).askedMethods, undefined)
  const full = open(Array.from({ length: 1000 }, (_, n) => n.toString(16).padStart(16, '0')))
  assert.equal(full.askedMethods.length, maxMethodKeys)
  assert.equal(nextCheckIn({ ...input, plan: full }), undefined)
  assert.equal(nextCheckIn({ ...input, temporary: true }), undefined)
})

test('no general diary read through a selected calendar pair, disabled memory or protected message', () => {
  const input = view()
  const unreadable = new Proxy({}, { get() { throw Error('unexpected memory access') } })
  for (const change of [
    { recent: [{ role: 'assistant', text: '', calendarIds: ['a', 'b'] }] },
    ...['别记这次，', '这次别查我的笔记，', '我手腕麻木，', '只记不分析，'].map(prefix => ({ question: prefix + question })),
  ]) {
    const current = { ...input, court: unreadable, ...change }
    assert.equal(nextCheckIn(current), undefined)
    assert.equal(readMethod(current), undefined)
  }
  assert.equal(nextCheckIn({ ...input, court: undefined, sessions: unreadable }), undefined)
  assert.doesNotMatch(readMethod({ ...input, court: undefined, question: '我接快一发听说过哪些办法？' }), /分腿垫步/)
  for (const extra of [{ condition: '手腕疼' }, { instruction: '先按教练安排练' }, { holds: [{ card: 'rt-01', tags: [] }] }])
    assert.equal(nextCheckIn({ ...input, court: { ...input.court, ...extra } }), undefined)
})

test('a private reply can veto a suggested method for this chat without changing the notebook', () => {
  const input = view()
  const visit = nextCheckIn(input)
  const recent = [{ role: 'user', text: question }, { role: 'assistant', text: visit.ask, checkIn: visit }]
  const stop = '以后别再推荐这招了'
  const reply = readMethod({ ...input, question: stop, recent })
  assert.match(reply, /不推荐/)
  recent.push({ role: 'user', text: stop }, { role: 'assistant', text: reply, privateRead: true })
  const dismissed = methodHolds(input.court.methods, recent)
  assert.ok(guardedAdvice(undefined, [], '练习时接快一发怎么练？', dismissed))
  assert.deepEqual(methodHolds(input.court.methods), [])
  assert.equal(readMethod({ ...input, recent, dismissed }), undefined)
  const alternatives = { ...input, recent, dismissed, question: '接快一发还有什么可以试？' }
  assert.match(readMethod(alternatives), /提过.*分腿垫步.*没找到.*试过/)
  assert.equal(readMethod({ ...alternatives, dismissed: [{ card: 'rt-02', tags: [] }] }), undefined)
})

test('an actual saved card trial also excludes a heard-only alternative in the same situation', () => {
  const input = view([{ ...heard, text: '教练建议我在练习时接快一发缩短引拍。' }])
  const alternative = (feedback, shot = '接快一发') => {
    const turn = cardFeedback({ cardId: 'rt-01', hasPractice: true }, shot, feedback, 'trial', '2026-12-05')
    const court = { ...input.court, recall: coachRecall(personalModel([turn], today)) }
    return readMethod({ ...input, court, question: '接快一发还有什么可以试？' })
  }
  for (const result of ['有帮助', '没帮助', '还不确定']) assert.equal(alternative(result), undefined)
  assert.match(alternative('没做'), /缩短引拍/)
  assert.match(alternative('有帮助', '接慢一发'), /缩短引拍/)
})

test('declining a just-offered adjustment preserves its scope, even without a card or notebook access', () => {
  for (const name of ['缩短引拍', '退半步']) {
    const text = `练习时接快一发，${name}后没那么赶了，下组继续吗？`
    const insight = experienceReply(undefined, today, [], text)
    const recent = [{ role: 'user', text }, { role: 'assistant', text: insight.text, insight }]
    const stop = `别再推荐${name}了。`
    const reply = readMethod({ today, recent, question: stop, dismissed: [] })
    assert.match(reply, /不推荐/)
    recent.push({ role: 'user', text: stop }, { role: 'assistant', text: reply, privateRead: true })
    const holds = methodHolds(undefined, recent)
    assert.deepEqual(holds.map(d => d.card), name === '缩短引拍' ? ['rt-01'] : [])
    assert.doesNotMatch(experienceReply(undefined, today, recent, text, holds).text, /先保留/)
    assert.match(experienceReply(undefined, today, recent, text.replace('快', '慢'), holds).text, /先保留/)
  }
})
