import assert from 'node:assert/strict'
import test from 'node:test'
import { createRehearsal } from '../backend/local/harness.mjs'

const turn = (question, mode = 'recall') => ({ source: 'synthetic', mode, question, today: '2026-12-21' })
const sessions = (...notes) => notes.map((text, i) => ({
  id: `n${i}`, date: `2026-12-${17 + i}`, kind: '自练', blocks: [], text,
}))
const complete = value => async ({ id }) => ({ id, raw: JSON.stringify(value), ended: true })
const serves = sessions('我练了二发追身，发进 7/10。', '我练了二发追身，发进 8/10。')
const rate = '我上次练二发追身，发进率多少？'

function recall(notes, question = rate, value = ['回顾', 1]) {
  const state = { sessions: notes }
  return createRehearsal({ read: () => state, complete: complete(value) }).ask(turn(question))
}

test('a first-person clause does not make another player’s attempt or score mine', async () => {
  for (const text of [
    '我只负责捡球，王宁试了二发追身，发进 7/10。',
    '王宁练了二发追身，发进 7/10，我负责捡球。',
    '我给王宁喂球，王宁练了二发追身，发进 7/10。',
  ]) {
    const reply = await recall(sessions(text))
    assert.deepEqual(reply.sources, [], text)
    assert.doesNotMatch(reply.text, /7\/10|70%/, text)
  }
})

test('an attempt need not have a measured result; never calculate from a target or a corrected score', async () => {
  for (const notes of [
    sessions('我试了二发追身，发进 7/10 是王宁的成绩。'),
    sessions('我试了二发追身，预计发进 7/10。'),
    sessions('我试了二发追身，发进 7/10 只是目标。'),
    sessions(serves[0].text, '昨天二发追身记错了，实际发进 5/10。'),
    sessions(serves[0].text, '更正昨天的二发追身成绩，只发进 5/10。'),
  ]) {
    const reply = await recall(notes)
    const detail = notes.at(-1).text
    assert.ok(!reply.sources.some(s => s.count?.hits === 7), detail)
    assert.doesNotMatch(reply.text, /70%/, detail)
    if (notes.length > 1) assert.doesNotMatch(reply.text, /7\/10/, detail)
  }
})

test('matching records must meet the requested conditions, not merely agree with each other', async () => {
  for (const [notes, question, pick] of [
    [serves, '我在红土练二发追身，发进率差多少？', ['对照', 1, 2]],
    [serves, '我练二发内角那次，发进率多少？', ['回顾', 1]],
    [sessions('我接快球练了反手提前转肩，回深 7/10。'), '我接慢球练反手提前转肩，回深率多少？', ['回顾', 1]],
  ]) {
    const reply = await recall(notes, question, pick)
    assert.deepEqual(reply.sources, [], question)
    assert.doesNotMatch(reply.text, /[78]\/10|[78]0%|10 个百分点/, question)
  }
  const unsolicited = await recall(serves, '我上次练二发追身是哪天？', ['对照', 1, 2])
  assert.doesNotMatch(unsolicited.text, /百分点|[多高]了\s*1|[少低]了\s*1/)
  assert.ok(unsolicited.sources.length <= 1)
})

test('the model cannot choose a different date for a first or most recent attempt', async () => {
  for (const [when, correct, wrong, unsupported] of [
    ['第一次', 1, 2, /8\/10|80%/],
    ['上次', 2, 1, /7\/10|70%/],
  ]) {
    const question = `我${when}练二发追身是哪天，发进率多少？`
    const valid = await recall(serves, question, ['回顾', correct])
    assert.deepEqual(valid.sources.map(s => s.date), [serves[correct - 1].date], when)
    const reply = await recall(serves, question, ['回顾', wrong])
    assert.ok(!reply.sources.some(s => s.date === serves[wrong - 1].date), when)
    assert.doesNotMatch(reply.text, unsupported, when)
  }
})

test('dry runs cannot consume a check-in; a snapshot refresh cannot revive a used or declined one', async () => {
  const issue = turn('今天反手还是有点赶', 'talk')
  const decline = turn('反手这组别再问了。', 'talk')
  for (const cancel of [false, true]) {
    let state = { sessions: [], plan: { focus: 'backhand', revisitOn: '2026-12-19' } }
    const coach = createRehearsal({ read: () => state, complete: complete(4) })
    coach.prompt(decline)
    const first = await coach.ask(cancel ? decline : issue)
    assert.equal(first.status === 'check-in', !cancel)
    state = structuredClone(state)
    const next = await coach.ask(issue)
    assert.notEqual(next.status, 'check-in')
    assert.doesNotMatch(next.text ?? '', /有机会试/)
  }
})

test('an explicit refusal beats the host mode before even a dry-run read', async t => {
  const state = { sessions: serves }
  const read = t.mock.fn(() => state)
  const generate = t.mock.fn(complete(['回顾', 1]))
  const coach = createRehearsal({ read, complete: generate })
  for (const q of ['不看历史，二发练得怎么样？', '别核对球记，我练二发是什么感受？']) {
    for (const mode of ['talk', 'recall']) {
      const input = turn(q, mode)
      const prompt = coach.prompt(input)
      const reply = await coach.ask(input)
      assert.equal(read.mock.callCount(), 0, q)
      assert.equal(generate.mock.callCount(), 0, q)
      assert.equal(prompt, undefined, q)
      assert.deepEqual(reply.sources, [], q)
    }
  }
})
