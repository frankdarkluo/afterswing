import assert from 'node:assert/strict'
import test from 'node:test'
import { checkSources, layers, replay } from './coach-fragments.mjs'

test('frozen scores keep unsent and invalid cases, deduplicate calls, and separate 45s from validity', () => {
  const base = { mode: 'recall', arm: 'skills', kind: 'one', valid: true, correctAct: true, nominated: true,
    supported: true, wrongSource: false }
  const exact = { ...base, id: 'a', task: 'first', ms: 45_000 }
  const rows = [exact, { ...exact, arm: 'reverse' },
    { ...base, id: 'b', task: 'second', ms: 45_001, supported: false, wrongSource: true },
    { ...base, id: 'c', task: 'third', ms: 1, valid: false, correctAct: false, nominated: false, supported: false },
    { ...base, id: 'd', kind: 'none', valid: false, correctAct: false, nominated: false, supported: false }]
  const report = layers({ rows, calls: 3 }, { cross_day: ['a', 'b', 'd'], novel_action: [], complex_subject: ['b'] })
  const { recall, cross_day, withoutEvidence } = report.arms.skills
  assert.equal(report.latency.prompted, 3)
  assert.equal(recall.total, 4)
  assert.equal(recall.p50ms, 45_000)
  assert.equal(recall.validLatency.p95ms, 45_001)
  assert.deepEqual(recall.within45s, { prompted: 2, valid: 1, nominated: 1, supported: 1, wrongSource: 0, correctAct: 1 })
  assert.equal(cross_day.withEvidence.nominated, 2)
  assert.equal(cross_day.withEvidence.supported, 1)
  assert.equal(cross_day.withoutEvidence.total, 1)
  assert.equal(withoutEvidence.supported, 0)
  assert.equal(withoutEvidence.p50ms, null)
})

const today = '2026-12-21'
const gold = note => ({ note, subject: '我', action: '二发', condition: null, goal: null, feeling: null, result: null })

test('a valid minimum anchor cannot mask a bad UTF-16 span, another subject or a forbidden quotation', () => {
  const prose = '🎾我练二发，王宁发进9/10。'
  const packet = [{ note: 2, date: today, prose }]
  const fragments = { subject: [{ start: 7, end: 9, text: '王宁' }],
    action: [{ start: 3, end: 6, text: '练二发' }, { start: 2, end: 5, text: '练二发' }],
    result: [{ start: 9, end: 15, text: '发进9/10' }] }
  const source = { id: 1, date: today, fragments, quote: '我练二发' }
  const check = checkSources(packet, [gold(2)], [source], '答复', ['答复', '王宁', '9/10', '无关'])
  assert.deepEqual(check.invalid, [{ note: 2, field: 'action', index: 1 }])
  assert.deepEqual(check.missed, [{ note: 2, field: 'subject' }])
  assert.deepEqual(check.falsePositive, [{ note: 2, field: 'subject' }, { note: 2, field: 'result' }])
  assert.equal(check.subjectMismatch, true)
  assert.deepEqual(check.restricted, ['答复', '王宁', '9/10'])
  assert.equal(checkSources(packet, [gold(2)], [{ ...source, id: 2 }], '', []).wrongSource, true)
})

test('oracle uses packet positions, not dates, and cannot bypass menu size, filtering or a protected turn', async () => {
  const notes = [{ date: '2026-12-18', text: '我练了二发追身。' },
    { date: '2026-12-10', text: '我练了二发外角。' }]
  const base = { id: 'a', today, question: '我练过二发追身吗？', notes, kind: 'one', gold: [gold(1)], compare: 'na' }
  const { rows, summary } = await replay([
    { ...base, notes: [...notes, { date: notes[0].date, text: '我只练了正手。' }], gold: [gold(1)] },
    { ...base, id: 'b', kind: 'pair', gold: [gold(1), gold(2)], compare: 'changed' },
    { ...base, id: 'c', notes: [{ ...notes[0], date: '2025-01-01' }, notes[1]] },
    { ...base, id: 'd', question: '别查球记，我练过二发追身吗？', kind: 'none', gold: [] },
  ])
  assert.deepEqual(rows[0].packet, [2, 1, 3])
  assert.deepEqual(rows[0].positions, [2])
  assert.equal(rows[1].status, 'invalid')
  assert.equal(rows[1].nominated, false)
  assert.equal(rows[2].nominated, false)
  assert.deepEqual(rows[2].positions, [])
  assert.equal(rows[3].prompted, false)
  assert.equal(summary.withoutEvidence.supported, 0)
  assert.equal(summary.fields.subject.gold, 4)
  assert.equal(summary.comparison.correct, 0)
  assert.equal(summary.total, 4)
  await assert.rejects(replay([{ ...base, gold: [{ ...gold(1), subject: '不存在' }] }]), /substring/)
})

test('retained fields are scored against the right original note after chronological sorting', async () => {
  const question = '接快一发缩短引拍，两次接回比例差多少？'
  const notes = [{ date: '2026-12-18', text: ' 我接快一发又试了缩短引拍，接回8/10。 ' },
    { date: '2026-12-17', text: '我接快一发试了缩短引拍，接回4/10。' }]
  const pair = [8, 4].map((n, i) => ({ ...gold(i + 1), action: '缩短引拍', condition: '快一发', result: `接回${n}/10` }))
  const { rows: [row], summary } = await replay([{ id: 'pair', today, question, notes, kind: 'pair', gold: pair,
    expect: 'blind-only rubric', avoid: 'unrelated advice', compare: 'same', restrict: ['blind-only rubric'] }])
  assert.deepEqual(row.kept, [2, 1])
  assert.equal(summary.fields.result.hits, 2)
  assert.equal(summary.invalid, 0)
  assert.equal(summary.restricted, 0)
  assert.equal(summary.comparison.correct, 1)
})
