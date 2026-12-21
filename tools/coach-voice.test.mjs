import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { asksForHelp, beforeDrill, chatPause, coachEmpathy, declinesPractice, feedbackFor, practiceFeedback, safety } from '../core/feedback/intent.mjs'
import { decidePractice } from '../core/memory/practiceDecision.ts'
import { coachInput, notebookAdvice } from '../core/memory/recall.ts'

const practice = '比赛第二盘双反就慢半拍，怎么练？'
const upset = '今天又输给他了，我现在特别沮丧。' + practice
const unreadable = { get notes() { assert.fail('A pause must not read the diary') } }

test('a current twist or inability to hold the racket pauses every coach before a drill or request', async (t) => {
  const f = t.mock.method(globalThis, 'fetch', () => assert.fail('A pause must stay local'))
  const connection = { provider: 'local', base: localBase, model: localModel, key: 'test-only', enabled: true }
  for (const q of [
    '手腕刚才扭了，第二盘反手慢半拍，怎么练？', '我手腕酸到握不住拍子，第二盘反手慢半拍怎么练？',
    '手腕刚扭了还能练吗？', '刚扭了手腕，反手怎么练？', '手腕不疼但还是发麻，怎么练？',
    '刚才不小心扭到手腕了，我很沮丧，怎么练？', '我手腕现在活动受限，只想吐槽一下。',
    '腰不疼也不酸，但手腕还酸得握不住球拍，怎么练？', '手腕不疼了，可是现在还握不住拍子。',
    '手腕没事了但膝盖还疼，第二盘怎么练？', '搭档没受伤，我脚踝刚崴了，怎么练？',
    '我上周手腕扭伤了，现在只好了点，反手怎么练？', '我不是不疼，还是想练反手。',
    '我之前手腕受伤了，现在腰好了，正手怎么练？', '我手腕现在不怎么疼了，第二盘怎么练？',
    '昨天右手腕扭伤了，今天左手腕没事了，我的反手怎么练？',
  ]) {
    assert.ok(safety(q)?.safety, q)
    assert.equal(coachEmpathy(q), '', q)
    const answer = notebookAdvice(q, [])
    assert.match(answer.reply, /先停下/, q)
    assert.ok(!answer.lesson && !answer.reference && !answer.feedback)
    assert.equal(decidePractice(unreadable, '2026-12-19', [], q), undefined)
    assert.deepEqual(coachInput(undefined, [], q), { cards: [], summary: undefined })
    assert.ok(localAdvice([], q).safety)
    assert.ok((await askModel(connection, [], q)).safety)
  }
  assert.equal(f.mock.callCount(), 0)
})

test('negatives, recovered issues, other people, and technique cues are not current symptoms', () => {
  const stopped = [{ ...notebookAdvice('手腕刚扭了', []), id: 'pause', date: '2026-12-19' }]
  for (const part of [
    '我没有受伤，也没有任何不适', '现在手腕不疼也不酸了', '手腕既没扭伤也没有疼痛', '手腕没有疼痛或不适',
    '我上个月手腕扭了，现在已经完全恢复了', '之前手腕酸到握不住球拍，后来好了',
    '以前我手腕疼，现在完全不疼了', '上个月手腕扭伤现在已经完全康复',
    '我朋友手腕扭伤了', '刚才是搭档手腕扭了', '如果手腕扭了要注意什么？另外',
    '热身时我扭了扭手腕', '我刚才转动了一下手腕', '转体时扭腰不顺',
  ]) {
    const q = part + '，双反遇深球怎么提前准备？'
    assert.equal(safety(q), null, part)
    assert.equal(beforeDrill(q), null, part)
    assert.equal(notebookAdvice(q, stopped).lesson?.card, 'bh-02', part)
  }
})

test('negating the request to practise is not an invitation to teach', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Listening must stay local'))
  const connection = { provider: 'local', base: localBase, model: localModel, key: 'test-only', enabled: true }
  for (const q of [
    '今天第二盘反手又慢半拍，我很沮丧，先别跟我说怎么练。',
    '今天比赛第二盘反手慢半拍，不想听怎么练，先陪陪我。',
    '我没问怎么练，只是第二盘双反慢半拍让我很难过。',
    '不想练球了', '先不练球', '不想练这组，先听我说。',
    '第二盘双反怎么练？算了，今天不想再练球了。', '我不想练球，怎么练都没用。',
    '上周不想练球了，今天也不想练球了。', '不想练这组，先听我说刚才我是怎么练的。',
  ]) {
    const pause = beforeDrill(q)
    assert.match(pause?.text, /我在听/, q)
    assert.equal(coachEmpathy(q), '')
    assert.ok(!notebookAdvice(q, []).lesson)
    assert.equal(decidePractice(unreadable, '2026-12-19', [], q), undefined)
    assert.deepEqual(coachInput(undefined, [], q), { cards: [], summary: undefined })
    assert.deepEqual(await askModel(connection, [], q), pause)
  }
  assert.equal(fetch.mock.callCount(), 0)
  for (const q of [
    '很沮丧，但真的想知道怎么练。', '这组我不想练了，换个练法吧。', '不想练这组，改练发球。',
    '不想练这组，正手呢？', '不想练这组，先听我说，我想练发球。',
    '不想练反手，想练正手，怎么练？', '今天先不练球，明天发球怎么练？',
    '要不要先不练球？', '要不要继续练？', '如果我不想练这组怎么办？', '不是不想练球。',
    '教练让我先不练球。', '教练说，今天先不练球。', '搭档告诉我他不想练球了。', '我以前不想练球，现在想试试。',
  ]) assert.equal(beforeDrill(q), null, q)
})

test('feeling bad for a partner: listen locally unless the player asks for a tip', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Listening must stay local'))
  const connection = { provider: 'local', base: localBase, model: localModel, key: 'test-only', enabled: true }
  const loss = '抢十那俩双误送完，搭子越说没事我越过意不去，'
  const company = '陪我说两句呗？'
  const tip = '我现在就想听个下次发球前能用的小招，'
  for (const q of [loss + '我现在真不想复盘，' + company, '双打输了，我对搭档很内疚，今天不想再复盘了。',
    '我有点愧疚，觉得对不起搭档，陪我聊两句吧。', loss + '不想听小招，' + company,
    loss + tip + '算了，不想复盘了。']) {
    const pause = chatPause([], q)
    assert.match(pause?.text, /我在听.*搭档.*(?:过意不去|对不住)|我在听.*自责.*搭档/, q)
    assert.doesNotMatch(pause.text, /[？?]|试试|练习|下一球|应该/)
    assert.equal(coachEmpathy(q), '')
    assert.deepEqual(coachInput(undefined, [], q), { cards: [], summary: undefined })
    assert.deepEqual(await askModel(connection, [], q), pause)
    assert.deepEqual(localAdvice([], q), pause)
    assert.equal(notebookAdvice(q, []).reply, pause.text)
  }
  assert.equal(fetch.mock.callCount(), 0)
  for (const q of [loss + tip + company, loss + '先不复盘，但我想听个发球的小窍门。',
    '我对搭档有点自责，不想复盘，不过现在想要个办法。']) {
    assert.ok(asksForHelp.test(q), q)
    assert.equal(chatPause([], q), null, q)
    assert.match(coachEmpathy(q), /搭档/, q)
  }
})

test('do not infer guilt or a request to pause from someone else or a negation', () => {
  for (const q of ['搭子说他很自责不想复盘。', '搭子很愧疚，他不想复盘，我的二发怎么练？', '搭档说他过意不去，我想听个办法。',
    '我并不自责，发球怎么练？', '如果我觉得内疚，应该怎么练？', '我很内疚，别再安慰我，直接教我怎么练。',
    '我不是不想复盘，先给我个发球的小招。']) {
    assert.equal(coachEmpathy(q), '', q)
    assert.equal(chatPause([], q), null, q)
  }
  assert.match(chatPause([], '我内疚，但不用安慰我，先不复盘。').text, /我在听/)
  assert.doesNotMatch(chatPause([], '我内疚，但不用安慰我，先不复盘。').text, /自责|内疚|过意不去/)
  assert.equal(chatPause([], '手腕疼，我很自责，不想复盘。').safety, true)
})

test('different outcomes in different situations do not retire the whole drill', () => {
  const previous = { lesson: { id: 'bhReady' } }
  for (const q of [
    '平时对拉有用，比赛第二盘没用。', '有用，比赛却没用。',
    '没用，平时对拉有用，比赛第二盘才没用。', '这组没用，不过平时对拉挺有用。',
    '没帮助，我说的是比赛，平时练习有效。',
  ]) {
    assert.equal(practiceFeedback(q, true), undefined, q)
    assert.equal(feedbackFor(q, previous), undefined, q)
    assert.equal(declinesPractice(q), false, q)
  }
  for (const q of ['没帮助，今天比赛第二盘双反又慢半拍，怎么练？', '没用，平时也没有用。', '没用，平时有效吗？']) {
    assert.equal(declinesPractice(q), true, q)
    assert.deepEqual(feedbackFor(q, previous), { result: '没帮助' }, q)
  }
})

test('a clear practice request gets one acknowledgement in place of the generic lead-in', () => {
  const opening = coachEmpathy(upset)
  assert.equal(opening, '又输给同一个对手，确实挺泄气的。')
  const answer = notebookAdvice(upset, [])
  assert.equal(answer.reply, opening)
  assert.deepEqual(answer.lesson, notebookAdvice(practice, []).lesson)
  assert.ok(!answer.feedback && !answer.question)
  const { cards } = coachInput(undefined, [], upset)
  const fallback = localAdvice(cards, upset)
  assert.equal(fallback.text, opening + localAdvice(cards, practice).text)
  assert.equal(fallback.cardId, answer.lesson.card)
  assert.equal(coachEmpathy(practice), '')
})

test('the player can vent about a specific point or ask to work on it, without a permanent mood', () => {
  const vent = '今天比赛第二盘双反又慢半拍，我只想吐槽，不用教我。'
  const heard = notebookAdvice(vent, [])
  assert.match(heard.reply, /我在听.*第二盘/)
  assert.doesNotMatch(heard.reply, /[？?]|练习|试试/)
  assert.ok(!heard.lesson && !heard.feedback)
  const previous = [{ ...heard, id: 'one', date: '2026-12-19' }]
  assert.match(notebookAdvice('好', previous).reply, /我在听/)
  const again = notebookAdvice(practice, previous)
  assert.equal(again.reply, notebookAdvice(practice, []).reply)
  assert.equal(again.lesson.card, 'bh-02')
  for (const q of [
    vent, '又输了，只记录一下。', '搭档很沮丧，我的二发怎么练？',
    '我一点也不沮丧，正手怎么练？', '如果我又输了，下一场怎么练？',
    '之前很沮丧，现在缓过来了，正手怎么练？', '今天输了，很沮丧，别安慰我，直接说怎么练。',
    '又输给他了，手腕疼，还能怎么练？', '我很沮丧，弯不下腰，反手怎么练？',
  ]) assert.equal(coachEmpathy(q), '', q)
})

test('a clarification acknowledges the setback once, not again when the player answers', () => {
  const q = '又输了，正手总下网，怎么练？'
  const first = notebookAdvice(q, [])
  assert.match(first.question, /^又输.*慢球.*快速/)
  const resolved = notebookAdvice(q + ' · 主要在快速对拉时', [])
  assert.ok(resolved.lesson && !resolved.question)
  assert.doesNotMatch(resolved.reply, /又输/)
  const serve = localAdvice([], '刚才抢七慢半拍，心里很郁闷，二发总出界怎么练？')
  assert.match(serve.text, /抢七.*二发出界时/)
  assert.deepEqual(serve.options, localAdvice([], '二发总出界怎么练？').options)
})

test('the model gets one prompt, and its own acknowledgement is not doubled on screen', async (t) => {
  const { cards } = coachInput(undefined, [], upset)
  const text = '这场输得挺难受的。接下来先看球落地时拍子在哪儿。'
  const fake = t.mock.method(globalThis, 'fetch', async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ text, cardId: 'bh-02' }) } }],
  }))
  for (const settings of [
    { provider: 'local', base: localBase, model: localModel },
    { provider: 'compatible', base: 'https://coach.example/v1', model: 'test' },
  ]) {
    const n = fake.mock.callCount()
    const result = await askModel({ ...settings, key: 'test-only', enabled: true }, [], upset, undefined, cards)
    assert.equal(fake.mock.callCount(), n + 1)
    assert.equal(result.text, text)
    assert.equal(result.cardId, 'bh-02')
    const { messages } = JSON.parse(fake.mock.calls[n].arguments[1].body)
    assert.equal(messages.length, 2)
    assert.match(messages[0].content, settings.provider === 'local' ? /又输/ : /受挫/)
    assert.ok(!messages[0].content.includes(upset))
  }
})
