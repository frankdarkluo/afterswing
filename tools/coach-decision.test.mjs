import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asksWhy, changePractice, createRallyIndex, decidePractice, practiceReason, practiceReply } from '../core/memory/practiceDecision.ts'
import { diaryReply } from '../core/memory/diary.ts'
import { personalModel } from '../core/memory/personal.ts'
import { cardFeedback, coachInput, coachRecall, personalReply } from '../core/memory/recall.ts'
import sample from './fixtures/coach-season.json' with { type: 'json' }

const { today } = sample
const original = sample.notes.map(({ id, day, type, text }) => ({ id, date: day, kind: type, text, rawText: text, blocks: [] }))
const match = { ...original[8], text: '第二盘反手又跟不上了。两盘来球差不多，最先乱的是脚步，不是转肩。' }
const changed = original.with(8, match)
const q = '今天比赛第二盘双反又慢半拍，怎么练？'
const why = '为什么今天建议我这样练，而不是继续上个月的练法？'
const review = '我这两个月反手到底怎么了？'
const withNotes = (rows, turns = [], index = createRallyIndex()) =>
  ({ notes: index(rows), recall: coachRecall(personalModel(turns, today), true) })
const pick = (memory, query = q, history = [], veto = []) => decidePractice(memory, today, history, query, veto)
const respond = (memory, query = q) => practiceReply(pick(memory, query), memory, query)

test('a replacement that worked is no longer a new switch when the player returns', () => {
  const query = '比赛第二盘反手还要继续练吗？'
  const note = { ...match, date: '2026-12-11', text: '比赛第二盘反手最先乱的是脚步。' }
  const trial = (day, id, result = '有帮助', context = query) =>
    cardFeedback({ checkId: `bh-watch-${id}`, hasPractice: true }, context, result, `${day}-${id}`, `2026-12-${day}`)
  const loss = trial(15, 'feet', '没帮助')
  const first = trial(16, 'contrast')
  const second = trial(18, 'contrast')
  const index = createRallyIndex()
  const memory = (...rows) => withNotes([note], [loss, ...rows], index)
  const retry = pick(memory(first, { ...first, id: 'same-day' }), query)
  assert.equal(retry.progress.kind, 'retry')
  assert.equal(retry.progress.method, 'bh-watch-contrast')
  const current = memory(first, second, trial(19, 'contrast', '还不确定'))
  const d = pick(current, query)
  const { check, text } = practiceReply(d, current, query)
  assert.equal(check.id, 'bh-watch-contrast')
  assert.match(text, /12 月 16 日.*12 月 18 日.*先不换/)
  assert.doesNotMatch(text, /换个办法/)
  assert.match(practiceReason(d, current, '为什么？'), /12 月 16 日.*12 月 18 日/)
  const thread = [{ role: 'user', text: query }, { role: 'assistant', text, decision: d, checkId: check.id }]
  assert.deepEqual(pick(current, '这组还要继续练吗？', thread).progress, d.progress)
  assert.equal(practiceReply(d, memory(first), query), undefined, 'removing a vote invalidates the earlier reason')
  assert.equal(pick(memory(trial(13, 'contrast'), trial(14, 'contrast')), query).progress.kind, 'switch')
  assert.equal(pick(memory(trial(18, 'contrast', '有帮助', '平时反手')), query).progress.kind, 'switch')
  const stopped = memory(first, second, trial(19, 'contrast', '没帮助'))
  assert.equal(respond(stopped, query).check, undefined, 'neither drill may be offered again')
})

test('the public preparation drill can inform a short check without giving the check its votes', () => {
  const q = '之前的双反慢球喂球练法还用吗？'
  const vote = (day, result = '有帮助') =>
    cardFeedback({ cardId: 'bh-02', hasPractice: true }, '双反慢球喂球', result, String(day), `2026-12-${day}`)
  const past = [vote(14), vote(16)]
  const m = withNotes([], past)
  const choice = pick(m, q)
  assert.equal(choice.progress.kind, 'keep')
  assert.equal(choice.progress.method, 'bh-02')
  const reply = practiceReply(choice, m, q)
  assert.equal(reply.check.id, 'bh-watch-prep')
  assert.match(reply.text, /12 月 14 日.*12 月 16 日.*技术卡.*短版/)
  assert.match(practiceReason(choice, m, '为什么？'), /技术卡/)
  const short = cardFeedback({ checkId: reply.check.id, hasPractice: true }, q, '有帮助', 'short', '2026-12-18')
  assert.equal(pick(withNotes([], [...past, short]), q).progress.kind, 'retry')
  assert.equal(pick(m, q.replace('慢球喂球', '比赛快球'))?.progress, undefined)
  assert.equal(pick(m, q.replace('双反', '单反'))?.progress, undefined)
  assert.notEqual(pick(withNotes([], [...past, vote(18, '没帮助')]), q)?.watch, 'prep')
  assert.notEqual(pick(m, '这次别看笔记，' + q)?.watch, 'prep')

  const profile = { type: 'profile', id: 'profile', frequency: '每周 2–3 次', goal: 'PRIVATE' }
  const mixed = `我平时一周打几次？${q}`
  const shared = withNotes([], [...past, profile])
  assert.match(respond(shared, mixed).text, /每周 2–3 次.*12 月 16 日.*短版/s)
  assert.doesNotMatch(JSON.stringify(pick(shared, mixed)), /每周|PRIVATE|档案/)
  assert.equal(pick(shared, '别查档案，' + mixed), undefined)
  assert.equal(pick(shared, '我手腕疼，' + mixed), undefined)
})

test('one edited match changes the check, not the player profile; no invented exercise or technical diagnosis', () => {
  assert.equal(pick(undefined), undefined)
  assert.equal(pick(withNotes([])), undefined)
  const before = respond(withNotes(original))
  assert.match(before.text, /说不准.*第二、第三球/)
  assert.doesNotMatch(before.text, /脚步|站位|转肩|拍面|体力/)
  const answer = respond(withNotes(changed))
  assert.match(answer.text, /11 月 22 日.*快球对拉.*拍子还没带到后面.*12 月 17 日那场比赛.*速度差不多.*先乱的是脚步/)
  assert.match(answer.text, /我觉得.*先不急着改挥拍。试着接三个速度相近的反手，留意球落地时，自己是不是还在找位置。/)
  assert.doesNotMatch(answer.text, /你练过|没帮助|拍面|转肩|待验证|一定|状态又回到/)
  assert.equal(answer.check.reference, 'fw-04')
  assert.equal(answer.check.guess, '')
  for (const notes of [changed.toReversed(), [...changed, { ...match, id: 'sync-copy' }],
    [...changed, { ...match, id: 'future', date: '2026-12-20', text: '第二盘反手引拍晚了' }]]) {
    assert.deepEqual(respond(withNotes(notes)), answer)
  }
  assert.equal(personalModel(changed, today).hypotheses.length, 0)
})

test('the same match keeps its observation across paraphrases and switches only when the first difficulty changes', () => {
  const index = createRallyIndex()
  for (const [watch, reference, descriptions] of [
    ['feet', 'fw-04', ['最先乱的是脚步，不是转肩。', '最先乱的是脚，不是转肩。', '转肩没问题，是脚步先乱了。', '转肩没问题，是脚先乱。',
      '脚步先乱，转肩没问题。', '脚步比转肩先乱。', '拍子倒是早就带好了，先跟不上的是脚。']],
    ['prep', 'bh-02', ['最先乱的是转肩，不是脚。', '脚步没问题，是转肩先乱了。', '转肩比脚步先乱。']],
  ]) for (const detail of descriptions) {
    const text = '第二盘反手又跟不上了。两盘来球差不多，' + detail
    const rows = original.with(8, { ...match, text })
    const memory = withNotes(rows, [], index)
    const decision = pick(memory)
    assert.equal(decision?.watch, watch, detail)
    assert.equal(decision.recent.id, match.id)
    const answer = practiceReply(decision, memory, q)
    assert.equal(answer.check.reference, reference)
    assert.equal(answer.check.guess, '')
    assert.doesNotMatch(answer.text + practiceReason(decision, memory, why), /慢了半拍|一定是/)
    const recap = diaryReply(rows, today, review)
    assert.ok(recap.includes(detail.slice(0, -1)), recap)
    assert.doesNotMatch(recap, /哪里先变|有什么不同/)
  }
})

test('a first symptom is not a diagnosis: exclude guesses and other players, use the player’s next observation', () => {
  const memory = withNotes(changed)
  for (const detail of ['最先乱的是脚还是转肩？', '我不确定是不是脚比转肩先乱。', '脚步比转肩先乱，但我也不确定。',
    '转肩没问题，先乱的是脚，这只是我猜的。', '最先乱的是脚踝。', '搭档说最先乱的是脚。',
    '转肩没问题。换到正手，脚步先乱。', '转肩没问题。上周另一场，脚步先乱。', '最先乱的是脚，我记错了。']) {
    const text = '第二盘反手又跟不上了。两盘来球差不多，' + detail
    const d = pick(withNotes(changed.with(8, { ...match, text })))
    assert.ok(!d || ['pace', 'contrast'].includes(d.watch), detail)
  }
  const d = pick(memory)
  const history = [{ role: 'user', text: q }, { role: 'assistant', text: '', decision: d, checkId: 'bh-watch-feet' }]
  const answer = '球一落地，我还在找位置。'
  const next = practiceReply(pick(memory, answer, history), memory, answer)
  assert.equal(next.check.id, 'bh-watch-adjust')
  assert.doesNotMatch(next.text, /是不是还在找位置/)
  assert.equal(pick(memory, '不是脚，是转肩先乱了，怎么练？', history)?.watch, 'prep')
  const prep = withNotes(changed.with(8, { ...match, text: '第二盘反手转肩先乱了。' }))
  const ready = '今天比赛第二盘双反慢半拍，球落地时拍子已经带好了，怎么练？'
  assert.notEqual(pick(prep, ready)?.watch, 'prep')
  assert.equal(pick(memory, '脚踝疼，先乱的是脚。' + q), undefined)
  assert.equal(pick(memory, q + '算了，我只想吐槽，先不用教我。'), undefined)
})

test('an upset player can correct the next drill without rewriting what the older diary said', () => {
  const m = withNotes(changed.with(8, { ...match, text: '第二盘反手转肩比脚步先乱。' }))
  const d = pick(m)
  assert.equal(d.watch, 'prep')
  const history = [{ role: 'user', text: q }, { role: 'assistant', text: '', decision: d, checkId: 'bh-watch-prep' }]
  const query = '今天又输了，转肩没问题，是脚先乱，怎么练？'
  const reply = practiceReply(pick(m, query, history), m, query)
  assert.equal(reply.check.id, 'bh-watch-feet')
  assert.match(reply.text, /^又输了一场.*试着接三个.*找位置/s)
  assert.doesNotMatch(reply.text, /12 月|那场提到|你之前/)
  assert.equal(pick(m, '今天又输了，第二盘双反老是跟不上，难受。只想说说，先别教我。', history), undefined)
})

test('a denied quote, an unresolved choice or a slow sequence is not an observed first difficulty', () => {
  for (const detail of ['教练没说脚步比转肩先乱。', '我没说过最先乱的是脚。', '脚步还是转肩先乱。', '脚步先慢慢挪，再转肩。']) {
    const text = '第二盘反手又跟不上了，' + detail
    const d = pick(withNotes([{ ...match, text }]))
    assert.ok(!d || ['pace', 'contrast'].includes(d.watch), detail)
  }
})

test('today dates the drill, not the requested two-month window or exact calendar pair', () => {
  const memory = withNotes(changed)
  for (const query of ['结合我这两个月的反手日记，今天应该怎么练？', '结合我这两个月的反手日记，应该怎么练？',
    '根据我最近 60 天的反手记录，今天怎么练？']) {
    assert.equal(pick(memory, query).watch, 'feet')
    assert.doesNotMatch(respond(memory, query).text, /这个时段|今天更像/)
    assert.match(diaryReply(undefined, today, query), /开启对话记忆/)
  }
  for (const query of ['结合我上周三的反手日记，今天怎么练？', '结合过去两个月和上周的反手日记，今天怎么练？',
    '结合今天的反手日记，怎么练？', '上个月比赛第二盘反手又慢半拍，怎么练？']) assert.notEqual(pick(memory, query)?.watch, 'feet', query)
  const read = (text, calendarIds) => [{ role: 'user', text }, { role: 'assistant', privateRead: true, text: '不读回复', calendarIds }]
  const next = '那今天怎么练？'
  assert.equal(pick(memory, next, read(review)).watch, 'feet')
  const pair = read('对照 2026-11-22 和 2026-12-17 的反手笔记', ['n05', 'n09'])
  assert.equal(pick(memory, next, pair).past.id, 'n05')
  const selected = pick(memory, next, read('对照 2026-12-04 和 2026-12-17 的反手笔记', ['n06', 'n09']))
  assert.equal(selected.watch, 'feet')
  assert.doesNotMatch(practiceReply(selected, memory, next).text, /正手|11 月|12 月/)
  assert.equal(pick(withNotes(changed.with(8, { ...match, id: 'new' })), next, pair), undefined)
  assert.match(diaryReply([], today, next, pair), /回日历/)
  assert.match(diaryReply([], today, next, read(review)), /反手/)
  assert.equal(pick(memory, next, [...read(review), { role: 'user', text: '二发呢？' }, { role: 'assistant', text: '发球' }]), undefined)
})

test('new observations outrank past ones without guessing a different subject, speaker or missing answer', () => {
  const memory = withNotes(changed)
  for (const query of ['今天反手最先乱的是引拍，怎么练？', '我今天双反怎么练？第二盘慢半拍，转肩先乱了。']) {
    const answer = respond(memory, query)
    assert.equal(answer.check.reference, 'bh-02')
    assert.doesNotMatch(answer.text, /脚步|11 月|12 月/)
  }
  assert.equal(pick(memory, '今天比赛第二盘双反又慢半拍，脚步完全没乱，怎么练？').watch, 'contrast')
  const answered = respond(memory, '今天反手，球落地时我还在找位置，怎么练？')
  assert.match(answered.text, /最后两步稍微收小/)
  assert.doesNotMatch(answered.text, /是不是还在找位置/)
  const forehand = { ...match, date: '2026-11-28', text: '第二盘正手开始赶，脚步先乱了。' }
  assert.match(respond(withNotes([forehand]), '比赛第二盘正手又慢半拍，怎么练？').text, /11 月 28 日.*\n\n.*相近的正手/s)
  for (const text of ['教练说第二盘反手先乱的是脚步。', '朋友今天第二盘反手又跟不上，最先乱的是转肩。',
    '第二盘反手又跟不上，可能是脚步先乱。', '第二盘反手最先乱的是脚步吗？', '第二盘反手又慢了，最先乱的不是脚步。',
    '第二盘反手不太顺。正手最先乱的是脚步。', '视频 · 4 秒　第二盘反手又慢了。最先乱的是脚步。',
    '我撤回上次“脚步先乱”的说法，第二盘反手脚步没乱。']) {
    const result = pick(withNotes([{ ...match, text }]))
    assert.ok(!result || ['pace', 'contrast'].includes(result.watch), text)
  }
  const later = { ...match, id: 'later', date: '2026-12-18', text: '第二盘反手我已经能跟上了，问题不在脚步。' }
  assert.equal(pick(withNotes([...changed, later]), '结合我上次的反手日记，怎么练？'), undefined)
})

test('consent, current safety, trainer, context and venting come before recall', () => {
  const memory = withNotes(changed)
  for (const query of ['只想吐槽，不用教我。', '先别拿我的笔记来分析，', '这次别参考记录，', '只记录，',
    '腰不疼，但手腕刚才扭了。', '手腕酸到握不住拍子。', '我弯不下腰。', '我在家，', '对墙，', '没球拍，']) {
    assert.equal(pick(memory, query + q), undefined, query)
  }
  for (const query of ['我搭档今天第二盘反手跟不上，怎么练？', '今天朋友第二盘反手跟不上，怎么练？',
    '第二盘反手截击慢半拍，怎么练？', '反手正手都慢半拍怎么练？', '今天反手没有引拍晚的问题，怎么练？',
    '今天第二盘反手慢半拍，我没问怎么练，我只想说说。']) assert.equal(pick(memory, query), undefined, query)
  assert.equal(pick({ ...memory, instruction: '听球落地声，反手先看球' }), undefined)
  assert.equal(pick({ ...memory, instruction: '二发先看抛球' }).watch, 'feet')
  assert.equal(pick({ ...memory, condition: '我手腕疼' }), undefined)
  const upset = respond(memory, '今天又输给他了，我现在特别沮丧。' + q).text
  assert.match(upset, /^又输给同一个对手，确实挺泄气的。/)
  assert.equal(upset.match(/试着接/g).length, 1)
  assert.doesNotMatch(upset, /想先聊|[？?]/)
})

test('keep one decision through sync, retire it on source edits, deletion, replacement or conflict', () => {
  const index = createRallyIndex()
  const memory = withNotes(changed, [], index)
  const selected = pick(memory)
  const before = practiceReply(selected, memory, q)
  const more = [...structuredClone(changed), { ...original[1], date: today, id: 'serve' }]
  assert.deepEqual(practiceReply(selected, withNotes(more, [], index), q), before)
  assert.equal(practiceReply(selected, { ...memory, condition: '手腕疼' }, q), undefined)
  assert.equal(practiceReply(selected, { ...memory, instruction: '先暂停反手训练' }, q), undefined)
  const conflict = [...changed, { ...match, id: 'other', text: '第二盘反手引拍晚了。' }]
  assert.equal(pick(withNotes(conflict)), undefined)
  assert.equal(practiceReply(selected, withNotes(conflict, [], index), q), undefined)
  for (const rows of [changed.with(8, { ...match, text: '第二盘反手引拍晚了。' }),
    changed.filter(r => r.id !== 'n09'), changed.with(8, { ...match, id: 'another' })]) {
    assert.equal(practiceReply(selected, withNotes(rows, [], index), q), undefined)
  }
  assert.equal(practiceReply(selected, undefined, q), undefined)
  assert.doesNotMatch(JSON.stringify(selected), /第二盘反手又跟不上了|rawText|教练跟我说|PRIVATE/)
})

test('why explains the same call; last month means a real dated rating, not a mention, a guess or a win on another side', () => {
  const trial = cardFeedback({ cardId: 'bh-02', hasPractice: true }, '双反快球', '有帮助', 'old', '2026-11-26')
  for (const text of [why, '那为什么？', '为啥这么练？']) assert.ok(asksWhy(text))
  for (const text of ['为什么我二发总出界？', '我上个月哪些练法有帮助？']) assert.ok(!asksWhy(text))
  const memory = withNotes(changed)
  const selected = pick(memory)
  assert.match(practiceReason(selected, memory, why), /没看到记录.*第二盘.*脚步/)
  const rated = withNotes(changed, [trial])
  assert.match(practiceReason(pick(rated), rated, why), /11 月 26 日.*有帮助.*脚步/)
  assert.equal(pick(rated).watch, selected.watch)
  const other = withNotes(changed, [{ ...trial, respondedOn: '2026-12-01' }])
  assert.doesNotMatch(practiceReason(pick(other), other, why), /有帮助/)
})

test('an explicit rating has its own method, can be vetoed and reviewed, never enters the model projection', () => {
  const answer = respond(withNotes(changed))
  const offer = { checkId: answer.check.id, hasPractice: true }
  const rate = (value, at = today) => cardFeedback(offer, q + 'PRIVATE', value, at, at)
  for (const value of ['有帮助', '还不确定', '没做', '没帮助', '和我的情况不符。', '暂时不适用']) {
    const turn = rate(value)
    assert.doesNotMatch(JSON.stringify(turn), /PRIVATE|11 月|12 月|fw-04|转肩|n09|rawText/)
    const model = personalModel([turn], today)
    assert.equal(model.strategies.length, 0)
    assert.equal(model.hypotheses.length, 0)
    assert.deepEqual(coachRecall(model), coachRecall(personalModel([], today)))
    const held = ['没帮助', '和我的情况不符。', '暂时不适用'].includes(value)
    assert.equal(pick(withNotes(changed, [turn])).watch, held ? 'contrast' : 'feet')
  }
  const two = personalModel([rate('有帮助', '2026-12-18'), rate('有帮助')], today)
  assert.match(personalReply(coachRecall(two, true), [], '我之前哪些反手练法有用？'), /落地时看站位/)
  assert.deepEqual(coachInput(coachRecall(two), [], q), coachInput(coachRecall(personalModel([], today)), [], q))
  assert.deepEqual(coachInput(coachRecall(two, true), [], q), coachInput(coachRecall(two), [], q))
  const hold = { card: offer.checkId, tags: ['反手', '比赛'] }
  assert.equal(pick(withNotes(changed), q, [], [hold]).watch, 'contrast')
  assert.equal(pick(withNotes(changed), q, [], [{ ...hold, tags: ['正手'] }]).watch, 'feet')
  assert.equal(pick(withNotes(changed), q, [], [{ card: 'fw-04', tags: ['反手'] }]).watch, 'contrast')
  assert.equal(pick(withNotes(changed), q, [], [{ card: 'bh-02', tags: ['反手'] }]).watch, 'feet')
})

test('a shorter follow-up keeps the relevant conditions, and changing the exercise changes the actual task', () => {
  const history = [{ role: 'user', text: review }, { role: 'assistant', text: '', privateRead: true }]
  const trials = ['比赛中反手接快球，先乱的是脚步。', '反手练习喂慢球，先乱的是脚步。'].map((text, i) => {
    const memory = withNotes([{ ...match, kind: i ? '自练' : '比赛', text }])
    const d = pick(memory, '那今天怎么练？', history)
    const { check } = practiceReply(d, memory, q)
    const next = changePractice(d, memory, [])
    assert.match(practiceReply(next, memory, q).text, /一慢一快/)
    assert.equal(changePractice(next, memory, []), undefined)
    assert.equal(changePractice(d, memory, [{ card: 'bh-watch-contrast', tags: d.tags }]), undefined)
    return cardFeedback({ checkId: check.id, hasPractice: true }, d.tags.join(' · '), '有帮助', 'check' + i, '2026-12-1' + (8 + i))
  })
  assert.match(trials[0].text, /反手 · 比赛 · 快球/)
  assert.match(trials[1].text, /反手 · 练习 · 慢球/)
  assert.equal(personalModel(trials, today).strategies.length, 0)
})
