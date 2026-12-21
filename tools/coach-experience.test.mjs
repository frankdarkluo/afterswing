import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { nextSet } from '../core/coaching/nextSet.ts'
import { revisit } from '../core/coaching/revisit.ts'
import { chatPause } from '../core/feedback/intent.mjs'
import { trainingEvents, trialHint } from '../core/feedback/trials.ts'
import { experienceReply, stillVisible, vetoCards } from '../core/memory/experience.ts'
import { languageHabits, languageView } from '../core/memory/language.ts'
import { personalModel } from '../core/memory/personal.ts'
import { createRallyIndex } from '../core/memory/practiceDecision.ts'
import { cardFeedback, coachInput, coachRecall, notebookAdvice } from '../core/memory/recall.ts'

const day = '2026-12-21'
const model = { provider: 'local', base: localBase, model: localModel, key: 'do-not-use', enabled: true }
const note = (text, date = day, id = date) => ({ id, date, text, kind: '自练', blocks: [] })
function court(rows, turns = [], index = createRallyIndex()) {
  return { notes: index(rows), recall: coachRecall(personalModel([...rows, ...turns], day), true) }
}
const pair = (text, reply) => [{ role: 'user', text }, typeof reply === 'string'
  ? { role: 'assistant', text: reply } : { role: 'assistant', text: reply.text, insight: reply }]
const reply = (q, m, h = [], words = []) => experienceReply(m, day, h, q, [], words)
const example = '接他那几个快一发，照常接十个，五个回到对面发球线后。缩短引拍再接十个，'
const choose = '，还剩十个我怎么接？'
const mixed = '接一发缩短引拍以后，我没那么赶了，但回得更浅了。下组继续吗？'

test('only a single grounded observation can annotate the current question', () => {
  const text = '我接快一发，想回深。缩短引拍后没那么赶了。'
  const hint = trialHint(text + '合成备注甲，能说说原因吗？')
  assert.match(hint, /接快一发、缩短引拍.*想改善回深.*没那么赶/)
  assert.doesNotMatch(hint, /合成备注甲|说说原因|提高了|\d/)
  assert.match(trialHint('我反手想打深。今天没那么赶了，说明什么？'), /反手；想改善回深；观察到没那么赶/)
  for (const q of ['如果' + text, '只有我朋友说' + text, '别读我日记，' + text, '只记' + text,
    text + '手腕疼', text + '我二发也稳了。', '我接一发没试过缩短引拍，想更稳。'])
    assert.equal(trialHint(q), '', q)
})

test('one change of a number or its negation changes the next set, before cards or a provider', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected call') })
  for (const [result, sign, hits] of [['才两个到那儿', 'switch', 2], ['有八个到那儿', 'keep', 8],
    ['只有俩没到那儿', 'keep', 8], ['八个没到那儿', 'switch', 2], ['五个到那儿', 'check', 5]]) {
    const q = example + result + choose
    const decision = nextSet([], q)
    assert.equal(decision.direction, sign, q)
    assert.match(decision.text, new RegExp(`5/10.*${hits}/10`))
    assert.doesNotMatch(decision.text, /一定|证明|永远|再也|只能|\d+%/)
    assert.equal(reply(q).text, decision.text)
    assert.equal(notebookAdvice(q, []).reply, decision.text)
    const { cards, summary } = coachInput(undefined, [], q)
    assert.deepEqual(cards, [])
    assert.equal(localAdvice(cards, q).text, decision.text)
    assert.equal((await askModel(model, [], q, undefined, cards, undefined, summary)).text, decision.text)
  }
  assert.equal(network.mock.callCount(), 0)
})

test('compare rates, not raw counts, distinguish different outcomes and respect a reversed order', () => {
  const run = s => nextSet([], '接一发，' + s + '。下一组呢？')
  assert.equal(run('照常回深4/5，缩短引拍后回深5/10').direction, 'switch')
  assert.equal(run('先缩短引拍回深4/5，再照常回深5/10').direction, 'keep')
  assert.equal(run('照常回深5/10，缩短引拍后过网8/10').direction, 'check')
  assert.equal(run('照常回深5/10，缩短引拍又退后一步，回深8/10').direction, 'check')
  for (const words of ['第二组换了人', '后来换了个对手', '后面来球慢多了'])
    assert.equal(run(`照常回深5/10，缩短引拍后回深8/10，但${words}`).direction, 'check', words)
  assert.equal(run('喂球时照常回深5/10，换到对拉缩短引拍回深8/10').direction, 'check')
  assert.equal(run('练习时照常回深5/10，比赛缩短引拍回深8/10').direction, 'check')
})

test('select the requested setting or player without pooling their outcomes', () => {
  const line = '接快一发，缩短引拍后更稳了。接慢二发，缩短引拍后更赶了。'
  assert.equal(nextSet([], line + '接快一发下组继续吗？').direction, 'keep')
  assert.equal(nextSet([], line + '接慢二发下组继续吗？').direction, 'switch')
  assert.equal(nextSet([], line + '下组继续吗？').direction, 'check')
  const sets = line.replace('快一发', '一发').replace('接一发', '第一盘接一发').replace('接慢二发', '第二盘接一发')
  assert.equal(nextSet([], sets + '第二盘还继续吗？').direction, 'switch')
  const h = pair('双打轮流练截击。我总是启动晚。搭档老是截击下网。', { text: '你们想先练谁？' })
  assert.match(reply('先给我想个办法', undefined, h).text, /^你先练启动/)
  assert.match(reply('先练搭档', undefined, h).text, /^搭档先练截击过网/)
  assert.equal(reply('先练我们俩', undefined, h), undefined)
})

test('a joint drill, individual feelings and a later decision stay attached to the right person', () => {
  const tried = pair('我俩练二发，都试了拍三下球再发。', '各自感觉怎样？')
  const ask = '那我还照这套来吗？'
  const run = report => nextSet([...tried, ...pair(report, '明白了。')], ask)
  assert.equal(run('我心里定了，她反而更乱了。').direction, 'keep')
  assert.equal(run('她心里定了，我反而更乱了。').direction, 'switch')
  for (const report of ['他心里定了。', '我没试。', '别留记录，我心里定了。', '后来只练了正手，心里定了。'])
    assert.equal(run(report), undefined, report)
  const planned = pair('我要试着二发前拍三下球再发。', '好。')
  assert.equal(nextSet(planned, '我没那么慌了。' + ask), undefined)
})

test('ask about the actual effect, not the already stated intention; acknowledge only the part that changed', () => {
  const previous = pair('打小场时我试了拉够四拍再提速，想让回合长一点。', '下一组呢？')
  const ask = '下组要不要留这条规矩？'
  assert.match(nextSet(previous, ask).text, /4拍.*能不能多打几个来回？/)
  assert.equal(nextSet(previous, '我觉得能多来回几下了。' + ask).direction, 'keep')
  const change = reply('我没那么慌了，回球还是偏浅。算进步吗？')
  assert.match(change.text, /没那么慌.*肯定.*偏浅/)
  assert.doesNotMatch(change.text, /原因|[0-9%]|练习/)
  assert.doesNotMatch(reply('我和之前一样慌，回球还是偏浅。算进步吗？').text, /肯定|进步了/)
})

test('resolve the one missing criterion from an adjacent answer without rewriting a measurement', () => {
  const q = '接一发照常回深5/10。缩短引拍试了十个就俩下组怎么接？'
  const ask = nextSet([], q)
  assert.equal(ask.direction, 'ask')
  assert.equal((ask.text.match(/？/g) ?? []).length, 1)
  const history = pair(q, ask)
  assert.equal(nextSet(history, '我说的是回深。').direction, 'switch')
  assert.match(nextSet(history, '我说的是回深。').text, /5\/10.*2\/10/)
  assert.equal(nextSet(history, '过网').direction, 'check')
  assert.doesNotMatch(nextSet(history, '说不准').text, /？/)
  assert.equal(history[0].text, q)
  const prior = pair('今天接一发我只数回深。', { text: '明白。' })
  assert.equal(nextSet(prior, q).direction, 'switch')
  assert.match(nextSet([], '我接快一发，缩短引拍试了十个就俩，下一组呢？').text, /什么结果/)
  for (const answer of ['他回深', '不是回深', '正手怎么练？', '手腕疼', '我只想吐槽', '别读笔记'])
    assert.equal(nextSet(history, answer), undefined, answer)
})

test('goal, not the most flattering observation, decides when timing and depth disagree', () => {
  const ask = nextSet([], mixed)
  assert.equal(ask.direction, 'ask')
  assert.match(ask.text, /没那么赶.*浅/)
  for (const [goal, direction] of [['回深', 'switch'], ['从容', 'keep']]) {
    assert.equal(nextSet(pair(mixed, ask), goal).direction, direction)
    assert.equal(nextSet([], '我只看' + goal + '。' + mixed).direction, direction)
    assert.equal(nextSet(pair('接一发我今天最看重' + goal, { text: '好。' }), mixed).direction, direction)
  }
  const dual = '二发降速后，发进从5/10升到8/10，可得分从5/10掉到2/10，'
  assert.equal(nextSet([], dual + '下组怎么选？').direction, 'ask')
  assert.equal(nextSet([], dual + '我最想提高二发成功率，下组怎么选？').direction, 'keep')
  assert.equal(nextSet([], dual + '我更看重得分，下组怎么选？').direction, 'switch')
  const text = '反手提前转肩后，我觉得没那么赶。'
  const prior = pair(text, chatPause([], text))
  assert.equal(nextSet(prior, '那下一组呢？').direction, 'keep')
  assert.equal(nextSet(prior, '那下一组正手怎么练？'), undefined)
  assert.equal(nextSet([], mixed, { goal: '接一发优先回深' }).direction, 'switch')
  assert.equal(nextSet([], mixed, { goal: '接二发优先回深' }).direction, 'ask')
})

test('a stated priority resolves a two-position trade-off, a named suggestion cannot supply its own result', () => {
  const positions = '接同样的一发，踩底线十个接回八个，其中五个落得深；退半步十个接回九个，其中三个落得深。'
  const h = pair(positions, { text: '你更看重什么？' })
  assert.match(reply('想多接几个深球，先站哪？', undefined, h).text, /踩底线.*5\/10.*3\/10/)
  assert.match(reply('我先求少失误，站哪儿？', undefined, h).text, /退半步.*9\/10.*8\/10/)
  const options = pair('正手试了两招：把落点往底线挪，或者让球过网高一点。', { text: '哪一个更合适？' })
  assert.match(reply('抬高点没啥用，目标往后挪有用。留哪个？', undefined, options).text, /瞄向底线/)
  assert.doesNotMatch(reply('抬高点可能有用，目标往后挪没用。留哪个？', undefined, options)?.text ?? '', /只记一句/)
  const h2 = pair('跑上去救短球总是冲过头。', { text: '试试最后两步收小。' })
  assert.equal(nextSet(h2, '出手不那么赶了，下次还用这招吗？').direction, 'keep')
  assert.equal(nextSet(h2, '脚下反而更乱了，下次还用这招吗？').direction, 'switch')
  assert.equal(nextSet(h2, '没试，下一组还用这招吗？'), undefined)
  assert.equal(nextSet(pair(h2[0].text, { text: '可以试最后两步收小，也可以提前转肩。' }),
    '出手不那么赶了，下次还用这招吗？'), undefined)
})

test('a plan or denied improvement is never evidence, including a modifier before the method', () => {
  for (const s of ['我希望反手缩短引拍后，能稳一点。', '我想反手缩短引拍后，稳一点。', '我盼着反手缩短引拍后能稳一点。',
    '反手缩短引拍后，没有比原来更稳。', '反手缩短引拍后没比昨天更顺。', '下次试试反手提前转肩，应该会更稳。']) {
    assert.notEqual(nextSet([], s + '下组怎么练？')?.direction, 'keep', s)
    assert.ok(!court([note(s)]).notes.experiences.some(e => e.findings.some(f => f.sign > 0)), s)
    assert.doesNotMatch(trialHint(s), /观察到稳了一些|观察到打起来更顺/, s)
    assert.ok(!chatPause([], s)?.text.includes('不错'), s)
  }
  assert.equal(nextSet([], '希望更稳。后来反手缩短引拍，确实稳多了。下组继续吗？').direction, 'keep')
})

test('no practice inferred from a plan, a quotation, a third party or a retracted result', () => {
  for (const input of ['我接发一般，搭档缩短引拍后稳多了', '我搭档缩短引拍后稳多了，但我自己还不习惯',
    '我缩短引拍回深从2/10到8/10，实际是她接的', '如果反手缩短引拍后更稳了', '我没试过缩短引拍，想更稳一点',
    '朋友说：“我反手提前转肩后稳了。”', '反手提前转肩后更顺了。刚才说错了。', '反手提前转肩后更稳了是我希望的，实际没觉得',
    '只记：接一发缩短引拍更顺了', '接一发缩短引拍后手腕疼', '接一发缩短引拍更顺了，别学这个说法']) {
    const q = input + '，下组怎么练？'
    assert.notEqual(nextSet([], q)?.direction, 'keep', input)
    assert.ok(!court([note(input)]).notes.experiences.some(n => n.method && n.findings.some(f => f.sign > 0)), input)
  }
  for (const s of ['以前稳多了，但现在一点也不管用', '感觉不错，但下次别再推荐缩短引拍了'])
    assert.doesNotMatch(reply(`反手缩短引拍，${s}。下一组怎么练？`)?.text ?? '', /保留|继续|哪一点/)
})

test('one diary can contain multiple settings and speakers; summarize only a couple of salient observations', () => {
  const text = '反手喂球时提前转肩，没那么赶了。比赛第二盘用同一招，还是赶。搭档的正手稳多了。我练二发，瞄中间后双误少了。'
  const events = trainingEvents(text).filter(t => t.findings.length)
  assert.deepEqual(events.map(t => [t.topic, t.method, t.findings[0].sign]),
    [['反手', '提前转肩', 1], ['反手', '提前转肩', -1], ['发球', '瞄中间', 1]])
  assert.ok(events[0].tags.includes('喂球') && !events[1].tags.includes('喂球') && events[1].tags.includes('第二盘'))
  const m = court([note(text)])
  assert.equal(m.notes.experiences.length, 3)
  assert.deepEqual(m.recall.ratings, [])
  for (const summary of [reply(text + '概括一下。'), reply('帮我总结今天的日记。', m)]) {
    assert.match(summary.text, /反手.*提前转肩.*赶/)
    assert.match(summary.text, /第二盘/)
    assert.doesNotMatch(summary.text, /搭档|正手|\d+%|证明|导致/)
    assert.ok(summary.text.split('。').length <= 3)
  }
  assert.match(reply('总结今天的二发笔记。', m).text, /二发.*瞄中间.*双误/)
  assert.doesNotMatch(reply('总结今天的二发笔记。', m).text, /反手/)
  assert.doesNotMatch(reply('总结今天的日记。').text, /反手|提前转肩/)
  const one = court([note('接一发缩短引拍，十个有六个回深。')])
  const fact = reply('总结今天的接发笔记。', one)
  assert.match(fact.text, /回深 6\/10/)
  assert.doesNotMatch(fact.text, /进步|有效|改善|更多/)
  assert.doesNotMatch(reply('总结昨天的接发笔记。', one).text, /6\/10/)
})

const practice = '练习时接快一发，缩短引拍后，我没那么赶了。'
const again = '练习时接快一发，继续缩短引拍吗？'
const history = [note(practice, '2026-10-18'), note(practice, '2026-12-11')]
test('a line break does not give the speaker ownership of another player’s trial', () => {
  const statement = '接快一发，缩短引拍后没那么赶了。'
  for (const text of ['搭档说：\n' + statement, '教练说\r\n' + statement, '我看小王' + statement,
    '我儿子' + statement, '搭子说：“今天打得不错。\n' + statement + '”']) {
    const m = court(history.map(row => ({ ...row, text })))
    assert.deepEqual(m.notes.experiences, [], text)
    assert.equal(reply(again, m), undefined)
  }
})

test('older same-day disagreement cannot be resolved by row order or the spelling of an id', () => {
  const loss = practice.replace('没那么赶了', '反而更赶了')
  for (const [a, b] of [[loss, practice], [practice, loss]]) {
    const m = court([note(practice), note(a, '2026-12-11', 'a'), note(b, '2026-12-11', 'b')])
    const answer = reply(again, m)
    assert.doesNotMatch(answer.text, /前两次|沿用/)
    assert.deepEqual(answer.sources.map(n => n.date), [day])
  }
})

test('a clarification inherits only its own topic, setting and goal, not another exercise’s history', () => {
  const slow = practice.replace('快', '慢').replace('没那么赶了', '更赶了')
  const m = court([...history, note(slow)])
  const q = '我接一发还要继续缩短引拍吗？'
  const ask = reply(q, m)
  assert.equal(ask.clarify, 'setting')
  assert.match(reply('接慢一发', m, pair(q, ask)).text, /放下/)
  assert.match(reply('快一发', m, pair(q, ask)).text, /沿用/)
  assert.equal(reply('我问的是抛球。', m, pair(q, ask)), undefined)
  const both = court([note('反手缩短引拍后更赶了。正手缩短引拍后没那么赶了。')])
  const short = '下次还要缩短引拍吗？'
  const action = reply(short, both)
  assert.equal(action.clarify, 'action')
  assert.match(reply('反手', both, pair(short, action)).text, /放下/)
  const trade = court(history.map(n => ({ ...n, text: practice + '回得更浅了。' })))
  assert.match(reply(q, trade, pair('接一发最在意回深。', { text: '好。' })).text, /放下/)
  assert.match(reply(q, trade, pair('接慢一发只看回深。', { text: '好。' })).text, /哪一点/)
  assert.doesNotMatch(reply('昨天我接快一发，缩短引拍反而更赶，今天还继续吗？', court(history)).text, /再试一次|沿用|没那么赶/)
})

test('naming a declined adjustment cannot silently drop the setting of the preceding offer', () => {
  const m = court(history)
  const turns = pair(again, reply(again, m))
  const q = '别再推荐缩短引拍了。'
  const refuse = reply(q, m, turns)
  assert.deepEqual(vetoCards(refuse.veto).map(d => d.card), ['rt-01'])
  assert.deepEqual(Object.keys(refuse.veto).sort(), ['method', 'tags', 'topic'])
  turns.push(...pair(q, refuse))
  assert.doesNotMatch(reply(again, m, turns).text, /沿用|再试/)
  assert.match(reply('练习时接慢一发，缩短引拍后更稳了，下组继续吗？', m, turns).text, /保留/)
  assert.ok(!reply('我不确定要不要缩短引拍。', m, turns)?.veto)
  assert.equal(reply('我不想再降速。').veto.method, '降低发球速度')
  assert.ok(vetoCards(reply('别再让我缩短引拍了。').veto).some(d => d.card === 'rt-01'))
})

test('older observations open on demand but cannot renew a recommendation; objections still count', () => {
  const index = createRallyIndex(day)
  const rows = ['2026-07-02', '2026-07-22', '2026-09-20', '2026-09-22'].map(date => note(practice, date))
  const m = court(rows, [], index)
  assert.deepEqual(m.notes.experiences.map(t => t.date), ['2026-09-22'])
  const july = reply('帮我总结七月的接发日记。', m)
  assert.match(july.text, /7 月 22 日.*没那么赶/)
  assert.doesNotMatch(reply('总结七月二十日的日记。', m).text, /没那么赶/)
  assert.ok(stillVisible(july, court(structuredClone(rows), [], index), []))
  assert.match(reply('七月接快一发，缩短引拍这招还要用吗？', m).text, /先不拿它决定/)
  assert.doesNotMatch(reply('九月接快一发还要不要缩短引拍？', m).text, /沿用|前两次/)
  const newer = court([...history, note('接快一发，别再让我缩短引拍了。', '2026-02-28')], [], index)
  assert.ok(!stillVisible(july, newer, []))
  assert.doesNotMatch(reply(again, newer).text, /沿用|再试/)
})

test('a retrospective contrasts settings and keeps two different denominators on their own days', () => {
  const shifts = court([note('接快一发，站进底线半步，球挤到身上。', '2026-11-06'),
    note('我接慢二发，站进底线半步，感觉挺顺手。')])
  const contrast = reply('我接发站近半步，感觉顺不顺？', shifts)
  assert.match(contrast.text, /快一发.*挤.*慢二发.*顺/)
  assert.doesNotMatch(contrast.text, /[？?]|沿用|有效/)
  const counts = court([note('正手先瞄小点，10个里有7个进了单打场；瞄大片，20个有9个进场。', '2026-11-10'),
    note('正手先瞄一片，六个进了五个。再瞄小点，十个进了七个。')])
  const review = reply('记过数的那两回，放宽目标是不是都更容易进场？', counts)
  assert.match(review.text, /11 月.*9\/20.*7\/10.*更低.*12 月.*5\/6.*7\/10.*更高/)
  assert.doesNotMatch(review.text, /比赛|效果|总计|因为/)
})

test('rounds, serving pace and direction stay with the condition where the comparison was made', () => {
  const one = note('占先区发内角上旋二发，先降到六成，十个进了五个，再换回平常节奏，十个进了八个。', '2026-11-14')
  const two = note('占先区内角上旋二发，平常节奏十中九，改成六成力，十中六。', '2026-12-03')
  const opposite = note('平分区发外角平击一发，平常节奏十中三，改成八成力，十中六。')
  const m = court([one, two, opposite])
  const a = reply('占先区内角上旋二发要不要降到六成？', m)
  assert.match(a.text, /5\/10、6\/10.*8\/10、9\/10.*放下/)
  assert.doesNotMatch(a.text, /一发|八成|比赛/)
  assert.deepEqual(a.sources.map(n => n.date), [two.date, one.date])
  const raw = '正手斜线，各打五轮，要打满十拍。先提前转肩，五轮过两轮，换回平常时机五轮过四轮。'
  const [event] = trainingEvents(raw)
  assert.equal(event.findings[0].sign, -1)
  assert.match(event.findings[0].observation, /打满10拍.*4\/5.*2\/5/)
  assert.equal(trainingEvents(raw.replace('过四轮', '过六轮'))[0].findings.length, 0)
  const lob = note('在底线后反手挑高球。先瞄中路，八个全在界内，再瞄边线，八个出界三个。')
  const score = reply('底线后反手挑中路，能证明得分更多吗？', court([lob]))
  assert.match(score.text, /出界.*0\/8.*3\/8.*不能说明得分/)
})

test('distinct recent days strengthen only the same method in the same setting; newest objections win', () => {
  const m = court(history)
  const answer = reply(again, m)
  assert.match(answer.text, /前两次.*沿用/)
  assert.match(answer.reason, /10 月 18 日.*12 月 11 日/)
  assert.doesNotMatch(answer.text, /已经验证|肯定|永远|\d+%/)
  assert.deepEqual(m.recall.hints, [])
  for (const second of [note(practice, history[0].date, 'extra'), note(practice.replace('快一发', '慢一发')),
    note(practice.replace('练习时', '比赛第二盘')), note(practice.replace('缩短引拍', '提前转肩')),
    note(practice, '2026-12-22'), note(practice, '2026-07-12')]) {
    assert.doesNotMatch(reply(again, court([history[0], second])).text, /前两次|沿用/)
  }
  const later = note(practice.replace('我没那么赶了', '反而更赶了'))
  assert.match(reply(again, court([...history, later])).text, /先放下/)
  assert.doesNotMatch(reply('比赛接快一发，继续缩短引拍吗？', m).text, /沿用|有效/)
  const veto = note('练习时接快一发，我不想再用缩短引拍了。', '2026-12-12')
  assert.doesNotMatch(reply(again, court([...history, veto, note(practice)])).text, /沿用|先试|保持|再试/)
  const loss = cardFeedback({ cardId: 'rt-01', hasPractice: true }, '练习时接快一发', '没帮助', 'feedback', day)
  assert.ok(loss)
  assert.doesNotMatch(reply(again, court(history, [loss])).text, /沿用|再试/)
  const current = '练习时接快一发，缩短引拍后更稳了，下一组呢？'
  assert.doesNotMatch(reply(current, court(history, [loss])).text, /保留|沿用/)
  assert.doesNotMatch(reply(current, { ...m, instruction: '接一发时按教练的要求先不改动作' }).text, /保留|沿用/)
  assert.doesNotMatch(experienceReply(m, day, [], current, [{ card: 'rt-01', tags: ['快球'] }]).text, /保留|沿用/)
})

test('a matching improvement can be acknowledged across practice and match without inventing a vote', () => {
  const index = createRallyIndex(), m = court(history, [], index)
  const q = '抢七我接快一发也缩短引拍了，居然没那么赶了！'
  const answer = reply(q, m)
  assert.match(answer.text, /练球.*缩短引拍.*抢七/)
  assert.doesNotMatch(answer.text, /下组|明天|要不要|？/)
  assert.ok(stillVisible(answer, m, []))
  assert.equal(reply(q.replace('一发', '二发'), m), undefined)
  assert.equal(reply(q.replace('快一发', '慢一发'), m), undefined)
  assert.equal(reply(q + '但还是输了，真的烦。', m), undefined)
  assert.equal(reply(q + '但别查我的笔记。', m), undefined)
  assert.equal(reply('不用查我的随手记，' + again, m), undefined)
  assert.equal(reply('别写到训练记录里，' + again, m), undefined)
  assert.equal(reply(q), undefined)
  assert.ok(!stillVisible(answer, undefined, []))
  assert.ok(!stillVisible(answer, court([history[0], { ...history[1], text: '改过了', rawText: practice }], [], index), []))
  assert.ok(!stillVisible(reply(again, m), court([], [], index), []))
})

test('a spoken veto stays in that conversation and setting, even across another topic', async t => {
  const m = court(history), first = reply(again, m)
  const thread = pair(again, first)
  const refusal = '先不想再用这招了。'
  const n = reply(refusal, m, thread)
  assert.deepEqual(vetoCards(n.veto).map(x => x.card), ['rt-01'])
  thread.push(...pair(refusal, n), ...pair('那二发呢？', { text: '好。' }))
  assert.doesNotMatch(reply(again, m, thread).text, /先沿用/)
  assert.match(reply(again, m).text, /先沿用/)
  const other = '练习时接慢一发，缩短引拍后没那么赶了，下组继续吗？'
  assert.match(reply(other, m, thread).text, /保留这个调整/)
  const vote = cardFeedback({ cardId: 'rt-01', hasPractice: true }, '练习时接慢一发', '没帮助', 'v', day)
  const { cards, summary } = coachInput(court([], [vote]).recall, [], other)
  t.mock.method(globalThis, 'fetch', () => assert.fail('disallowed method should stay local'))
  const response = await askModel(model, [], other, undefined, cards, undefined, summary)
  assert.match(response.text, /放下/)
})

test('a diary trade-off asks once; a current contrary result beats an older success', () => {
  const m = court(history.map(row => ({ ...row, text: row.text + '回球却变浅了。' })))
  const question = reply(again, m)
  assert.match(question.text, /哪一点/)
  assert.match(reply('回深', m, pair(again, question)).text, /放下/)
  assert.match(reply('从容', m, pair(again, question)).text, /沿用/)
  const later = court([note(practice, '2026-11-28'), note(practice.replace('没那么赶了', '反而更赶了'))])
  assert.match(reply('上个月练习时接快一发，缩短引拍这招还要用吗？', later).text, /结果不同|先放下/)
})

test('only a relevant result consumes an existing home visit; no new outreach or feedback', () => {
  const plan = { focus: 'backhand', revisitOn: '2026-12-19' }
  const check = text => revisit({ plan: Object.freeze(plan), question: '今天双反还是有点赶', today: day, sessions: [note(text)] })
  for (const text of ['双反提前转肩。没那么赶了。', '双反提前转肩，十个有八个进界。', '二发练了很顺。我双反提前转肩后更稳了。'])
    assert.deepEqual(check(text), {}, text)
  for (const text of ['朋友说双反提前转肩后更稳了。', '双反缩短引拍后更稳了。', '如果双反提前转肩，能更稳吗？', '只记双反提前转肩稳多了。'])
    assert.ok(check(text)?.ask, text)
})

test('a local definition is usable without exposing private vocabulary or resurrecting forgotten terms', async t => {
  const text = '以后我说敲木鱼，就是指打到拍框。'
  const rows = [note(text)], m = court(rows), local = languageView(languageHabits(rows, day), null)
  const query = '你还记得我说的「敲木鱼」是什么意思吗？'
  assert.match(reply(query, m, [], local.habits).text, /打到拍框/)
  const phrasing = reply('我反手又敲木鱼了，怎么办？', m, [], local.habits)
  assert.match(phrasing.text, /敲木鱼/)
  const temp = '我这次说的敲木鱼是指连续失误。'
  assert.match(reply(query, m, pair(temp, reply(temp, m)), local.habits).text, /连续失误/)
  assert.equal(reply('你还记得我上次练的是什么吗？', m, [], local.habits), undefined)
  const forgotten = languageView(languageHabits(rows, day), local.change(local.habits[0], null))
  assert.ok(!stillVisible(phrasing, m, forgotten.habits))
  assert.doesNotMatch(reply(query, m, [], forgotten.habits).text, /拍框/)
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    sent.push(init.body)
    return Response.json({ choices: [{ message: { content: '{"text":"先看这一球。"}' } }] })
  })
  const q = '正手对拉老挂网，为什么？'
  const { cards, summary } = coachInput(m.recall, [], q)
  await askModel(model, [], q, undefined, cards, undefined, summary)
  assert.equal(sent.length, 1)
  assert.match(sent[0], /正手对拉老挂网/)
  assert.match(sent[0], /口语提示：下网/)
  assert.doesNotMatch(sent[0], /敲木鱼|这次说的|连续失误/)
})
