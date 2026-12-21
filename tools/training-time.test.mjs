import { test } from 'node:test'
import assert from 'node:assert/strict'
import { session, weekOf } from '../core/training/training.ts'
import { dateParts, dateSelection, dateText, durationParts, durationSelection, durationText } from '../core/training/time.mjs'

const limits = ({ columns }) => columns.map(({ min, max, value }) => [min, max, value])

test('日期按月末夹取，不改写草稿里的原定日', () => {
  assert.deepEqual(dateParts('2026-12-09'), [2026, 12, 9])
  assert.equal(dateText('2026-12-09'), '2026 年 12 月 9 日')
  const pick = parts => dateSelection(parts, '1900-01-01', '2026-12-19')
  const draft = Object.freeze([2024, 2, 31])
  assert.equal(pick(draft).value, '2024-02-29')
  assert.equal(pick([2024, 3, draft[2]]).value, '2024-03-31')
  assert.equal(pick([2026, 4, 31]).value, '2026-04-30')
  assert.equal(pick([1900, 2, 29]).value, '1900-02-28')
  assert.equal(pick([2000, 2, 29]).value, '2000-02-29')
  assert.equal(pick([2026, 12, 31]).value, '2026-12-19')
})

test('跨年一周的年、月、日三列随上下界联动', () => {
  const days = weekOf('2026-01-01')
  const pick = parts => dateSelection(parts, days[0], days.at(-1))
  for (const day of days) assert.equal(pick(dateParts(day)).value, day)
  const first = pick([2025, 11, 1]), last = pick([2026, 2, 31])
  assert.equal(first.value, '2025-12-29')
  assert.equal(last.value, '2026-01-04')
  assert.deepEqual(limits(first), [[2025, 2026, 2025], [12, 12, 12], [29, 31, 29]])
  assert.deepEqual(limits(last), [[2025, 2026, 2026], [1, 1, 1], [1, 4, 4]])
})

test('时长保留每一分钟，24 小时只能选 0 分', () => {
  for (let n = 1; n <= 1440; n++) {
    const parts = durationParts(n)
    assert.deepEqual(parts, [Math.floor(n / 60), n % 60])
    assert.equal(durationSelection(parts).value, n)
  }
  const full = durationSelection(Object.freeze([24, 25]))
  assert.equal(full.value, 1440)
  assert.deepEqual(limits(full), [[0, 24, 24], [0, 0, 0]])
  assert.deepEqual([85, 60, 40].map(durationText), ['1 小时 25 分钟', '1 小时', '40 分钟'])
})

test('时长可空，零只用于滚轮临时态，不能写入训练', () => {
  assert.deepEqual(durationParts(), [0, 0])
  const { value } = durationSelection(durationParts())
  assert.equal(value, 0)
  assert.equal(durationText(), '')
  assert.equal(durationText(value), '')
  assert.ok(session.shape.minutes.safeParse(undefined).success)
  assert.ok(!session.shape.minutes.safeParse(value).success)
})
