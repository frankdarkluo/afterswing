import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diaryReply } from '../core/memory/diary.ts'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { privateLookup } from '../core/coaching/grounding.ts'
import { createRallyIndex, decidePractice } from '../core/memory/practiceDecision.ts'
import { experienceReply } from '../core/memory/experience.ts'
import { coachInput, coachRecall } from '../core/memory/recall.ts'
import { personalModel } from '../core/memory/personal.ts'

const today = '2026-12-21'
const note = (date, text, id = date) => ({ id, date, text, kind: '自练', blocks: [] })
const ask = (rows, q, history = [], selected) => diaryReply(rows, today, q, history, selected)
const early = '我最早真正试过接快一发缩短引拍是哪天？效果怎么样？'
const first = note('2025-05-03', '我接快一发，试了缩短引拍，没数球。')
const later = note('2025-05-17', '接快一发，又试了缩短引拍，十球接回七球，没那么赶了。')

test('the first attempt can predate the first result, never the earliest mention or a partner’s test', () => {
  const rows = [
    note('2025-04-11', '教练建议我接快一发时缩短引拍。还没试。'),
    note('2025-04-15', '小郑接快一发试了缩短引拍，十球接回九球。'),
    note('2025-04-16', '打算接快一发试试缩短引拍，目标十球接回八球。'),
    note('2025-04-18', '练接慢一发，试了缩短引拍，十球接回六球。'),
    note('2025-04-19', '反手缩短引拍后轻松多了。听搭档说接快一发试了缩短引拍。'),
    first, later, note('2027-01-01', '我接快一发试了缩短引拍，接回10/10。'),
  ]
  for (const set of [rows, rows.toReversed()]) {
    const answer = ask(set, early)
    assert.match(answer, /最早.*2025.*5.*3.*没.*(?:结果|数).*5.*17.*7\/10/)
    assert.doesNotMatch(answer, /9\/10|8\/10|6\/10|2027|导致|证明|再试|建议/)
    assert.ok(answer.match(/[。！？]/g).length <= 2)
    const scored = ask(set, '球记里我第一次接快一发缩短引拍有数字是哪天？接回几个？')
    assert.match(scored, /2025.*5.*17.*7\/10/)
    assert.doesNotMatch(scored, /5 月 3 日/)
  }
  const court = { notes: createRallyIndex(today)(rows), recall: coachRecall(personalModel(rows, today)) }
  assert.equal(experienceReply(court, today, [], early), undefined)
  assert.equal(decidePractice(court, today, [], early), undefined)
  assert.ok(!court.notes.experiences.some(x => x.date === first.date || x.date === later.date))
})

test('first means earliest verifiable in scope, not all time if a month, local selection or privacy restricts it', () => {
  const before = note('2026-09-12', '我试了二发降速，十球发进九球。')
  const recent = note('2026-11-14', '二发我试过降速，感觉出手轻松多了。')
  const rows = [before, recent]
  const q = '第一次试二发降速是啥时候，发进了几个？'
  assert.match(ask(rows, q), /9 月 12 日.*9\/10/)
  const limited = ask(rows, '上个月' + q)
  assert.match(limited, /11 月 14 日.*轻松.*没.*(?:统计|数字|数|几个)/)
  assert.doesNotMatch(limited, /9 月 12 日|9\/10/)
  assert.doesNotMatch(ask(rows, '上上个月' + q), /9 月 12 日|9\/10|11 月 14 日/)
  assert.doesNotMatch(ask(rows, q, [], ['a', 'b']) ?? '', /9\/10|11 月/)
  assert.match(ask(undefined, q), /不能查看|没.*权限/)
  assert.match(ask([], q), /没找到|没有找到/)
  const unreadable = new Proxy([], { get() { assert.fail('unauthorized diary access') } })
  assert.match(ask(unreadable, '不要读日记，' + q), /不查笔记/)
  assert.equal(ask(unreadable, '别存，' + q), undefined)
})

test('a unique reference can identify a method, but cannot supply the result or earn a second vote', () => {
  const monday = note('2026-12-07', '今天接快一发的时候，把引拍缩短一点，好像没那么赶了。')
  const thursday = note('2026-12-10', '又照周一那招试了，今天明显舒服不少。')
  const q = '12月10日我说的那招到底是什么？我当时的感受呢？'
  const answer = ask([thursday, monday], q)
  assert.match(answer, /缩短引拍.*舒服/)
  assert.doesNotMatch(answer, /没那么赶|有效|更稳|继续/)
  const index = createRallyIndex(today)([thursday, monday])
  assert.ok(!index.experiences.some(t => t.date === thursday.date && t.method))
  for (const text of [
    '我接快一发试过缩短引拍，也试过退后半步。',
    '阿宝接快一发，缩短引拍后接回九个。',
    '搭档说：\n我接快一发试了缩短引拍，没那么赶了。',
  ]) {
    const unclear = ask([thursday, { ...monday, text }], q)
    assert.match(unclear, /不能确认|不确定|无法确定|分不清|拿不准/)
    assert.doesNotMatch(unclear, /缩短引拍后|9\/|没那么赶/)
  }
  assert.doesNotMatch(ask([{ ...thursday, text: '我正手又照周一那招试了。' }, monday], q), /缩短引拍/)
  assert.doesNotMatch(ask([thursday, monday, { id: monday.id, deleted: true }], q), /缩短引拍/)
})

test('a proposal is not an attempt, but explicit later use can refer to one unique proposal', () => {
  const q = '我头一回真试了二发前拍两下球，发进几个？'
  const rows = [
    note('2026-03-02', '教练建议我二发前先拍两下球，下次试试。'),
    note('2026-03-08', '今天真的照做了，不过忘记数进了几个。'),
    note('2026-03-15', '又试了拍两下再发，十个进了八个。'),
  ]
  assert.match(ask(rows, q), /3 月 8 日.*没.*3 月 15 日.*8\/10/)
  assert.doesNotMatch(ask(rows.slice(0, 1), q), /3 月 2 日.*试了/)
  assert.doesNotMatch(ask([rows[0], { ...rows[1], text: '还没照做，打算明天试。' }], q), /3 月 8 日/)
})

test('a change of criterion cannot turn an impression or a rally count into a depth measurement', () => {
  const rows = [
    note('2026-11-03', '我练正手，照常打了十轮，三轮打够八拍。'),
    note('2026-11-06', '练正手，我试了提高过网高度，十轮六轮打够八拍。感觉落得有点浅，没数落点。'),
  ]
  const q = '翻翻训练笔记，我正手提高过网高度后，落在发球线后面的球变多了吗？'
  const reply = ask(rows, q)
  assert.match(reply, /浅/)
  assert.match(reply, /没.*(?:数|统计)|无法比较|比不了/)
  assert.doesNotMatch(reply, /[?？]|再试|下次|应该|多了|训练建议/)
  const updated = note('2026-11-06', '我练正手，试了提高过网高度，十个有八个回深。')
  const plain = note('2026-11-03', '我练正手，照常十个回深四个。')
  assert.match(ask([plain, updated], q), /4\/10.*8\/10/)
  assert.doesNotMatch(ask([plain, { ...updated, text: '换到比赛打正手，提高过网高度后，十个有八个回深。' }], q), /变多了|更多了|从.*4\/10.*8\/10/)
})

test('only the current visible revision counts; two incompatible reports on the first day have no ordering', () => {
  const q = '我第一次试接二发退半步回深了几个？'
  const a = note('2026-04-12', '我试了接二发退半步，回深5/10。', 'a')
  const b = { ...a, text: a.text.replace('5/10', '1/10'), id: 'b' }
  for (const rows of [[a,b], [b,a]]) assert.match(ask(rows, q), /同一天|同日|当天/)
  assert.match(ask([a,{ ...b, id:'a', rawText:a.text }], q), /1\/10/)
  for (const text of ['没试过接二发退半步。', '视频 · 接二发退半步，回深5/10。', '我想试接二发退半步，目标是回深5/10。',
    '我接二发试了退半步，回深5/10。写错了，其实是搭档的。', '别留这段，接二发退半步，回深5/10。']) {
    assert.doesNotMatch(ask([{ ...a, text, rawText:a.text }], q), /5\/10|4 月 12 日/, text)
  }
  assert.equal(ask([a], '我第一次学接二发，怎么练？'), undefined)
})

const returned = '我第一次试接二发退半步，回深了几个？'
const byMe = '我接二发试了退半步，回深6/10。'
const dec = (text, day = 10) => note(`2026-12-${day}`, text)

test('do not credit a feeder, a spectator, a plan, a guess, a previous week or a different named experiment', () => {
  for (const text of ['我给搭档喂球练接二发退半步，回深5/10。', '我记得小陈试了接二发退半步，回深5/10。',
    '我在想接二发退半步会不会舒服一点。', '我接二发没退半步，回深5/10。', '上周我试了接二发退半步，回深5/10。',
    '接二发的时候好像试过退半步，回深5/10。', '我接二发，考虑退半步，想回深5/10。',
    '接二发退半步只是在视频里看过。没上场。', '我还没有真的试过接二发退半步，回深5/10 是目标。']) {
    assert.doesNotMatch(ask([dec(text)], returned), /12 月|[56]\/10|试了/, text)
  }
  const unfamiliar = '我第一次试接二发侧身抢攻，回深了几个？'
  assert.match(ask([dec(byMe)], unfamiliar), /没找到|不能确定/)
  assert.match(ask([dec(byMe), dec('我接二发试了侧身抢攻，回深2/10。', 13)], unfamiliar), /13 日.*侧身抢攻.*2\/10/)
  assert.match(ask([dec('先是搭档接二发退半步，回深8/10。轮到我接二发试了退半步，回深3/10。')], returned), /3\/10/)
})

test('the requested result belongs to that change, not the previous or next group; a later veto does not erase the fact', () => {
  const cases = [
    ['接二发我原先回深5/10，今天试了退半步，没记结果。', /没记/],
    ['我接二发照常回深5/10，试了退半步后回深6/10。', /6\/10/],
    ['第一组我接二发试了退半步，第二组照常回深9/10。', /没记/],
    [byMe + '换回原来站位，回深9/10。', /6\/10/],
    [byMe + '后来又试了缩短引拍，回深9/10。', /6\/10/],
    [byMe + '以后不想再试了。', /6\/10/],
  ]
  for (const [text, expected] of cases) {
    const answer = ask([dec(text)], returned)
    assert.match(answer, expected, text)
    assert.doesNotMatch(answer, /5\/10|9\/10|继续|建议|下次/)
  }
  assert.match(ask([dec(cases[4][0])], returned.replace('退半步', '缩短引拍')), /9\/10/)
})

test('share the known part first: a total, a different metric and a personal impression are not interchangeable', () => {
  const partial = dec('我接二发试了退半步，回深了六个。没记一共接了多少。')
  assert.match(ask([partial], returned), /回深.*6.*没.*总/)
  assert.doesNotMatch(ask([partial], returned), /\/|%|成功率/)
  assert.match(ask([dec('我接二发试了退半步，十球接回七球。')], returned), /接回.*7\/10.*没.*回深/)
  assert.match(ask([dec('我接二发试了退半步，只觉得好像没那么赶，没数。')], returned), /好像没那么赶.*没.*数/)
  assert.doesNotMatch(ask([dec('我接二发试了退半步，回深大概六个。')], returned), /6|六|%/)
  assert.doesNotMatch(ask([dec('我接二发试了退半步，想回深六个。')], returned), /6|六|%/)
})

test('two requested measures keep their own counts; the smaller target is not the full service box', () => {
  const q = '我上次接二发退半步，接回几个？有几个回深？'
  const ret = '我接二发试了退半步，'
  assert.match(ask([dec(ret + '接回6/10。')], q), /接回 6\/10.*没.*回深/)
  assert.match(ask([dec(ret + '回深4/10。')], q), /回深 4\/10.*没.*接回/)
  assert.match(ask([dec(ret + '接回6/10，回深4/10。')], q), /接回 6\/10.*回深 4\/10/)
  const serve = [dec('我试了二发降速，十个发进八个。')]
  const both = ask(serve, '上次二发降速，发进了几个，又有几个落在目标框里？')
  assert.match(both, /发进 8\/10.*没.*进框/)
  assert.doesNotMatch(both, /进框 8\/10/)
  assert.match(ask(serve, '我上次试二发降速，发进几个，得分几个？'), /发进 8\/10.*没.*得分/)
})

test('first measured means the same criterion, regardless of how a serve landing was phrased', () => {
  const q = '我第一次试二发降速，发进了几个？'
  const first = dec('我试了二发降速，没有数。')
  const target = dec('我试了二发降速，十球中四球进了目标区。', 11)
  const box = dec('二发我试了降速，二十颗里十七颗进发球区。', 12)
  const next = dec('我试了二发降速，十球发进八球。', 13)
  const answer = ask([first, target, box, next], q)
  assert.match(answer, /10 日.*没.*数.*12 日.*发进 17\/20/)
  assert.doesNotMatch(answer, /11 日|13 日|4\/10|8\/10/)
  assert.match(ask([box], '上次二发降速，进了几个目标区？'), /发进 17\/20.*没.*进区/)
})

test('compare a change against the original technique, not two attempts with that change or another surface', () => {
  const q = '查查笔记，我接二发退半步之后，和原来相比回深变多了吗？'
  const usual = dec('我在硬地接二发，照常回深4/10。')
  const now = dec('我在硬地接二发试了退半步，回深6/10。', 11)
  assert.match(ask([usual, now], q), /4\/10.*6\/10/)
  assert.match(ask([{ ...usual, text: usual.text.replace('硬地', '红土') }, now], q), /6\/10.*条件不同/)
  assert.match(ask([{ ...usual, text: usual.text.replace('照常', '试了退半步，') }, now], q), /6\/10.*不能比较/)
})

test('a scoped pointer reads only the exact source date when permitted, never the nearest successful alternative', () => {
  const target = dec('今天又照周一那招试了，感觉舒服多了。')
  const q = '12月10日我说的那招到底是什么？'
  const source = note('2026-12-07', '我接二发试了退半步，回深6/10。')
  const unrelated = { ...dec('无关'), date: '2026-12-02', get text() { assert.fail('unrelated note was opened') } }
  assert.match(ask([unrelated, target, source], q), /退半步.*舒服/)
  const outside = { ...source, get text() { assert.fail('explicit range was ignored') } }
  for (const prefix of ['只看', '只用', '仅参考', '仅限', '就根据', '限定在'])
    assert.doesNotMatch(ask([outside, target], prefix + q), /退半步/)
  assert.doesNotMatch(ask([outside], '只查昨晚的球记，我试过接二发退半步吗？'), /退半步|6\/10/)
  assert.doesNotMatch(ask([source, { ...target, text: '又照周二那招试了。' }], q), /退半步/)
})

test('keep the subject, goal and group attached to the action before interpreting the result', () => {
  const q = '我上次试了缩短引拍，回深了几个？'
  for (const text of ['我在场边看小吴接发试了缩短引拍，十球回深五球。',
    '另一位球友接发试了缩短引拍，十球回深五球。', '我接发的目标是缩短引拍后十球回深五球。']) {
    const answer = ask([dec(text)], q)
    assert.match(answer, /没找到|不能确认/)
    assert.doesNotMatch(answer, /你试了|5\/10/)
  }
  const reply = ask([dec('我接发试了缩短引拍，没统计。上一组十球回深五球。')], q)
  assert.match(reply, /试了.*缩短引拍.*没.*数/)
  assert.doesNotMatch(reply, /5\/10/)
})

test('only a private lookup can resolve history: no prompt, profile, supplied card or replay on a later question', async t => {
  let body
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    body = init.body
    return Response.json({ choices: [{ message: { content: '{"text":"合成回答"}' } }] })
  })
  const config = { provider: 'local', base: localBase, key: 'local-test-only', model: localModel, enabled: true }
  const unseen = new Proxy({}, { get() { assert.fail('no profile access for private lookups') } })
  const history = []
  for (const q of [returned, '查我上个月的球记，我喊「开窗」指什么？', '我以前试过哪些练法？']) {
    assert.deepEqual(coachInput(unseen, [], q), { cards: [], summary: undefined })
    const reply = await askModel(config, [], q, undefined, [], undefined, unseen)
    assert.match(reply.text, /不能核实|看不到/)
    assert.equal(body, undefined)
    history.push({ role: 'user', text: q }, { role: 'assistant', text: '私下答过' })
  }
  await askModel(config, history, '上旋发球怎么练？')
  assert.doesNotMatch(body, /退半步|开窗|私下答过|我以前试过/)
  for (const q of ['第一次打比赛，我很紧张怎么办？', '我第一次试了退半步，感觉球飘，怎么改？',
    '我这周发球练了几次？', '上次练习有没有帮助？', '帮我把反手这次的感受写成一行日记。'])
    assert.equal(ask([dec(byMe)], q), undefined, q)
})

test('a same-session control can answer a factual contrast but cannot establish cause', () => {
  const q = '根据我的日记，能确定反手提前转肩让我回深变多了吗？'
  const rows = [dec('我练反手，先照常回深4/10。试了提前转肩，回深6/10。')]
  assert.match(ask(rows, q), /4\/10.*6\/10.*不能说明/)
  const justFeel = ask([dec('我反手试了提前转肩，感觉轻松多了。')], '我练过反手提前转肩吗，有没有效果？')
  assert.match(justFeel, /提前转肩.*轻松.*不能确定/)
  assert.doesNotMatch(justFeel, /%|再试|下组|[？?]/)
  assert.match(ask([dec(byMe)], '我第一次试接二发退半步，球进了几个？'), /回深.*6\/10.*没.*接回/)
})

test('unmapped personal results stay private even without a known drill, unit or comparable player', async t => {
  const prompts = ['上周我和小陈分别绕了几趟？', '这个月跟大伟打双打，谁先跑到位，谁扑空的比例高？',
    '上个月第二轮，我轮转了几次、碰到球几次？', '九月我那套步伐是哪几天跑成的？',
    '两个星期前我和搭档在室内，各跑了几轮，分子分母分别是多少？', '翻我的球本，哪一筐先达标了？',
    '我最近真正上场试的是哪几样？', '我前两个月跑的那套，按当时的规矩到底算几张？',
    '11月3号我有几个落在线上？', '前几次我都亲自试了啥？', '我上次练完感觉咋样？',
    '上周我跟同学一起做了多少次转身？', '我试脚步那天，练的是上网还是后退？',
    '我第一次练截击，那次用的是软球还是硬球？', '我上回抢七那一分怎么赢的？',
    '室内练反手哪天的进界率高？', '打高压换成后撤，比原来多进了几颗？', '那堂课我的双反怎么调整的？',
    '回看录像，我发球最快是多少？', '“画个圈”那组我挡回几颗？', '我练截击用的什么握法？']
  const memory = new Proxy({}, { get() { assert.fail('a personal fact is not a recommendation') } })
  const config = { provider: 'local', base: localBase, key: 'local-test-only', model: localModel, enabled: true }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: '{"text":"合成回答"}' } }] }))
  for (const q of prompts) {
    assert.ok(privateLookup(q), q)
    assert.deepEqual(coachInput(memory, [], q), { cards: [], summary: undefined })
    assert.match(ask(undefined, q), /不能查看/, q)
    const result = ask([dec('我练正手，十球回深九个。')], q)
    assert.match(result, /没法|还不能|没找到|不能确认/, q)
    assert.doesNotMatch(result, /9\/10|就是|再试|建议/)
    const reply = await askModel(config, [], q)
    assert.match(reply.text, /看不到|不能核实/)
    assert.equal(fetch.mock.callCount(), 0)
    const next = '接一发怎么练？'
    await askModel(config, [{ role: 'user', text: q }, { role: 'assistant', text: result }], next)
    assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body).messages.slice(1), [{ role: 'user', content: next }])
    fetch.mock.resetCalls()
  }
  for (const q of ['上周双打我和小陈总撞车，谁应该接中间球？', '上个月练了几次还是打不好，能给我一个练法吗？',
    '这周练几组比较好？', '上次双打我和搭档没配合好，帮我给她写一句话。', '第一次打比赛很紧张，怎么办？',
    '我这周发球练了几次？', '帮我回顾哪些练法有帮助', '上次练习有没有帮助？',
    '那堂课双反不稳，今天怎么调整？', '高压后撤怎么练？', '我想试「画个圈」，应该先练几颗？'])
    assert.equal(privateLookup(q), false, q)
})

test('a list of attempts is not a request for the latest nickname or an effectiveness ranking', () => {
  const rows = [dec('我接二发试了退半步，没数。'), dec('我练反手时试了缩短引拍，舒服不少。', 11),
    dec('下回想试提前转肩，今天只看到搭档练。', 13)]
  for (const q of ['我真正尝试过的练法有哪些？', '我之前试过什么？', '哪些招是我自己练过的？']) {
    const result = ask(rows, q)
    assert.match(result, /退半步.*缩短引拍/, q)
    assert.doesNotMatch(result, /提前转肩|有效|推荐|进步/)
  }
  assert.match(ask(rows, '我试了缩短引拍吗？'), /11 日.*缩短引拍/)
  assert.doesNotMatch(ask(rows, '我试了提前转肩吗？'), /你试了/)
})

test('a reattributed visit is not mine; a different named feeder is not the same comparison', () => {
  const a = dec('我接小陈二发试了退半步，回深3/10。')
  const b = dec('我接小顾二发试了退半步，回深8/10。', 11)
  const q = '12月10号和12月11号我接二发退半步，后一次多回深了几个？'
  const answer = ask([a, b], q)
  assert.match(answer, /3\/10.*8\/10.*不能直接比较/)
  assert.doesNotMatch(answer, /多了|更高|变好/)
  for (const change of ['昨天那条撤回，是球友的记录。', '昨天那条我记错了，其实是搭档练的。']) {
    const corrected = ask([a, dec(change, 11), dec(byMe, 14)], returned)
    assert.match(corrected, /14 日.*6\/10/)
    assert.doesNotMatch(corrected, /3\/10|10 日/)
  }
})

test('a short named drill can be recalled literally without guessing its meaning', () => {
  const rows = [dec('我反手试了“打灯”，感觉轻松多了。'), dec('我第一次用「点灯」，感觉很顺手。', 11)]
  const reply = ask(rows, '我第一次试过“点灯”是几号？感觉如何？')
  assert.match(reply, /11 日.*点灯.*很顺手/)
  assert.doesNotMatch(reply, /打灯|轻松|意思是/)
  for (const text of ['搭档说：“我试了点灯，感觉轻松多了。”', '我只是打算下次试试点灯。'])
    assert.doesNotMatch(ask([dec(text)], '我第一次试过“点灯”是几号？'), /12 月/)
})

test('a nickname identifies a drill, not the player or a result; the first measured visit can have a different date', () => {
  const rows = [
    note('2026-01-02', '老师建议我用两个空箱当落点，叫「找家」。'),
    note('2026-02-12', '我打算下周去练找家。'),
    note('2026-02-16', '小林先练找家，十个打中九个。下雪了，没轮到我。'),
    note('2026-04-03', '我自己摆了两个箱子，找家发完两筐，忘了数。'),
    note('2026-04-30', '今天又练了一组找家，十个打中了五个。'),
    note('2026-12-14', '找家，我今天十球打中七球。'),
  ]
  const name = '从头查一查，我最早哪天亲自练了「找家」'
  for (const set of [rows, rows.toReversed()]) {
    assert.match(ask(set, name + '？'), /最早.*4 月 3 日.*找家.*没/)
    const measured = ask(set, name + '并记下了命中数？')
    assert.match(measured, /4 月 30 日.*5\/10/)
    assert.doesNotMatch(measured, /9\/10|4 月 3 日|7\/10/)
    assert.match(ask(set, '四月三号那回“找家”，我本人打中了几个？'), /4 月 3 日.*没.*数/)
    const skipped = ask(set, '二月那回“找家”，我自己打中多少球？')
    assert.match(skipped, /没轮到|没能上场/)
    assert.doesNotMatch(skipped, /九|9|0 个|零个/)
    assert.match(ask(set, '十二月十四号“找家”打中了几次？'), /7\/10/)
  }
})

test('an explicit continuation may resolve a unique named task, never one of two or an incidental phrase', () => {
  const a = dec('我只练了一项，正手斜线瞄垫子，我管它叫「擦地」。')
  const b = dec('继续昨天那一项，二十球打中十二球。', 11)
  const q = '12月11号我“擦地”命中几球？'
  assert.match(ask([a, b], q), /12\/20/)
  const many = { ...a, text: '我练了两项，正手斜线「擦地」和反手直线「搭桥」。' }
  const vague = ask([many, b], q)
  assert.match(vague, /不能确认|不确定|没找到/)
  assert.doesNotMatch(vague, /12\/20/)
  assert.doesNotMatch(ask([a, b], '只看' + q), /12\/20/)
  for (const text of ['搭档说：“我练了擦地，十个打中了七个。”', '我只看他练了一组擦地。', '我没练擦地，试了搭桥，十个打中七个。', '我打算练擦地，目标是十球打中七球。']) {
    const reply = ask([dec(text, 11)], q)
    assert.doesNotMatch(reply, /你试了|7\/10/, text)
  }
})

test('an exact two-day comparison only reads those dates and keeps the criterion and receiver fixed', () => {
  const a = note('2026-09-01', '我接小周二发二十个，有七个回深。')
  const b = dec('小周发了二十个二发，我回深十一个。')
  const unused = { ...dec('无关', 9), get text() { assert.fail('unrequested day') } }
  const q = '九月一号和十二月十号，我接小周二发，后一次多回深了几个？'
  assert.match(ask([unused, a, b], q), /7\/20.*11\/20.*多.*4/)
  assert.match(ask([a, b], q.replace('多回深了几个', '回深率高几个百分点')), /20 个百分点/)
  const other = { ...b, text: '我接小周二发二十个，有十五个回进界内，没数深浅。' }
  const unknown = ask([a, other], q)
  assert.match(unknown, /7\/20.*进界.*不能|7\/20.*没.*回深/)
  assert.doesNotMatch(unknown, /多了|提高了|变好/)
  for (const text of [b.text.replace('小周', '小何'), '小周接我二发，回深11/20。', '我接小周一发，回深11/20。'])
    assert.doesNotMatch(ask([a, { ...b, text }], q), /11\/20|多了/, text)
  for (const invalid of ['九月三十一号', '明天', '十一月底', '上上周一', '十月一号到十一月一号'])
    assert.doesNotMatch(ask([a, b], q.replace('九月一号', invalid)), /7\/20|11\/20/)
})

test('a date, an unfamiliar name or a different way of asking must not turn a personal result into model trivia', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('A model cannot infer a diary fact'))
  const config = { provider: 'local', base: localBase, key: 'local-test-only', model: localModel, enabled: true }
  for (const q of ['我头一回亲自练“转车”是哪天？', '12月2日我“转车”打中几次？', '三月九号“转车”我自己觉得怎么样？',
    '上周的二发进了几个？', '九月二号到十月六号，我的二发进区率涨了多少个百分点？',
    '翻翻我的球记，我真正练过「留白」吗？', '最早哪次用“银勺”还记了成绩？',
    '昨天「换车」那组怎么样？', '以前“留白”我练没练？', '翻我球记，哪天第一次有数？']) {
    assert.match(ask(undefined, q), /不能查看|没.*权限/, q)
    assert.match(ask([], q), /没找到|不能确定|对上|不能确认/, q)
    assert.equal(experienceReply(undefined, today, [], q), undefined, q)
    assert.match((await askModel(config, [], q)).text, /不能核实|看不到/, q)
  }
})

test('a correction within scope invalidates the claimed number or the attempt, and deletion restores only its source', () => {
  const first = dec('我接二发试了退半步，回深5/10。')
  const second = dec('我接二发又试了退半步，回深7/10。', 14)
  const update = dec('昨天接二发的数字抄错了，成绩作废。', 11)
  const rows = [first, second, update]
  assert.match(ask(rows, returned), /10 日.*更正.*14 日.*7\/10/)
  assert.doesNotMatch(ask(rows, returned), /5\/10/)
  assert.match(ask(rows, '我接二发退半步最早有数是哪天？'), /14 日.*7\/10/)
  assert.doesNotMatch(ask(rows, '我接二发退半步最早有数是哪天？'), /10 日/)
  const person = { ...update, text: '12月10号不是我练的，写错了。' }
  assert.doesNotMatch(ask([first, second, person], returned), /10 日|5\/10/)
  assert.match(ask([...rows, { id: update.id, deleted: true }], returned), /10 日.*5\/10/)
  const unrelated = { ...update, text: '昨天正手那组的数字记错了。' }
  assert.match(ask([first, second, unrelated], returned), /10 日.*5\/10/)
})

test('a later number never answers whether the first attempt itself was counted; same-day instructions take priority', () => {
  const before = dec('我试了二发降速，没数。')
  const later = dec('我试了二发降速，十球发进七球。', 12)
  assert.match(ask([before, later], '我第一次试二发降速，有没有数据？'), /10 日.*没.*12 日.*7\/10/)
  assert.match(ask([before, later], '第一次试二发降速有数据是哪天？'), /12 日.*7\/10/)
  const same = dec('教练让我接二发退半步，我照做了，回深3/10。', 13)
  assert.match(ask([before, same], returned), /13 日.*退半步.*3\/10/)
  assert.doesNotMatch(ask([before, same], '查查12月13日我试了二发降速吗？'), /降速.*3\/10/)
})

test('a handoff ends my attempt before the next player’s score, but a feeder can still serve to me', () => {
  const q = '球记里我试过接二发退半步吗？接回几个？'
  const start = '我接二发试了退半步，'
  for (const change of ['轮到小王', '后来换小王上场', '改由搭档接']) {
    const rows = [dec(`${start}${change}，十个接回八个。`)]
    const reply = ask(rows, q)
    assert.match(reply, /试了.*退半步.*没记/, change)
    assert.doesNotMatch(reply, /8\/10/, change)
    assert.equal(createRallyIndex(today)(rows).experiences.length, 0, change)
  }
  assert.match(ask([dec(start + '后来换小王给我发二发，我十个接回八个。')], q), /8\/10/)
  assert.match(ask([dec('轮到小王，十个接回八个。换我接二发试了退半步，十个接回四个。')], q), /4\/10/)
})

test('practising the stroke does not confirm a planned or uncertain adjustment in the next clause', () => {
  for (const text of ['我接二发，可能试了退半步。', '我练了接二发，准备退半步。', '我练了接二发，好像试过退半步，回深8/10。',
    '我练了接二发，准备退半步，回深8/10。', '我接二发，应该试了退半步，回深8/10。']) {
    const rows = [dec(text)]
    assert.doesNotMatch(ask(rows, returned), /你试了|12 月|8\/10/, text)
    assert.equal(createRallyIndex(today)(rows).experiences.length, 0, text)
  }
  assert.match(ask([dec('我练了接二发，试了退半步，感觉好像轻松些。')], returned), /试了.*退半步.*好像轻松些/)
})

test('a detail lookup quotes only the actual movement in the requested session, not the result', () => {
  const q = '上周我试了把二发往哪儿发来着？'
  const a = dec('我试了把二发往外角发，十个发进八个。', 15)
  const b = dec('我试了把一发往内角发。', 16)
  const outside = { ...dec('无关'), get text() { assert.fail('outside the requested week') } }
  const hidden = new Proxy({}, { get() { assert.fail('a detail lookup must not read the profile') } })
  assert.deepEqual(coachInput(hidden, [], q), { cards: [], summary: undefined })
  assert.match(ask(undefined, q), /不能查看/)
  assert.doesNotMatch(ask([a], q, [], ['first', 'second']), /外角/)
  const answer = ask([a, b, outside], q)
  assert.match(answer, /15 日.*「把二发往外角发」/)
  assert.doesNotMatch(answer, /内角|八个|8\/10|有用|建议/)
  const edited = { ...a, text: '我试了二发打追身。', rawText: a.text }
  assert.match(ask([a, edited], '我在十二月试了哪个方向的发球？'), /15 日.*「二发打追身」/)
  assert.doesNotMatch(ask([a, edited, { id: a.id, deleted: true }], q), /追身|外角/)
  assert.doesNotMatch(ask([a, dec('昨天二发不是我练的，写错了。', 16)], q), /外角/)
  assert.doesNotMatch(ask([a, b], '我在十二月试了哪个方向的发球？'), /内角|外角/)
  assert.doesNotMatch(ask([a], '上周我比赛试了把二发往哪儿发来着？'), /外角/)
  const forehand = '我上次练正手，试了什么新动作？'
  const now = dec('我练正手，试了先转胯再挥拍。', 18)
  assert.match(ask([dec('练正手，我试了侧身抢攻。'), now], forehand), /18 日.*「先转胯再挥拍」/)
  assert.doesNotMatch(ask([now, dec('我只看别人练正手。', 19)], forehand), /转胯/)
})

test('a detail request never turns a plan, another player, a result or private wording into an action', () => {
  const q = '上周我试了把二发往哪儿发来着？'
  for (const text of ['教练说：“我试了二发往外角发。”', '我给小王喂球，他试了二发往外角发。', '我和搭档试了二发往外角发。',
    '我打算试了二发往外角发再练别的。', '我好像试了二发往外角发。', '我试了二发往外角发？其实没试。',
    '我试了二发降速，结果落在外角。', '我试了二发往外角发，又试了往内角发。', '我试了二发往张三那边的外角发。',
    '我试了二发往外角发。收回这句。', '我试了二发往外角发，后来练了往内角发。', '我试了二发往外角发。其实是小张练的。',
    '我试了二发往外角发密码一二三。', '视频 · 我试了二发往外角发。']) {
    const answer = ask([dec(text, 16)], q)
    assert.match(answer, /不能确认|没找到|对不上/, text)
    assert.doesNotMatch(answer, /「|外角|内角|张三|密码/, text)
  }
})

test('a demonstration and an untried plan are not competing attempts in a week', () => {
  const rows = [dec('教练给我示范二发往外角发，我站在对面接。', 15), dec('打分时，我拿自己的一个发球局试了试二发打追身。', 16),
    dec('我打算下次试二发往内角发，今天没试。', 17)]
  const q = '上周我试了把二发往哪儿发来着？'
  assert.match(ask(rows, q), /16 日.*「二发打追身」/)
  assert.doesNotMatch(ask([...rows, dec('我好像试了把二发往外角发。', 18)], q), /追身|外角/)
})
