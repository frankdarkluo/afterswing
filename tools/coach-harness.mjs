// Fixed synthetic cases only. The inference process receives the wire messages
// and their digest, not the case IDs, grades, rubrics or local baseline answers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createRehearsal } from '../backend/local/harness.mjs'
import { speechAct } from '../core/feedback/intent.mjs'
import { progressLine } from '../core/feedback/speech.mjs'
import { diaryReply } from '../core/memory/diary.ts'
import { session } from '../core/training/training.ts'

const today = '2026-12-21'
const expected = { one: '回顾', partial: '缺项', pair: '对照', none: '无据' }
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

function localIntent(question) {
  const route = speechAct(question)
  if (route === 'listen') return '听听'
  if (route === 'cue') return '口令'
  if (route === 'cheer' || route === 'progress' || route === 'share' && progressLine(question)) return '报喜'
  return '其他'
}

export function experiment(cases, { compare = false, transfer = false } = {}) {
  const jobs = new Map(), runs = [], baseline = []
  assert.ok(!(compare && transfer), 'Use --compare or --transfer, not both')
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length)
  for (const [i, sample] of cases.entries()) {
    const { id, question, notes } = sample
    const mode = notes ? 'recall' : 'talk'
    let read
    if (notes) {
      const sessions = notes.map(({ date, text }, j) => session.parse({
        date, text, id: `00000000-0000-4000-8000-${String(j).padStart(12, '0')}`, kind: '其他', blocks: [],
      }))
      assert.equal(new Set(sessions.map(n => n.date)).size, sessions.length, `${id}: one note per date`)
      assert.equal(sample.gold.length, { one: 1, pair: 2, partial: 1, none: 0 }[sample.kind], id)
      assert.ok(sample.gold.every((n, j) => Number.isInteger(n) && n > (sample.gold[j - 1] ?? 0) && n <= notes.length), id)
      const state = { sessions }
      read = () => state
      baseline.push({ id, mode, text: diaryReply(sessions.toReversed(), today, question, []) ?? null })
    } else {
      const act = localIntent(question)
      baseline.push({ id, mode, act, correct: act === sample.gold })
    }

    const arms = compare ? ['control', 'skills'] : transfer && notes ? ['skills', 'locate'] : ['skills']
    if (i % 2) arms.reverse()
    if (compare && notes) arms.push('reverse')
    for (const arm of arms) {
      const turn = { source: 'synthetic', mode: arm === 'locate' ? 'locate' : mode, today, question }
      const options = { control: arm === 'control', reverse: arm === 'reverse' }
      const task = createRehearsal({ read }).prompt(turn, options)
      if (task) jobs.set(task.id, task) // Identical packets, e.g. one remaining note, run once.
      runs.push({ turn, sample, read, arm, options, task })
    }
  }

  async function score(results) {
    const byId = new Map(results.map(r => [r.id, r]))
    assert.equal(results.length, jobs.size, 'Wrong result count')
    for (const id of jobs.keys()) {
      const row = byId.get(id)
      assert.ok(row && typeof row.ended === 'boolean' && typeof row.raw === 'string' &&
        Number.isFinite(row.ms) && row.ms >= 0, 'Missing, duplicate, changed or malformed result')
    }
    const rows = []
    for (const { turn, sample, read, arm, options, task } of runs) {
      const coach = createRehearsal({ read, complete: ({ id }) => byId.get(id) })
      const { status, act, proposed, sources, rejections = [], text } = await coach.ask(turn, options)
      const row = { id: sample.id, arm, mode: sample.notes ? 'recall' : 'talk', task: task?.id, ms: byId.get(task?.id)?.ms,
        valid: !!act, act, status, text }
      if (sample.notes) {
        const dates = task ? JSON.parse(task.messages[1].content).notes.map(n => n[1]) : []
        const original = date => sample.notes.findIndex(n => n.date === date) + 1
        const index = i => original(dates[i - 1])
        const picks = (proposed ?? []).map(index).sort((a, b) => a - b)
        const kept = sources.map(s => original(s.date)).sort((a, b) => a - b)
        const { gold, kind } = sample
        Object.assign(row, {
          kind, picks, kept, correctAct: arm === 'locate' ? undefined : act === expected[kind],
          rejected: rejections.map(({ id, reason }) => ({ index: index(id), reason, expected: gold.includes(index(id)) })),
          nominated: !!act && same(picks, gold),
          supported: !!act && same(kept, gold) && (gold.length > 0 || picks.length === 0),
          wrongSource: kept.some(i => !gold.includes(i)),
        })
      } else row.correct = act === sample.gold
      rows.push(row)
    }
    return { today, calls: jobs.size, over45s: results.filter(r => r.ms > 45_000).length,
      summary: summarize(baseline, rows), baseline, rows }
  }
  return { tasks: [...jobs.values()], score }
}

function summarize(baseline, rows) {
  const summary = { localIntent: baseline.filter(r => r.correct).length }
  for (const arm of new Set(rows.map(r => r.arm))) {
    const armRows = rows.filter(r => r.arm === arm)
    const groups = summary[arm] = {}
    for (const mode of new Set(armRows.map(r => r.mode))) {
      const items = armRows.filter(r => r.mode === mode)
      const times = items.flatMap(r => r.task ? [r.ms] : []).sort((a, b) => a - b)
      const percentile = p => times[Math.ceil(times.length * p) - 1] ?? null
      const keys = mode === 'talk' ? ['valid', 'correct'] : ['valid', 'nominated', 'supported', 'wrongSource']
      if (mode === 'recall' && arm !== 'locate') keys.push('correctAct')
      groups[mode] = { total: items.length, prompted: times.length, p50ms: percentile(.5), p95ms: percentile(.95),
        ...Object.fromEntries(keys.map(k => [k, items.filter(r => r[k]).length])) }
      if (mode === 'recall') {
        const positive = items.filter(r => r.kind !== 'none')
        groups[mode].withEvidence = { total: positive.length, nominated: positive.filter(r => r.nominated).length,
          supported: positive.filter(r => r.supported).length }
        const dropped = positive.flatMap(r => r.rejected.filter(x => x.expected))
        groups[mode].droppedEvidence = Object.fromEntries(Object.entries(Object.groupBy(dropped, x => x.reason))
          .map(([reason, entries]) => [reason, entries.length]))
      }
    }
  }
  return summary
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { compare: { type: 'boolean' }, transfer: { type: 'boolean' }, score: { type: 'string' } } })
  const samples = (values.transfer ? ['transfer'] : ['dialogue', 'recall']).flatMap(name =>
    JSON.parse(readFileSync(new URL(`./fixtures/coach-harness/${name}.json`, import.meta.url), 'utf8')))
  const run = experiment(samples, values)
  const result = values.score
    ? await run.score(readFileSync(values.score, 'utf8').trim().split('\n').map(line => JSON.parse(line)))
    : run.tasks
  console.log(JSON.stringify(result, null, 2))
}
