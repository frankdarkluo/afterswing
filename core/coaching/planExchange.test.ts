import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { isRetired, planHistory, returnedPlanReply } from '../memory/planHistory.ts'
import { cardFeedback } from '../memory/recall.ts'
import { runRevision, runTraining, type RunItem } from '../training/planRuns.ts'
import { offsetDay, type Training } from '../training/training.ts'
import { focusByName, isServe } from './planCatalog.ts'
import {
  exchangeState, exercise, focuses, isPlanTransfer, maxSavedMemories, maxSavedPlans, packSettings, readProposal, savePlan,
  serveCriteria, settingsOf, targetsOf, usesMemory, type ExercisePlan, type PackSettings, type PlanItem, type SavedPlan,
} from './planExchange.ts'
import { canIncludeReview, HeldDrill, localBasis, matchReceipt, packText, planPack, prepareReceipt } from './planPack.ts'

const today = '2026-12-29'
const day = (n: number) => offsetDay(today, n)
const hash = async (s: string) => createHash('sha256').update(s).digest('hex')
const base: PackSettings = {
  cardId: 'fh-17', situation: '对拉', minutes: 20, profile: false, practice: false, visual: false,
}
const practice = { ...base, practice: true }
const feedback = { ...practice, notes: true }
const empty = { owner: 'private-owner', entries: [], visuals: [] }
const note: Training = {
  id: randomUUID(), date: day(-1), kind: '自练', text: 'private-diary', rawText: 'private-original',
  blocks: [1, 2, 3, 4, 5].map(hits => ({ category: 'fh', tag: 'fh.topspin', method: '对拉', hits, balls: 8 })),
}
const source = { ...empty, entries: [note] }
const [draft] = planPack(base, today).draft.exercises
const serve: ExercisePlan = { focus: '上旋发球', instruction: '瞄准发球区中央。', sets: 2, reps: 15, successCriteria: serveCriteria }
const mixed: PackSettings = { ...base, more: [{ cardId: 'sv-18', situation: '自练' }] }
const first: PlanItem = { ...draft, situation: base.situation }
const second: PlanItem = { ...serve, situation: '自练' }
const idea = { type: 'AI 假设', focus: '正手上旋', text: '来球变快时，准备可能偏晚。' } as const

async function roundTrip(settings: PackSettings = practice) {
  const pack = planPack(settings, today, source)
  const ticket = await prepareReceipt(settings, pack, randomUUID(), today, hash)
  const text = packText(pack, ticket.requestId, today)
  const template = readProposal(text.trim().split('\n\n').at(-1)!, ticket)
  return { pack, ticket, text, template }
}

test('全部训练重点 × 情境 × 三种时长都能离线起草；仅实发有进界标准，其他练习不要求计分', t => {
  const requests = t.mock.method(globalThis, 'fetch', () => assert.fail('本机起草不应请求模型'))
  assert.ok(focuses.length >= 30)
  for (const key of ['id', 'label'] as const) assert.equal(new Set(focuses.map(f => f[key])).size, focuses.length)
  assert.deepEqual([draft.focus, draft.sets, draft.reps], ['正手上旋', 2, 10])
  for (const f of focuses) for (const situation of f.settings) for (const minutes of [10, 20, 30] as const) {
    const pack = planPack({ ...base, cardId: f.id, situation, minutes }, today)
    const [task] = pack.task, [plan] = pack.draft.exercises
    assert.deepEqual([task.focus, task.situation, pack.minutes, task.unit], [f.label, situation, minutes, f.unit])
    assert.ok(task.goal && task.watch && exercise.safeParse(plan).success)
    assert.equal(plan.successCriteria, isServe(f.label) ? '发入对应发球区' : undefined)
    if (!isServe(f.label)) assert.doesNotMatch(plan.instruction, /达标|数一数|再数有几球|风况/)
    assert.deepEqual(pack.memory, { facts: {}, evidence: [] })
  }
  assert.equal(requests.mock.callCount(), 0)
})

test('最多八个项目，六张不重复的选图；未授权不读笔记，次要项目同样检查情境、纠正和单双反', () => {
  const image = { shotId: 'local-shot', frameId: 'local-frame' }
  const valid = { cardId: 'fh-03', situation: '对拉' }
  for (const change of [{ cardId: 'absent' }, { cardId: 'sv-20' }, { minutes: 25 }, { situation: '未知' },
    { more: [{ ...valid, cardId: 'unknown' }] }, { more: [{ ...valid, situation: '自练' }] },
    { more: Array(8).fill(valid) }, { images: [image, image] },
    { images: Array.from({ length: 7 }, (_, i) => ({ ...image, frameId: String(i) })) }, { extra: 'x' }])
    assert.ok(!packSettings.safeParse({ ...base, ...change }).success)
  assert.ok(packSettings.safeParse({ ...base, more: Array(7).fill(valid) }).success)
  assert.equal(usesMemory({ ...base, images: [] }), false)
  for (const settings of [practice, { ...base, profile: true }, { ...mixed, visual: true }, { ...base, notes: true }, { ...base, images: [image] }]) {
    assert.ok(usesMemory(settings))
    assert.throws(() => planPack(settings, today), /记忆/)
  }
  for (const f of focuses) assert.ok(canIncludeReview({ ...base, cardId: f.id, situation: f.settings[0] }))
  const single = { type: 'profile', id: 'profile', hand: '左手', backhand: '单反', goal: 'private-goal' } as const
  const profile: PackSettings = { ...base, profile: true, more: [{ cardId: 'bh-02', situation: '对拉' }] }
  assert.throws(() => planPack(profile, today, { ...empty, entries: [single] }), /反拍/)
  const veto = cardFeedback({ cardId: base.cardId, hasPractice: true }, '正手上旋 · 对拉', '不准确', randomUUID(), today)
  assert.ok(veto)
  assert.throws(() => planPack({ ...practice, cardId: 'fh-03', more: [{ cardId: 'fh-17', situation: '对拉' }] },
    today, { ...empty, entries: [veto] }), /放下/)
})

test('档案只给本次相关的选项；正手和发球不带反拍方式，附带反手时才给', () => {
  const profile = { type: 'profile', id: 'profile', hand: '左手', backhand: '双反', frequency: '每周 1 次',
    goal: 'private-goal', hasCoach: true, coachNote: 'private-coach' } as const
  const data = { ...empty, entries: [profile] }
  const settings = { ...mixed, profile: true }
  const selected = { hand: '左手', frequency: '每周 1 次' }
  assert.deepEqual(planPack(settings, today, data).memory.facts, selected)
  assert.deepEqual(planPack({ ...settings, more: [{ cardId: 'bh-02', situation: '对拉' }] }, today, data).memory.facts,
    { ...selected, backhand: '双反' })
  assert.deepEqual(planPack(base, today, data).memory.facts, {})
})

test('分项建议量只改初稿，不多给助手字段；无效组数、数量和来源都不接收', async () => {
  const volume = { sets: 4, reps: 17 }, serveVolume = { sets: 1, reps: 3 }
  const options: PackSettings = { ...base, volume, notes: [],
    more: [{ cardId: 'sv-18', situation: '自练', alternate: true, volume: serveVolume }] }
  assert.equal(usesMemory(options), false)
  assert.deepEqual(targetsOf(options).map(t => t.volume), [volume, serveVolume])
  const { pack, text, ticket } = await roundTrip(options)
  assert.deepEqual(pack.draft.exercises.map(({ sets, reps }) => ({ sets, reps })), [volume, serveVolume])
  assert.equal(pack.draft.exercises[1].successCriteria, serveCriteria)
  assert.doesNotMatch(text, /"volume"|"cardId"|"notes"|"memory"|"alternate"/)
  assert.deepEqual(settingsOf(ticket), options)
  await matchReceipt(ticket, planPack(options, today), today, hash)
  await assert.rejects(matchReceipt(ticket, planPack({ ...options, volume: serveVolume }, today), today, hash))
  for (const bad of [{ sets: 0 }, { sets: 21 }, { sets: 1.5 }, { reps: 0 }, { reps: 101 }, { hits: 1 }]) {
    assert.ok(!packSettings.safeParse({ ...options, volume: { ...volume, ...bad } }).success)
    assert.ok(!packSettings.safeParse({ ...options, more: [{ ...options.more![0], volume: { ...volume, ...bad } }] }).success)
  }
  for (const notes of [['教练反馈', '教练反馈'], ['未知'], [true], '个人感受'])
    assert.ok(!packSettings.safeParse({ ...base, notes }).success)
  assert.throws(() => planPack({ ...base, notes: ['AI 假设'] }, today), /记忆/)
})

test('新凭据绑定来源选择，即使未查到内容也不可换来源；旧布尔授权保持原键序可回填', async () => {
  const { ticket, pack } = await roundTrip({ ...base, notes: ['教练反馈'] })
  const pending = exchangeState.parse({ pending: ticket, plans: [] }).pending!
  await matchReceipt(pending, pack, today, hash)
  await assert.rejects(matchReceipt({ ...pending, notes: ['个人感受'] }, pack, today, hash))
  for (const notes of [undefined, false, true]) {
    const old = { cardId: 'fh-17', situation: '对拉' as const, minutes: 20 as const, profile: false, practice: true,
      visual: false, ...(notes !== undefined && { notes }) }
    const before = planPack(old, today, source)
    const fingerprint = await hash(JSON.stringify([old, '', packText(before, '', today)]))
    const restored = exchangeState.parse({ pending: { ...old, requestId: randomUUID(), day: today, fingerprint }, plans: [] }).pending!
    await matchReceipt(restored, planPack(settingsOf(restored), today, source), today, hash)
  }
})

test('对外只发一份可回填的初稿，不带本机编号、推断原片、模板重复或储存状态', async () => {
  const { ticket, pack, text, template } = await roundTrip()
  assert.doesNotMatch(text, /private-|ownerScope|trainingId|rawText|videoFingerprint|blocked|\bE\d|fh-17/)
  assert.doesNotMatch(text, /"(?:id|cardId|version|requestId|source|review|kind|ref|evidenceRefs|question|verificationMethod|nextCheck|cue|evidenceKey)"\s*:/)
  for (const field of [note.id, ticket.requestId, ticket.fingerprint]) assert.ok(!text.includes(field))
  assert.deepEqual(template, pack.draft)
  assert.equal(text.split('"exercises"').length, 2)
  assert.equal(text.split(draft.instruction).length, 2)
  assert.deepEqual(Object.keys(template.exercises![0]).sort(), ['focus', 'instruction', 'reps', 'sets'])
  assert.ok(pack.memory.evidence.length && pack.memory.evidence.every(e => e.type === '训练' && e.text))
  assert.deepEqual(settingsOf(ticket), practice)
  assert.deepEqual(Object.keys(ticket).sort(), [...Object.keys(practice), 'requestId', 'day', 'fingerprint'].sort())
  assert.equal(packText(pack, randomUUID(), today), text)
  assert.deepEqual((await roundTrip(mixed)).template.exercises?.map(x => x.focus), ['正手上旋', '上旋发球'])
})

test('跨年七个本地日内重验依据，私有原文变化不影响公开投影，改数量、改图版次或过期均拒绝', async () => {
  const { ticket, pack } = await roundTrip()
  await matchReceipt(ticket, planPack(practice, day(6), { ...source, entries: [{ ...note, text: '另一句未分享的话' }] }), day(6), hash)
  for (const at of [day(-1), day(7), '2026-02-30']) await assert.rejects(matchReceipt(ticket, pack, at, hash))
  const edited = { ...note, blocks: note.blocks.map(b => ({ ...b, hits: 0 })) }
  const newImage = { ...pack, evidenceKey: 'private-shot-revision' }
  assert.equal(packText(newImage, ticket.requestId, today), packText(pack, ticket.requestId, today))
  for (const changed of [newImage, planPack(practice, today, empty), planPack(practice, today, { ...source, entries: [edited] }),
    planPack({ ...practice, minutes: 10 }, today, source)]) await assert.rejects(matchReceipt(ticket, changed, today, hash))
})

test('粘回练习、记忆或两者；可增减重点，但同名无法证明来自本包，旧版编号不可粘回', async () => {
  const { ticket, text } = await roundTrip(mixed)
  const read = (value: object) => readProposal(JSON.stringify(value), ticket)
  const added = { focus: '正手准备', instruction: '弹地之前架好拍。', reps: 100, sets: 20 }
  for (const data of [{ exercises: [draft, added] }, { exercises: [serve] }, { memory: [idea] },
    { exercises: [serve, added], memory: [idea] }, { exercises: Array(8).fill(draft) }]) {
    const json = JSON.stringify(data)
    assert.deepEqual(readProposal('```json\n' + json + '\n```', ticket), data)
    assert.ok(isPlanTransfer('AI 的回复：' + json))
  }
  for (const value of [text, JSON.stringify(draft), 'afterswing.plan.v1', '{"requestId":"x"}', '{"memory":'])
    assert.ok(isPlanTransfer(value))
  assert.ok(!isPlanTransfer('正手上旋怎么练？'))
  assert.throws(() => read({ exercises: [added] }), /至少保留/)
  assert.throws(() => read({ memory: [{ ...idea, focus: added.focus }] }), /至少保留/)
  const old = await roundTrip()
  assert.deepEqual(readProposal(JSON.stringify(old.template), ticket), old.template)
})

test('严格拒绝未知重点、假成绩、脱离实发的计分标准、凭据、额外字段和越界数字', async () => {
  const { ticket, template } = await roundTrip()
  const read = (data: object) => readProposal(JSON.stringify(data), ticket)
  for (const field of ['cardId', 'requestId', 'version', 'evidenceRefs', 'ownerScope', 'outcome', 'source', 'frames', 'profile', 'nextCheck'])
    assert.throws(() => read({ ...template, [field]: 'fake' }))
  for (const data of [{}, { exercises: [] }, { memory: [] }, { exercises: Array(9).fill(draft) },
    { memory: Array(9).fill(idea) }, { memory: [{ ...idea, type: '真实成绩' }] }, { memory: [{ ...idea, id: randomUUID() }] },
    { memory: [{ ...idea, text: 'https://example.org' }] }, { memory: [{ ...idea, text: '发进 10 球。' }] },
    { memory: [{ ...idea, shotId: 'unverified' }] }, { exercises: [draft, { ...serve, successCriteria: undefined }] },
    { exercises: [draft, { ...serve, successCriteria: '大于 80%' }] }]) assert.throws(() => read(data))
  for (const patch of [
    { focus: 17 }, { focus: 'fh-17' }, { sets: 21 }, { sets: 0 }, { reps: 0 }, { reps: 101 }, { reps: 1.5 },
    { instruction: ' ' }, { instruction: '多'.repeat(241) }, { instruction: 'https://example.org' }, { instruction: '密钥: test' },
    { instruction: '一行\n两行' }, { instruction: '手腕疼痛，继续坚持。' }, { instruction: '已完成 20 球。' },
    { instruction: '记录风况。' }, { instruction: '二发进界 9/10。' }, { successCriteria: serveCriteria },
    { verificationMethod: '达标数' }, { successfulAttempts: 8 },
  ]) assert.throws(() => read({ exercises: [{ ...draft, ...patch }] }))
  const raw = JSON.stringify(template)
  for (const text of ['', '{', '```json\n' + raw + '\n```然后继续聊天', ' '.repeat(8001) + raw])
    assert.throws(() => readProposal(text, ticket))
})

test('采纳是独立决定，使用本机身份和情境，不自动记训练；读完或过期的回执不能继续用', async () => {
  const { ticket } = await roundTrip()
  const before = exchangeState.parse({ pending: ticket, plans: [] })
  const from = { requestId: ticket.requestId }
  const id = randomUUID()
  const edited = { ...first, reps: 11 }
  const next = savePlan(before, practice, today, id, [edited, second], from)
  assert.deepEqual(next, { plans: [{ id, source: 'external', date: today, minutes: 20, items: [edited, second] }] })
  assert.throws(() => savePlan(next, practice, today, id, [edited], from))
  assert.throws(() => savePlan(before, { ...practice, profile: true }, today, id, [edited], from))
  assert.throws(() => savePlan(before, { ...practice, more: mixed.more }, today, id, [edited], from))
  assert.throws(() => savePlan(before, practice, day(7), id, [edited], from))
  assert.throws(() => savePlan(before, practice, today, id, [edited], { requestId: randomUUID() }))
  assert.throws(() => savePlan(before, practice, today, id, [{ ...edited, situation: '自练' }], from))
  assert.throws(() => savePlan(before, practice, today, id, [], from))
  const local = savePlan(before, base, today, randomUUID(), [first])
  assert.deepEqual(local.pending, ticket)
  const q = '我上次从 Claude 带回的计划练了没？'
  assert.match(returnedPlanReply(undefined, q, today)!, /没有查阅/)
  assert.match(returnedPlanReply(local.plans, q, today)!, /还没有/)
  assert.match(returnedPlanReply(next.plans, q, today)!, /没记录是哪家 AI.*正手上旋.*上旋发球.*\n.*不知道是否练过/)
  assert.equal(returnedPlanReply(next.plans, '下一组怎么练？', today), undefined)
  const evidence = planPack(practice, today, empty, next.plans).memory.evidence
  assert.deepEqual(evidence.map(e => e.type), ['计划'])
  assert.match(evidence[0].text, /未反馈/)
  assert.deepEqual(planPack(base, today, empty, next.plans).memory.evidence, [])
})

test('只采纳逐条确认的记忆，不生成空计划、训练或好评；不勾选时不会带到下一包', async () => {
  const { ticket } = await roundTrip()
  const raw = { memory: [idea, { ...idea, text: '有帮助', type: '个人感受' }, { ...idea, type: '教练反馈', text: '先调整距离。' }] }
  const proposal = readProposal(JSON.stringify(raw), ticket)
  const notes = proposal.memory!.slice(1).map(m => ({ ...m, id: randomUUID(), date: today }))
  const older = { ...idea, date: day(-1), id: randomUUID() }
  const before = { pending: ticket, plans: [], memories: [older] }
  const from = { requestId: ticket.requestId, memories: notes }
  const accepted = savePlan(before, practice, today, randomUUID(), [], from)
  assert.deepEqual(accepted, { plans: [], memories: [...notes, older] })
  assert.throws(() => savePlan(accepted, practice, today, randomUUID(), [], from))
  assert.deepEqual(planPack(practice, today, empty, [], accepted.memories).memory.evidence, [])
  const shared = planPack(feedback, today, empty, [], accepted.memories)
  assert.equal(shared.memory.evidence.length, 3)
  assert.equal(shared.memory.evidence.filter(e => e.type === '训练').length, 0)
  assert.deepEqual(shared.draft.exercises, [draft])
  assert.ok(!JSON.stringify(shared).includes(older.id))
  const combined = savePlan(before, practice, today, randomUUID(), [first], from)
  assert.deepEqual(combined.memories, accepted.memories)
  assert.equal(combined.plans.length, 1)
  assert.deepEqual(savePlan(combined, base, today, randomUUID(), [first]).memories, accepted.memories)
  assert.throws(() => savePlan(before, practice, today, randomUUID(), [], { ...from, memories: [{ ...older, date: today }] }))
  const memories = Array.from({ length: maxSavedMemories }, () => ({ ...older, id: randomUUID() }))
  assert.throws(() => savePlan({ ...before, memories }, practice, today, randomUUID(), [first], from), /200/)
  assert.equal(memories.length, 200)
  const full = Array.from({ length: maxSavedPlans }, () => ({ ...combined.plans[0], id: randomUUID() }))
  assert.deepEqual(savePlan({ ...before, plans: full }, practice, today, randomUUID(), [], from).plans, full)
})

function trial(n: number, noteText?: string, patch: Partial<PlanItem> = {}, noteType: RunItem['noteType'] = '个人感受') {
  const date = day(n), item = { ...first, ...patch }
  const result: RunItem = { focus: item.focus, situation: item.situation, status: '完成', actual: item.sets * item.reps,
    ...(noteText && { note: noteText, noteType }) }
  const row = runTraining(randomUUID(), date, [result], '')
  const plan: SavedPlan = { id: randomUUID(), date: day(n - 1), minutes: 20, items: [item], source: 'external',
    runs: [{ date, trainingId: row.id, revision: runRevision(row), items: [result] }] }
  return { row, plan }
}
type Trial = ReturnType<typeof trial>
function history(...trials: Trial[]) {
  return planHistory(feedback, trials.map(t => t.plan), today, draft, trials.map(t => t.row))
}
function again(options: PackSettings, ...trials: Trial[]) {
  return planPack(options, today, { ...empty, entries: trials.map(t => t.row) }, trials.map(t => t.plan))
}

test('本机沿用有效练法不需要勾选分享；训练包单独起草，不能直接复制本机建议', async () => {
  const previous = { instruction: '斜线起步，最后打直线。', sets: 3, reps: 13 }
  const good = trial(-1, '有帮助', previous)
  const read = (settings: PackSettings, ...trials: Trial[]) => planPack(settings, today,
    { ...empty, entries: trials.map(t => t.row) }, trials.map(t => t.plan), [], 'player')
  const local = read(base, good)
  assert.equal(local.local, 'retry')
  assert.deepEqual(local.draft.exercises, [{ ...draft, ...previous }])
  assert.throws(() => packText(local, '', today), /本机建议不能直接分享/)
  await assert.rejects(prepareReceipt(base, local, randomUUID(), today, hash), /本机建议/)
  assert.deepEqual(again(base, good).draft.exercises, [draft])
  assert.deepEqual(planPack(base, today, undefined, [good.plan], [], 'player').draft.exercises, [draft])
  for (const volume of [{ sets: 1 }, { reps: 7 }]) {
    const options = { ...base, volume }
    assert.deepEqual(read(options, good).draft.exercises, [{ ...draft, ...previous, ...volume }])
    assert.deepEqual(again(options, good).draft.exercises, [{ ...draft, ...volume }])
  }
  assert.equal(packSettings.safeParse({ ...base, volume: {} }).success, false)
  assert.deepEqual(read({ ...base, volume: { sets: 1, reps: 7 } }, good).draft.exercises,
    [{ ...draft, instruction: previous.instruction, sets: 1, reps: 7 }])
  assert.doesNotMatch(JSON.stringify(read({ ...base, alternate: true }, good)), /斜线起步/)
  const earlier = trial(-2, '有帮助', previous)
  const retest = read(base, good, earlier)
  assert.equal(retest.local, 'uncued')
  assert.match(retest.draft.exercises[0].instruction, /先不看动作提示/)
  Object.assign(good.plan.runs![0].items[0], { feedback: '有帮助', note: '先打斜线，节奏更稳。' })
  const basis = localBasis(base, today, { ...empty, entries: [good.row, earlier.row] },
    [good.plan, earlier.plan], [], 0, retest.local)!
  assert.equal(basis.feedback?.rating, '有帮助')
  assert.equal(basis.feedback?.quote, undefined)
  assert.match(JSON.stringify(basis.evidence), /先打斜线，节奏更稳/)
  assert.throws(() => read(base, trial(-1, '没帮助')), HeldDrill)
})

test('教练或 AI 勾选不授权本人评价、原练法或复用；修改建议量不解除否决', () => {
  const custom = '低弧线打向反手。'
  const good = trial(-2, '接得很轻松。', { instruction: custom, sets: 3, reps: 14 })
  const item = good.plan.runs![0].items[0]
  item.feedback = '有帮助'
  item.coachNote = '先动脚。'
  item.aiNote = '可能比之前更早。'
  const volume = { sets: 2, reps: 7 }
  for (const notes of [[], ['教练反馈'], ['AI 假设'], ['教练反馈', 'AI 假设']] as PackSettings['notes'][]) {
    const pack = again({ ...practice, notes, volume }, good)
    assert.deepEqual(pack.draft.exercises, [{ ...draft, ...volume }])
    assert.doesNotMatch(JSON.stringify(pack), /有帮助|接得很轻松|低弧线打向反手/)
  }
  const selected = again({ ...practice, notes: ['个人感受'], volume }, good)
  assert.deepEqual(selected.draft.exercises, [{ ...draft, instruction: custom, ...volume }])
  assert.match(JSON.stringify(selected.memory.evidence), /本人评价：有帮助/)
  assert.doesNotMatch(JSON.stringify(selected), /先动脚|比之前更早/)
  const bad = trial(0, '没帮助')
  const another = { ...practice, volume, notes: ['教练反馈'] } satisfies PackSettings
  assert.throws(() => again(another, bad), HeldDrill)
  const alternate = again({ ...another, alternate: true }, bad)
  assert.doesNotMatch(JSON.stringify(alternate), /没帮助|不再重复/)
  assert.equal(alternate.draft.exercises[0].reps, volume.reps)
})

test('本机上次球记只引来自本人的简短评价，不借用教练或 AI 的话', () => {
  const good = trial(-1, '节奏终于顺了。')
  const item = good.plan.runs![0].items[0]
  item.feedback = '有帮助'
  item.coachNote = '试着放慢。'
  item.aiNote = '来球可能偏慢。'
  const read = () => localBasis(base, today, { ...empty, entries: [good.row] }, [good.plan])!.feedback
  assert.deepEqual(read(), { date: day(-1), rating: '有帮助', quote: item.note })
  const hiddenLoss = trial(0, '没帮助')
  hiddenLoss.plan.runs![0].note = '不要外发'
  const held = localBasis(base, today, { ...empty, entries: [hiddenLoss.row, good.row] }, [hiddenLoss.plan, good.plan])!
  assert.equal(held.feedback, undefined)
  assert.doesNotMatch(held.reason, /有帮助|不要外发/)
  item.noteType = 'AI 假设'
  delete item.aiNote
  assert.equal(read()?.quote, undefined)
  item.feedback = null
  assert.equal(read(), undefined)
})

test('本机换练法：保留重点和时长，不借原话出包；替代本身也要过否决与回填复验', async () => {
  const privateText = '一直想着转肩反而更赶。'
  const bad = trial(-2, privateText)
  bad.plan.runs![0].items[0].feedback = '没帮助'
  assert.throws(() => again({ ...base, minutes: 10 }, bad), e => e instanceof HeldDrill && e.index === 0)
  const more = { ...base, cardId: 'sv-20', situation: '自练' as const,
    more: [{ cardId: base.cardId, situation: base.situation }] }
  assert.throws(() => again(more, bad), e => e instanceof HeldDrill && e.index === 1)
  const other = { ...base, alternate: true as const }
  const pack = again(other, bad)
  const item = pack.draft.exercises[0]
  assert.notEqual(item.instruction, first.instruction)
  assert.deepEqual(pack, planPack(other, today))
  assert.equal(item.focus, first.focus)
  assert.equal(pack.minutes, 20)
  assert.equal(again({ ...more, more: [{ ...more.more[0], alternate: true }] }, bad).draft.exercises[1].instruction, item.instruction)
  const receipt = await prepareReceipt(other, pack, randomUUID(), today, hash)
  await matchReceipt(receipt, again(settingsOf(receipt), bad), today, hash)
  assert.doesNotMatch(packText(pack, '', today), /反而更赶|alternate|没帮助的原练法|本人评价|不再重复|训练依据/)
  assert.doesNotMatch(JSON.stringify(receipt), /反而更赶|没帮助|日期|原练法/)
  assert.ok(isRetired({ ...first, sets: 1 }, [bad.plan], today, [bad.row]))
  const secondLoss = trial(0, '没帮助', item)
  assert.throws(() => again(other, bad, secondLoss), HeldDrill)
  const reason = localBasis(other, today, { ...empty, entries: [bad.row, secondLoss.row] }, [bad.plan, secondLoss.plan])!
  assert.match(reason.reason, new RegExp(today))
  assert.doesNotMatch(reason.reason, /更赶/)
  assert.throws(() => again({ ...base, alternate: '随意文字' } as unknown as PackSettings, bad))
})

test('近期拒绝外发的差评不能被早先的两天好评绕过，也不出现在无提示复测里', () => {
  const custom = { instruction: '每组朝边线快压。' }
  const a = trial(-3, '有帮助', custom), b = trial(-2, '有帮助', custom)
  const loss = trial(0, '没帮助', custom)
  loss.plan.runs![0].note = '这次训练不要外发。'
  assert.match(again(feedback, a, b).draft.exercises[0].instruction, /保持上次/)
  for (const tests of [[a, loss], [a, b, loss]]) {
    const pack = again(feedback, ...tests)
    assert.deepEqual(pack.draft.exercises, [draft])
    assert.doesNotMatch(JSON.stringify(pack), /不要外发|不再重复|保持上次|没帮助/)
  }
})

test('看依据只用本机有效来源，个人原话、转述和假设不相互替代，失效、停用或未授权就不引用', () => {
  const bad = trial(-3, '一直想着转肩反而更赶。')
  bad.plan.runs![0].items[0].feedback = '没帮助'
  const coach = trial(-1, '先看准落点。', {}, '教练反馈')
  const plans = [bad.plan, coach.plan]
  const input = { ...empty, entries: [bad.row, coach.row] }
  const memories = [{ ...idea, id: randomUUID(), date: day(-2) }]
  const other = { ...base, alternate: true as const }
  const basis = localBasis(other, today, input, plans, memories)!
  assert.deepEqual(basis.feedback, { date: day(-3), rating: '没帮助', quote: '一直想着转肩反而更赶。' })
  assert.match(basis.reason, /反而更赶/)
  assert.doesNotMatch(basis.reason, /落点|可能偏晚/)
  assert.match(JSON.stringify(basis.evidence), /本人评价：没帮助/)
  assert.match(JSON.stringify(basis.evidence), /教练反馈（本人转述）.*先看准落点/)
  assert.match(JSON.stringify(basis.evidence), /AI 假设（待核对）.*准备可能偏晚/)
  assert.deepEqual(basis.shots, [])
  assert.equal(localBasis(other, today, undefined, plans, memories), undefined)
  for (const entries of [[], [{ ...bad.row, text: '原文已改' }], [{ ...bad.row, text: '不要分享这条' }]]) {
    assert.doesNotMatch(JSON.stringify(localBasis(other, today, { ...input, entries }, plans, memories)), /更赶|没帮助|先看准落点/)
  }
  const partial = trial(0, '有帮助')
  const restored = localBasis(base, today, { ...input, entries: [...input.entries, partial.row] }, [...plans, partial.plan], memories)!
  assert.match(restored.reason, /更赶/)
  assert.doesNotMatch(JSON.stringify(planPack(other, today, input, plans, memories)), /更赶|看准落点|可能偏晚|本人评价/)
})

test('只有本人明确评价改变复练，教练转述、数量、同日两条、过期与已删改的来源不补票', () => {
  const good = trial(0, '有帮助'), earlier = trial(-1, '有帮助')
  const ignored = [trial(-91, '有帮助'), trial(1, '有帮助'), trial(-1, '有帮助', { situation: '比赛' }),
    trial(-1, '有帮助', { focus: '正手深度' })]
  assert.equal(history(...ignored).mode, 'first')
  assert.equal(history(good, trial(0, '有帮助'), ...ignored).mode, 'retry')
  assert.equal(history(good, earlier).mode, 'uncued')
  for (const change of [{ instruction: '只练左区。' }, { sets: 1 }, { reps: 2 }])
    assert.notEqual(history(good, trial(-1, '有帮助', change)).mode, 'uncued')
  for (const t of [trial(0), trial(0, '似乎有帮助'), trial(0, '有帮助', {}, '教练反馈')])
    assert.equal(history(t).mode, 'practice')
  assert.equal(history({ ...good, row: { ...good.row, text: '修改后的笔记' } }).mode, 'first')
  assert.equal(planHistory(feedback, [good.plan], today).mode, 'first')
  const changed = trial(0, '有帮助')
  changed.plan.runs![0].items[0].situation = '对墙'
  assert.equal(history(changed).mode, 'first')
  delete changed.plan.runs![0].items[0].situation
  assert.equal(history(changed).mode, 'practice')
  assert.match(history(changed).evidence[0].text, /实际情境未记/)
  assert.match(again(feedback, good, earlier).draft.exercises[0].instruction, /先不看动作提示/)
  assert.deepEqual(again(practice, good, earlier).draft.exercises[0], draft)
})

test('授权后可沿用有帮助的原练法和剂量；变更时长、增加项目、未授权或明确拒绝时不复用', () => {
  const instruction = '沿斜线练高弧线，先缓后快。'
  const custom = trial(-1, '有帮助', { instruction, sets: 3, reps: 16 })
  assert.deepEqual(again(feedback, custom).draft.exercises[0], { ...draft, instruction, sets: 3, reps: 16 })
  for (const options of [practice, { ...feedback, minutes: 10 as const }, { ...feedback, more: mixed.more }])
    assert.notEqual(again(options, custom).draft.exercises[0].instruction, instruction)
  for (const secret of ['这条不要发给模型。', '只在本机保存。', '这条别存。']) {
    const hidden = trial(-1, '有帮助', { instruction: instruction + secret })
    assert.ok(!JSON.stringify(again(feedback, hidden)).includes(instruction))
  }
  assert.ok(!JSON.stringify(planPack(base, today, undefined, [custom.plan])).includes(instruction))
})

test('明确没帮助优先，不能靠减球数恢复；撤回、清除和未提供授权不残留推断', () => {
  const bad = trial(0, '没帮助'), good = trial(0, '有帮助'), old = trial(-4, '有帮助')
  assert.equal(history(good, old, bad).mode, 'change')
  assert.ok(isRetired({ ...first, reps: 3, instruction: first.instruction + ' ' }, [bad.plan], today, [bad.row]))
  assert.ok(!isRetired(first, [bad.plan], today, []))
  assert.ok(!isRetired(first, [bad.plan], today, [{ ...bad.row, text: '本人已更正' }]))
  assert.throws(() => again(base, bad), /放下/)
  assert.throws(() => again(practice, bad), /放下/)
  assert.notEqual(again(feedback, bad).draft.exercises[0].instruction, draft.instruction)
  assert.deepEqual(planPack(base, today, undefined, [bad.plan]), planPack(base, today))
  const changed = trial(-4, '没帮助')
  const busy = again(feedback, good, trial(-1), trial(-2), changed)
  assert.ok(busy.memory.evidence.some(e => e.text.includes(day(-4)) && e.text.includes('不再重复')))
  assert.equal(history(good, old).mode, 'uncued')
})

test('只在最后一次差评后，同练法、同剂量、同实际情境两个新反馈日才能恢复', () => {
  const loss = trial(-5, '没帮助'), win = trial(-2, '有帮助'), againToday = trial(0, '有帮助')
  for (const other of [
    trial(-6, '有帮助'), trial(-5, '有帮助'), trial(-2, '有帮助'), trial(1, '有帮助'),
    trial(-1, '有帮助', { situation: '比赛' }), trial(-1, '有帮助', { instruction: '换条斜线。' }),
    trial(-1, '有帮助', { sets: 1 }), trial(-1, '有帮助', {}, '教练反馈'), trial(-1, '没做'),
  ]) assert.equal(history(loss, win, other).retired(first), true)
  const changed = trial(0, '有帮助')
  changed.plan.runs![0].items[0] = { ...changed.plan.runs![0].items[0], status: '调整', sets: 4, reps: 5 }
  changed.row = runTraining(changed.row.id, today, changed.plan.runs![0].items, '')
  changed.plan.runs![0].revision = runRevision(changed.row)
  assert.ok(history(loss, win, changed).retired(first))
  assert.ok(history(loss, trial(-2, '有帮助', { sets: 1 }), trial(-1, '有帮助', { sets: 1 })).retired(first))
  const recovered = history(againToday, loss, win)
  assert.equal(recovered.lastLoss(first), day(-5))
  assert.ok(!recovered.retired(first))
  assert.equal(recovered.mode, 'uncued')
  assert.ok(!recovered.evidence.some(e => e.text.includes('不再重复')))
  assert.match(again(feedback, win, againToday, loss).draft.exercises[0].instruction, /先不看动作提示/)
  assert.ok(history(loss, win, againToday, trial(-1, '没帮助')).retired(first))
  assert.ok(history(loss, win, { ...againToday, row: { ...againToday.row, text: '原文已改' } }).retired(first))
  assert.ok(history({ ...loss, row: { ...loss.row, rawText: loss.row.text } }).retired(first))
})

test('90 天只限制出包与优先复用，不解除本机否决，也不把旧反馈或私有理由带出', () => {
  for (const n of [90, 91, 240]) {
    const paused = trial(-n, '没帮助')
    const current = history(paused)
    assert.ok(current.retired(first))
    assert.equal(current.privateVeto(first), n > 90)
    assert.equal(current.evidence.some(e => e.text.includes(day(-n))), n <= 90)
    assert.throws(() => again(practice, paused), /放下/)
    if (n > 90) assert.throws(() => again(feedback, paused), /放下/)
  }
  const old = trial(-200, '没帮助'), one = trial(-190, '有帮助'), two = trial(-180, '有帮助')
  assert.ok(history(old, one).retired(first))
  assert.ok(!history(old, one, two).retired(first))
  assert.deepEqual(again(feedback, old, one, two).memory.evidence, [])
  assert.deepEqual(again(feedback, old, one, two).draft.exercises[0], draft)
  const current = trial(0, '有帮助')
  assert.ok(!history(old, one, current).retired(first))
  assert.doesNotMatch(JSON.stringify(again(feedback, old, one, current)), new RegExp(day(-190) + '|' + day(-200)))
})

test('单独点选的评价可带入下一次练习，不等于教练转述，不勾选反馈时不带出', () => {
  const instruction = '这次只练斜线高弧线。'
  const a = trial(-3, '有帮助', { instruction }, '教练反馈')
  const b = trial(-2, undefined, { instruction })
  const c = trial(-1, '先把脚站稳。', { instruction }, '教练反馈')
  const item = (t: Trial) => t.plan.runs![0].items[0]
  item(a).feedback = '没帮助'
  item(b).feedback = item(c).feedback = '有帮助'
  assert.ok(history(a).retired({ ...first, instruction }))
  const reply = returnedPlanReply([a.plan], '我上次带回的计划怎么样？', today, [a.row])!
  assert.match(reply, /本人评价：没帮助/)
  assert.doesNotMatch(reply, /有帮助|教练/)
  assert.ok(!history(a, b, c).retired({ ...first, instruction }))
  assert.equal(history(a, b, c).mode, 'uncued')
  assert.match(JSON.stringify(again(feedback, b).memory), /有帮助/)
  assert.match(JSON.stringify(again(feedback, b).memory), /只练斜线高弧线/)
  assert.doesNotMatch(JSON.stringify(again(practice, b)), /有帮助|只练斜线高弧线/)
  item(a).feedback = '还不确定'
  assert.equal(history(a).mode, 'practice')
  item(a).feedback = '没帮助'
  item(a).note = '只在本机保存。'
  assert.ok(history(a).privateVeto({ ...first, instruction }))
  assert.doesNotMatch(JSON.stringify(again(feedback, a)), /没帮助|只在本机保存|只练斜线高弧线/)
})

test('未授权评价不影响同日组的展示顺序；可撤销旧文字票而不删除原话', () => {
  const a = trial(0, undefined, { instruction: '沿直线轻打。', sets: 1 })
  const b = trial(0, undefined, { instruction: '沿斜线轻打。', sets: 3 })
  const countsOnly = again(practice, a, b)
  b.plan.runs![0].items[0].feedback = '没帮助'
  assert.deepEqual(again(practice, a, b), countsOnly)
  const old = trial(0, '没帮助')
  assert.ok(history(old).retired(first))
  old.plan.runs![0].items[0].feedback = null
  const kept = exchangeState.parse({ plans: [old.plan] }).plans[0].runs![0].items[0]
  assert.equal(kept.note, '没帮助')
  assert.equal(kept.feedback, null)
  assert.ok(!history(old).retired(first))
})

test('练法复试的两天好评不能替球友撤销技术纠正，也不把进界率当复试好评', () => {
  const trials = [trial(-5, '没帮助'), trial(-2, '有帮助'), trial(0, '有帮助')]
  const veto = cardFeedback({ cardId: base.cardId, hasPractice: true }, '正手上旋 · 对拉', '不准确', randomUUID(), day(-4))
  assert.ok(veto)
  assert.throws(() => planPack(feedback, today, { ...empty, entries: [veto, ...trials.map(t => t.row)] },
    trials.map(t => t.plan)), /放下/)
  const serveTrials = [trial(-3, '没帮助', second), trial(-2, undefined, second), trial(-1, undefined, second)]
  for (const t of serveTrials.slice(1)) {
    const run = t.plan.runs![0]
    run.items[0].serves = [{ type: '二发', counted: 20, hits: 20 }]
    t.row = runTraining(t.row.id, t.row.date, run.items, '')
    run.revision = runRevision(t.row)
  }
  assert.ok(isRetired(second, serveTrials.map(t => t.plan), today, serveTrials.map(t => t.row)))
})

test('一场多项的实打、没数、跳过、发球子样本与来源不重复记，不拿计划量代替实际量', () => {
  const options: PackSettings = { ...mixed, practice: true, more: [...mixed.more!, { cardId: 'vo-05', situation: '喂球' }] }
  const results: RunItem[] = [
    { focus: first.focus, status: '练过', note: 'private-practice' },
    { focus: second.focus, status: '调整', actual: 21, serves: [{ type: '二发', counted: 10, hits: 7 }] },
    { focus: '连续截击', status: '跳过' },
  ]
  const row = runTraining(randomUUID(), today, results, 'private-session')
  const run = { trainingId: row.id, date: today, revision: runRevision(row), items: results, note: 'private-plan' }
  const third: PlanItem = { focus: '连续截击', situation: '喂球', instruction: '短送还原。', sets: 2, reps: 6 }
  const plan: SavedPlan = { date: day(-1), id: randomUUID(), minutes: 20, source: 'external', items: [first, second, third], runs: [run] }
  assert.ok(exchangeState.safeParse({ plans: [plan] }).success)
  const pack = planPack(options, today, { ...empty, entries: [row] }, [plan])
  const text = JSON.stringify(pack.memory.evidence)
  assert.match(text, /练过，没数/)
  assert.match(text, /实打 21 球.*二发进界 7\/10/)
  assert.doesNotMatch(text, /private-|连续截击|达标|30 球|11 球/)
  assert.equal(pack.memory.evidence.length, 2)
  assert.ok(!text.includes(row.id))
  const q = '上次带回的计划练了没？'
  assert.match(returnedPlanReply([plan], q, today, [row])!, /实打 21 球.*连续截击.*跳过/)
  assert.match(returnedPlanReply([plan], q, today)!, /不知道是否练过/)
  assert.ok(!exchangeState.safeParse({ plans: [plan, { ...plan, id: randomUUID() }] }).success)
  assert.ok(!exchangeState.safeParse({ plans: [{ ...plan, runs: [run, run] }] }).success)
  assert.ok(!exchangeState.safeParse({ plans: [{ ...plan, runs: [{ ...run, items: results.slice(1) }] }] }).success)
  assert.ok(!exchangeState.safeParse({ plans: [{ ...plan, date: day(1) }] }).success)
})

test('球、次、轮各自记实，不把同一份证据按多个选择重复输出', () => {
  for (const [focus, situation, unit] of [['正手上旋', '对拉', '球'], ['发球抛球', '自练', '次'], ['连续截击', '喂球', '轮']] as const) {
    const options = { ...practice, cardId: focusByName(focus).id, situation }
    const record = trial(0, undefined, { focus, situation, sets: 1, reps: 7 })
    const evidence = again({ ...options, more: [{ cardId: options.cardId, situation }] }, record).memory.evidence
    assert.equal(evidence.length, 1)
    assert.ok(evidence[0].text.includes(`7 ${unit}`))
  }
})

test('同一项目的多次记录不能挤掉另一个已选项目的实际样本', () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ ...note, id: randomUUID(), date: day(-i) }))
  const serveSession = runTraining(randomUUID(), today, [{ focus: '上旋发球', status: '调整', actual: 20, situation: '自练',
    serves: [{ type: '二发', counted: 10, hits: 7 }] }], '')
  const pack = planPack({ ...mixed, practice: true }, today, { ...empty, entries: [serveSession, ...rows] })
  assert.equal(pack.memory.evidence.length, 8)
  assert.match(pack.memory.evidence[1].text, /二发.*7\/10（70%）/)
})

test('明确不带出的执行信息不能从关联球记绕回；一个未完成的计划不挤掉额外选中的记忆', () => {
  const options = { ...practice, cardId: 'sv-18', situation: '自练' as const }
  const hidden = trial(0, '只在本机保存。', second)
  assert.deepEqual(again(options, hidden).memory.evidence, [])
  const data = { ...empty, entries: [note, { ...note, id: randomUUID() }] }
  const extra = { ...idea, date: today, id: randomUUID() }
  const plan = savePlan({ plans: [] }, base, today, randomUUID(), [first]).plans[0]
  const evidence = planPack(feedback, today, data, [plan], [extra]).memory.evidence
  assert.ok(evidence.some(e => e.text.includes(idea.text)))
  assert.equal(evidence.filter(e => e.text.includes(idea.text)).length, 1)
})

test('旧计划保留原始反馈，只在本机按旧标准显示，不把自定义达标数当作实发进界', async () => {
  const old = {
    id: randomUUID(), date: day(-2), minutes: 20, source: 'external', cardId: 'sv-18', situation: '自练',
    plan: { cue: '向上刷。', instruction: '瞄准中路。', sets: 2, reps: 10, successCriteria: '高出网带一拍。', verificationMethod: '看弧线。' },
    nextCheck: '过网留出弧线了吗？',
  }
  const load = (outcome: object) => exchangeState.parse({ plans: [{ ...old, outcome: { date: day(-1), ...outcome } }] })
  const state = load({ attempts: 17, successfulAttempts: 0, userFeedback: '还不确定' })
  assert.deepEqual(exchangeState.parse(state), state)
  assert.deepEqual(state.plans[0].legacy?.plan, old.plan)
  assert.equal(state.plans[0].legacy?.nextCheck, old.nextCheck)
  assert.match(returnedPlanReply(state.plans, '上次带回的计划练了没？', today)!, /原标准达标 0\/17/)
  assert.match(returnedPlanReply(load({ userFeedback: '没做' }).plans, '上次带回的计划练了没？', today)!, /没做/)
  const text = JSON.stringify(planPack({ ...feedback, cardId: 'sv-18', situation: '自练' }, today, empty, state.plans).memory)
  assert.match(text, /实际 17 球/)
  assert.doesNotMatch(text, /进界|0\/17|达标|过网留出弧线|verificationMethod/)
  for (const outcome of [{}, { attempts: 2, userFeedback: '没做' }, { successfulAttempts: 1 }, { attempts: 3, successfulAttempts: 4 },
    { attempts: 5, userNotes: 'private-note' }, { attempts: 1, date: day(-3) }]) assert.throws(() => load(outcome))
  const { ticket } = await roundTrip()
  const item = state.plans[0]
  assert.ok(!exchangeState.safeParse({ plans: [item, item] }).success)
  assert.ok(!exchangeState.safeParse({ pending: ticket, plans: [{ ...item, id: ticket.requestId }] }).success)
  const full = exchangeState.parse({ plans: Array.from({ length: maxSavedPlans }, () => ({ ...item, id: randomUUID() })) })
  assert.throws(() => savePlan(full, base, today, randomUUID(), [first]), /100/)
  assert.ok(!exchangeState.safeParse({ plans: [...full.plans, item] }).success)
})
