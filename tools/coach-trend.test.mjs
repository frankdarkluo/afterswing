import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessons } from '../core/coaching/notebook.mjs'
import { differentSituation, matchesConditions, practiceTags } from '../core/feedback/context.mjs'
import { practiceTrend } from '../core/feedback/practiceTrend.ts'
import { personalModel } from '../core/memory/personal.ts'
import { personalQuestion } from '../core/memory/personalQuestions.ts'
import { cardFeedback, coachInput, coachRecall, personalReply, selectRecall, shareableHint } from '../core/memory/recall.ts'

const today = '2026-12-20'
const [a, b, c, d, e] = ['15', '16', '17', '18', '19'].map(day => '2026-12-' + day)
const feet = 'bh-watch-feet'
function trial(day, result = '有帮助', context = '反手', card = feet) {
  const offer = card.includes('-watch-') ? { checkId: card } : { cardId: card }
  return cardFeedback({ ...offer, hasPractice: true }, context, result, day + result, day)
}
const trend = (rows, tags = ['反手'], card = feet, at = today) =>
  practiceTrend(coachRecall(personalModel(rows, at), true), card, tags, at)

test('only distinct feedback days for the same exercise justify continuing', () => {
  assert.equal(trend([]), undefined)
  const first = trial(a)
  assert.deepEqual(trend([first, { ...first, id: 'copy' }]), { kind: 'retry', days: [a] })
  assert.deepEqual(trend([trial(c), first, trial(b)]), { kind: 'keep', days: [b, c] })
  assert.deepEqual(trend([first, trial(b, '有帮助', '反手', 'bh-watch-adjust')]), { kind: 'retry', days: [a] })
  assert.equal(trend([first], ['反手'], 'fw-04'), undefined)
  const other = trial(b, '有帮助', '反手', 'bh-02')
  const notebook = { ...first, source: undefined, lesson: lessons.bhReady }
  assert.deepEqual(trend([notebook, other], ['反手'], 'bh-02'), { kind: 'retry', days: [b] })
  const alias = trial(c, '有帮助', '反手', 'bh-02')
  assert.deepEqual(trend([{ ...notebook, result: '没帮助' }, other, alias], ['反手'], 'bh-02'),
    { kind: 'switch', days: [a] })
})

test('narrow feedback neither generalizes nor combines with a different side, serve, feed or setting', () => {
  for (const [card, one, two] of [['vo-03', '反手', '正手'], ['sv-01', '一发', '二发'],
    [feet, '比赛', '练习'], [feet, '快球', '慢球'], [feet, '喂球', '对拉'], [feet, '对墙', '球场']]) {
    const base = card === feet ? ['反手'] : []
    const tags = [...base, two]
    const oneDay = trial(a, '有帮助', one, card)
    assert.equal(trend([oneDay], base, card), undefined)
    assert.equal(trend([trial(a, '没帮助', one, card)], tags, card), undefined)
    assert.deepEqual(trend([oneDay, trial(b, '有帮助', two, card)], tags, card), { kind: 'retry', days: [b] })
  }
  const matches = [trial(a, '有帮助', '双打', 'tc-watch-02'), trial(b, '有帮助', '单打', 'tc-watch-02')]
  assert.deepEqual(trend(matches, ['比赛', '单打'], 'tc-watch-02'), { kind: 'retry', days: [b] })
  assert.deepEqual(trend(matches, ['比赛', '双打'], 'tc-watch-02'), { kind: 'retry', days: [a] })
  assert.equal(trend(matches, ['比赛'], 'tc-watch-02'), undefined)
  assert.equal(trend([trial(a, '有帮助', '发球', 'sv-watch-01')], ['二发'], 'sv-watch-01'), undefined)
})

test('playing a rally is not a match format; a set identifies match play but never both sets at once', () => {
  assert.deepEqual(practiceTags('反手对拉'), ['反手', '对拉'])
  for (const text of ['平时反手对拉', '我平常打球时反手对拉', '反手练球对拉'])
    assert.deepEqual(practiceTags(text), ['反手', '练习', '对拉'], text)
  for (const text of ['实战反手', '打比分时反手', '比赛反手', '首盘和第二盘的反手'])
    assert.deepEqual(practiceTags(text), ['反手', '比赛'], text)
  for (const text of ['首盘', '第1盘', '第一盘', '第一盘后半段', '首盘后期'])
    assert.deepEqual(practiceTags(text), ['比赛', '第一盘'], text)
  for (const text of ['第二盘', '第2盘', '打完第一盘之后', '首盘结束后', '第一盘打完以后', '打完一盘后'])
    assert.deepEqual(practiceTags(text), ['比赛', '第二盘'], text)
  assert.deepEqual(practiceTags('两盘接到的来球差不多'), [])
  assert.ok(differentSituation(practiceTags('平时'), practiceTags('打比分')))
  assert.ok(differentSituation(practiceTags('首盘'), practiceTags('第二盘')))
})

test('a second-set loss leaves the first set and everyday rally wins active, including after replay', () => {
  const second = '反手比赛第二盘对拉'
  for (const other of ['平时反手对拉', '比赛第一盘反手对拉']) {
    const wins = [trial(a, '有帮助', other), trial(b, '有帮助', other)]
    const loss = trial(c, '没帮助', second)
    const rows = [...wins, loss]
    assert.notEqual(loss.text, wins[0].text)
    assert.equal(personalModel(rows, today).strategies.length, 1)
    assert.equal(trend(rows, practiceTags(other)).kind, 'keep')
    assert.equal(trend(rows.toReversed(), practiceTags(second)).kind, 'switch')
    assert.equal(trend([...rows, { id: loss.id, deleted: true }], practiceTags(second)), undefined)
    const data = coachRecall(personalModel(rows, today), true)
    assert.equal(selectRecall(data, [], other).blocked.has(feet), false)
    assert.match(personalReply(data, [], '我之前哪些反手练法有帮助？'), /落地时看站位/)
    assert.match(personalReply(data, [], '我上次第二盘反手的反馈是什么？'), /第二盘.*没帮助/)
  }
})

test('a single set is not the whole match; broader wins and dated losses are both still readable', () => {
  const broad = '比赛反手'
  const one = '第一盘反手', two = '第二盘反手'
  const loss = trial(c, '没帮助', two)
  const hold = trial(c, '和我的情况不符。', two)
  const rows = [trial(a, '有帮助', broad), trial(b, '有帮助', broad), loss]
  const recall = coachRecall(personalModel(rows, today), true)
  assert.equal(trend(rows, practiceTags(broad)).kind, 'keep')
  assert.equal(trend(rows, practiceTags(two)).kind, 'switch')
  for (const other of ['反手', broad, one]) {
    assert.equal(trend([loss], practiceTags(other)), undefined)
    assert.equal(selectRecall(recall, [], other).blocked.has(feet), false)
  }
  assert.equal(selectRecall(recall, [], two).blocked.has(feet), true)
  assert.equal(trend([hold], practiceTags(one)), undefined)
  assert.equal(trend([hold], practiceTags(two)).kind, 'veto')
  assert.match(personalReply(recall, [], '我之前哪些反手练法有帮助？'), /比赛.*落地时看站位/)
  assert.match(personalReply(recall, [], '我上次反手的反馈是什么？'), /第二盘.*没帮助/)
})

test('older unscoped ratings cannot prove a match or set result, but a prior correction still applies', () => {
  const second = practiceTags('第二盘反手')
  for (const old of ['反手', '比赛反手']) {
    const wins = [trial(a, '有帮助', old), trial(b, '有帮助', old)]
    assert.equal(matchesConditions(practiceTags(old), second), false)
    assert.equal(trend(wins, second), undefined)
    assert.equal(trend(wins, practiceTags(old)).kind, 'keep')
    assert.equal(trend([trial(c, '和我的情况不符。', old)], second).kind, 'veto')
  }
  for (const q of ['平时反手', '实战反手', '反手快球', '喂球反手', '反手对拉', '对墙反手'])
    assert.equal(trend([trial(a)], practiceTags(q)), undefined, q)
})

test('follow-ups can change the set or return to practice without inheriting a conflicting match format', () => {
  const history = (...qs) => qs.flatMap(text => [{ role: 'user', text }, { role: 'assistant', text: '' }])
  const q = '我之前单打第二盘哪些反手练法有帮助？'
  const tags = (...qs) => personalQuestion(history(q, ...qs.slice(0, -1)), qs.at(-1)).tags
  assert.deepEqual(tags('那首盘呢？'), ['反手', '单打', '比赛', '第一盘'])
  for (const ask of ['那平时呢？', '那练习呢？', '那训练呢？'])
    assert.deepEqual(tags(ask), ['反手', '练习'])
  assert.deepEqual(tags('那平时呢？', '那比赛呢？'), ['反手', '比赛'])
  const rows = [trial(a, '有帮助', '平时反手对拉'), trial(b, '没帮助', '比赛第二盘反手')]
  const recall = coachRecall(personalModel(rows, today), true)
  const practice = '我上次平时反手对拉练习有没有帮助？'
  assert.match(personalReply(recall, history(practice), '那比赛呢？'), /第二盘.*没帮助/)
  assert.match(personalReply(recall, history(practice, '那第二盘呢？'), '那练习呢？'), /练习.*对拉.*有帮助/)
})

test('set-scoped evidence stays local even for public exercises, before model summary and ranking', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-20T12:00:00') })
  const q = '第二盘反手截击手腕不稳'
  const empty = coachRecall(personalModel([], today))
  for (const result of ['有帮助', '没帮助', '和我的情况不符。']) {
    const rows = [trial(a, result, q, 'vo-03'), trial(b, result, q, 'vo-03')]
    const recall = coachRecall(personalModel(rows, today), true)
    assert.ok(recall.hints.length && recall.hints.every(h => !shareableHint(h)))
    assert.equal(selectRecall(recall, [], q).blocked.has('vo-03'), result !== '有帮助')
    for (const query of [q, '反手截击怎么练？', '今天练什么？', '正手对拉怎么练？'])
      assert.deepEqual(coachInput(recall, [], query), coachInput(empty, [], query), query)
  }
})

test('a loss beats same-day praise; a pause is not a failure; recovery needs two later days', () => {
  for (const [result, kind] of [['没帮助', 'switch'], ['暂时不适用', 'pause'], ['这条建议不对。', 'veto']]) {
    const hold = trial(c, result)
    const prior = [trial(a), trial(b), trial(c), hold]
    assert.deepEqual(trend(prior.toReversed()), { kind, days: [c] })
    const retry = [trial(d), { ...trial(d), id: 'copy' }]
    assert.deepEqual(trend([...prior, ...retry]), { kind, days: [c] })
    const restored = [...prior, ...retry, trial(e)]
    assert.deepEqual(trend(restored), kind === 'veto' ? { kind, days: [c] } : { kind: 'keep', days: [d, e] })
    assert.deepEqual(trend([...restored, { id: hold.id, deleted: true }]), { kind: 'keep', days: [d, e] })
  }
})

test('two new slow feeds only restore the narrower situation', () => {
  const rows = [trial(a, '没帮助'), trial(b, '有帮助', '反手慢球'), trial(c, '有帮助', '反手慢球')]
  assert.deepEqual(trend(rows, ['反手', '慢球']), { kind: 'keep', days: [b, c] })
  assert.deepEqual(trend(rows, ['反手', '快球']), { kind: 'switch', days: [a] })
})

test('skips and uncertainty do not replace a result, infer failure or refresh old wins', () => {
  for (const [result, kind] of [['没做', 'skipped'], ['还不确定', 'uncertain']]) {
    const note = trial(c, result)
    assert.deepEqual(trend([note]), { kind, days: [c] })
    assert.deepEqual(trend([trial(a), trial(b), note]), { kind: 'keep', days: [a, b] })
    assert.deepEqual(trend([trial(b, '没帮助'), note]), { kind: 'switch', days: [b] })
    assert.deepEqual(trend([trial('2026-03-01'), trial('2026-04-01'), note]), { kind, days: [c] })
  }
})

test('no invented dates, future votes or stale promotion; a veto does not expire', () => {
  assert.equal(trend([{ ...trial(a), respondedOn: undefined }, trial('2026-12-21')]), undefined)
  assert.deepEqual(trend([{ ...trial(a, '没帮助'), respondedOn: undefined }]), { kind: 'switch', days: [] })
  const wins = [trial('2026-08-31'), trial('2026-09-01')]
  assert.equal(trend(wins, ['反手'], feet, '2026-11-30').kind, 'keep')
  assert.equal(trend(wins, ['反手'], feet, '2026-12-01'), undefined)
  assert.deepEqual(trend([...wins, trial(a)]), { kind: 'keep', days: ['2026-09-01', a] })
  const veto = trial('2026-01-02', '这条建议不对。')
  assert.deepEqual(trend([veto, ...wins, trial(a)]), { kind: 'veto', days: [veto.date] })
})
