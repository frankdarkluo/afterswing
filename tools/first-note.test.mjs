import test from 'node:test'
import assert from 'node:assert/strict'
import { noteFields, noteTopics, concern } from '../frontend/src/training/note.ts'

test('a short serving entry ends after saving', () => {
  const text = '今天发球练了 40 分钟。'
  assert.equal(noteFields(text).kind, '发球练习')
  assert.equal(noteFields(text).minutes, 40)
  assert.equal(concern(text), undefined)
  assert.equal(concern(text + '二发还是老出界。'), '二发还是老出界')
})
test('a receiver’s note does not turn into a serving session', () => {
  const text = '反手接对方的二发练了十分钟。'
  assert.equal(noteFields(text).kind, '自练')
  assert.deepEqual(noteTopics(text), ['接发'])
  assert.deepEqual(noteTopics(text + '后来练了自己的发球。'), ['接发', '发球'])
})
test('a mixed forehand and serve entry does not become a serve-only workout', () => {
  assert.equal(noteFields('今天正手上旋两组，每组打了 10 个球。二发练了30个，最后10个进了7个。').kind, '自练')
  assert.equal(noteFields('今天上课，正手上旋2×10，二发练了30个。').kind, '上课')
})
test('keep the actual difficulty apart from other strokes', () => {
  const text = '今天和老王对拉了一个半小时，正手打快球还是容易晚，反手今天挺稳定。'
  assert.equal(noteFields(text).minutes, 90)
  assert.equal(noteFields(text).kind, '对拉')
  assert.deepEqual(noteTopics(text), ['正手', '反手'])
  assert.equal(concern(text), '正手打快球还是容易晚')
})
test('do not prompt on quiet or resolved notes', () => {
  for (const text of ['只想记录，正手下网', '正手今天没下网', '二发不再出界', '不怎么双误了'])
    assert.equal(concern(text), undefined)
})
test('a match can be saved without a score or rival', () => {
  const row = noteFields('今天比赛输了。')
  assert.equal(row.kind, '比赛')
  assert.ok(!row.score && !row.rival)
  assert.equal(noteFields('今天和老王比赛，6:4').rival, '老王')
})

test('recognise double backhand timing while keeping the original concern', () => {
  const text = '正手很顺，双反总慢半拍，想多练双手反拍。'
  assert.deepEqual(noteTopics(text), ['正手', '反手'])
  assert.equal(concern(text), '双反总慢半拍')
})

test('do not narrow a question to a technical detail at the expense of a symptom', () => {
  for (const note of ['正手下网，手腕麻木。', '肩膀拉伤了，今天二发双误。', '手肘肿胀'])
    assert.equal(concern(note), note)
  assert.equal(concern('只记录，手腕麻木。'), undefined)
  assert.equal(concern('这个练法不适合我，正手下网。'), '正手下网')
})
