import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { settingsOf } from '../core/coaching/api.ts'
import { acceptTrainingPlan, draftTrainingPlan, repeatTrainingPlan, startTrainingPlan } from '../core/coaching/trainingPlan.ts'
import { askVisualReview, visualReviewGate } from '../core/coaching/visualReview.ts'
import { dismissedCards } from '../core/coaching/library.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachRecall } from '../core/memory/recall.ts'
import { episodeOf, sessionInsight, visualMemory, visualReply } from '../core/memory/visualMemory.ts'
import { archiveShots, maxTrainingShots, recordShots } from '../core/memory/shotArchive.ts'
import { readTrainingBackup, trainingBackup } from '../frontend/src/training/data/backup.ts'
import { indexedStore } from '../frontend/src/training/data/indexed.ts'
import { edit, synchronize, visible } from '../frontend/src/training/data/replica.ts'
import { readShotFrames, VisualEditError } from '../frontend/src/training/data/visualJournal.ts'
import { syntheticPoseDraft } from './pose-fixture.ts'

const owner = randomUUID(), other = randomUUID()
const note = (day = 10) => ({ id: randomUUID(), date: `2026-12-${day}`, text: '正手球记', kind: '自练', blocks: [] })
const put = (db, row, editVisual, scope = owner) => db.update(scope, row.id,
  old => edit(scope, row.id, row, randomUUID(), 1, old), editVisual)
const revise = (db, row, patch) => db.update(owner, row.id, old => old, patch)
const meta = async (db, row) => (await db.snapshot(owner)).visuals.find(v => v.trainingId === row.id)
const remove = (db, row) => db.update(owner, row.id, old => edit(owner, row.id, null, randomUUID(), 2, old))
const score = (row, hits = 8) => ({ date: row.date, attempts: 20, successfulAttempts: hits })

async function store(t, name = randomUUID()) {
  const db = await indexedStore(randomUUID, name)
  t.after(() => db.close())
  return db
}
function video(row, variant = 1, patch = {}) {
  const { samples, ...clip } = syntheticPoseDraft()
  return { samples, clip: {
    ...clip, stroke: 'forehand', context: 'fixed', cameraAngle: 'rear', visibleBall: true, visibleRacket: true,
    date: row.date, ownerScope: owner, trainingId: row.id, id: randomUUID(),
    videoFingerprint: 'sha256:' + String(variant).repeat(64), ...patch,
  } }
}
function shotAt(row, time, stroke = 'forehand', film = 1) {
  const asset = video(row, film, { stroke, durationMs: 120000 })
  for (const point of [...asset.samples, ...asset.clip.frames]) point.timestampMs += time
  return { id: asset.clip.id, asset }
}
function planFor(...videos) {
  return acceptTrainingPlan(draftTrainingPlan({
    id: randomUUID(), technicalCardId: 'fh-05', dominantHand: 'right', cameraAngle: 'rear', context: 'fixed',
    evidenceRefs: videos.map(v => v.clip.id),
  }))
}
function finish(source, fields = { attempts: 20, successfulAttempts: 13, userFeedback: '有帮助' }) {
  return { sourceId: source.trainingId, expected: source.sourceRevision, planId: source.plan.id, sameConditions: true, fields }
}

// Run selections through the real adapter with a local mock; no network, user media or inference.
async function decisionFor(t, current, history) {
  const connection = { provider: 'compatible', model: 'vendor/vision', base: 'https://vision.example/v1',
    enabled: true, key: randomUUID(), scope: randomUUID() }
  const selection = (role, clip) => ({ finding: clip.features.preparationToBounceMs < 0 ? 'consistent' : 'counter', evidenceFrames: [3, 4].map(n =>
    ({ frameId: `${role}_${n}`, timestampMs: clip.frames[n - 1].timestampMs })) })
  const answer = { cardId: 'fh-05', current: selection('current', current), history: history ? selection('history', history) : null,
    recommendation: { sets: 2, ballsPerSet: 10 } }
  const provider = t.mock.method(globalThis, 'fetch', async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
  }))
  const result = await askVisualReview(connection, {
    ownerScope: owner, current, history, cardId: 'fh-05', question: '看看这拍正手',
    consent: { ownerScope: owner, current: true, history: !!history, extraFrames: true, connection: settingsOf(connection) },
  })
  provider.mock.restore()
  assert.ok(result.ok, result.reason)
  assert.equal(result.audit.historySent, !!history)
  return { review: result.review, model: connection.model, observation: 'confirmed', assessment: 'counter', reviewedOn: current.date }
}

test('IndexedDB v2 → v3 preserves offline changes and cursors; frames never enter snapshots, backups or sync payloads', async t => {
  const name = randomUUID(), row = note(), asset = video(row)
  const v2 = await openDB(name, 2, {
    upgrade(db) {
      db.createObjectStore('replicas', { keyPath: ['owner', 'id'] }).createIndex('owner', 'owner')
      db.createObjectStore('cursors')
    },
  })
  const old = edit(owner, row.id, row, randomUUID(), 1)
  await v2.put('replicas', old)
  await v2.put('cursors', 12, owner)
  v2.close()
  const db = await store(t, name)
  assert.deepEqual(await db.snapshot(owner), { rows: [old], visuals: [] })
  assert.equal(await db.cursor(owner), 12)
  await revise(db, row, { expected: 0, asset, plan: planFor(asset), baseline: score(row) })
  db.close()
  const reopened = await store(t, name)
  const raw = await openDB(name)
  assert.equal(raw.version, 3)
  raw.close()
  const { rows, visuals } = await reopened.snapshot(owner)
  assert.deepEqual(rows, [old])
  assert.ok(visuals[0].episode.hasSkeleton)
  assert.doesNotMatch(JSON.stringify(visuals), /imageDataUrl|base64|samples|landmarks/)
  assert.deepEqual(await reopened.readVisual(owner, row.id, 1), asset)
  assert.deepEqual(await readTrainingBackup(trainingBackup(visible(rows))), [row])
  const sent = []
  await synchronize(reopened, owner, {
    push: async item => { sent.push(item); return { ack: item.pending.changeId, revision: 13 } },
    pull: async () => [],
  })
  assert.deepEqual(sent.map(item => item.data), [row])
  assert.doesNotMatch(JSON.stringify(sent), /episode|Fingerprint|base64|landmarks|technicalCardId|baseline|userFeedback/)
  assert.deepEqual(await reopened.readVisual(owner, row.id, 1), asset)
})

test('an existing v3 note accepts several manually selected shots from one film; the archive never opens photos or writes a sync task', async t => {
  const name = randomUUID(), db = await store(t, name), row = note()
  const legacy = shotAt(row, 0)
  await put(db, row, { expected: 0, asset: legacy.asset })
  const before = await db.rows(owner)
  const serve = shotAt(row, 7000, 'serve')
  serve.asset.clip.context = 'solo'
  const details = { enabled: true, feeling: '有点赶', coachNote: '别急着下压', focus: '上旋发球' }
  const back = shotAt(row, 14000, 'backhand'), volley = shotAt(row, 27000, 'volley'), returned = shotAt(row, 38000, 'return')
  delete back.asset.samples
  const shots = [
    { ...serve, details }, { ...back, details: { enabled: false, focus: '双反' } }, volley, returned,
  ]
  await revise(db, row, { expected: 1, shots })
  const raw = await openDB(name)
  t.after(() => raw.close())
  assert.equal(raw.version, 3)
  assert.equal(await raw.count('frames'), 5)
  const { rows, visuals } = await db.snapshot(owner), index = archiveShots(visuals)
  assert.deepEqual(rows, before)
  assert.doesNotMatch(JSON.stringify(rows), /有点赶|别急着|上旋发球|videoFingerprint|imageDataUrl|enabled/)
  assert.doesNotMatch(JSON.stringify(index), /ownerScope|videoFingerprint|samples|imageDataUrl|base64|landmarks/)
  assert.deepEqual(index.map(s => s.stroke), ['底线正手', '发球', '反手', '截击', '接发'])
  assert.deepEqual(index.map(s => s.frames[0].timestampMs), [0, 7000, 14000, 27000, 38000])
  assert.equal(index[0].enabled, true)
  assert.equal(index[1].context, '自练')
  for (const [key, v] of Object.entries(details)) assert.equal(index[1][key], v)
  assert.equal(index[2].hasSkeleton, false)
  assert.equal(index[2].enabled, false)
  assert.deepEqual(await readShotFrames(db, owner, index[1]), serve.asset.clip.frames)
  await assert.rejects(readShotFrames(db, owner, index[2]), VisualEditError)
  await assert.rejects(readShotFrames(db, owner, { ...index[2], enabled: true }), VisualEditError)
  await assert.rejects(readShotFrames(db, other, index[1]), VisualEditError)
  assert.equal((await db.readVisual(owner, row.id, 2, back.id)).clip.enabled, false)
  assert.ok(visualReviewGate(serve.asset.clip, 'fh-05').length)
  assert.ok(!visualMemory(visuals, visible(rows), owner, row.date).episodes.has(back.id))
  await revise(db, row, { expected: 2, shots: [
    { id: legacy.id, asset: null }, { id: volley.id, asset: null }, { id: back.id, details: { enabled: true } },
  ] })
  await assert.rejects(readShotFrames(db, owner, index[1]), VisualEditError)
  assert.equal(await raw.count('frames'), 3)
  const refreshed = await meta(db, row)
  assert.equal(refreshed.episode.id, serve.id)
  assert.deepEqual(await db.readVisual(owner, row.id, 3), serve.asset)
  assert.deepEqual(await readShotFrames(db, owner, archiveShots([refreshed])[1]), back.asset.clip.frames)
  assert.equal(archiveShots([refreshed])[1].focus, undefined)
  assert.equal(visualReply(visualMemory([refreshed], [row], owner, row.date), '上次正手视频？', row.date).includes('没找到'), true)
  await remove(db, row)
  assert.equal(await raw.count('frames'), 0)
  assert.deepEqual((await db.snapshot(owner)).visuals, [])
})

test('the same time range cannot be relabelled to duplicate a shot; invalid, stale or oversized batches roll back', async t => {
  const db = await store(t), row = note(), a = shotAt(row, 1000), b = shotAt(row, 6000)
  await put(db, row, { expected: 0, shots: [a] })
  const before = await db.snapshot(owner)
  for (const shots of [
    [b, shotAt(row, 1000, 'serve')], [b, b], [{ ...b, id: a.id }],
    [b, { id: randomUUID(), asset: null }],
    [{ ...b, details: { enabled: true, focus: '上旋发球' } }],
    [{ ...b, details: { enabled: 'false' } }],
    [{ ...b, details: { enabled: true, feeling: '太'.repeat(241) } }],
    [{ ...b, details: { enabled: true, url: 'blob:preview' } }],
    Array.from({ length: maxTrainingShots }, (_, i) => shotAt(row, 9000 + i * 3000)),
  ]) {
    await assert.rejects(revise(db, row, { expected: 1, shots }), VisualEditError)
    assert.deepEqual(await db.snapshot(owner), before)
  }
  const [selection] = archiveShots(before.visuals)
  await assert.rejects(readShotFrames(db, owner, { ...selection, frames: selection.frames.slice(1) }), VisualEditError)
  await revise(db, row, { expected: 1, shots: [b] })
  await assert.rejects(revise(db, row, { expected: 1, shots: [{ id: b.id, asset: null }] }), VisualEditError)
  assert.deepEqual(await db.readVisual(owner, row.id, 2, b.id), b.asset)
})

test('filling unknown conditions on a saved replay updates both projections without reusing or rewriting a judgment', async t => {
  const db = await store(t), row = note(), a = shotAt(row, 2000), b = shotAt(row, 10000, 'serve')
  b.asset.clip.context = b.asset.clip.cameraAngle = 'unknown'
  const decision = await decisionFor(t, a.asset.clip)
  await put(db, row, { expected: 0, shots: [{ ...a, decision }, b] })
  const before = await meta(db, row)
  const fill = { context: 'solo', cameraAngle: 'side' }
  await assert.rejects(revise(db, row, { expected: 1, shots: [{ id: a.id, fill }] }), VisualEditError)
  await revise(db, row, { expected: 1, shots: [{ id: b.id, fill }] })
  const refreshed = await meta(db, row), [first, second] = archiveShots([refreshed])
  assert.equal(first.id, a.id)
  assert.deepEqual(refreshed.decision, decision)
  assert.equal(second.context, '自练')
  assert.equal(second.camera, '侧面')
  assert.deepEqual((await db.readVisual(owner, row.id, 2, b.id)).clip, { ...b.asset.clip, ...fill })
  await assert.rejects(readShotFrames(db, owner, archiveShots([before])[1]), VisualEditError)
  await assert.rejects(revise(db, row, { expected: 2, shots: [
    { id: b.id, fill: { ...fill, context: 'rally' } },
  ] }), VisualEditError)
})

test('only an explicit saved-shot confirmation updates both local copies; consent and old revisions do not carry over', async t => {
  const db = await store(t), row = note(), first = shotAt(row, 0, 'serve'), second = shotAt(row, 5000)
  Object.assign(second.asset.clip, { visibleBall: false, visibleRacket: false, cameraAngle: 'unknown' })
  await put(db, row, { expected: 0, shots: [first, second] })
  const before = await db.snapshot(owner)
  const confirm = { cardId: 'fh-05', visibleBall: true, visibleRacket: true }
  const fill = { context: 'fixed', cameraAngle: 'rear', confirm }
  const patch = { expected: 1, shots: [{ id: second.id, fill }] }
  for (const invalid of [{ ...confirm, visibleBall: false }, { ...confirm, visibleRacket: 1 },
    { ...confirm, cardId: 'fh-02' }, { ...confirm, allow: true }])
    await assert.rejects(revise(db, row, { expected: 1, shots: [{ id: second.id, fill: { ...fill, confirm: invalid } }] }), VisualEditError)
  await assert.rejects(revise(db, row, { ...patch, plan: planFor(second.asset) }), VisualEditError)
  assert.deepEqual(await db.snapshot(owner), before)
  await revise(db, row, patch)
  const after = await meta(db, row)
  assert.deepEqual(await db.rows(owner), before.rows)
  assert.equal(after.sourceRevision, 2)
  assert.deepEqual(await db.readVisual(owner, row.id, 2, first.id), first.asset)
  const saved = await db.readVisual(owner, row.id, 2, second.id)
  assert.deepEqual(saved, { ...second.asset, clip: { ...second.asset.clip, cameraAngle: 'rear', visibleBall: true, visibleRacket: true } })
  assert.deepEqual(after.otherShots[0].episode, episodeOf(saved))
  assert.deepEqual(visualReviewGate(saved.clip, 'fh-05'), [])
  assert.equal(after.otherShots[0].decision, undefined)
  await assert.rejects(revise(db, row, patch), VisualEditError)
  await assert.rejects(revise(db, row, { ...patch, expected: 2 }), VisualEditError)
  await assert.rejects(readShotFrames(db, owner, archiveShots(before.visuals)[1]), VisualEditError)
  await revise(db, row, { expected: 2, plan: planFor(saved) })
  assert.deepEqual((await meta(db, row)).plan.evidenceRefs, [second.id])
})

test('a checkbox cannot repair a wrong camera, missing hand mark, occlusion or a locked or disabled shot', async t => {
  const name = randomUUID(), db = await store(t, name), raw = await openDB(name)
  t.after(() => raw.close())
  for (const issue of ['angle', 'mark', 'occlusion', 'disabled', 'withdrawn', 'plan', 'decision', 'stroke', 'mismatch']) {
    const row = note(), asset = video(row, 1, { visibleRacket: false })
    const { clip } = asset
    if (issue === 'angle') clip.cameraAngle = 'side'
    if (issue === 'stroke') clip.stroke = 'return'
    if (issue === 'mark') clip.frames[0].phase = 'unmarked'
    if (issue === 'occlusion') { clip.quality.occlusion = true; delete asset.samples }
    if (issue === 'mark') clip.cameraAngle = 'front'
    await put(db, row, { expected: 0, asset })
    const r = await meta(db, row)
    if (issue === 'disabled') r.episode.enabled = false
    if (issue === 'withdrawn') r.episode.withdrawn = true
    if (issue === 'plan') r.plan = planFor(asset)
    if (issue === 'decision') r.decision = await decisionFor(t, { ...clip, visibleRacket: true })
    if (issue === 'mismatch') r.episode.frames[2].timestampMs++
    await raw.put('reviews', r)
    const confirm = { cardId: issue === 'mark' ? 'fh-02' : 'fh-05', visibleBall: true, visibleRacket: true }
    const fill = { context: 'fixed', cameraAngle: clip.cameraAngle, confirm }
    await assert.rejects(revise(db, row, { expected: 1, shots: [{ id: clip.id, fill }] }), VisualEditError, issue)
    await assert.rejects(revise(db, row, { expected: 1, plan: planFor(asset) }), VisualEditError, issue)
    assert.deepEqual(await meta(db, row), r)
    assert.deepEqual(await raw.get('frames', [owner, row.id]), asset)
    await remove(db, row)
  }
})

test('deleting an unrelated first shot preserves a plan based on the second; several retest shots imply no automatic binding', async t => {
  const db = await store(t), row = note(), next = note(11)
  const a = shotAt(row, 0, 'serve'), b = shotAt(row, 5000), plan = planFor(b.asset)
  await put(db, row, { expected: 0, shots: [a, b], plan, baseline: score(row) })
  await revise(db, row, { expected: 1, shots: [{ id: a.id, asset: null }] })
  const promoted = await meta(db, row)
  assert.equal(promoted.episode.id, b.id)
  assert.deepEqual(promoted.plan, plan)
  assert.deepEqual(promoted.baseline, score(row))
  await revise(db, row, { expected: 2, plan: startTrainingPlan(plan) })
  await put(db, next, { expected: 0, finish: finish(await meta(db, row)),
    shots: [shotAt(next, 0, 'forehand', 2), shotAt(next, 10000, 'forehand', 2)] })
  const result = await meta(db, next)
  assert.equal(result.outcome.successfulAttempts, 13)
  assert.deepEqual(result.outcome.visualEvidenceRefs, [])
})

test('same-day forehands are one vote; disabling one shot suppresses even paired evidence, without rejecting its siblings', async t => {
  const db = await store(t), row = note(), later = note(11)
  const a = shotAt(row, 0), b = shotAt(row, 5000), c = shotAt(later, 12000, 'forehand', 2)
  for (const { asset: { clip } } of [a, b, c]) {
    clip.frames[2].phase = 'ball_bounce'
    clip.frames[3].phase = 'preparation'
    clip.features.preparationToBounceMs = -200
  }
  const approve = async (shot, prior) => ({
    ...await decisionFor(t, shot.asset.clip, prior?.asset.clip), assessment: 'support',
  })
  const read = async () => {
    const { rows, visuals } = await db.snapshot(owner)
    return visualMemory(visuals, visible(rows), owner, later.date)
  }
  const d = await approve(b)
  await put(db, row, { expected: 0, shots: [{ ...a, decision: await approve(a) }, { ...b, decision: d }] })
  assert.equal((await read()).hypotheses[0].status, 'open')
  assert.equal((await read()).hypotheses[0].evidence.length, 2)
  assert.match(visualReply(await read(), '上次正手视频？', later.date), /2 拍正手/)
  const paired = await approve(c, b)
  await put(db, later, { expected: 0, shots: [{ ...c, decision: paired }], plan: planFor(c.asset, b.asset) })
  assert.equal((await read()).hypotheses[0].status, 'supported')
  await revise(db, row, { expected: 1, shots: [{ id: b.id, details: { enabled: false } }] })
  const held = await read(), disabled = (await db.readVisual(owner, row.id, 2, b.id)).clip
  assert.ok(visualReviewGate(disabled, 'fh-05').length)
  assert.ok(!held.episodes.has(b.id) && !held.decisions.has(c.id))
  assert.equal(held.plans.length, 0)
  assert.equal(held.hypotheses[0].status, 'open')
  assert.deepEqual(held.holds, [])
  await assert.rejects(revise(db, row, { expected: 2, shots: [{ id: b.id, decision: d }] }), VisualEditError)
  await assert.rejects(revise(db, later, { expected: 1, plan: startTrainingPlan((await meta(db, later)).plan) }), VisualEditError)
  await revise(db, row, { expected: 2, shots: [{ id: b.id, details: { enabled: true } }] })
  assert.equal((await read()).hypotheses[0].status, 'supported')
  await revise(db, row, { expected: 3, shots: [{ id: b.id, decision: { ...d, observation: 'rejected', assessment: 'open' } }] })
  const corrected = await read()
  assert.equal(corrected.hypotheses[0].evidence.length, 1)
  assert.equal(corrected.hypotheses[0].status, 'open')
  assert.deepEqual(corrected.holds, [])
  assert.equal(corrected.decisions.has(c.id), false)
  const withdrawn = archiveShots([(await meta(db, row))]).find(s => s.id === b.id)
  assert.equal(withdrawn.withdrawn, true)
  await assert.rejects(readShotFrames(db, owner, { ...withdrawn, withdrawn: false }), VisualEditError)
  assert.equal((await meta(db, later)).needsReview, true)
  await revise(db, row, { expected: 4, shots: [{ id: b.id, decision: { ...d, assessment: 'correction' } }] })
  assert.equal((await read()).hypotheses[0].status, 'rejected')
  await revise(db, row, { expected: 5, shots: [{ id: b.id, asset: null }] })
  assert.deepEqual(recordShots(await meta(db, row)).map(s => s.episode.id), [a.id])
  assert.equal((await meta(db, later)).plan, undefined)
  assert.equal((await read()).hypotheses[0].status, 'open')
})

test('a confirmed picture is not causal support; revising the same workout, denying a claim and removing its source recompute evidence', async t => {
  const today = '2026-12-20', sessions = [note(12), note(13), note(13), note(14)]
  const sources = await Promise.all(sessions.map(async (row, i) => {
    const { clip } = video(row, i + 1, i === 3 ? { context: 'rally' } : {})
    clip.frames[2].phase = 'ball_bounce'
    clip.frames[3].phase = 'preparation'
    clip.features.preparationToBounceMs = -200
    const decision = await decisionFor(t, clip)
    return { ownerScope: owner, trainingId: row.id, date: row.date, sourceRevision: 1, episode: episodeOf({ clip }),
      decision: { ...decision, assessment: 'support' } }
  }))
  const read = (entries, notes = sessions) => visualMemory(entries, notes, owner, today)
  const [first, second, sameDay, rally] = sources
  const hypothesis = memory => memory.hypotheses.find(h => h.episode.context === 'fixed')
  const picture = { ...second, sourceRevision: 2, decision: { ...second.decision, assessment: 'open' } }
  const correction = { ...picture, sourceRevision: 3, decision: { ...picture.decision, assessment: 'correction' } }
  assert.equal(hypothesis(read([first, second])).status, 'supported')
  assert.equal(hypothesis(read([first, picture, second])).status, 'open')
  assert.equal(hypothesis(read([second, sameDay, rally])).status, 'open')
  assert.equal(hypothesis(read([first, first])).evidence.length, 1)
  assert.equal(hypothesis(read([first, { ...second, episode: { ...second.episode, videoFingerprint: first.episode.videoFingerprint } }])).status, 'open')
  const denied = read([first, correction, rally])
  assert.equal(hypothesis(denied).status, 'rejected')
  assert.equal(dismissedCards(denied.holds, '定点喂球时正手怎么练？').has('fh-05'), true)
  for (const q of ['移动喂球正手', '正手对拉', '比赛中的正手', '定点喂球反手'])
    assert.equal(dismissedCards(denied.holds, q).has('fh-05'), false, q)
  assert.equal(hypothesis(read([first, correction], [sessions[0]])).status, 'open')
  assert.equal(read([{ ...first, ownerScope: other }]).episodes.size, 0)
  assert.equal(visualMemory([first, second], sessions, owner, '2026-12-11').episodes.size, 0)
  assert.equal(visualMemory([first, second], sessions, owner, '2027-04-30').hypotheses.length, 0)
  assert.match(visualReply(denied, '最近定点喂球的正手视频怎么样？', today), /纠正/)
  assert.doesNotMatch(visualReply(denied, '最近对拉的正手视频怎么样？', today), /纠正/)
  assert.match(visualReply(undefined, '上次正手视频呢？', today), /未查阅/)
  assert.match(visualReply(denied, '别看之前的正手视频', today), /不查笔记/)
})

test('a baseline is not an execution, and even a better score cannot contradict an ineffective rating or prove a cause', async t => {
  const db = await store(t), row = note(), later = note(11), asset = video(row)
  const decision = { ...await decisionFor(t, asset.clip), assessment: 'open' }
  const plan = planFor(asset)
  await put(db, row, { expected: 0, asset, decision, plan, baseline: score(row) })
  const state = async () => {
    const { visuals, rows } = await db.snapshot(owner)
    const memory = visualMemory(visuals, visible(rows), owner, later.date)
    return { memory, insight: sessionInsight(memory, memory.plans[0], later.date) }
  }
  const before = await state()
  assert.equal(before.insight.latest, undefined)
  assert.equal(before.memory.hypotheses[0].status, 'open')
  await revise(db, row, { expected: 1, plan: startTrainingPlan(plan) })
  const fields = { attempts: 20, successfulAttempts: 13, userFeedback: '没帮助' }
  await put(db, later, { expected: 0, finish: finish(await meta(db, row), fields) })
  const after = await state()
  assert.equal(after.insight.scoreComparison.delta, 25)
  assert.equal(after.insight.scoreComparison.kind, 'baseline')
  assert.equal(after.insight.blocked, true)
  assert.match(after.insight.suggestion, /没帮助/)
  assert.equal(after.memory.ineffective[0].id, plan.id)
  assert.equal(after.memory.hypotheses[0].status, 'open')
  assert.match(visualReply(after.memory, '上次正手复测呢？', later.date), /多达标 5 球/)
  assert.doesNotMatch(visualReply(after.memory, '上次正手对拉复测呢？', later.date), /达标/)
  await revise(db, later, { expected: 1, finish: finish(await meta(db, row), { ...fields, userFeedback: '有帮助' }) })
  const updated = await state()
  assert.equal(updated.insight.blocked, false)
  assert.equal(updated.insight.trend.kind, 'retry')
  assert.equal(updated.memory.ineffective.length, 0)
  assert.equal(updated.memory.hypotheses[0].status, 'open')
  assert.match(updated.insight.suggestion, /不念口令/)
  const transfer = '我的正手固定喂球已经好很多了，但是和朋友快速对拉时还是来不及。'
  assert.match(visualReply(updated.memory, transfer, later.date), /多达标 5 球.*\n.*不能直接比较.*脚步/)
  assert.doesNotMatch(visualReply(updated.memory, transfer.replace('我的正手', '我的左手正手'), later.date), /达标/)
  assert.doesNotMatch(visualReply(undefined, transfer, later.date), /达标/)
  const correction = cardFeedback({ cardId: 'fh-05', hasPractice: false }, '正手定点喂球', '这条建议不对。', 'veto', later.date)
  const recall = coachRecall(personalModel([correction], later.date))
  const held = visualReply(updated.memory, '上次正手固定喂球复测结果是什么？', later.date, [], recall)
  assert.match(held, /13\/20.*\n.*不重复/)
  assert.doesNotMatch(held, /不念口令|再试一组/)
  await revise(db, row, { expected: (await meta(db, row)).sourceRevision,
    decision: { ...decision, observation: 'rejected' } })
  const denied = await state()
  assert.equal(denied.insight.blocked, true)
  assert.equal(denied.insight.comparison, undefined)
  assert.match(visualReply(denied.memory, '上次正手视频呢？', later.date), /画面不符/)
  assert.doesNotMatch(visualReply(denied.memory, transfer, later.date), /达标/)
  await revise(db, row, { expected: (await meta(db, row)).sourceRevision, asset: null })
  const { visuals, rows } = await db.snapshot(owner)
  const removed = visualMemory(visuals, visible(rows), owner, later.date)
  assert.equal(removed.hypotheses.length + removed.plans.length, 0)
  assert.equal(removed.records.find(r => r.trainingId === later.id).outcome.successfulAttempts, 13)
  assert.equal(sessionInsight(removed, updated.memory.plans[0], later.date).comparison, undefined)
  assert.doesNotMatch(visualReply(removed, '上次正手复测呢？', later.date), /达标/)
})

test('visual lookup distinguishes fixed and moving feeds, honours the date, and never assumes a speed or a set', async t => {
  const db = await store(t)
  for (const [day, context, successfulAttempts] of [[12, 'fixed', 1], [14, 'moving', 9]]) {
    const row = note(day), plan = { ...planFor(), context }
    await put(db, row, { expected: 0, plan })
    await revise(db, row, { expected: 1, plan: startTrainingPlan(plan) })
    await put(db, note(day + 1), { expected: 0, finish: finish(await meta(db, row), { attempts: 10, successfulAttempts }) })
  }
  const { visuals, rows } = await db.snapshot(owner)
  const today = '2026-12-16'
  const memory = visualMemory(visuals, visible(rows), owner, today)
  const lookup = q => visualReply(memory, q, today)
  assert.match(lookup('上次正手固定喂球复测结果是什么？'), /定点喂球.*\n.*1\/10/)
  assert.match(lookup('最近正手移动中喂球复测结果？'), /移动喂球.*\n.*9\/10/)
  assert.match(lookup('12月13日正手复测？'), /1\/10/)
  assert.match(lookup('昨天正手复测？'), /9\/10/)
  for (const q of ['上次正手定点喂球和移动喂球复测？', '上次快速喂球正手复测？', '最近正手第一盘复测？',
    '上次正手快速对拉复测？', '上次朋友的正手复测？', '上次别查正手复测', '上周日正手移动喂球复测？'])
    assert.doesNotMatch(lookup(q), /\/10/, q)
})

test('video, plan and retest lookup honour the requested hand, angle, mirror and cue without guessing missing footage', async t => {
  const db = await store(t), source = note(), retest = note(11), newer = note(12)
  const original = video(source), plan = planFor(original)
  await put(db, source, { expected: 0, asset: original, plan })
  await revise(db, source, { expected: 1, plan: startTrainingPlan(plan) })
  await put(db, retest, { expected: 0, asset: video(retest, 2), finish: finish(await meta(db, source)) })
  const { clip } = video(newer, 3, { dominantHand: 'left', cameraAngle: 'side', mirrored: true })
  await put(db, newer, { expected: 0, asset: { clip } })
  const read = async () => {
    const { visuals, rows } = await db.snapshot(owner)
    const memory = visualMemory(visuals, visible(rows), owner, newer.date)
    return q => visualReply(memory, q, newer.date)
  }
  const lookup = await read()
  for (const q of ['上次右手正手视频？', '最近后方正手视频？', '上次未镜像的正手视频？',
    '最近我右手持拍正手视频有左手闲着的问题吗？', '上次正手视频镜像未开启？', '最近镜像没开的正手视频？',
    '最近背面正手视频？', '上次镜像关的正手视频？', '上次关闭镜像的正手视频？'])
    assert.match(lookup(q), /12-11.*后方/, q)
  for (const q of ['最近一发的视频？', '最近二发视频呢？', '最近正手接一发视频？', '上次正手接他的快二发视频？',
    '最近抛球视频？', '上次的反拍视频？', '之前正手截球视频？', '最近正手放短视频？'])
    assert.equal(lookup(q), undefined, q)
  assert.match(lookup('最近我左手握拍，右手没动的正手视频？'), /12-12.*侧面/)
  assert.match(lookup('最近镜像的左手正手视频？'), /12-12.*侧面/)
  assert.match(lookup('最近有提示的正手视频？'), /12-11.*后方/)
  assert.match(lookup('上次右手后方未镜像正手复测？'), /13\/20/)
  for (const q of ['最近正手正面视频？', '最近左手后方正手视频？', '上次左手正手复测结果是什么？',
    '最近正手侧面复测？', '上次正手无提示复测？', '上次镜像正手复测？', '最近左手正手训练计划？'])
    assert.match(lookup(q), /没找到/, q)
  await revise(db, retest, { expected: 1, asset: null })
  const removed = await read()
  assert.match(removed('上次未镜像正手复测？'), /没找到/)
  assert.match(removed('上次未镜像正手训练计划？'), /12-10.*改善正手准备时机/)
  assert.match(removed('最近有提示的正手视频？'), /没找到/)
  assert.match(removed('上次正手复测？'), /13\/20/)
})

test('forehand plan feedback searches actual retest marks, not latest scores, skipped trials or a different feed', async t => {
  const db = await store(t), today = '2026-12-23'
  for (const [day, context, cue, userFeedback] of [
    [10, 'fixed', '先停拍', '没帮助'], [12, 'fixed', '看落点', '有帮助'],
    [14, 'moving', '看落点', '有帮助'], [16, 'fixed', '看落点', '有帮助'],
    [18, 'moving', '先迈步', '没做'], [20, 'moving', '再调整', '还不确定'], [22, 'moving', '只记分'],
  ]) {
    const row = note(day), plan = { ...planFor(), context, cue }
    await put(db, row, { expected: 0, plan })
    await revise(db, row, { expected: 1, plan: startTrainingPlan(plan) })
    const fields = userFeedback ? { userFeedback } : { attempts: 10, successfulAttempts: 10, userNotes: '没帮助' }
    await put(db, note(day + 1), { expected: 0, finish: finish(await meta(db, row), fields) })
  }
  const { visuals, rows } = await db.snapshot(owner)
  const memory = visualMemory(visuals, visible(rows), owner, today)
  const lookup = q => visualReply(memory, q, today)
  const negative = '之前哪组正手训练计划没帮助？'
  const positive = '以前哪组正手计划有效？'
  assert.match(lookup(negative), /定点喂球.*后方.*\n.*先停拍.*\n.*12-11.*「没帮助」/)
  assert.match(lookup(positive), /看落点.*\n.*12-13、2026-12-17.*两个不同训练日.*有帮助/)
  assert.match(lookup('以前哪组移动喂球的正手复测有帮助？'), /12-15.*单日反馈/)
  assert.match(lookup('12月13日正手复测哪组有帮助？'), /12-13.*单日反馈/)
  for (const q of ['之前哪组移动喂球的正手复测无效？', '之前哪组侧面机位的正手复测没有帮助？',
    '之前哪组左手正手训练计划没帮助？', '12月10日哪组正手训练计划没帮助？'])
    assert.match(lookup(q), /没找到.*没帮助/, q)
  assert.match(lookup('上次正手复测有没有帮助？'), /12-23.*未填写练后感受/)
  assert.match(lookup('上次正手复测没帮助吗？'), /12-23.*未填写练后感受/)
  assert.match(lookup('之前正手复测哪两天有帮助？'), /12-13、2026-12-17/)
  assert.match(visualReply(undefined, negative, today), /未查阅/)
  assert.match(visualReply(memory, positive, '2027-05-01'), /仅供回看/)
  const correction = cardFeedback({ cardId: 'fh-05', hasPractice: false }, '正手定点喂球', '这条建议不对。', 'veto', today)
  assert.match(visualReply(memory, positive, today, [], coachRecall(personalModel([correction], today))), /仅供回看/)
  assert.equal(lookup('之前哪种正手练法有效？'), undefined)
  assert.equal(lookup('给我制定有效的正手训练计划。'), undefined)
})

test('owner, training, date, duplicate film and skeleton checks reject the entire proposed note', async t => {
  const db = await store(t), a = note(), b = note(11), first = video(a)
  await put(db, a, { expected: 0, asset: first })
  const before = await db.snapshot(owner)
  for (const asset of [
    video(b), video(b, 2, { id: first.clip.id }), video(b, 2, { ownerScope: other }),
    video(b, 2, { trainingId: a.id }), video(b, 2, { date: a.date }), video(b, 2, { url: 'blob:local' }),
    { ...video(b, 2), samples: [] },
  ]) await assert.rejects(put(db, b, { expected: 0, asset }), VisualEditError)
  await assert.rejects(db.readVisual(other, a.id, 1), VisualEditError)
  assert.deepEqual(await db.snapshot(owner), before)
  assert.deepEqual(await db.snapshot(other), { rows: [], visuals: [] })
})

test('two tabs editing the same source have a single winner; a late replica write failure rolls back metadata and frames', async t => {
  const name = randomUUID(), db = await store(t, name), tab = await store(t, name), row = note()
  await put(db, row, { expected: 0, asset: video(row) })
  const choices = [video(row, 2), video(row, 3)]
  const writes = await Promise.allSettled(choices.map((asset, i) =>
    put(i ? tab : db, { ...row, text: `编辑 ${i}` }, { expected: 1, asset })))
  const winner = writes.findIndex(r => r.status === 'fulfilled')
  assert.ok(winner !== -1 && writes[1 - winner].reason instanceof VisualEditError)
  const before = await db.snapshot(owner)
  assert.equal(before.rows[0].data.text, `编辑 ${winner}`)
  assert.equal(before.visuals[0].episode.id, choices[winner].clip.id)
  await assert.rejects(tab.readVisual(owner, row.id, 1), VisualEditError)
  const write = IDBObjectStore.prototype.put, changed = []
  t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
    if (this.name === 'replicas') throw new DOMException('simulated full storage', 'QuotaExceededError')
    changed.push(this.name)
    return write.apply(this, args)
  })
  await assert.rejects(put(db, row, { expected: 2, asset: video(row, 4) }), { name: 'QuotaExceededError' })
  assert.deepEqual(changed.sort(), ['frames', 'reviews'])
  assert.deepEqual(await tab.snapshot(owner), before)
  assert.deepEqual(await tab.readVisual(owner, row.id, 2), choices[winner])
})

test('erasing a historical video invalidates paired citations and plans, but leaves both notes, the new film and another owner intact', async t => {
  const name = randomUUID(), db = await store(t, name), old = note(), now = note(11)
  const past = video(old), current = video(now, 2)
  const decision = await decisionFor(t, current.clip, past.clip)
  const partition = video(old, 1, { ownerScope: other, id: past.clip.id })
  await put(db, old, { expected: 0, asset: partition }, other)
  await put(db, old, { expected: 0, asset: past, decision: await decisionFor(t, past.clip) })
  const plan = planFor(current, past)
  await put(db, now, { expected: 0, asset: current, decision, plan, baseline: score(now) })
  assert.deepEqual((await meta(db, now)).decision, decision)
  const wrong = structuredClone(decision)
  wrong.review.observation.evidenceFrames.at(-1).timestampMs++
  await assert.rejects(revise(db, now, { expected: 1, decision: wrong }), VisualEditError)
  const rows = await db.rows(owner)
  assert.doesNotMatch(JSON.stringify(rows), /evidenceFrames|hypothesis|vendor\/vision/)
  assert.deepEqual(await readTrainingBackup(trainingBackup(visible(rows))), visible(rows))
  await revise(db, old, { expected: 1, asset: null })
  assert.deepEqual(await db.rows(owner), rows)
  assert.equal((await meta(db, old))?.decision, undefined)
  const raw = await openDB(name)
  t.after(() => raw.close())
  assert.equal(await raw.get('frames', [owner, old.id]), undefined)
  await assert.rejects(db.readVisual(owner, old.id, 1), VisualEditError)
  const kept = await meta(db, now)
  for (const field of ['decision', 'plan', 'baseline']) assert.equal(kept[field], undefined)
  await assert.rejects(revise(db, now, { expected: kept.sourceRevision, decision }), VisualEditError)
  assert.deepEqual(await db.readVisual(owner, now.id, kept.sourceRevision), current)
  await remove(db, now)
  assert.equal(await raw.get('frames', [owner, now.id]), undefined)
  assert.equal(await meta(db, now), undefined)
  assert.deepEqual(visible(await db.rows(owner)), [old])
  assert.deepEqual(await db.readVisual(other, old.id, 1), partition)
})

test('changing video citations pauses an accepted exercise; a reset after skipping stays tied to both originals', async t => {
  const db = await store(t), a = note(10), b = note(11), first = video(a), second = video(b, 2)
  await put(db, a, { expected: 0, asset: first })
  const pair = await decisionFor(t, second.clip, first.clip)
  await assert.rejects(put(db, b, { expected: 0, asset: second, decision: pair, plan: planFor(second) }), VisualEditError)
  const plan = planFor(second, first)
  await put(db, b, { expected: 0, asset: second, decision: pair, plan })
  await revise(db, b, { expected: 1, decision: await decisionFor(t, second.clip) })
  assert.equal((await meta(db, b)).needsReview, true)
  await assert.rejects(revise(db, b, { expected: 2, plan: startTrainingPlan(plan) }), VisualEditError)
  const skipped = { ...plan, status: 'skipped' }
  await revise(db, b, { expected: 2, plan: skipped })
  const reset = acceptTrainingPlan(repeatTrainingPlan(skipped, randomUUID(), skipped.evidenceRefs))
  await assert.rejects(revise(db, b, { expected: 3, plan: { ...reset, evidenceRefs: [] } }), VisualEditError)
  await revise(db, b, { expected: 3, plan: reset })
  assert.equal((await meta(db, b)).plan.id, reset.id)
  await revise(db, a, { expected: 1, asset: null })
  assert.equal((await meta(db, b)).plan, undefined)
  assert.equal((await meta(db, b)).decision.review.observation.historyFinding, undefined)
})

test('redating a note or receiving a remote tombstone clears local evidence, even in a pending sync conflict', async t => {
  const name = randomUUID(), db = await store(t, name), row = note(), { clip } = video(row)
  await put(db, row, { expected: 0, asset: { clip } })
  assert.equal((await meta(db, row)).episode.hasSkeleton, false)
  const revised = { ...row, date: '2026-12-11' }
  await put(db, revised)
  const raw = await openDB(name)
  t.after(() => raw.close())
  assert.equal(await raw.get('frames', [owner, row.id]), undefined)
  assert.deepEqual(visible(await db.rows(owner)), [revised])
  await revise(db, revised, { expected: (await meta(db, row))?.sourceRevision ?? 0, asset: video(revised, 2) })
  const conflict = { user_id: owner, entity_id: row.id, entity_type: 'training', change_id: randomUUID(),
    revision: 2, created_ms: 1, deleted: true, payload: null }
  await synchronize(db, owner, { push: async () => ({ conflict }), pull: async () => [] })
  assert.deepEqual(visible(await db.rows(owner)), [])
  assert.deepEqual((await db.rows(owner))[0].conflict, conflict)
  assert.equal(await meta(db, row), undefined)
  assert.equal(await raw.get('frames', [owner, row.id]), undefined)
})

test('accept → start → explicit same-condition retest links exactly one other note and keeps the measured baseline', async t => {
  const db = await store(t), first = note(), next = note(11), asset = video(first)
  const plan = planFor(asset), baseline = score(first)
  await put(db, first, { expected: 0, asset, plan, baseline })
  const accepted = await meta(db, first)
  await assert.rejects(put(db, next, { expected: 0, finish: finish(accepted) }), VisualEditError)
  await revise(db, first, { expected: 1, plan: startTrainingPlan(plan) })
  const source = await meta(db, first)
  assert.equal(source.plan.status, 'in_progress')
  assert.deepEqual(source.baseline, baseline)
  const result = finish(source)
  for (const invalid of [
    { finish: { ...result, sourceId: randomUUID() } },
    ...[false, undefined, 'false', 1].map(sameConditions => ({ finish: { ...result, sameConditions } })),
    { finish: { ...result, fields: {} } }, { finish: { ...result, planId: randomUUID() } },
    ...[{ context: 'moving' }, { cameraAngle: 'side' }, { mirrored: true }].map(patch => ({ asset: video(next, 2, patch) })),
  ]) await assert.rejects(put(db, next, { expected: 0, finish: result, ...invalid }), VisualEditError)
  assert.equal(await meta(db, next), undefined)
  assert.deepEqual(await meta(db, first), source)
  const retest = video(next, 2)
  await put(db, next, { expected: 0, asset: retest, finish: result })
  const done = await meta(db, first), actual = await meta(db, next)
  assert.equal(done.plan.status, 'completed')
  assert.deepEqual(actual.outcome, {
    ...result.fields, id: actual.outcome.id, trainingId: next.id, date: next.date, planId: plan.id,
    planRevision: plan.revision, visualEvidenceRefs: [retest.clip.id],
  })
  assert.doesNotMatch(JSON.stringify(await db.rows(owner)), /successfulAttempts|userFeedback|planId|visualEvidenceRefs/)
  await assert.rejects(put(db, note(12), { expected: 0, finish: result }), VisualEditError)
  await revise(db, next, { expected: actual.sourceRevision, asset: null })
  assert.deepEqual((await meta(db, next)).outcome, { ...actual.outcome, visualEvidenceRefs: [] })
  await remove(db, next)
  const reopened = await meta(db, first)
  assert.equal(reopened.plan.status, 'accepted')
  assert.equal(reopened.needsReview, true)
})

test('a changed profile goal suspends a live plan until re-confirmed; skipping cannot create a measured result', async t => {
  const db = await store(t), row = note(), profile = { type: 'profile', id: 'profile', goal: '正手' }
  await put(db, profile)
  const plan = planFor()
  await put(db, row, { expected: 0, plan })
  await put(db, { ...profile, goal: '落点' })
  const held = await meta(db, row)
  assert.equal(held.needsReview, true)
  await assert.rejects(revise(db, row, { expected: held.sourceRevision, plan: startTrainingPlan(plan) }), VisualEditError)
  const updated = acceptTrainingPlan(plan, { objective: '打进深区' })
  await revise(db, row, { expected: held.sourceRevision, plan: updated })
  const accepted = await meta(db, row)
  assert.equal(accepted.plan.revision, updated.revision)
  assert.ok(!accepted.needsReview)
  await revise(db, row, { expected: accepted.sourceRevision, plan: startTrainingPlan(accepted.plan) })
  const next = note(12)
  await put(db, next, { expected: 0, finish: { ...finish(await meta(db, row), { userFeedback: '没做' }), sameConditions: false } })
  const skipped = await meta(db, next)
  assert.equal((await meta(db, row)).plan.status, 'skipped')
  assert.equal(skipped.outcome.attempts, undefined)
  assert.equal(skipped.outcome.successfulAttempts, undefined)
  assert.deepEqual(skipped.outcome.visualEvidenceRefs, [])
})
