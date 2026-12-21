import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarDate, diaryWindow, requestedWindow, visibleNotes } from '../core/memory/diaryWindow.ts'

const today = '2026-12-21'
const first = (when) => requestedWindow(`${when}我最早试过接二发退半步是哪天？`, today, true)

test('first may lift the lookback but never an explicit calendar or rolling window', () => {
  for (const when of ['', '以前，', '之前，'])
    assert.deepEqual(first(when), { start: '', end: today })
  assert.deepEqual(requestedWindow('查查我练二发的笔记', today), { start: '2026-10-23', end: today })
  for (const when of ['过去两个月', '最近7天', '上周', '上月', '昨天'])
    assert.deepEqual(first(when), diaryWindow(when, today))
  for (const date of ['2024年2月29日', '2024-02-29', '2024年二月二十九号'])
    assert.deepEqual(first(date), { start: '2024-02-29', end: '2024-02-29', fixed: true })
  assert.deepEqual(first('2024年二月'), { start: '2024-02-01', end: '2024-02-29', fixed: true })
  assert.deepEqual(first('这个月'), diaryWindow('本月', today))
  assert.deepEqual(first('十二月'), { start: '2026-12-01', end: today, fixed: true })
})

test('a weekday uses the reference week; 上周一发 and 上周二发 are serves, not dates', () => {
  for (const when of ['上周三', '上个星期三', '上礼拜三'])
    assert.deepEqual(first(when), { start: '2026-12-16', end: '2026-12-16', fixed: true })
  assert.equal(requestedWindow('上周三发球时试了什么？', today).start, '2026-12-16')
  assert.deepEqual(calendarDate('又照周一那招试了', '2026-12-10'), { start: '2026-12-07', end: '2026-12-07' })
  for (const serve of ['一发', '二发']) {
    assert.deepEqual(requestedWindow(`上周${serve}降速后发进几个？`, today), diaryWindow('上周', today))
    assert.deepEqual(requestedWindow(`七月${serve}降速后发进几个？`, today), first('七月'))
  }
  assert.equal(diaryWindow('上周三', today), undefined)
})

test('an invalid, incomplete, vague or future date cannot fall back to a wider search', () => {
  for (const when of ['七月二十', '7月20', '7月32日', '11月31号', '2026-02-29', '2025-03-088',
    '上上个月', '上上周三', '上周和本周', '11月到12月', '3、4月', '十一月下旬', '11月20日以前', '7月上半月',
    '上个月20', '上周之后', '上周后半段', '近几天', '这几天', '前些天', '近几个星期', '过去几场',
    '只看近三次', '这个夏天', '上赛季', '上季度', '明天', '下个月',
    '下周一', '下个礼拜三', '本周五', '12月22日', '2027年1月']) {
    assert.equal(first(when), undefined, when)
    assert.equal(requestedWindow(`查${when}的笔记`, today), undefined, when)
  }
})

test('only current in-range player prose reaches a private read', () => {
  const note = (id, text, date = today) => ({ id, text, date, kind: '自练' })
  const rows = [
    note('a', '旧的原文。'), note('b', '已撤销。'), { id: 'b', deleted: true },
    { ...note('a', '编辑后。\n视频 · 自动评语。'), rawText: '旧的原文。', blocks: [{ note: '组内备注。' }] },
    note('c', '没有分组。', '2026-12-02'), note('d', '范围外。', '2026-11-30'),
    note('e', '明天。', '2026-12-22'), note('f', '无效。', '2026-12-00'),
    { ...note('g', '不是训练。'), type: 'coach' }, note('h', '只记录：正手。'),
    note('i', '不要查我的日记。'), note('j', '别留这段，反手。'), note('k', '我手腕疼。'),
    { ...note('l', '不应留下。'), blocks: [{ note: '只记一下。' }] },
  ]
  assert.deepEqual(visibleNotes(rows, first('十二月')), [
    { date: '2026-12-02', kind: '自练', prose: '没有分组。' },
    { date: today, kind: '自练', prose: '编辑后。\n组内备注。' },
  ])
})
