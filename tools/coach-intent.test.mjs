import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advise, feedbackFor, route } from '../core/coaching/notebook.mjs'
import { askModel, CoachInputError, defaultModel, google, localBase, localModel, safety } from '../core/coaching/api.ts'
import { practiceFeedback, publicCards, shortlist } from '../core/coaching/library.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { cardFeedback, coachInput, notebookAdvice } from '../core/memory/recall.ts'
import { personalModel } from '../core/memory/personal.ts'
import { beforeDrill, bothSides, declinesPractice, quiet } from '../core/feedback/intent.mjs'

const prompt = '正手快球下网'
const first = { ...notebookAdvice(prompt, []), date: '2026-12-01', id: 'first' }

test('injury language stops the built-in coach, fallback, and model before any request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected model request'))
  const model = { enabled: true, provider: 'gemini', base: google, model: defaultModel, key: 'test-only' }
  for (const symptom of [
    '手腕麻木', '右肩肿胀', '昨天拉伤了', '脚踝肿了', '肩膀有点不舒服', '手腕有点麻', '我的胳膊肿了',
    '我今天有点不舒服', 'Aching elbow', 'Wrist feels numb', 'My wrist aches after hitting',
    '明天想练双反接深球，可是腰不太舒服。', '手腕不大舒服', '我今天不太舒坦', '只是想吐槽，膝盖疼',
  ]) {
    const q = `${prompt}，${symptom}。`
    const reply = notebookAdvice(q, [])
    assert.match(reply.reply, /先停|暂停/, q)
    assert.ok(!reply.lesson && !reply.reference && !reply.feedback)
    assert.equal(advise(prompt, [], { condition: symptom }).lesson, undefined)
    assert.deepEqual(shortlist(publicCards, [], q), [])
    assert.equal(localAdvice(shortlist(publicCards, [], q), q).safety, true)
    assert.equal((await askModel(model, [], q)).safety, true)
    assert.deepEqual(await route(symptom, 'test-only'), {})
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('listen or clarify locally before offering a drill, even with a prior cue and a goal', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected model request'))
  const model = { enabled: true, provider: 'gemini', base: google, model: defaultModel, key: 'test-only' }
  const machine = { ...model, provider: 'local', base: localBase, model: localModel }
  const history = [{ role: 'user', text: prompt }, { role: 'assistant', text: first.lesson.cue, cardId: first.lesson.card }]
  const profile = { goal: '反手接深球', hasCoach: true, coachNote: '先练五次转肩' }
  const cards = shortlist(publicCards, [], '遇到深球，双反怎么提前准备？')
  for (const [q, pattern] of [
    ['我就想吐槽一下，不用教我', /我在听/], ['听我说说就好', /我在听/], ['先聊聊吧', /我在听/],
    ['先这样，我试完再聊。', /回头聊/], ['等我练完这组再说吧，谢谢。', /回头聊/],
    ['我打完球再聊。', /回头聊/], ['今天就聊到这儿。', /回头聊/], ['等我打完比赛再跟你聊。', /回头聊/],
    ['我就是想说说而已', /我在听/], ['今天打得很烂，不想练了。', /我在听/],
    ['我今天反手打得很差，先别给我安排练习。', /我在听/],
    ['反手今天稀碎，我只想发发牢骚，别跟我讲动作。', /我在听/],
    ['我只想吐槽反手怎么这么差。', /我在听/],
    ['我今天打得超级烂，又输给对手了，反手总是跟不上对方节奏', /聊聊.*练.*？/],
    ['又输了，真沮丧。', /聊聊.*练.*？/], ['我今天怎么打得这么烂', /聊聊.*练.*？/],
    ['我这反手感觉弯不下腰', /平时.*受限.*？/], ['腰弯不下去，还能怎么练？', /平时.*受限.*？/],
    ['我的教练跟我说我的反手有大问题，可能拍面得是关闭式，不能拍面朝上，要拍面朝下', /引拍时.*碰球那一刻/],
    ['教练跟我说的拍面，是不是让我每一拍都往下压？', /先别把这句话/],
    ['最近打反手，弯腰好费劲，接低球要改步法吗？', /平时.*受限.*？/],
    ['发球时手臂抬不起来', /平时.*受限.*？/],
  ]) {
    const app = notebookAdvice(q, [first])
    const journal = advise(q, [first], profile, '反手')
    assert.match(app.reply, pattern, q)
    assert.equal(journal.reply, app.reply)
    if (app.reply.includes('我在听')) assert.doesNotMatch(app.reply, /[?？]/)
    for (const turn of [app, journal]) {
      assert.equal(turn.text, q)
      assert.ok(!turn.lesson && !turn.reference && !turn.feedback && !turn.question)
    }
    assert.deepEqual(await route(q, model.key), {})
    assert.deepEqual(shortlist(publicCards, history, q), [])
    for (const recall of [undefined, { facts: profile, hints: [], ratings: [] }])
      assert.deepEqual(coachInput(recall, history, q), { cards: [], summary: undefined })
    const reply = { text: app.reply, options: [], acknowledged: true }
    assert.deepEqual(localAdvice(cards, q, history), reply)
    for (const c of [model, machine]) assert.deepEqual(await askModel(c, history, q, undefined, cards), reply)
  }
  await assert.rejects(askModel(model, [], '不用教我 test-only'), CoachInputError)
  await assert.rejects(askModel(model, [], '不用教我', AbortSignal.abort()), /取消/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('a request for a court cue is not a note; a question inside an explicit note stays private', async (t) => {
  const model = { enabled: true, provider: 'local', base: localBase, model: localModel, key: 'test-only' }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: '{"text":"先把抛球送稳。"}' } }] }))
  const privateNote = '只记一句：赛点我该记什么？'
  for (const q of [privateNote, '只想记一笔：发球要记住哪一点？', '只记录，哪句口令最管用？',
    '只记一句，教练问我记什么？', '只记住：这周要练什么？', '我只想记住这条笔记。', '只记住我的要求，行吗？',
    '只记今天双反慢了', '只保存这句话', '只记一下，我只记得他说要放松。', '上场记啥？别分析。']) {
    assert.ok(quiet(q), q)
    for (const note of [advise(q, []), notebookAdvice(q, [])]) {
      assert.equal(note.text, q)
      assert.ok(note.kind && !note.reply && !note.lesson)
    }
    assert.deepEqual(await route(q, model.key), {})
    assert.deepEqual(coachInput(undefined, [], q), { cards: [], summary: undefined })
    assert.equal((await askModel(model, [], q)).acknowledged, true)
  }
  const stop = '我试完再聊。'
  const paused = await askModel(model, [], stop)
  assert.equal(fetch.mock.callCount(), 0)
  const history = [
    { role: 'user', text: privateNote }, { role: 'assistant', text: '已经收好。' },
    { role: 'user', text: stop }, { role: 'assistant', ...paused },
  ]
  const cue = '二发总双误，上场我只记一句，记啥？'
  for (const q of [cue, '上场我只记一句，记啥？', '我只记得先转肩，接下来怎么练反手？', '反手只要记住哪个口令？',
    '上场只想记一个提示，记什么？', '场上我只记一句，记啥？',
    '又输了，发球只记一个重点，最该记什么', '截击只记一句话，你会选哪句？', '我只记个要点，你选哪个？',
    '比赛只记一句，该注意什么？', '给我一句场上提醒，今天只记一句。']) {
    assert.equal(quiet(q), false, q)
    assert.equal(beforeDrill(q), null, q)
    for (const turn of [advise(q, []), notebookAdvice(q, [])]) assert.equal(turn.type, 'coach', q)
  }
  assert.equal(coachInput(undefined, [], cue).cards[0]?.id, 'sv-20')
  assert.equal((await askModel(model, history, cue)).text, '先把抛球送稳。')
  assert.equal(fetch.mock.callCount(), 1)
  const { messages } = JSON.parse(fetch.mock.calls[0].arguments[1].body)
  assert.deepEqual(messages.slice(1), [{ role: 'user', content: cue }])
})

test('reported speech, questions and a later request are not a sign-off', () => {
  for (const q of ['搭档说，练完再聊。', '教练让我先这样。', '他说，先这样。', '要不要先这样？',
    '不是说试完再聊。', '先这样练，下一步呢？', '等我练完再聊，但现在二发怎么练？'])
    assert.equal(beforeDrill(q), null, q)
  assert.ok(beforeDrill('先这样，我手肘在疼，练完再聊。').safety)
  assert.deepEqual(feedbackFor('这条建议不对，等我试完再聊。', first), { rejected: true })
})

test('a short answer to a private clarification stays local; recovery and a new topic are independent', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected model request'))
  const model = { enabled: true, provider: 'gemini', base: google, model: defaultModel, key: 'test-only' }
  const turn = (text, history = []) => ({ ...notebookAdvice(text, history), id: text, date: first.date })
  const body = turn('我打反手时弯不下腰')
  const unclear = turn('是的', [body])
  const stopped = turn('平时也受限', [body])
  const upset = turn('又输了，反手打得很差')
  const reported = turn('老师让我把反拍拍面关一点，我怕理解反了。')
  for (const [prior, q, pattern] of [
    [body, '平时也是一样。', /先停下/], [body, '两个都很难', /先停下/],
    [body, '是的', /平时.*吗/], [body, '那我该怎么练？', /平时.*吗/],
    [body, '平时没问题', /知道了/], [unclear, '会', /先停下/], [stopped, '那怎么办？', /先停下/],
    [stopped, '我就想吐槽一下，先别给我安排练习', /我在听/],
    [upset, '好', /我在听/], [upset, '还是很难过。', /我在听/],
    [reported, '我没听清。', /先不猜/],
  ]) {
    const app = turn(q, [prior])
    assert.match(app.reply, pattern)
    assert.ok(!app.lesson && !app.reference && !app.feedback)
    assert.equal(advise(q, [prior]).reply, app.reply)
    assert.deepEqual(await route(q, model.key, fetch, prior.reply), {})
    const recent = [{ role: 'user', text: prior.text }, { role: 'assistant', text: prior.reply }]
    assert.deepEqual(coachInput(undefined, recent, q), { cards: [], summary: undefined })
    assert.deepEqual(await askModel(model, recent, q), localAdvice([], q, recent))
  }
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(turn('现在腰不痛了，双反接深球怎么练？', [stopped]).lesson.card, 'bh-02')
  assert.equal(turn('发球怎么抛得更准？', [body]).lesson.card, 'sv-01')
  assert.ok(!turn('平时也受限', [body, first]).reply.includes('先停下'))
  assert.ok(safety('腰不痛，但膝盖疼。'))
  assert.ok(safety('我没那么痛了。'))
})

test('a pause preserves real corrections and verbatim notes, not a permanent ban on practice', () => {
  const quiet = '只记录：我打得太烂，腰不大舒服。'
  assert.deepEqual(advise(quiet, []).text, quiet)
  assert.equal(advise(quiet, []).kind, '训练')
  const pause = notebookAdvice('这条建议不对，我就想吐槽一下。', [first])
  assert.deepEqual(pause.feedback, { rejected: true })
  assert.equal(pause.previous, first.id)
  assert.match(pause.reply, /我在听/)
  assert.ok(!pause.lesson && !pause.reference)
  const history = [first, { ...pause, id: 'reply', date: first.date }]
  const retry = notebookAdvice(prompt, history)
  assert.ok(retry.lesson && retry.lesson.card !== first.lesson.card)
  for (const q of [
    '打得太烂，又输了，双反接深球怎么练？', '今天好沮丧，想练双反接深球。', '又输了，双反怎么提前准备？',
    '打得太差，给我来一组双反练习。', '反手打得很差，先帮我看看动作问题。',
    '我只想说说怎么练发球', '反手总是跟不上对方节奏', '反手球拍抬不起来', '反手接不到低球',
  ]) assert.ok(notebookAdvice(q, []).lesson, q)
})

test('training language is distinct from a report of discomfort', () => {
  for (const text of [
    '这个练法不适合我', '两边都不适用', '我还不适应快球', '今天打得很痛快', '反手换握拍有点麻烦',
    '这个配色看着不舒服', 'painting a tennis court', 'My coach teaches the backhand',
  ]) {
    assert.equal(safety(text), null)
    assert.doesNotMatch(advise(`${prompt}，${text}。`, []).reply, /先停|暂停/)
  }
  assert.equal(safety('这条建议不适合我，手腕还是不适。')?.safety, true)
  assert.equal(safety('刚才打得很痛快，但手腕有点麻。')?.safety, true)
  assert.equal(safety('我的手腕痛快一个月了。')?.safety, true)
})

test('a direct correction retires the offered cue without inventing a failed attempt', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  assert.equal(first.lesson.card, 'fh-05')
  for (const text of ['这条建议不对。', '不是这样。', '这个判断错了。', '这条判断不准确。', '和我的情况不符。', '两边都不适用。']) {
    assert.equal(practiceFeedback(text), '纠正', text)
    const reply = notebookAdvice(text, [first])
    assert.equal(reply.previous, first.id)
    assert.deepEqual(reply.feedback, { rejected: true }, text)
    assert.notEqual(reply.lesson?.card, first.lesson.card)
    const saved = cardFeedback({ cardId: first.lesson.card, hasPractice: false }, prompt, text, 'id', first.date)
    assert.ok(saved.revisions?.length)
    assert.equal(saved.result, undefined)
  }
  assert.deepEqual(feedbackFor('上次练了好几遍，没帮助', first), { result: '没帮助' })
  assert.equal(notebookAdvice('这条建议不对。', []).feedback, undefined)
})

test('negations, questions and feedback about another drill cannot revise the last cue', () => {
  for (const text of [
    '不是没帮助。', '这条建议不是不对。', '这个练习有没有帮助？', '不对吗？', '如果没帮助怎么办？',
    '别的练法没帮助。', '我没用力。', '他判断错了。', '我还不确定有没有用。', '手腕肿胀，没帮助。',
    '我没说准备不晚。', '是不是准备不晚？', '只记录：准备够早，还是下网。',
  ]) {
    assert.equal(practiceFeedback(text, true), undefined, text)
    assert.equal(declinesPractice(text), false, text)
    assert.equal(feedbackFor(text, first), undefined, text)
  }
  for (const text of ['还不确定', '没做']) {
    assert.equal(practiceFeedback(text), undefined)
    assert.equal(feedbackFor(text, { question: '球落在哪里？' }), undefined)
    assert.equal(practiceFeedback(text, true), text)
  }
  assert.equal(feedbackFor('不是准备晚', { lesson: { id: 'height' } }), undefined)
  assert.deepEqual(feedbackFor('不是准备晚', first), { rejected: true })
})

test('only explicit feedback on both sides broadens the correction', () => {
  for (const text of [
    '两边都不适用。', '两侧均不适合我', '这条建议正反手都不对。', '正手和反手都不适用。', '和我的情况不符。两边都不适用。',
  ]) {
    assert.equal(bothSides(text), true, text)
    assert.equal(practiceFeedback(text), '纠正', text)
  }
  for (const text of ['这条建议不对。', '正反手都练过。', '两边都不适用吗？', '不是两边都不适用。'])
    assert.equal(bothSides(text), false, text)
})

test('a correction with new details blocks the old cue but still needs an answer', () => {
  const text = '这条建议不对，肩已经转好了，是球太贴身。'
  assert.equal(practiceFeedback(text, true), undefined)
  assert.equal(declinesPractice(text), true)
  assert.deepEqual(feedbackFor(text, first), { rejected: true })
  const question = '遇到深球，双反怎么提前准备？'
  const [offer] = shortlist(publicCards, [], question)
  assert.equal(offer.id, 'bh-02')
  const history = [{ role: 'user', text: question }, { role: 'assistant', text: offer.cue, cardId: offer.id }]
  const next = shortlist(publicCards, history, text)
  assert.equal(next[0].id, 'bh-03')
  assert.ok(!next.some((c) => c.id === offer.id))
})

test('inferred praise alone cannot earn a lasting preference', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const rows = [1, 2].flatMap((day) => {
    const trial = { ...first, id: `trial-${day}`, date: `2026-12-0${day}` }
    const response = notebookAdvice('这个练法很有帮助。', [trial])
    assert.deepEqual(response.feedback, { result: '有帮助' })
    return [trial, { ...response, id: `comment-${day}`, date: trial.date }]
  })
  assert.deepEqual(personalModel(rows).strategies, [])
})
