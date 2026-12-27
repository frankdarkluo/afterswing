import assert from 'node:assert/strict'
import { test } from 'node:test'
import { syntheticPoseDraft } from './pose-fixture.ts'
import { summarizePose } from '../core/training/poseFeatures.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachRecall } from '../core/memory/recall.ts'
import { checkedVisualConnection, queryVisual } from '../frontend/src/coach/visualQuery.ts'
import { defaultModel, google, settingsOf } from '../core/coaching/api.ts'
import { publicCards } from '../core/coaching/library.ts'
import {
  askVisualReview, canReviewVisual, validateVisualReview, visualCards, visualReviewGate, visualReviewSchema,
} from '../core/coaching/visualReview.ts'

// Protocol tests only: synthetic marks on blank JPEGs and explicitly mocked model selections.
const gem = { provider: 'gemini', base: google, key: crypto.randomUUID(), model: defaultModel, enabled: true, scope: crypto.randomUUID() }
const compatible = { ...gem, provider: 'compatible', base: 'https://vision.example/v1', model: 'vendor/vision', scope: crypto.randomUUID() }
const ownerScope = 'private-owner'
function clip(changes) {
  return {
    ...syntheticPoseDraft(), id: 'private-current', trainingId: 'private-training', ownerScope, date: '2026-12-20',
    stroke: 'forehand', cameraAngle: 'rear', context: 'fixed', visibleBall: true, visibleRacket: true,
    ...changes,
  }
}
function previous(changes) {
  return clip({
    id: 'private-earlier', trainingId: 'private-earlier-training', date: '2026-12-18',
    videoFingerprint: 'sha256:' + '2'.repeat(64), ...changes,
  })
}
function input(connection = gem, changes) {
  return {
    ownerScope, cardId: 'fh-05', current: clip(), question: '我今天正手总是打不出力量，而且经常感觉来不及。',
    consent: { ownerScope, connection: settingsOf(connection), current: true, extraFrames: true }, ...changes,
  }
}
function selection(role = 'current', indices = [3, 4], finding = 'counter') {
  return { finding, evidenceFrames: indices.map(n => ({ frameId: `${role}_${n}`, timestampMs: (n - 1) * 200 })) }
}
function choice(changes) {
  return { cardId: 'fh-05', current: selection(), history: null, recommendation: { sets: 2, ballsPerSet: 10 }, ...changes }
}
const response = (data = choice(), finishReason = 'STOP') => Response.json({
  candidates: [{ finishReason, content: { parts: [{ thought: true, text: 'hidden' }, { text: JSON.stringify(data) }] } }],
  usageMetadata: { promptTokenCount: 440, candidatesTokenCount: 55, totalTokenCount: 510, private: 'irrelevant' },
})
const simulated = t => t.mock.method(globalThis, 'fetch', async () => response())

function access() {
  return {
    owner: ownerScope, selectedOwner: async () => ownerScope, enabled: true, current: async () => ({ ...gem }),
    memory: { busy: false, enabled: false, shared: false, verify: async () => {} },
  }
}

test('one Gemini request uses anonymous per-picture labels and bounded, authorized memory; history is independently cited', async t => {
  const current = clip({ dominantHand: 'left', mirrored: true, external: { heartRate: 134 }, note: 'private-note' })
  current.frames[2].phase = 'ball_bounce'
  current.frames[3].phase = 'preparation'
  current.features.preparationToBounceMs = -200
  const history = previous({ dominantHand: 'left', mirrored: true })
  const recall = coachRecall(personalModel([]))
  recall.facts = { goal: '练' + '球'.repeat(99), hand: '左手', health: 'never-share' }
  const args = input(gem, { current, history, recall })
  args.consent.memory = args.consent.history = true
  const fetch = t.mock.method(globalThis, 'fetch', async () => response(choice({
    current: selection('current', [3, 4], 'consistent'), history: selection('history'),
  })))
  const result = await askVisualReview(gem, args)
  assert.ok(result.ok, result.reason)
  assert.equal(fetch.mock.callCount(), 1)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, `${google}/models/${gem.model}:generateContent`)
  assert.equal(init.headers['x-goog-api-key'], gem.key)
  assert.equal(init.redirect, 'error')
  assert.equal(init.credentials, 'omit')
  assert.equal(init.cache, 'no-store')
  for (const privateField of [gem.key, gem.scope, 'private-', '2026-12', 'sha256:', 'samples', 'landmarks', 'heartRate', 'never-share'])
    assert.ok(!init.body.includes(privateField), privateField)
  const body = JSON.parse(init.body)
  const [context, ...parts] = body.contents[0].parts
  const data = JSON.parse(context.text)
  assert.equal(data.question, args.question)
  assert.equal(data.current.mirrored, true)
  assert.equal(data.current.dominantHand, 'left')
  assert.equal(data.current.features.preparationToBounceMs, -200)
  assert.equal(data.history.features.preparationToBounceMs, 200)
  assert.deepEqual(data.memory, { goal: '练' + '球'.repeat(71), hand: '左手' })
  assert.equal(data.card.cue, '落地前架好拍')
  assert.equal(data.card.reviewStatus, 'pending')
  assert.equal(body.generationConfig.responseMimeType, 'application/json')
  assert.equal(parts.length, 24)
  assert.deepEqual(JSON.parse(parts[4].text), { frameId: 'current_3', phase: 'ball_bounce', timestampMs: 400 })
  assert.equal(JSON.parse(parts[16].text).frameId, 'history_3')
  assert.deepEqual(parts[5].inlineData, { mimeType: 'image/jpeg', data: current.frames[2].imageDataUrl.split(',')[1] })

  const { review, audit } = result
  assert.equal(review.hypothesis.status, 'open')
  assert.equal(review.observation.finding, 'consistent')
  assert.equal(review.observation.historyFinding, 'counter')
  assert.match(review.recommendation.instruction, /落地前架好拍/)
  assert.equal(review.verification.method, 'same_condition_retest')
  assert.deepEqual(review.observation.evidenceFrames, [current, history].flatMap(clip =>
    clip.frames.slice(2, 4).map(f => ({ episodeId: clip.id, frameId: f.id, timestampMs: f.timestampMs }))))
  assert.ok(audit.elapsedMs >= 0)
  assert.deepEqual({ ...audit, elapsedMs: 0 },
    { requests: 1, elapsedMs: 0, frameCount: 12, historySent: true, inputTokens: 440, outputTokens: 55, totalTokens: 510 })
  assert.ok(!JSON.stringify(result).includes('base64'))
  assert.deepEqual(validateVisualReview(review, current, history), review)
  assert.equal(validateVisualReview(review, current), undefined)
  assert.equal(validateVisualReview(review, current, { ...history, context: 'match' }), undefined)
  const edited = structuredClone(review)
  edited.observation.evidenceFrames[0].timestampMs++
  assert.equal(validateVisualReview(edited, current, history), undefined)
  edited.hypothesis.description = '已证实的长期结论'
  assert.equal(visualReviewSchema.safeParse(edited).success, false)
  assert.equal((await askVisualReview(gem, args)).audit.requests, 0)
  assert.equal(fetch.mock.callCount(), 1)
})

test('only the two required pictures per stroke are shared by default; references resolve only within that selection', async t => {
  const minimal = role => ({ finding: 'counter', evidenceFrames: [
    { frameId: `${role}_1`, timestampMs: 400 }, { frameId: `${role}_2`, timestampMs: 600 },
  ] })
  const data = choice({ current: minimal('current'), history: minimal('history') })
  const fetch = t.mock.method(globalThis, 'fetch', async () => response(data))
  const selected = () => input(gem, { history: previous(), consent: {
    ownerScope, connection: settingsOf(gem), current: true, history: true,
  } })
  const result = await askVisualReview(gem, selected())
  assert.ok(result.ok, result.reason)
  assert.equal(result.audit.frameCount, 4)
  const parts = JSON.parse(fetch.mock.calls[0].arguments[1].body).contents[0].parts
  assert.equal(parts.length, 9)
  assert.deepEqual(parts.filter((_, i) => i % 2).map(p => JSON.parse(p.text).phase),
    ['preparation', 'ball_bounce', 'preparation', 'ball_bounce'])
  assert.deepEqual(result.review.observation.evidenceFrames.map(f => f.frameId), ['f3', 'f4', 'f3', 'f4'])
  data.current.evidenceFrames.push({ frameId: 'current_6', timestampMs: 1000 })
  assert.equal((await askVisualReview(gem, selected())).ok, false)
  const conflict = input(gem, { question: '只发送手标的两张，别带前后画面。' })
  assert.equal((await askVisualReview(gem, conflict)).audit.requests, 0)
  assert.equal(fetch.mock.callCount(), 2)
})

test('compatible connection sends inline JPEGs only; no implied access to history or profile; counterexample gets neutral retest', async t => {
  const recall = coachRecall(personalModel([]))
  recall.facts.goal = 'private-goal'
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(choice()) } }],
    usage: { prompt_tokens: 123, completion_tokens: -1, total_tokens: 'invalid' },
  }))
  const args = input(compatible, { recall, history: previous(), question: '' })
  const result = await askVisualReview(compatible, args)
  assert.ok(result.ok, result.reason)
  assert.equal(result.review.observation.historyFinding, undefined)
  assert.match(result.review.recommendation.instruction, /先不加技术口令/)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, compatible.base + '/chat/completions')
  assert.equal(init.headers.Authorization, 'Bearer ' + compatible.key)
  assert.ok(!init.body.includes('private-') && !init.body.includes(compatible.key))
  const { messages, response_format, stream, model } = JSON.parse(init.body)
  assert.equal(model, compatible.model)
  assert.equal(stream, false)
  assert.equal(response_format.type, 'json_object')
  const [first, ...parts] = messages[1].content
  const data = JSON.parse(first.text)
  assert.equal(data.history, undefined)
  assert.equal(data.memory, undefined)
  assert.equal(parts.filter(p => p.type === 'image_url').length, args.current.frames.length)
  assert.equal(parts[1].image_url.url, args.current.frames[0].imageDataUrl)
  assert.equal(result.audit.historySent, false)
  assert.equal(result.audit.inputTokens, 123)
  assert.equal(result.audit.outputTokens, undefined)
  assert.equal(result.audit.totalTokens, undefined)
})

test('disabled, changed, unbound, local or invitation connections, wrong account and refused grants send nothing', async t => {
  const fetch = simulated(t)
  for (const changes of [
    { enabled: false }, { model: 'gemini-new' }, { scope: crypto.randomUUID() }, { scope: undefined }, { scope: 'local' },
    { provider: 'beta' }, { provider: 'local' }, { provider: 'compatible' }, { base: 'https://other.example/v1' },
    { key: '' },
  ]) assert.equal((await askVisualReview({ ...gem, ...changes }, input())).audit.requests, 0)
  for (const grant of [{ ownerScope: 'someone-else' }, { current: false, memory: true, history: true },
    { current: 'yes' }, { connection: settingsOf(compatible) }]) {
    const args = input()
    Object.assign(args.consent, grant)
    assert.equal((await askVisualReview(gem, args)).audit.requests, 0)
  }
  assert.equal(canReviewVisual({ ...compatible, base: 'http://not-https.example/v1' }), false)
  assert.equal((await askVisualReview(gem, input(gem, { ownerScope: 'other-account' }))).ok, false)
  assert.equal((await askVisualReview(gem, input(gem, { question: gem.key }))).ok, false)
  const args = input(gem, { recall: { ...coachRecall(personalModel([])), facts: { goal: 'x'.repeat(100) + gem.key } } })
  args.consent.memory = true
  assert.equal((await askVisualReview(gem, args)).ok, false)
  assert.equal(fetch.mock.callCount(), 0)
})

test('invalid, occluded, ambiguous and off-angle current clips fail before any model call', async t => {
  const fetch = simulated(t)
  for (const mutate of [
    a => { a.current = undefined }, a => { a.cardId = 'fh-99' }, a => { a.current.frames.length = 0 },
    a => { a.current.cameraAngle = 'side' }, a => { a.current.context = 'unknown' },
    a => { a.current.quality.multiplePeople = true }, a => { a.current.quality.occlusion = true },
    a => { a.current.quality.visibility = 0.1 }, a => { a.current.visibleBall = false }, a => { a.current.visibleRacket = false },
    a => { a.current.frames[2].timestampMs = NaN }, a => { a.current.frames[5].timestampMs = a.current.durationMs },
    a => { a.current.frames[3].phase = 'unmarked'; delete a.current.features.preparationToBounceMs },
    a => { a.current.frames[3].imageDataUrl = 'https://private.example/raw.jpg' },
    a => { a.current.features.preparationToBounceMs = -200 }, a => { a.current.frames[2].id = 'f1' },
  ]) {
    const args = input()
    mutate(args)
    const result = await askVisualReview(gem, args)
    assert.equal(result.ok, false)
    assert.equal(result.audit.requests, 0)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('historical opt-in never transmits an ineligible source, even if the model mentions it', async t => {
  const fetch = simulated(t)
  for (const changes of [
    { ownerScope: 'another-owner' }, { id: 'private-current' }, { trainingId: 'private-training' }, { date: '2026-12-20' },
    { date: '2026-12-22' }, { videoFingerprint: clip().videoFingerprint }, { context: 'rally' }, { mirrored: true },
    { dominantHand: 'left' }, { cameraAngle: 'diagonal' }, { visibleRacket: false }, { frames: [] },
  ]) {
    const args = input(gem, { history: previous(changes) })
    args.consent.history = true
    const result = await askVisualReview(gem, args)
    assert.ok(result.ok, result.reason)
    assert.equal(result.audit.historySent, false)
    const parts = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body).contents[0].parts
    assert.equal(parts.length, 13)
    assert.equal(JSON.parse(parts[0].text).history, undefined)
  }
  fetch.mock.mockImplementation(async () => response(choice({ history: selection('history') })))
  assert.equal((await askVisualReview(gem, input())).ok, false)
})

test('a personal correction or failed trial vetoes the offer locally even without sharing text', async t => {
  const fetch = simulated(t)
  const saved = (cardId, hasPractice, result) => coachRecall(personalModel([
    cardFeedback({ cardId, hasPractice }, '正手定点喂球', result, 'feedback', '2026-12-16'),
  ], '2026-12-20'))
  const recall = saved('fh-05', false, '这条建议不对。')
  assert.equal((await askVisualReview(gem, input(gem, { recall }))).ok, false)
  const failed = input(gem, {
    current: clip({ cameraAngle: 'side' }), cardId: 'fh-03', recall: saved('fh-03', true, '没帮助'),
  })
  assert.equal((await askVisualReview(gem, failed)).audit.requests, 0)
  assert.equal((await askVisualReview(gem, input(gem, { blocked: ['fh-05'] }))).ok, false)
  for (const question of ['我的问题不是准备晚。', '这个练法没帮助', '我手腕麻木。', '这次别查旧笔记', '请不要保存',
    '不要上传这段录像', '帮我看反手', '比赛第二盘，正手来不及。', '我的目标是什么？'])
    assert.equal((await askVisualReview(gem, input(gem, { question }))).ok, false, question)
  assert.equal(fetch.mock.callCount(), 0)
  const result = await askVisualReview(gem, input(gem, { recall, current: clip({ context: 'rally' }), question: '我是不是准备晚了？' }))
  assert.ok(result.ok, 'a correction for fed balls should not suppress rallies')
})

test('an explicit visual refusal overrides conflicting checkboxes and never falls back to a smaller upload', async t => {
  const fetch = simulated(t)
  for (const question of [
    '别发图片，只看文字', '不要发图', '请勿上传视频，直接讲就好', '不许上传录像', '先不发送录像',
    '我不授权你看视频', '我不同意模型查看上一拍', '不要发历史画面', '这次不传历史视频，只发今天的',
    '别传照片', '别发任何图像', '不想把视频发出去', '不要给模型看', '只在本机分析', '本地处理就好',
    '这次只发当前的画面', '仅看这一拍', '不要分享', '不要上传', 'Do not upload these frames.',
    '我只想看文字', '这段视频只存在手机上', '只在当前设备处理', '我不想通过云端发送图片',
    '我不希望这段视频上传', '拒绝上传', '别传', '不要传历史', '这次先不要传给别人',
    '我不是晚准备的问题', '这不是准备时机的问题',
  ]) {
    const args = input(gem, { question, history: previous(), recall: coachRecall(personalModel([])) })
    args.consent.history = args.consent.memory = true
    const result = await askVisualReview(gem, args)
    assert.equal(result.audit.requests, 0, question)
    assert.equal(result.audit.historySent, false)
  }
  assert.equal(fetch.mock.callCount(), 0)
  for (const question of ['我是不是准备晚了？', '能不能把这拍视频发给模型？', '只看这一拍。',
    '教练说别发力，先转身，我做到没？', '为什么我今天正手发不上力？', '不要只看文字，可以看视频。']) {
    const result = await askVisualReview(gem, input(gem, { question }))
    assert.ok(result.ok, question + result.reason)
  }
})

test('closed selections keep invented cards, prose, incorrect timestamps, incomplete and contradictory claims out', async t => {
  let next
  const fetch = t.mock.method(globalThis, 'fetch', async () => next)
  const wrongTime = selection()
  wrongTime.evidenceFrames[1].timestampMs++
  for (const data of [
    choice({ cardId: 'fh-99' }), choice({ cardId: 'fh-02' }), choice({ current: selection('current', [3, 7]) }),
    choice({ current: selection('history') }), choice({ current: selection('current', [3, 3]) }),
    choice({ current: selection('current', [1, 2]) }), choice({ current: selection('current', [3, 4], 'consistent') }),
    choice({ current: wrongTime }), choice({ hypothesis: { status: 'supported' } }),
    choice({ recommendation: { sets: 2, ballsPerSet: 10, instruction: '伪造的口令' } }),
    choice({ recommendation: { sets: 5, ballsPerSet: 12 } }), choice({ recommendation: { sets: 2, ballsPerSet: 1.5 } }),
    choice({ missingEvidence: ['timing'] }), { missingEvidence: ['private-text'] }, null,
  ]) {
    next = response(data)
    const result = await askVisualReview(gem, input())
    assert.equal(result.ok, false, JSON.stringify(data))
    assert.equal(result.audit.requests, 1)
    assert.ok(!result.review)
  }
  next = response({ missingEvidence: ['ball', 'racket'] })
  const missing = await askVisualReview(gem, input())
  assert.deepEqual(missing.missingEvidence, ['看不清球', '看不清球拍'])
  for (next of [response(choice(), 'MAX_TOKENS'), Response.json({ candidates: [] }), new Response('not json'),
    Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not JSON' }] } }] }),
    new Response('private-service-error', { status: 503 }), new Response(null, { status: 429 })]) {
    const before = fetch.mock.callCount()
    const result = await askVisualReview(gem, input())
    assert.equal(result.ok, false)
    assert.ok(!JSON.stringify(result).includes('private-service-error'))
    assert.equal(fetch.mock.callCount(), before + 1)
  }
})

test('cancellation and revocation do not yield a review, retry or switch to another provider', async t => {
  const controller = new AbortController()
  const args = input(gem, { history: previous() })
  args.consent.history = true
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    args.consent.history = false
    return response(choice({ history: selection('history') }))
  })
  const revoked = await askVisualReview(gem, args, controller.signal)
  assert.equal(revoked.ok, false)
  assert.match(revoked.reason, /授权/)
  fetch.mock.mockImplementation(async () => { controller.abort(); return response() })
  const cancelled = await askVisualReview(gem, input(), controller.signal)
  assert.equal(cancelled.ok, false)
  assert.match(cancelled.reason, /取消/)
  assert.ok(fetch.mock.calls.at(-1).arguments[1].signal.aborted)
  assert.equal((await askVisualReview(gem, input(), controller.signal)).audit.requests, 0)
  assert.equal(fetch.mock.callCount(), 2)
})

test('other pending forehand cards are grounded in the actual wiki and require their own camera and phases', async t => {
  let data
  const fetch = t.mock.method(globalThis, 'fetch', async () => response(data))
  for (const [cardId, cameraAngle, indices] of [['fh-02', 'front', [1, 2]], ['fh-02', 'diagonal', [1, 2]], ['fh-03', 'side', [5, 6]]]) {
    const current = clip({ cameraAngle, dominantHand: 'left', mirrored: true })
    assert.ok(visualReviewGate(clip(), cardId).length)
    const source = publicCards.find(c => c.id === cardId)
    assert.equal(visualCards[cardId].name, source.name)
    assert.equal(visualCards[cardId].cue, source.cue)
    data = choice({ cardId, current: selection('current', indices, 'consistent') })
    const result = await askVisualReview(gem, input(gem, { cardId, current }))
    assert.ok(result.ok, result.reason)
    assert.ok(result.review.recommendation.instruction.includes(source.cue))
    const payload = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body)
    const sent = JSON.parse(payload.contents[0].parts[0].text)
    if (cardId === 'fh-02') assert.match(sent.card.watch, /右肩/)
    const [a, b] = indices.map(n => current.frames[n - 1])
    ;[a.phase, b.phase] = [b.phase, a.phase]
    assert.ok(visualReviewGate(current, cardId).length)
  }
})

test('a side-view contact check needs both feet; the dominant arm cannot identify a visible front foot', async t => {
  const fetch = simulated(t)
  const current = clip({ cameraAngle: 'side' })
  current.samples.at(-1).landmarks[31] = null
  current.quality = summarizePose(current.samples, current.frames, current.dominantHand).quality
  assert.equal(current.quality.usable, true)
  assert.equal(current.quality.contactFeetVisible, false)
  const result = await askVisualReview(gem, input(gem, { current, cardId: 'fh-03' }))
  assert.equal(result.ok, false)
  assert.match(result.missingEvidence.join(''), /脚踝/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('the app verifies local historical access separately from model summary access, before and after the call', async t => {
  const fetch = simulated(t)
  const auth = access()
  const checks = []
  auth.memory.verify = async requirement => { checks.push(requirement) }
  const { signal } = new AbortController()
  const current = await queryVisual(input(), signal, auth)
  assert.ok(current.ok, 'current-only access must not require training memory')
  assert.deepEqual(checks.splice(0), ['current', 'current'])
  const compare = input(gem, { history: previous() })
  compare.consent.history = true
  assert.equal((await queryVisual(compare, signal, auth)).audit.requests, 0)
  auth.memory.enabled = true
  fetch.mock.mockImplementation(async () => response(choice({ history: selection('history') })))
  assert.ok((await queryVisual(compare, signal, auth)).ok)
  assert.deepEqual(checks.splice(0), ['local', 'local'])
  const summary = input(gem, { recall: { ...coachRecall(personalModel([])), facts: { goal: '我想练深球' } } })
  summary.consent.memory = true
  assert.equal((await queryVisual(summary, signal, auth)).audit.requests, 0)
  auth.memory.shared = true
  fetch.mock.mockImplementation(async () => response())
  assert.ok((await queryVisual(summary, signal, auth)).ok)
  assert.deepEqual(checks, ['model', 'model'])
  assert.equal(fetch.mock.callCount(), 3)
})

test('the app fails closed on preview, silent owner changes, storage errors and legacy connections before sending', async t => {
  const fetch = simulated(t)
  const { signal } = new AbortController()
  const ask = (change, args = input()) => queryVisual(args, signal, { ...access(), ...change })
  assert.equal((await ask({ enabled: false })).ok, false)
  assert.equal((await ask({ selectedOwner: async () => 'different' })).ok, false)
  let selected = ownerScope
  assert.equal((await ask({
    selectedOwner: async () => selected,
    current: async () => { selected = 'different'; return gem },
  })).ok, false)
  const denied = await ask({ current: async () => { throw Error('private storage detail') } })
  assert.doesNotMatch(JSON.stringify(denied), /private storage detail/)
  assert.match((await ask({}, input({ ...gem, scope: undefined }))).reason, /重新测试并保存/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('a stale visual result stays hidden after a new account, grant, endpoint, model, key or scope', async t => {
  let changed
  const fetch = t.mock.method(globalThis, 'fetch', async () => { changed = true; return response() })
  const { signal } = new AbortController()
  for (const change of ['owner', 'memory', { key: crypto.randomUUID() }, { base: compatible.base },
    { model: 'another' }, { scope: crypto.randomUUID() }, { enabled: false }]) {
    changed = false
    const auth = access()
    auth.selectedOwner = async () => changed && change === 'owner' ? 'other' : ownerScope
    auth.current = async () => changed && typeof change === 'object' ? { ...gem, ...change } : gem
    auth.memory.enabled = true
    auth.memory.verify = async () => { if (changed && change === 'memory') throw Error('private grant change') }
    const result = await queryVisual(input(gem, { recall: coachRecall(personalModel([])) }), signal, auth)
    assert.equal(result.ok, false)
    assert.equal(result.review, undefined)
    assert.equal(result.audit.requests, 1)
    assert.doesNotMatch(JSON.stringify(result), /private grant change/)
  }
  assert.equal(fetch.mock.callCount(), 7)
})

test('saving a reviewed decision checks the original connection and permission again, without another generation', async t => {
  const fetch = simulated(t)
  const auth = access()
  const selected = settingsOf(gem)
  const check = use => checkedVisualConnection(selected, use, auth)
  const result = await queryVisual(input(), new AbortController().signal, auth)
  assert.ok(result.ok)
  await check('current')
  await assert.rejects(check('local'), /授权已更改/)
  auth.memory.enabled = true
  await check('local')
  await assert.rejects(check('model'), /授权已更改/)
  auth.memory.shared = true
  await check('model')
  auth.memory.verify = async () => { throw Error('private value') }
  await assert.rejects(check('model'), { message: '账号、连接或授权已更改，请重新核对。' })
  auth.memory.verify = async () => {}
  auth.current = async () => null
  await assert.rejects(check('current'), /连接/)
  auth.current = async () => ({ ...gem, scope: crypto.randomUUID() })
  await assert.rejects(check('model'), /连接/)
  assert.equal(fetch.mock.callCount(), 1)
})
