import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import flat from '../content/motion/anim3d/sv.flat.json' with { type: 'json' }
import kick from '../content/motion/anim3d/sv.kick.json' with { type: 'json' }
import overhead from '../content/motion/anim3d/oh.standing.json' with { type: 'json' }
import { session, weekOf } from '../core/training/training.ts'
import { lessons as coach } from '../core/coaching/notebook.mjs'
import { pictures, pictureFor } from '../frontend/src/technique/teaching.ts'
import { topics } from '../frontend/src/today/home.ts'
import { lessons } from '../core/coaching/homeLessons.ts'
import { exercise, drillRound } from '../frontend/src/today/drills.ts'
import { compareTraining, linked } from '../frontend/src/calendar/review.ts'
import { comparison, comparisons } from '../frontend/src/training/comparison.ts'

test('each of 24 topics has two different exercises with an observation and a count', () => {
  const picks = drillRound({ topic: 'adjust', alternate: true })
  assert.equal(picks.length, 48)
  assert.equal(new Set(picks.slice(0, 24).map((p) => p.topic)).size, 24)
  assert.equal(new Set(picks.map((p) => exercise(p).drill)).size, 48)
  for (const pick of picks) {
    const item = exercise(pick)
    assert.match(item.count, /\d+/)
    assert.ok(item.instruction.length > 14)
  }
})
test('visual cues cover all current coach lessons with two poses and two explanations', () => {
  assert.deepEqual(Object.keys(pictures).sort(), Object.keys(coach).sort())
  assert.equal(pictureFor('constructor'), undefined)
  for (const item of Object.values(pictures)) {
    assert.equal(item.phases.length, 2)
    assert.notEqual(item.image, item.plain)
  }
})
const row = (date, text, extra = {}) => ({ id: randomUUID(), kind: '对拉', date, text, blocks: [], ...extra })
const practice = { topic: 'adjust', alternate: false }
test('both marker drills and both lob drills keep their saved exercise links and separate histories', () => {
  for (const topic of ['around', 'lob']) {
    for (const alternate of [false, true]) {
      const practice = { topic, alternate }
      const prior = session.parse(row('2026-12-01', '第一轮', { practice }))
      const other = row('2026-12-02', '换练习', { practice: { topic, alternate: !alternate } })
      const now = row('2026-12-03', '再练', { practice })
      assert.deepEqual(linked(prior), practice)
      assert.equal(compareTraining(now, [prior, other]).previous, prior)
      assert.match(exercise(practice).instruction, topic === 'around' ? /绕.*标记/ : /挑高/)
    }
  }
})
test('only an explicitly linked exercise can collect exercise feedback or match the same drill', () => {
  const now = row('2026-12-15', '来得及了', { practice: { ...practice, result: '有帮助' } })
  const prior = row('2026-12-08', '还在往前冲', { practice })
  const others = [
    row('2026-12-14', '一短一深'),
    row('2026-12-14', '试了', { practice: { ...practice, alternate: true } }),
    row(now.date, '同日', { practice }),
    row('2026-12-16', '以后', { practice }),
  ]
  assert.deepEqual(session.parse(now), now)
  assert.equal(compareTraining(now, [prior, ...others]).previous, prior)
  assert.equal(compareTraining(now, others), undefined)
  assert.equal(linked({ ...now, practice: { ...practice, topic: 'other' } }), undefined)
  assert.equal(session.safeParse({ ...now, practice: { ...practice, result: 'auto' } }).success, false)
})
test('respect dates and keep different strokes, feeding methods and unknown hit counts separate', () => {
  const b = { category: 'fh', balls: 10, method: '喂球', hits: 5 }
  const now = row('2026-02-02', '正手', { blocks: [b, b, { ...b, hits: undefined }] })
  const prior = row('2026-01-25', '正手', { blocks: [{ ...b, hits: 0 }] })
  const wrong = row('2026-02-01', '正手', {
    blocks: [
      { ...b, method: '对墙' },
      { ...b, category: 'bh' },
      { ...b, hits: undefined },
    ],
  })
  assert.deepEqual(compareTraining(now, [prior, wrong]).totals, ['0 / 10 球', '10 / 20 球'])
  assert.equal(compareTraining(now, [wrong]), undefined)
  const first = row('2026-02-01', '双反顺手了')
  const second = row('2026-02-09', '双手反拍总是打晚了')
  assert.equal(compareTraining(second, [first]).subject, '反手')
  assert.equal(compareTraining(second, [{ ...first, text: '正手和双反' }]), undefined)
  assert.equal(compareTraining(second, [{ ...first, kind: '比赛' }]), undefined)
})
test('calendar weeks start on Monday and run across month, leap day, and year boundaries', () => {
  assert.equal(weekOf('2026-01-01')[0], '2025-12-29')
  assert.equal(weekOf('2024-03-03')[3], '2024-02-29')
  assert.equal(weekOf('2024-03-04')[6], '2024-03-10')
})
test('comparison maps an explicitly selected time to a reference phase and clips both ends', () => {
  for (const [topic, [, phase]] of Object.entries(comparisons)) {
    assert.ok(topics.includes(topic))
    assert.ok(lessons[topic].phases[phase])
  }
  const sync = comparison(1.2, 2.4, 2.5, 0.62)
  assert.equal(sync.start, 0)
  assert.equal(sync.end, 2.15)
  assert.equal(sync.demoTime(1.2), 1.55)
  assert.equal(sync.localTime(0.62), 1.2)
  assert.equal(sync.available(0), false)
  const atEnd = comparison(17, 17, 2, 0.5)
  assert.equal(atEnd.end, 17)
  assert.equal(atEnd.available(0.8), false)
  assert.equal(atEnd.demoTime(16.5), 0.5)
  assert.equal(comparison(0, 0, 2, 0.4), undefined)
  assert.equal(comparison(0, 2, NaN, 0.2), undefined)
})
test('lesson contact stays in its authored frame without stretching playback to the padded film', () => {
  for (const take of [kick, overhead]) {
    const seconds = take.duration_ms / 1000
    const film = Math.ceil(take.duration_ms * 30 / 1000) / 30
    const hit = take.phases.find((p) => p.name === 'contact').t
    const anchor = 8.125, sync = comparison(anchor, 23.71, film, hit, seconds)
    assert.equal(Math.floor(sync.demoTime(anchor) * 30), Math.floor(hit * seconds * 30))
    assert.ok(Math.abs(sync.end - sync.start - film) < 1e-9)
    assert.ok(Math.abs(sync.demoTime(anchor + 0.04) - hit * seconds - 0.04) < 1e-9)
    assert.ok(Math.abs(sync.localTime(0.5) - anchor - (0.5 - hit) * seconds) < 1e-9)
    const short = comparison(0.02, 0.06, film, hit, seconds)
    assert.deepEqual([short.start, short.end], [0, 0.06])
    assert.equal(short.available(0.5), false)
    assert.ok(short.available(hit))
  }
  assert.equal(comparison(1, 3, 2, 0.4, 0), undefined)
})
test('seeking an authored phase survives native millisecond truncation without rounding early hits up', () => {
  const phase = (name) => flat.phases.find((p) => p.name === name).t
  const seconds = flat.duration_ms / 1000, film = Math.ceil(seconds * 30) / 30
  for (const [anchor, target, name, ms] of [[8.125, 'contact', 'landing', 3200], [7.44, 'toss', 'ready', 1400]]) {
    const sync = comparison(anchor, 20, film, phase(target), seconds)
    assert.equal(Math.trunc(sync.demoTime(sync.localTime(phase(name))) * 1000), ms)
  }
  const chip = comparison(8.125, 20, 2, 1.29996 / 2)
  assert.equal(Math.floor(chip.demoTime(chip.anchor) * 30), 38)
  // The landing would be just beyond the recording. Clamping it would show frame 95, not 96.
  const short = comparison(1.37, 1.6, film, phase('contact'), seconds)
  assert.ok(short.available(phase('contact')))
  assert.equal(short.available(phase('landing')), false)
})
