import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { SavedPlan } from '../coaching/planExchange.ts'
import { visualCards } from '../coaching/visualReview.ts'
import { runRevision } from '../training/planRuns.ts'
import { modelVersion, poseModel } from '../training/poseFeatures.ts'
import type { Block, Training } from '../training/training.ts'
import type { Entry, Profile } from './personal.ts'
import { planContext, type PlanContextInput } from './planContext.ts'
import { cardFeedback } from './recall.ts'
import type { Episode, VisualDecision, VisualRecord } from './visualMemory.ts'

const owner = 'private-owner'
const today = '2027-04-12'
const question = '正手 · 在身前迎球 · 对拉，怎么练？'
const input = { today, question, cardId: 'fh-03', situation: '对拉', profile: false, practice: true, visual: false }
const block: Block = { category: 'fh', tag: 'fh.topspin', method: '对拉', balls: 12, hits: 0, note: 'private-block' }
const note = (id: string, date = today, blocks: Block[] = [block]): Training => ({
  id, date, kind: '自练', blocks, text: 'private-diary', rawText: 'private-original', partner: 'private-person',
})
const profile: Profile = {
  id: 'profile', type: 'profile', goal: 'private-goal', ntrp: 'private-level', hasCoach: true,
  hand: '左手', backhand: '单反', frequency: '每周 1 次', coachNote: 'private-instruction', condition: 'private-health',
}
function read(entries: Entry[], patch: Partial<PlanContextInput> = {}, visuals: VisualRecord[] = []) {
  const value = planContext({ ...input, ...patch }, { entries, owner, visuals })
  assert.doesNotMatch(JSON.stringify(value), /private|sha256|episodeId|frameId|\.topspin|sourceRevision/)
  return value
}

test('无来源不查阅，独立勾选档案仅投影固定选项，训练包不夹带原话或身份', () => {
  const entries = [profile, note('private-id')]
  const empty = { facts: {}, blocked: false, evidence: [] }
  assert.deepEqual(planContext({ ...input, profile: true, visual: true }), empty)
  assert.deepEqual(read(entries, { practice: false }), empty)
  assert.deepEqual(read(entries, { practice: false, profile: true }),
    { ...empty, facts: { hand: '左手', backhand: '单反', frequency: '每周 1 次' } })
  assert.deepEqual(read(entries), read(entries.slice(1)))
  assert.deepEqual(read(entries, { cardId: 'missing' }), empty)
})

test('只认当前版本、最近 90 天、同项同方式；不同组不合票，未填进球不算零', () => {
  const rows = [
    note('private-edit', today, [{ ...block, balls: 100 }]), note('private-edit', '2027-04-10'),
    note('future', '2027-04-13'), note('old', '2026-12-11'), note('bad', '2027-02-30'),
    { ...note('match'), kind: '比赛' as const }, { ...note('local'), text: '这条不要发给模型' },
    { ...note('local-raw'), rawText: '不要外发' },
    note('private-extra', today, [
      { ...block, tag: 'fh.flat', hits: undefined }, { ...block, tag: 'fh.passing' },
      { ...block, method: '喂球' }, { ...block, hits: 20 }, { ...block, category: 'rt', tag: 'rt.first' },
    ]),
  ]
  const { evidence } = read(rows)
  assert.equal(evidence.length, 2)
  assert.match(evidence[0].text, /2027-04-12.*正手.*平击.*对拉.*12 球.*未记进球数/)
  assert.match(evidence[1].text, /2027-04-10.*正手.*上旋.*对拉.*12 球.*进 0 球/)
  for (const situation of ['定点喂球', '移动喂球', '发球机', '对墙'])
    assert.deepEqual(read(rows, { situation, question: `正手 · ${situation}，怎么练？` }).evidence, [])
  const serve = { ...note('serve', today, [{ category: 'sv', tag: 'sv.first_second', balls: 15 }]), kind: '发球练习' as const }
  assert.match(read([serve], { cardId: 'sv-20', situation: '自练', question: '发球 · 二发少一点双误 · 自练，怎么练？' })
    .evidence[0].text, /发球练习.*一发和二发.*未区分.*方式未记/)
})

test('一张公共卡涉及两种打法时，明确的单、双反和正、反手不能互借', () => {
  for (const [cardId, question, keep, skip] of [
    ['bh-02', '反手 · 双反准备 · 对拉，怎么练？', 'bh.two_handed', 'bh.one_handed'],
    ['sl-01', '切削 · 反手切削 · 对拉，怎么练？', 'sl.backhand', 'sl.forehand'],
  ]) {
    const blocks = [skip, keep].map((tag, i) => ({ ...block, tag, category: tag.split('.')[0], balls: 10 + i }))
    const { evidence } = read([note('a', today, blocks)], { cardId, question })
    assert.equal(evidence.length, 1)
    assert.match(evidence[0].text, /11 球/)
  }
})

test('自练不自动包含同一条记录里明确标为对拉、对墙、发球机或喂球的练习组', () => {
  const groups = (['对拉', '对墙', '发球机', '喂球'] as const).map(method => ({ ...block, tag: undefined, method }))
  const records = [note('a', today, [...groups, { category: 'fh', balls: 7 }])]
  const solo = read(records, { cardId: 'fh-10', situation: '自练', question: '正手握拍自练' })
  assert.equal(solo.evidence.length, 1)
  assert.match(solo.evidence[0].text, /方式未记.*7 球/)
  assert.deepEqual(read([{ ...note('b', today, [groups[2]]), kind: '比赛' as const }],
    { situation: '比赛', question: '正手比赛' }).evidence, [])
})

function rating(date: string, result = '有帮助', text = question) {
  const turn = cardFeedback({ cardId: input.cardId, hasPractice: true }, text, result, 'private-' + date, date)!
  return { ...turn, reply: 'private-model', reflection: 'private-user' }
}

test('逐项勾选时技术卡评价需本人同意，教练或模型的话不能替代；不影响本地否决', () => {
  const yes = rating(today)
  const loss = rating(today, '没帮助')
  for (const notes of [[], ['教练反馈'], ['AI 假设'], ['教练反馈', 'AI 假设']] as PlanContextInput['notes'][]) {
    const { evidence } = read([yes, note('diary')], { notes })
    assert.deepEqual(evidence.map(e => e.kind), ['训练'])
    assert.ok(read([loss], { notes }).blocked)
  }
  assert.match(read([yes], { notes: ['个人感受'] }).evidence[0].text, /有帮助/)
  assert.deepEqual(read([yes], { notes: ['个人感受'], practice: false }).evidence, [])
})

test('只认公共练法、明确反馈日和匹配的情境；反例保留，不靠过期或同日的好评恢复', () => {
  const a = rating('2027-04-01'), b = rating('2027-04-02'), loss = rating('2027-03-30', '没帮助')
  const value = read([loss, a, b])
  assert.ok(!value.blocked)
  assert.match(value.evidence[0].text, /2027-04-01、2027-04-02.*有帮助.*把球打深/)
  assert.match(value.evidence[1].text, /2027-03-30.*没帮助/)
  assert.ok(read([loss, a, { ...a, id: 'repeat' }]).blocked)
  assert.ok(read([rating('2026-12-01', '没帮助'), rating('2026-12-10'), a]).blocked)
  assert.ok(read([a, b, rating(today, '不准确')], { practice: false }).blocked)
  assert.ok(read([{ ...note('diary'), text: '正手对拉时，以后别再推荐身前触球了。' }], { practice: false }).blocked)
  assert.equal(read([rating(today, '没做')]).blocked, false)
  assert.match(read([rating(today, '没做')]).evidence[0].text, /没做/)
  assert.deepEqual(read([{ ...a, lesson: { ...a.lesson!, cue: 'private-cue' } },
    rating(today, '有帮助', '正手喂球怎么练？')]).evidence, [])
  assert.deepEqual(read([a, b], { situation: '发球机', question: '正手 · 发球机，怎么练？' }).evidence, [])
})

function review(id: string, date: string, assessment: VisualDecision['assessment'], patch: Partial<Episode> = {}): VisualRecord {
  const episodeId = `private-shot-${id}`
  const rule = visualCards['fh-05']
  const finding = assessment === 'counter' ? 'counter' : 'consistent'
  const frames: Episode['frames'] = [
    { id: 'f1', phase: 'ball_bounce', timestampMs: 100 }, { id: 'f2', phase: 'preparation', timestampMs: 300 },
  ]
  if (finding === 'counter') [frames[0].phase, frames[1].phase] = ['preparation', 'ball_bounce']
  return {
    ownerScope: owner, date, trainingId: id, sourceRevision: 1,
    episode: {
      id: episodeId, ownerScope: owner, trainingId: id, date, cameraAngle: 'rear', context: 'fixed', frames,
      hasSkeleton: false, stroke: 'forehand', visibleBall: true, visibleRacket: true, dominantHand: 'right', mirrored: false,
      poseModel, modelVersion, frameWidth: 160, frameHeight: 120, durationMs: 1000, elapsedMs: 0,
      videoFingerprint: `sha256:${id.repeat(64)}`, features: { preparationToBounceMs: finding === 'consistent' ? -200 : 200 },
      quality: { usable: true, multiplePeople: false, visibility: 1, occlusion: false, reliableFeatures: [], missingFeatures: [] },
      ...patch,
    },
    decision: {
      assessment, model: 'private-model', observation: 'confirmed', reviewedOn: date,
      review: {
        observation: { finding, description: `这一拍：${rule.findings[finding]}`,
          evidenceFrames: frames.map(f => ({ episodeId, frameId: f.id, timestampMs: f.timestampMs })) },
        hypothesis: { cardId: rule.cardId, status: 'open', description: finding === 'consistent' ? rule.hypothesis :
          `这一拍暂不支持「${rule.name}」的判断，换一组相同来球再看。` },
        recommendation: { cardId: rule.cardId, sets: 2, ballsPerSet: 10, instruction: finding === 'consistent'
          ? `试试「${rule.cue}」。保持相同来球和目标区，记下达标球数和感受。`
          : '先不加技术口令。保持相同来球和目标区，记下达标球数和感受。' },
        verification: rule.verification,
      },
    },
  }
}

const visual = { cardId: 'fh-05', visual: true, practice: false, situation: '定点喂球', question: '正手 · 落地前架好拍 · 定点喂球，怎么练？' }
const notes = (rows: VisualRecord[]) => rows.map(r => note(r.trainingId, r.date))

test('复核按手、镜像、机位和来球分开；仅确认画面不是支持，同日相反意见优先，纠正或删图后不复用', () => {
  const a = review('a', today, 'open'), b = review('b', '2027-04-09', 'support')
  const rows = [a, b, review('c', b.date, 'counter'), review('d', '2027-04-01', 'support'),
    review('e', today, 'support', { mirrored: true, dominantHand: 'left' }),
    review('f', today, 'support', { context: 'moving' }), review('g', '2026-12-01', 'support'),
    { ...review('h', today, 'support'), ownerScope: 'private-other' }]
  const value = read(notes(rows), visual, rows)
  assert.equal(value.evidence.length, 2)
  assert.match(value.evidence[0].text, /后方.*右手.*未镜像.*共 3 天.*仅确认画面 1 天.*支持假设 1 天.*反证 1 天.*2027-04-12/)
  assert.match(value.evidence[1].text, /左手.*镜像.*共 1 天/)
  const correction = { ...b, sourceRevision: 2, decision: { ...b.decision!, assessment: 'correction' as const } }
  assert.ok(read(notes([a, b]), { ...visual, visual: false }, [a, b, correction]).blocked)
  assert.deepEqual(read(notes([a, b]), visual, [a, b, correction]).evidence, [])
  assert.equal(read(notes([b]), { ...visual, situation: '移动喂球', question: '正手 · 移动喂球，怎么练？' }, [correction]).blocked, false)
  assert.equal(read(notes([a]), visual, [a, b, correction]).blocked, false)
  assert.deepEqual(read(notes([a]), visual, [{ ...a, episode: undefined, sourceRevision: 2 }, a]).evidence, [])
  assert.deepEqual(read(notes([a]), visual, [{ ...a, decision: { ...a.decision!, observation: 'rejected' } }]).evidence, [])
  assert.deepEqual(read([{ ...note('a'), text: '这条不要发给模型。' }], visual, [a]).evidence, [])
})

test('各类合计最多八条，按最近的训练组截断', () => {
  const rows = Array.from({ length: 10 }, (_, i) => note(String(i), `2027-04-${String(i + 1).padStart(2, '0')}`))
  const { evidence } = read([...rows, rating(today)])
  assert.equal(evidence.length, 8)
  assert.equal(evidence[0].kind, '反馈')
  assert.match(evidence[1].text, /2027-04-10/)
  assert.match(evidence[7].text, /2027-04-04/)
})

test('单拍备注拒绝分享时复核摘要也失效，不能用旧修订替代；同场的其他拍仍有效', () => {
  const before = review('a', today, 'support')
  for (const patch of [{ enabled: false }, { feeling: '这条不要发给模型。' }, { coachNote: '只在本机保存。' }]) {
    const hidden = { ...review('a', today, 'support', patch), sourceRevision: 2 }
    assert.deepEqual(read(notes([before]), visual, [hidden, before]).evidence, [])
    const another = review('b', today, 'open', { trainingId: hidden.trainingId })
    const both = { ...hidden, otherShots: [{ episode: another.episode!, decision: another.decision }] }
    const summary = read(notes([both]), visual, [before, both]).evidence
    assert.equal(summary.length, 1)
    assert.match(summary[0].text, /仅确认画面 1 天/)
    assert.doesNotMatch(summary[0].text, /另标支持/)
  }
})

test('关联训练中拒绝正手上旋会撤掉该拍在正手准备里的复核，其他场次和本机纠正不受影响', () => {
  const id = randomUUID()
  const a = { ...review('a', today, 'support', { trainingId: id, focus: '正手上旋' }), trainingId: id }
  const b = review('b', '2027-04-11', 'open')
  const source = { entries: notes([a, b]), owner, visuals: [a, b] }
  const plan: SavedPlan = {
    id: randomUUID(), source: 'local', date: today, minutes: 20,
    items: [{ focus: '正手上旋', situation: '对拉', sets: 1, reps: 10, instruction: '先轻轻挥拍。' }],
    runs: [{ date: today, trainingId: id, linked: true, revision: runRevision(source.entries[0]),
      items: [{ focus: '正手上旋', situation: '定点喂球', status: '练过', aiNote: '这项不要外发。' }] }],
  }
  const query = { ...input, ...visual }
  assert.match(planContext(query, source).evidence[0].text, /共 2 天/)
  const kept = planContext(query, source, [plan]).evidence
  assert.equal(kept.length, 1)
  assert.match(kept[0].text, /共 1 天，仅确认画面 1 天。最近 2027-04-11/)
  const correction = { ...a, sourceRevision: 2, decision: { ...a.decision!, assessment: 'correction' as const } }
  assert.ok(planContext(query, { ...source, visuals: [a, b, correction] }, [plan]).blocked)
})

test('练习量可没有计分或情境；相同的组仅在场内折叠，不能冒充专项来球或达标率', () => {
  const spin = { cardId: 'fh-17', question: '正手上旋对拉' }
  const sets = [1, 2].map(() => ({ category: 'fh', tag: 'fh.topspin', balls: 10 }))
  const rows = [note('a', today, sets), note('b', today, sets),
    { ...note('c', today, []), practiced: [{ category: 'fh', tag: 'fh.topspin' }] }]
  const { evidence } = read(rows, spin)
  assert.equal(evidence.length, 3)
  assert.match(evidence[0].text, /方式未记：2 组 × 10 球/)
  assert.match(evidence[2].text, /练过，没数/)
  assert.doesNotMatch(JSON.stringify(evidence), /达标|进 0 球|对拉/)
  assert.deepEqual(read(rows, { ...spin, situation: '移动喂球' }).evidence, [])
})

test('实发样本按一、二发检索，保留打法；只数的那部分进分母，旧标准不当进界', () => {
  const serve = (cardId: string, blocks: Block[]) => read([note('s', today, blocks)],
    { cardId, situation: '自练', question: `${cardId === 'sv-20' ? '二' : '一'}发入区` }).evidence.map(e => e.text)
  const ball = { category: 'sv', tag: 'sv.flat', balls: 10 }
  const blocks: Block[] = [
    { ...ball, serve: '一发', hits: 0 }, { ...ball, serve: '二发', hits: 7 },
    { ...ball, serve: '二发', balls: 20 }, { ...ball, serve: '未区分', hits: 9 },
  ]
  const [first, ...rest] = serve('sv-21', blocks)
  assert.match(first, /平击.*一发.*实发 10 球 · 进界 0\/10（0%）/)
  assert.equal(rest.length, 0)
  const second = serve('sv-20', blocks)
  assert.equal(second.length, 1)
  assert.match(second[0], /平击.*二发.*实发 30 球 · 进界 7\/10（70%）/)
  const [old] = serve('sv-21', [{ ...ball, hits: 3 }])
  assert.doesNotMatch(old, /进界|30%/)
})
