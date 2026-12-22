// Offline, synthetic data only. Neither mode runs inference or grades answer quality.
// node tools/coach-fragments.mjs --groups groups.json primary-score.json transfer-score.json
// node tools/coach-fragments.mjs --gold cases.json
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const count = (rows, keys) => Object.fromEntries(keys.map(k => [k, rows.filter(r => r[k]).length]))
const withEvidence = r => r.kind !== 'none'
const withoutEvidence = r => r.kind === 'none'
const noteCount = { one: 1, partial: 1, pair: 2, none: 0 }

function timing(rows) {
  const times = rows.map(r => r.ms).sort((a, b) => a - b)
  const percentile = p => times[Math.ceil(times.length * p) - 1] ?? null
  return { p50ms: percentile(.5), p95ms: percentile(.95) }
}

function measure(rows, keys = []) {
  const prompted = rows.filter(r => r.task)
  const within = prompted.filter(r => r.ms <= 45_000)
  const flags = ['valid', ...keys]
  return { total: rows.length, prompted: prompted.length, ...timing(prompted), ...count(rows, flags),
    validLatency: timing(prompted.filter(r => r.valid)),
    within45s: { prompted: within.length, ...count(within, flags) } }
}

// Keep the frozen harness's exact-set flags, including its strict abstention rule.
export function layers({ rows, calls }, groups) {
  assert.equal(new Set(rows.map(r => `${r.arm}/${r.id}`)).size, rows.length, 'Duplicate arm/case')
  for (const r of rows) {
    const keys = r.mode === 'talk' ? ['correct'] : ['nominated', 'supported', 'wrongSource']
    if (r.mode === 'recall' && r.arm !== 'locate') keys.push('correctAct')
    if (r.mode === 'recall') assert.ok(Object.hasOwn(noteCount, r.kind), r.id)
    assert.ok(['talk', 'recall'].includes(r.mode) && ['valid', ...keys].every(k => typeof r[k] === 'boolean'), r.id)
    assert.ok(r.task ? Number.isFinite(r.ms) && r.ms >= 0 : !r.valid && r.ms == null, r.id)
  }
  // E.g. a one-note reverse packet can reuse a skills call, but each arm keeps its case.
  const distinct = new Map(rows.filter(r => r.task).map(r => [r.task, r]))
  assert.equal(distinct.size, calls, 'Missing or extra calls')
  const arms = {}
  for (const [arm, items] of Object.entries(Object.groupBy(rows, r => r.arm))) {
    const talk = items.filter(r => r.mode === 'talk')
    const recall = items.filter(r => r.mode === 'recall')
    const result = arms[arm] = { all: measure(items) }
    if (talk.length) result.talk = measure(talk, ['correct'])
    if (!recall.length) continue
    const keys = ['nominated', 'supported', 'wrongSource']
    if (arm !== 'locate') keys.push('correctAct')
    result.recall = measure(recall, keys)
    result.withEvidence = measure(recall.filter(withEvidence), keys)
    result.withoutEvidence = measure(recall.filter(withoutEvidence), keys)
    for (const name of ['novel_action', 'cross_day', 'complex_subject']) {
      const subset = recall.filter(r => groups[name].includes(r.id))
      result[name] = { ...measure(subset, keys),
        withEvidence: measure(subset.filter(withEvidence), keys),
        withoutEvidence: measure(subset.filter(withoutEvidence), keys) }
    }
  }
  return { calls, latency: measure([...distinct.values()]), arms }
}

const fields = ['subject', 'action', 'condition', 'goal', 'feeling', 'result']

// One slot per original note and field. An incorrect nonempty slot is both
// an extra and a miss. Check every span, even after the minimum gold anchor hits.
export function checkSources(packet, gold, sources, text, restrict) {
  const hits = new Set()
  const falsePositive = [], invalid = [], kept = [], cited = [text]
  let anchors = 0, wrongSource = false
  for (const { id, date, quote, fragments = {} } of sources) {
    const row = Number.isInteger(id) && packet[id - 1]
    const note = row?.note ?? null
    const target = row && date === row.date && !kept.includes(note) && gold.find(g => g.note === note)
    if (!target) wrongSource = true
    kept.push(note)
    cited.push(quote)
    for (const [field, spans] of Object.entries(fragments)) {
      assert.ok(fields.includes(field) && Array.isArray(spans), `Unexpected fragment field: ${field}`)
      let hit = false
      for (const [index, { start, end, text }] of spans.entries()) {
        anchors++
        cited.push(text)
        if (!row || row.date !== date || !Number.isInteger(start) || !Number.isInteger(end) ||
            start < 0 || start >= end || end > row.prose.length || row.prose.slice(start, end) !== text)
          invalid.push({ note, field, index })
        else if (target?.[field] && text.includes(target[field])) hit = true
      }
      if (hit) hits.add(`${note}/${field}`)
      else if (spans.length) falsePositive.push({ note, field })
    }
  }
  const missed = gold.flatMap(g => fields.filter(f => g[f] !== null && !hits.has(`${g.note}/${f}`))
    .map(field => ({ note: g.note, field })))
  return { kept, wrongSource, anchors, invalid, hits: hits.size, missed, falsePositive,
    subjectMismatch: falsePositive.some(x => x.field === 'subject'),
    restricted: restrict.filter(s => cited.some(t => t?.includes(s))) }
}

async function replayCase({ id, today, question, notes, kind, gold, restrict = [], compare }) {
  // Summarizing a frozen score file must not load the current host or its prompts.
  const { createRehearsal } = await import('../backend/local/harness.mjs')
  const { diaryProse, diaryReply } = await import('../core/memory/diary.ts')
  const { validDay } = await import('../core/memory/personal.ts')
  const { session } = await import('../core/training/training.ts')
  assert.ok(id && validDay(today) && typeof question === 'string' && question.trim(), id)
  assert.ok(['same', 'changed', 'unavailable', 'na'].includes(compare), id)
  assert.ok(Array.isArray(restrict) && restrict.every(s => typeof s === 'string' && s.length), id)
  assert.equal(gold.length, noteCount[kind], id)
  const expected = gold.map(g => g.note)
  assert.equal(new Set(expected).size, gold.length, id)
  for (const g of gold) {
    assert.ok(Number.isInteger(g.note) && g.note > 0 && g.note <= notes.length, id)
    for (const field of fields) {
      const anchor = g[field]
      assert.ok(anchor === null || typeof anchor === 'string' && anchor && notes[g.note - 1].text.includes(anchor),
        `${id}/${g.note}/${field}: gold must be a substring or null`)
    }
  }
  const sessions = notes.map(({ date, text }, i) => session.parse({
    date, text, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, kind: '其他', blocks: [],
  }))
  const state = { sessions }
  const turn = { source: 'synthetic', mode: 'locate', today, question }
  // Use the real host for preflight, evidenceWindow, menu limits and verifyProposal.
  // The completion contains packet positions only, never the fields or rubrics.
  const coach = createRehearsal({ read: () => state, complete: () => ({
    id: task.id, ended: true, raw: JSON.stringify(positions),
  }) })
  const task = coach.prompt(turn)
  const originals = sessions.map(({ date, text }, i) => ({ note: i + 1, date, prose: diaryProse(text).trim() }))
  const packet = (task ? JSON.parse(task.messages[1].content).notes : []).map(([pos, date, prose], i) => {
    const at = originals.findIndex(n => n.date === date && n.prose === prose)
    assert.ok(at >= 0 && pos === i + 1, `${id}: unmatched packet entry`)
    return originals.splice(at, 1)[0]
  })
  const positions = packet.flatMap((n, i) => expected.includes(n.note) ? [i + 1] : [])
  const { act, status, text = null, sources, rejections = [], comparison = 'na' } = await coach.ask(turn)
  const checks = checkSources(packet, gold, sources, text, restrict)
  const local = diaryReply(sessions.toReversed(), today, question, []) ?? null
  return { id, kind, question, local, text, status, prompted: !!task, valid: !!act,
    packet: packet.map(n => n.note), positions, nominated: !!act && positions.length === gold.length,
    supported: !!act && !checks.wrongSource && sources.length === gold.length,
    sources, rejections, ...checks, localRestricted: restrict.filter(s => local?.includes(s)),
    compare, comparison, correctComparison: compare === comparison }
}

export async function replay(cases) {
  assert.ok(cases.length && new Set(cases.map(c => c.id)).size === cases.length, 'Empty or duplicate cases')
  const rows = []
  for (const sample of cases) rows.push(await replayCase(sample))
  const totals = items => ({ total: items.length, ...count(items, ['prompted', 'valid', 'nominated', 'supported', 'wrongSource']) })
  const comparisons = rows.filter(r => r.compare !== 'na')
  const summary = { ...totals(rows), withEvidence: totals(rows.filter(withEvidence)), withoutEvidence: totals(rows.filter(withoutEvidence)),
    anchors: rows.reduce((n, r) => n + r.anchors, 0), invalid: rows.flatMap(r => r.invalid).length,
    subjectMismatch: rows.filter(r => r.subjectMismatch).length, restricted: rows.filter(r => r.restricted.length).length,
    localRestricted: rows.filter(r => r.localRestricted.length).length,
    comparison: { total: comparisons.length, correct: comparisons.filter(r => r.correctComparison).length,
      unexpected: rows.filter(r => r.compare === 'na' && !r.correctComparison).length }, fields: {} }
  for (const field of fields) {
    const gold = cases.flatMap(c => c.gold).filter(g => g[field] !== null).length
    const anchors = rows.flatMap(r => r.sources).flatMap(s => s.fragments?.[field] ?? []).length
    const invalid = rows.flatMap(r => r.invalid).filter(x => x.field === field).length
    const missed = rows.flatMap(r => r.missed).filter(x => x.field === field).length
    const falsePositive = rows.flatMap(r => r.falsePositive).filter(x => x.field === field).length
    summary.fields[field] = { gold, hits: gold - missed, missed, falsePositive, anchors, invalid }
  }
  return { summary, rows }
}

if (import.meta.main) {
  const { values: { groups, gold }, positionals } = parseArgs({ allowPositionals: true,
    options: { groups: { type: 'string' }, gold: { type: 'string' } } })
  assert.ok(groups && !gold && positionals.length || gold && !groups && !positionals.length,
    'Use --groups groups.json score.json [...] or --gold cases.json')
  const read = file => JSON.parse(readFileSync(file, 'utf8'))
  const rubric = groups && read(groups)
  const output = gold ? await replay(read(gold)) : { reports: positionals.map(file => layers(read(file), rubric)) }
  console.log(JSON.stringify(output, null, 2))
}
