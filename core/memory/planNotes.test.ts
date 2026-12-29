import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { exchangeState, type PackSettings, type SavedPlan } from '../coaching/planExchange.ts'
import { localBasis, packText, planPack } from '../coaching/planPack.ts'
import { noteTypes } from '../coaching/planText.ts'
import { runRevision, runTraining, type RunItem } from '../training/planRuns.ts'
import { modelVersion, poseModel } from '../training/poseFeatures.ts'
import type { Training } from '../training/training.ts'
import type { PlanContextSource } from './planContext.ts'
import { returnedPlanReply } from './planHistory.ts'
import {
  chosenFrames, confirmMemory, fitsShot, isMemoryLookup, journalNotes, matchingShots, memoryReply, memorySuggestion,
  planEvidenceKey, planExtras, usableShots, type MemorySuggestion, type SavedMemory,
} from './planNotes.ts'
import type { Episode, VisualRecord } from './visualMemory.ts'

const today = '2026-12-27'
const owner = 'private-owner'
const settings: PackSettings = { cardId: 'fh-17', situation: '对拉', minutes: 20, profile: false, practice: false, visual: false }
const include = { ...settings, visual: true, notes: true }
const feel = '提前转肩之后舒服多了'
const coach = '教练说我引拍有点晚'
const entry: Training = {
  id: randomUUID(), date: today, kind: '自练', partner: 'private-partner', rawText: 'private-original',
  text: `今天正手上旋对拉两组，每组打了 10 个球。${coach}，${feel}。`,
  blocks: [1, 2].map(() => ({ category: 'fh', tag: 'fh.topspin', method: '对拉', balls: 10 })),
}
const example: MemorySuggestion = { type: 'AI 假设', focus: '正手上旋', text: '可能需要再看准备的时机。' }
function episode(id: string, patch: Partial<Episode> = {}): Episode {
  return {
    id, ownerScope: owner, trainingId: entry.id, date: today, stroke: 'forehand', focus: '正手上旋', enabled: true,
    hasSkeleton: true, dominantHand: 'right', mirrored: false, context: 'rally', cameraAngle: 'side',
    poseModel, modelVersion, frameWidth: 640, frameHeight: 360, durationMs: 5000, elapsedMs: 0,
    visibleBall: false, visibleRacket: false, videoFingerprint: 'private-film',
    frames: [{ id: 'f1', phase: 'start', timestampMs: 1200 }, { id: 'f2', phase: 'end', timestampMs: 1900 }],
    features: { kneeMinDeg: 105, kneeMaxDeg: 152, elbowMinDeg: 41, elbowMaxDeg: 174, preparationToBounceMs: -90 },
    quality: { usable: true, multiplePeople: false, visibility: 0.95, occlusion: true,
      reliableFeatures: ['kneeMinDeg', 'kneeMaxDeg', 'preparationToBounceMs'], missingFeatures: [] },
    ...patch,
  }
}
const active = episode('private-shot', { feeling: '出手有些急', coachNote: '再放慢一点' })
const off = episode('private-off', { enabled: false, feeling: 'private-replay' })
const review: VisualRecord = {
  ownerScope: owner, trainingId: entry.id, date: today, sourceRevision: 2, episode: off, otherShots: [{ episode: active }],
}
const source = { entries: [entry], owner, visuals: [review] }
const pictures = { ...settings, images: [{ shotId: active.id, frameId: 'f2' }] }
const read = (s: PackSettings, data: PlanContextSource = source, notes: SavedMemory[] = []) =>
  planExtras(s, data, [], notes, today)

test('本机依据按拍列明手标和话语，可停用或更正，不等于选图或给外部助手授权', () => {
  const basis = localBasis(settings, today, source)!
  assert.deepEqual(basis.shots.map(s => s.id), [active.id])
  assert.match(JSON.stringify(basis.evidence), /手标：准备完成比落地晚 90 毫秒.*个人感受.*出手有些急.*教练反馈（本人转述）.*再放慢一点/)
  assert.doesNotMatch(JSON.stringify(basis), /private-film|private-off|private-replay|private-original|imageDataUrl/)
  const stopped = { ...review, otherShots: [{ episode: { ...active, enabled: false } }], sourceRevision: 3 }
  const next = localBasis(settings, today, { ...source, visuals: [stopped, review] })!
  assert.deepEqual(next.shots, [])
  assert.doesNotMatch(JSON.stringify(next), /出手有些急|再放慢一点|手标/)
  assert.deepEqual(planPack(settings, today, source), planPack(settings, today))
})

test('正手准备只用同情境的本人手标说明时序，不当成上旋诊断或自动附给 AI', () => {
  const prep = { ...settings, cardId: 'fh-05' }
  const basis = localBasis(prep, today, source)!
  assert.equal(basis.reason, '2026-12-27 手标：准备完成比落地晚 90 毫秒。')
  assert.doesNotMatch(localBasis(settings, today, source)!.reason, /晚 90 毫秒/)
  assert.doesNotMatch(localBasis({ ...prep, situation: '定点喂球' }, today, source)?.reason ?? '', /晚 90 毫秒/)
  assert.deepEqual(planPack(prep, today, source), planPack(prep, today))
})

test('同场逐拍授权：只选帧、只选摘要和同时允许原话的范围不同，所有内部键都留在设备', () => {
  assert.deepEqual(usableShots(undefined), [])
  const [shot] = matchingShots(settings, source, today)
  assert.deepEqual(usableShots(source), [shot])
  assert.deepEqual(read(settings), [])
  assert.deepEqual(read({ ...settings, notes: true }), [])
  assert.deepEqual(read(pictures), [{ type: '另附关键帧', text: '2026-12-27 · 正手上旋 · 对拉 · 侧面 · 终点 1.900 秒' }])
  const summary = read({ ...settings, visual: true })
  assert.equal(summary.length, 1)
  assert.match(summary[0].text, /部分遮挡.*晚 90 毫秒.*105–152°/)
  assert.doesNotMatch(summary[0].text, /肘部|放慢|出手/)
  assert.deepEqual(read(include).map(e => e.type), ['姿态摘要', '个人感受', '教练反馈（本人转述）'])
  const all = { ...pictures, ...include }
  const text = packText(planPack(all, today, source), 'private-ticket', today)
  assert.match(text, /出手有些急/)
  assert.match(text, /再放慢一点/)
  for (const key of ['private-', entry.id, 'imageDataUrl', 'landmarks', 'sourceRevision', 'f2', 'frameId', 'shotId', 'evidenceKey'])
    assert.ok(!text.includes(key), key)
  assert.deepEqual(matchingShots({ ...settings, situation: '对墙' }, source, today), [])
  assert.throws(() => chosenFrames({ ...pictures, images: [{ shotId: off.id, frameId: 'f1' }] }, [shot]))
  assert.throws(() => chosenFrames({ ...pictures, images: [{ shotId: active.id, frameId: 'f6' }] }, [shot]))
})

test('不借用别人的记录、过期画面、失效来源或拒绝分享的片段；最新修订覆盖旧版', () => {
  const [shot] = usableShots(source)
  const choice = { ...example, shot }
  const saved = confirmMemory(choice, [shot], today, randomUUID())
  assert.match(memoryReply('我的正手上旋记忆', source, [saved], today)!, /AI 假设（待核对）.*本人关联.*1.20 秒/)
  assert.deepEqual(read({ ...settings, notes: true }, source, [saved]), [])
  assert.match(read(include, source, [saved]).find(e => e.type.startsWith('AI'))!.text, /本人关联 1.20 秒/)
  for (const patch of [{ enabled: false }, { withdrawn: true }, { ownerScope: 'other' },
    { feeling: '别给模型' }, { coachNote: '只在本机保存。' }, { feeling: '不要分享这条。' },
    { coachNote: '不要发给 Claude' }, { trainingId: randomUUID() }]) {
    const updated = { ...review, otherShots: [{ episode: { ...active, ...patch } }], sourceRevision: 3 }
    for (const visuals of [[updated, review], [review, updated]]) {
      const data = { ...source, visuals }
      assert.deepEqual(usableShots(data), [])
      assert.throws(() => confirmMemory(choice, usableShots(data), today, randomUUID()))
      assert.deepEqual(read(include, data, [saved]), [])
      assert.throws(() => planEvidenceKey(pictures, data))
      assert.doesNotMatch(memoryReply('我的记忆', data, [saved], today)!, /准备的时机/)
    }
  }
  for (const data of [{ ...source, owner: 'other' }, { ...source, entries: [] },
    { ...source, entries: [entry, { ...entry, rawText: '不要外发' }] }]) assert.deepEqual(usableShots(data), [])
  assert.deepEqual(usableShots(source, '2027-04-12'), [])
  assert.deepEqual(usableShots(source, '2026-12-26'), [])
  const fresh = { ...source, visuals: [{ ...review, sourceRevision: 4 }] }
  assert.notEqual(planEvidenceKey(pictures, source), planEvidenceKey(pictures, fresh))
  assert.throws(() => confirmMemory(choice, usableShots(fresh), today, randomUUID()))
  assert.equal(planEvidenceKey(include, source), '')
})

test('显式技术标签不能串用，一发不指二发，旋转类型也不能替人判定一二发', () => {
  const [shot] = usableShots(source)
  const serve = { ...shot, stroke: '发球' as const, focus: '一发' }
  assert.ok(fitsShot(serve, '一发入区'))
  assert.ok(!fitsShot(serve, '二发入区'))
  assert.ok(!fitsShot({ ...serve, focus: '上旋发球' }, '二发入区'))
  assert.ok(!fitsShot({ ...serve, focus: '侧旋发球' }, '上旋发球'))
  assert.ok(!fitsShot({ ...shot, focus: '正手平击' }, '正手上旋'))
  assert.ok(!fitsShot({ ...shot, stroke: '反手', focus: '单反' }, '双反准备'))
  assert.ok(!fitsShot({ ...shot, stroke: '接发', focus: '接二发' }, '接一发'))
  assert.ok(!fitsShot({ ...shot, stroke: '反手', focus: '反手上旋' }, '正手上旋'))
  assert.throws(() => confirmMemory({ ...example, shot: serve }, [serve], today, randomUUID()))
})

test('手选帧不是授权自动带出未细分或相反发球的姿态和原话', () => {
  const serve = (id: string, focus?: string, feeling?: string) =>
    episode(id, { stroke: 'serve', context: 'solo', focus, feeling })
  const first = serve('first', '一发', '一发更稳了')
  const second = serve('second', '二发', '二发打得很轻松')
  const unknown = serve('unknown', undefined, '一发时肩膀很紧')
  const conflict = serve('conflict', '二发', '这是练一发的动作')
  for (const text of ['第1发肩膀很紧', '第一发肩膀很紧', '一 发时肩膀很紧', '第１发肩膀很紧']) {
    const conflicted = { ...review, episode: serve('conflict', '二发', text), otherShots: [] }
    assert.deepEqual(read({ ...include, cardId: 'sv-20', situation: '自练' }, { ...source, visuals: [conflicted] }), [])
  }
  const row = { ...review, episode: first, otherShots: [unknown, second, conflict].map(episode => ({ episode })) }
  const src = { ...source, visuals: [row] }
  const request: PackSettings = { ...include, cardId: 'sv-20', situation: '自练' }
  assert.ok(matchingShots(request, src, today).some(s => s.id === unknown.id))
  assert.deepEqual(read({ ...request, visual: false }, src), [])
  assert.equal(read({ ...request, notes: false }, src).length, 1)
  assert.deepEqual(read(request, src).map(r => r.type), ['姿态摘要', '个人感受'])
  assert.match(JSON.stringify(read(request, src)), /二发打得很轻松/)
  assert.doesNotMatch(JSON.stringify(read(request, src)), /一发|未细分/)
  assert.match(JSON.stringify(read({ ...request, cardId: 'sv-21' }, src)), /一发更稳了/)
  const manual = { ...request, images: [{ shotId: unknown.id, frameId: 'f1' }] }
  const material = read(manual, src)
  assert.equal(material.length, 3)
  assert.equal(material[0].type, '另附关键帧')
  assert.match(material[0].text, /发球 · 未细分/)
  assert.doesNotMatch(JSON.stringify(material), /一发|肩膀/)
  const revised = { ...row, sourceRevision: 3, otherShots: [{ episode: { ...unknown, enabled: false } }] }
  assert.throws(() => read(manual, { ...src, visuals: [row, revised] }), /不再参与/)
  assert.deepEqual(read(include, { ...source, visuals: [{ ...review, episode: episode('generic', { focus: undefined }),
    otherShots: undefined }] }), [])
})

test('补摘和重编不改变发生日：先排除失效来源、未来和停用片，再保留最近五条', () => {
  const entries = [27, 26, 25, 24, 23, 22].map(day => ({ ...entry, id: randomUUID(), date: `2026-12-${day}`,
    text: `正手上旋看拍头${day === 27 ? '没帮助' : '有帮助'}。` }))
  const src = { owner, entries, visuals: [] }
  const notes = journalNotes(src, [], today).map(o => confirmMemory(o.note, [], o.date, randomUUID(), o)).reverse()
  assert.equal(notes.length, 6)
  const query = '最近的正手上旋记忆有哪些？'
  const newer = { ...notes[0], text: '更早的一次', date: '2026-12-28', origin: undefined }
  const hidden = { ...newer, date: today, shotId: off.id }
  const notesNow = [newer, hidden, { ...notes[0], text: '刚刚改过措辞' }, ...notes.slice(1)]
  const reply = memoryReply(query, src, notesNow, today)!
  assert.match(reply, /^2026-12-27.*没帮助/)
  assert.doesNotMatch(reply, /更早的一次|改过措辞/)
  assert.equal(reply.split('\n').length, 5)
  const recent = memoryReply(query, { ...src, entries: entries.slice(1) }, notesNow, today)!
  assert.match(recent, /^2026-12-26/)
  assert.match(recent, /刚刚改过措辞/)
  assert.doesNotMatch(recent, /没帮助/)
  assert.equal(notes[0].date, '2026-12-22')
})

test('从球记摘取必须本人逐条确认，允许改原意表述，不可换来源、换场次、自动导出或虚构成绩', () => {
  const [coachLine, feeling] = journalNotes(source, [], today)
  assert.deepEqual([coachLine.note.type, feeling.note.type], ['教练反馈', '个人感受'])
  assert.equal(feeling.situation, '对拉')
  assert.deepEqual(journalNotes(undefined, [], today), [])
  assert.deepEqual(read({ ...settings, notes: true }), [])
  const edited = { ...coachLine.note, text: '教练提醒早点架拍。' }
  const saved = confirmMemory(edited, [], today, randomUUID(), coachLine)
  assert.ok(exchangeState.safeParse({ plans: [], memories: [saved] }).success)
  assert.throws(() => confirmMemory({ ...edited, type: '个人感受' }, [], today, randomUUID(), coachLine))
  assert.throws(() => confirmMemory({ ...edited, shot: usableShots(source)[0] }, usableShots(source), today, randomUUID(),
    { ...coachLine, trainingId: randomUUID() }))
  for (const patch of [{ origin: saved.origin }, { shotId: active.id }, { text: '我发进 20 球' }, { text: '我发进了十球' },
    { text: '进界率７０％' }, { text: '风速很高' }, { text: 'https://example.com' }])
    assert.ok(!memorySuggestion.safeParse({ ...edited, ...patch }).success)
  const options = { ...settings, notes: true }
  assert.deepEqual(read(options, source, [saved]), [{ type: '教练反馈（本人转述）', text: `${today} · 正手上旋 · 对拉：${edited.text}` }])
  assert.deepEqual(read({ ...options, situation: '对墙' }, source, [saved]), [])
  for (const row of [{ ...entry, text: '我已改过原话。' }, { ...entry, rawText: '不要发给模型。' }]) {
    const changed = { ...source, entries: [row] }
    assert.deepEqual(read(options, changed, [saved]), [])
    assert.doesNotMatch(memoryReply('我的记忆', changed, [saved], today)!, /早点架拍/)
  }
  assert.match(memoryReply('我的记忆', source, [saved], '2027-04-12')!, /早点架拍/)
  assert.deepEqual(journalNotes(source, [], '2027-04-12'), [])
  assert.match(memoryReply('我的反手记忆', source, [saved], today)!, /没有找到/)
  assert.match(memoryReply('我的训练记忆有哪些？', source, [], today)!, /没有找到/)
  assert.match(memoryReply('我的记忆', undefined, undefined, today)!, /未查阅/)
  for (const q of ['我有哪些记忆？', '查看我的网前截击记忆', '我的一发记忆', '我的双反准备记忆']) assert.ok(isMemoryLookup(q), q)
  for (const q of ['教我正手上旋。', '不要读取我的记忆', '怎么关闭记忆？']) assert.ok(!isMemoryLookup(q), q)
})

test('整场明确对拉时按实际情境引用，旧摘录的定位键不变', () => {
  const row: Training = { ...entry, blocks: [{ category: 'fh', tag: 'fh.topspin', balls: 10 }], kind: '对拉' }
  const original = journalNotes({ ...source, entries: [{ ...row, kind: '自练' }] }, [], today)[1]
  const data = { ...source, entries: [row] }
  const [_, picked] = journalNotes(data, [], today)
  assert.equal(picked.situation, '对拉')
  assert.equal(picked.origin, original.origin)
  const saved = confirmMemory(original.note, [], today, randomUUID(), original)
  const options = { ...settings, notes: true }
  assert.match(read(options, data, [saved])[0].text, /对拉：提前转肩/)
  assert.deepEqual(read({ ...options, situation: '对墙' }, data, [saved]), [])
  assert.deepEqual(read({ ...options, situation: '定点喂球' }, data, [saved]), [])
})

function planFor(row: Training, item: RunItem, linked?: true): SavedPlan {
  return {
    id: randomUUID(), source: 'external', date: today, minutes: 20,
    items: [{ focus: item.focus, instruction: '试着放慢节奏。', sets: 1, reps: 15, situation: '对拉' }],
    runs: [{ trainingId: row.id, date: row.date, revision: runRevision(row), items: [item], linked }],
  }
}

test('勾选三类反馈的任意组合都只带出授权来源；关联画面还须另选摘要，选帧不算', () => {
  const item: RunItem = { focus: '正手上旋', status: '完成', actual: 15, situation: '对拉',
    note: '握拍放松多了', noteType: '个人感受', coachNote: '脚步再小一些', aiNote: '或许站位太近' }
  const row = runTraining(randomUUID(), today, [item], '不能出现这段正文')
  const plan = planFor(row, item)
  const input = { ...source, entries: [entry, row] }
  const memories: SavedMemory[] = noteTypes.map((type, i) => ({ type, focus: item.focus, date: today, id: randomUUID(),
    text: ['高球时我有点急', '教练让我别退', '可能怕球出界'][i] }))
  const all = planExtras(include, input, [plan], memories, today)
  assert.equal(all.length, 9)
  for (let mask = 0; mask < 8; mask++) for (const visual of [false, true]) {
    const notes = noteTypes.filter((_, i) => mask & 1 << i)
    const pack = planPack({ ...pictures, notes, visual }, today, input, [plan], memories)
    const text = packText(pack, '', today)
    const { evidence } = pack.memory
    const expected = all.filter(e => e.type === '姿态摘要' ? visual :
      notes.some(t => e.type.startsWith(t)) && (visual || !e.text.includes(' 秒')))
    assert.deepEqual(evidence.filter(e => e.type !== '另附关键帧'), expected)
    assert.equal(evidence.filter(e => e.type === '另附关键帧').length, 1)
    assert.doesNotMatch(text, /不能出现这段正文|private-|imageDataUrl|coachNote|aiNote/)
    for (const e of all) assert.equal(text.includes(e.text), expected.includes(e), `${mask} / ${visual} / ${e.type}`)
  }
})

test('任何来源拒绝外发时，整项、关联球数与本场感受都不能从其他勾选项绕回', () => {
  for (const linked of [true, undefined] as const) for (const field of ['coachNote', 'aiNote']) {
    const item: RunItem = { focus: '正手上旋', status: '完成', actual: 15, situation: '对拉',
      note: '感觉更放松了。', noteType: '个人感受', feedback: '有帮助', [field]: '只在本机保存。' }
    const row = runTraining(randomUUID(), today, [item], '')
    const plan = planFor(row, linked ? { ...item, status: '练过', actual: undefined } : item, linked)
    plan.runs![0].note = '我感觉正手上旋更稳了。'
    const { plans } = exchangeState.parse({ plans: [plan] })
    const input = { ...source, entries: [row], visuals: [] }
    const pack = planPack({ ...settings, practice: true, notes: ['个人感受'] }, today, input, plans)
    assert.deepEqual(pack.memory.evidence, [])
    assert.deepEqual(journalNotes(input, plans, today), [])
    assert.equal(localBasis(settings, today, input, plans), undefined)
  }
})

test('先存摘录和关联画面，后在本场或分项拒绝：候选、引用、旧选图和签出都重新核对', () => {
  const item: RunItem = { focus: '正手上旋', status: '练过', situation: '对拉' }
  const plan = planFor(entry, item, true)
  const [quote] = journalNotes(source, [plan], today)
  const [shot] = matchingShots(settings, source, today, [plan])
  const memories = [confirmMemory(quote.note, [], today, randomUUID(), quote),
    confirmMemory({ ...example, shot }, [shot], today, randomUUID())]
  const options = { ...include, practice: true, notes: [...noteTypes] }
  assert.match(JSON.stringify(planPack(options, today, source, [plan], memories).memory), /姿态摘要.*教练说我引拍有点晚.*可能需要再看准备的时机/)
  const before = structuredClone(source)
  for (const field of ['本场', 'note', 'coachNote', 'aiNote'] as const) {
    const revised = structuredClone(plan)
    const run = revised.runs![0]
    if (field === '本场') run.note = '不要外发。'
    else run.items[0][field] = '这项只留本机。'
    const { plans } = exchangeState.parse({ plans: [revised] })
    assert.deepEqual(journalNotes(source, plans, today), [])
    assert.deepEqual(matchingShots(settings, source, today, plans), [])
    assert.deepEqual(usableShots(source, '2027-04-12', plans, true), [])
    assert.match(memoryReply('我的记忆', source, memories, today, plans)!, /没有找到/)
    assert.equal(localBasis(settings, today, source, plans, memories), undefined)
    assert.deepEqual(planPack(options, today, source, plans, memories).memory.evidence, [])
    assert.throws(() => planEvidenceKey(pictures, source, today, plans), /不再参与/)
    assert.throws(() => planPack(pictures, today, source, plans, memories), /不再参与/)
    assert.throws(() => confirmMemory({ ...example, shot }, usableShots(source, today, plans), today, randomUUID()), /重新选择/)
    const changed = { ...source, entries: [{ ...entry, minutes: 10 }] }
    assert.deepEqual(journalNotes(changed, plans, today), journalNotes(source, [plan], today))
    assert.deepEqual(matchingShots(settings, changed, today, plans), [shot])
  }
  assert.deepEqual(source, before)
})

test('拒绝按场次、实际情境和分项生效；未细分的同类画面也不能从其他技术卡带出', () => {
  const row: Training = { ...entry, text: '正手上旋更稳了。双反准备顺多了。',
    blocks: [...entry.blocks, { category: 'bh', tag: 'bh.two_handed', method: '对拉', balls: 12 }] }
  const plan = planFor(row, { focus: '正手上旋', status: '练过', situation: '对拉', note: '这项不要外发' }, true)
  plan.items.push({ ...plan.items[0], focus: '双反准备' })
  plan.runs![0].items.push({ focus: '双反准备', status: '练过', situation: '对拉', coachNote: '先扶稳拍喉。' })
  const other = { ...entry, id: randomUUID(), text: '正手上旋顺多了。' }
  const more = [active, episode('unmarked', { focus: undefined }), episode('wall', { context: 'wall' }),
    episode('backhand', { stroke: 'backhand', focus: '双反' })].map(episode => ({ episode }))
  const data = { owner, entries: [row, other], visuals: [{ ...review, otherShots: more },
    { ...review, trainingId: other.id, episode: episode('other', { trainingId: other.id }), otherShots: undefined }] }
  const options: PackSettings = { ...include, practice: true, more: [{ cardId: 'bh-02', situation: '对拉' }] }
  const read = () => {
    const { plans } = exchangeState.parse({ plans: [plan] })
    return {
      photos: usableShots(data, today, plans).map(s => s.id),
      quotes: journalNotes(data, plans, today).map(o => o.note.text),
      evidence: JSON.stringify(planPack(options, today, data, plans).memory.evidence),
    }
  }
  const part = read()
  assert.deepEqual(part.photos, ['wall', 'backhand', 'other'])
  assert.deepEqual(part.quotes, ['双反准备顺多了', '正手上旋顺多了'])
  assert.match(part.evidence, /12 球/)
  assert.match(part.evidence, /先扶稳拍喉/)
  assert.deepEqual(matchingShots({ ...settings, cardId: 'fh-05' }, data, today, [plan]).map(s => s.id), ['other'])
  plan.runs![0].items[0].note = '这次训练不要外发。'
  const whole = read()
  assert.deepEqual(whole.photos, ['other'])
  assert.deepEqual(whole.quotes, ['正手上旋顺多了'])
  assert.doesNotMatch(whole.evidence, /12 球|先扶稳拍喉/)
  assert.match(whole.evidence, /2 组 × 10 球/)
})

test('执行、分项原话和可摘取的整场感受共用同一条不外发限制', () => {
  for (const linked of [true, undefined] as const) {
    const item: RunItem = { focus: '正手上旋', status: linked ? '练过' : '完成', situation: '对拉',
      ...(!linked && { actual: 15 }), noteType: '个人感受', note: '明显感觉击球舒服多了。' }
    const row = linked ? { ...entry, text: '正手上旋', blocks: [{ ...entry.blocks[0], note: '这次训练不要外发' }] }
      : runTraining(randomUUID(), today, [item], '')
    const plan = planFor(row, item, linked)
    plan.runs![0].note = '提前转肩之后舒服多了。'
    if (!linked) plan.items[0].instruction += '这次训练不要外发。'
    const { plans } = exchangeState.parse({ plans: [plan] })
    const data = { ...source, entries: [row], visuals: [] }
    const pack = planPack({ ...settings, practice: true, notes: true }, today, data, plans)
    assert.deepEqual(pack.memory.evidence, [])
    assert.deepEqual(journalNotes(data, plans, today), [])
  }
})

test('分项备注、记忆和查阅都区分一发、二发及接一发，发力不作发球次序', () => {
  const target = { ...settings, cardId: 'sv-20', situation: '自练' as const, notes: true }
  const item: RunItem = { focus: '二发入区', status: '练过', situation: '自练', note: '第1发肩膀很紧' }
  const row = runTraining(randomUUID(), today, [item], '')
  const data = { ...source, entries: [row] }
  const plan = planFor(row, item)
  plan.items[0] = { ...plan.items[0], situation: '自练', successCriteria: '发入对应发球区' }
  const memories: SavedMemory[] = ['一发时肩膀很紧', '我一发力就着急'].map(text => ({
    id: randomUUID(), date: today, focus: '二发入区', type: '个人感受', text,
  }))
  const material = planExtras(target, data, [plan], memories, today)
  assert.equal(material.length, 1)
  assert.match(material[0].text, /我一发力就着急/)
  const first = [{ ...memories[0], focus: '一发入区' }, { ...memories[1], focus: '接一发', text: '先挡一下' }]
  const result = memoryReply('我的一发记忆', data, first, today)!
  assert.match(result, /一发时肩膀很紧/)
  assert.doesNotMatch(result, /先挡一下/)
})

test('八条相近好评不挤掉同项反例和另一训练重点，原话不变成练法投票', () => {
  const second = { cardId: 'sv-20', situation: '自练' as const }
  const notes: SavedMemory[] = Array.from({ length: 8 }, (_, n) => ({
    id: randomUUID(), date: today, focus: '正手上旋', type: '个人感受', text: `第${n + 1}次觉得有帮助`,
  }))
  notes.push({ ...notes[0], id: randomUUID(), date: '2026-12-24', text: '看拍头没帮助' },
    { ...notes[0], id: randomUUID(), date: '2026-12-20', focus: '二发入区', text: '二发轻松多了' },
    { ...notes[0], id: randomUUID(), date: '2026-12-17', type: '教练反馈', text: '加快脚步' },
    { ...notes[0], id: randomUUID(), date: '2026-12-16', type: 'AI 假设', text: '可能更放松' })
  for (const s of [{ ...settings, more: [second] },
    { ...settings, ...second, more: [{ cardId: settings.cardId, situation: settings.situation }] }]) {
    const material = planPack({ ...s, notes: true }, today, source, [], notes)
    assert.equal(material.memory.evidence.length, 8)
    assert.match(JSON.stringify(material.memory.evidence), /看拍头没帮助/)
    assert.match(JSON.stringify(material.memory.evidence), /二发轻松多了/)
    assert.deepEqual(material.draft, planPack(s, today).draft)
    assert.doesNotMatch(JSON.stringify(material.memory.evidence), /加快脚步|可能更放松/)
    const selected = planPack({ ...s, notes: [...noteTypes] }, today, source, [], notes)
    assert.equal(selected.memory.evidence.length, 8)
    assert.match(JSON.stringify(selected.memory.evidence), /看拍头没帮助.*二发轻松多了.*加快脚步.*可能更放松/)
  }
})

test('练习反馈随实练情境，不跟着模板走；全场原话不自动出包，改本场感受或断开关联就停止引用', () => {
  const item: RunItem = { focus: '正手上旋', status: '练过', situation: '对墙', noteType: '教练反馈', note: '节奏慢一点。' }
  const row = runTraining(randomUUID(), today, [item], '')
  const input = { owner, entries: [row], visuals: [] }
  const plan = planFor(row, item)
  plan.runs![0].note = '提前转肩之后舒服多了。'
  const wall = { ...settings, situation: '对墙' as const, notes: true }
  assert.deepEqual(planExtras({ ...settings, notes: true }, input, [plan], [], today), [])
  const events = planExtras(wall, input, [plan], [], today)
  assert.deepEqual(events, [{ type: '教练反馈（本人转述）', text: `${today} · 正手上旋 · 对墙：节奏慢一点。` }])
  const [original] = journalNotes(input, [plan], today)
  const note = confirmMemory(original.note, [], today, randomUUID(), original)
  assert.ok(planExtras(wall, input, [plan], [note], today).some(e => e.text.includes(feel)))
  assert.deepEqual(planExtras(wall, input, [], [note], today), [])
  plan.runs![0].note = '已修改'
  assert.deepEqual(planExtras(wall, input, [plan], [note], today), events)
})

test('关联既有球记不能把二发样本改成计划的 15 球，也不能吞掉同场正手', () => {
  const row = runTraining(randomUUID(), today, [
    { focus: '正手上旋', status: '调整', sets: 2, reps: 10, actual: 20, situation: '对拉' },
    { focus: '二发入区', status: '调整', actual: 30, situation: '自练', serves: [{ type: '二发', counted: 10, hits: 7 }] },
  ], '')
  const input = { owner, entries: [row], visuals: [] }
  const targets: PackSettings = { ...settings, practice: true, more: [{ cardId: 'sv-20', situation: '自练' }] }
  for (const focus of ['二发入区', '正手上旋']) {
    const plan = planFor(row, { focus, status: '完成', actual: 15 }, true)
    if (focus === '二发入区') Object.assign(plan.items[0], { situation: '自练', successCriteria: '发入对应发球区' })
    assert.ok(exchangeState.safeParse({ plans: [plan] }).success)
    const evidence = planPack(targets, today, input, [plan]).memory.evidence
    assert.equal(evidence.filter(e => e.type === '训练').length, 2)
    const text = JSON.stringify(evidence)
    assert.match(text, /2 组 × 10 球/)
    assert.equal(text.split('7/10（70%）').length, 2)
    assert.doesNotMatch(text, /15 球|7\/30/)
    const answer = returnedPlanReply([plan], '我上次带回的计划怎么样？', today, [row])!
    assert.match(answer, /原球记共记 50 球.*7\/10（70%）/)
  }
})
