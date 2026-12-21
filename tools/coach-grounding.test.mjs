import assert from 'node:assert/strict'
import test from 'node:test'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { comparisonReply, restrictedReply } from '../core/coaching/grounding.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { decline, declinedReply, noRetention, noRetentionReply, quiet, restrictedLine } from '../core/feedback/intent.mjs'
import { countDifference, reportedCount, trialCounts } from '../core/feedback/results.ts'
import { diaryReply } from '../core/memory/diary.ts'
import { experienceReply } from '../core/memory/experience.ts'
import { coachInput, notebookAdvice } from '../core/memory/recall.ts'

const after = (text, flags) => [{ role: 'user', text }, {
  role: 'assistant', get text() { assert.fail('the coach’s words are not evidence') }, ...flags,
}]
const feed = '搭档照老样子给我喂了十个追身快球，平常十个我能挡回三个。'
const missing = '要跟原来那三个比，还差个什么数？'

test('built-in, connected and diary routes answer a private request before any profile, training or model read', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('a private question must not call a provider'))
  const unreadable = new Proxy({}, { get() { assert.fail('a restricted question accessed saved data') } })
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  const today = '2026-12-21'
  for (const [text, q, expected] of [
    ['我今天正手直飘。', '不是，是总飞出底线。刚才那句帮我换个说法，别存。', /今天.*正手.*底线/],
    ['我喊“关门”是让搭档守直线。', '只按眼前这几句，我喊“关门”是什么意思？', /守直线/],
    [feed, '别翻旧的。' + missing, /10.*挡回.*几/],
    ['我今天正手直飘。', '别留这段，今天二发十个进七个。二发成功率多少？', /70%/],
  ]) {
    const history = [{ role: 'user', text }, { role: 'assistant', text: '猜的：心里没底，往中路靠，九个。' }]
    const expectedReply = restrictedReply(history, q)
    assert.match(expectedReply.text, expected, q)
    assert.deepEqual(await askModel(model, history, q, undefined, [], undefined, unreadable), expectedReply)
    assert.deepEqual(localAdvice([], q, history), expectedReply)
    assert.deepEqual(coachInput(unreadable, history, q), { cards: [], summary: undefined })
    assert.equal(notebookAdvice(q, [{ type: 'coach', id: 'last', text, reply: '', date: today }], unreadable).reply, expectedReply.text)
    assert.equal(experienceReply(unreadable, today, history, q), undefined)
    assert.equal(diaryReply(unreadable, today, q, history), noRetention(q) ? undefined : expectedReply.text)
  }
  const history = [{ role: 'user', text: feed }, { role: 'assistant', text: '这回呢？' }]
  assert.equal((await askModel(model, history, missing)).text, comparisonReply(history, missing))
  assert.equal(experienceReply(undefined, today, history, missing).text, comparisonReply(history, missing))
  assert.equal(fetch.mock.callCount(), 0)
})

test('only the current exchange: conversational refusals, not ordinary instructions or permission questions', () => {
  for (const q of ['别翻旧的', '不用再查以前的了', '请别翻旧账', '只按眼前这几句', '光听刚才这段', '请只根据我刚才说的这句话']) {
    assert.ok(decline.test(q), q)
    assert.equal(restrictedReply([], q).text, declinedReply)
  }
  for (const q of ['别存', '别存啦', '不要存哦', '这句别留底', '这个说法就聊完就算', '别留这段，反手', '不用留下这段话', '这次别留这条']) {
    assert.ok(noRetention(q), q)
    assert.equal(restrictedReply([], q).text, noRetentionReply)
  }
  for (const q of ['要不要查旧的？', '不是不让你查以前的。', '别用原来的站位', '只看这一组', '只看这一条笔记',
    '别记错', '不记得', '只记这句话', '别留在底线', '别留这条规矩', '别存侥幸心理', '不只看这句话', '不要只按这句话']) {
    assert.equal(restrictedReply([], q), undefined, q)
  }
  assert.equal(restrictedReply([], '别查笔记，也别存，手腕疼。帮我写成一句。').safety, true)
  assert.equal(restrictedReply([], '只记一句：正手又出界，这次别存，也别查。').text, noRetentionReply)
})

test('do not send a protected turn now or replay it from plain chat history on the next request', async t => {
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  const next = '二发一紧张就双误，怎么练？'
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: '{"text":"先练二发。"}' } }] }))
  for (const [q, expected, omit] of [
    ['今天反手总下网，别把这段发给模型。', declinedReply, false],
    ['今天反手总下网，这句不许外发。', declinedReply, false],
    ['不要存储，今天我反手总下网，请帮我改写一句。', '今天我反手总下网。', true],
    ['只记：反手总下网，别留着。', noRetentionReply, true],
    ['别查以前的，别分析。帮我把今天反手总下网改写成一句。', '今天反手总下网。', false],
  ]) {
    assert.equal(quiet(q), false, q)
    assert.equal(noRetention(q), omit, q)
    if (!omit) assert.ok(decline.test(q), q)
    const calls = fetch.mock.callCount()
    assert.equal((await askModel(model, [], q)).text, expected)
    assert.equal(fetch.mock.callCount(), calls, q)
    const history = [{ role: 'user', text: q }, { role: 'assistant', text: '本机回执：' + expected }]
    await askModel(model, history, next)
    assert.equal(fetch.mock.callCount(), calls + 1)
    const { body } = fetch.mock.calls.at(-1).arguments[1]
    assert.deepEqual(JSON.parse(body).messages.slice(1), [{ role: 'user', content: next }])
    assert.doesNotMatch(body, /反手总下网|本机回执/)
  }
})

test('an explicit note still saves, a request to skip analysis and rewrite does not', () => {
  assert.ok(quiet('只记：反手总下网，别查以前的。'))
  assert.ok(quiet('只保存这句，别分析。'))
  assert.ok(!quiet('别分析，帮我把今天的反手改写成一句。'))
  assert.equal(restrictedLine('别查旧的，不用分析。请帮我将“今天正手老挂网”润色成一行。'), '今天正手老挂网。')
  for (const q of ['我允许把这段发给模型。', '能不能把这段发给模型？', '不是不让你发给模型。',
    '要不要外发？', '不是不许外发。', '我允许存储。', '要不要存储？', '这句要不要留着？',
    '不是不让你存储。', '别把球发给对手正手。', '别留着这一拍，直接打出去。'])
    assert.equal(restrictedReply([], q), undefined, q)
})

test('rephrase the player’s correction, without retaining, repeating or strengthening a rejected explanation', () => {
  const history = after('我今天正手打得直飘。')
  for (const q of ['不是，我说的是老打出底线。这个词就别记到下次了。帮我把讲正手那句说白点吧。',
    '没怯场，是球总飞过底线。替我换句话说说今天的正手呗。对了，‘飘’这个说法咱聊完就算，别存。',
    '我说“飘”不是怯场，是球老飞过底线。把上一句换个说法，不用入档。']) {
    const reply = restrictedReply(history, q)
    assert.match(reply.text, /今天.*正手.*底线。$/)
    assert.doesNotMatch(reply.text, /飘|怯场|记忆|保存|心理|紧张/)
    assert.deepEqual(reply.options, [])
    assert.equal(reply.acknowledged, true)
  }
  const draft = '别存。今天在室内练接发，十个挡回七个。帮我压成一句球记。'
  assert.equal(restrictedLine(draft), '今天在室内练接发，十个挡回七个。')
  assert.equal(restrictedReply([], draft).text, restrictedLine(draft))
  for (const [line, limit] of [['今天我的正手总出底线', '这次别保存'], ['今天我的反手总挂网', '这次别查我的日记']])
    assert.equal(restrictedReply([], `${line}，帮我改成一句球记，${limit}。`).text, line + '。')
  assert.equal(restrictedReply([], '别翻旧的。正手好像更稳了。写成一行吧。').text, '正手好像更稳了。')
  assert.equal(restrictedReply(after('我弟今天正手飘。'), '别存，是球老飞出底线。把刚才那句改写一下。').text, noRetentionReply)
})

test('resolve words only from what is visible here, including a one-off definition in the question', () => {
  const history = after('我今天给“看戏”换了个意思，专指发完球在原地看落点。')
  const ask = when => `别翻我的日记，光听刚才这段，能说出我${when}讲的“看戏”是啥吗？`
  assert.match(restrictedReply(history, ask('现在')).text, /原地看落点/)
  const unknown = restrictedReply(history, ask('以前')).text
  assert.match(unknown, /不知道|不清楚|拿不准|没说/)
  assert.doesNotMatch(unknown, /原地看落点/)
  const q = '今天临时约好，‘让座’就是我退到底线，搭档上网。别查旧的，也别把这条记下来。那‘这分我让座’说白了是啥？'
  assert.match(restrictedReply(history, q).text, /退到底线.*搭档上网/)
  assert.doesNotMatch(restrictedReply(history, '只按这句，我说的“看戏”是什么意思？').text, /原地看落点/)
  assert.doesNotMatch(restrictedReply(history, '只凭我这句话，我说的“看戏”是什么意思？').text, /原地看落点/)
  assert.doesNotMatch(restrictedReply(history, '就看这条：我说的“看戏”具体指什么？').text, /原地看落点/)
})

test('draft a reply from one explicit self report, not a partner’s words or a guessed result', () => {
  for (const result of ['中了十个', '中了几个没数']) {
    const report = `我当时在练反手斜线，打了十五个，${result}。`
    for (const ask of ['别存，替我回他一句，写上训练和结果。', '别翻本子，帮我给搭档写一句。']) {
      const q = '队友问刚才在干嘛。' + report + ask
      assert.equal(restrictedLine(q), report)
      assert.equal(restrictedReply([], q).text, report)
    }
  }
  for (const report of ['他说：“我当时练了二发，十球进八球。”', '队友说：\n我练了二发，进了八个。',
    '我今天练了二发。昨天我也练了截击。', '我今天练反手，账号是123456。', '我今天练反手，她打中了七个。',
    '如果我今天练反手，十球进七个。', '我今天练了二发，十球进八球。等下，我说错了。'])
    assert.equal(restrictedReply([], report + '别存，替我回她一句。').text, noRetentionReply, report)
})

test('a private turn can still answer a bounded numerical question; no transfer between goals or players', () => {
  const history = after('我练反手，十球回深六球。')
  assert.match(restrictedReply([], '别留档，今天二发十个进七个。二发成功率是多少？').text, /7\/10.*70%/)
  assert.match(restrictedReply(history, '别查旧的，刚才反手回深几个？').text, /10.*回深.*6/)
  for (const q of ['正手回深几个？', '反手过网几个？', '我弟回深几个？']) {
    assert.match(restrictedReply(history, '别留档，' + q).text, /没法确认/, q)
  }
  assert.match(restrictedReply(after(feed), '别记，我今天挡回来几个？').text, /没法确认/)
  assert.doesNotMatch(restrictedReply(after(feed), '别记，我今天挡回来几个？').text, /3|三/)
})

test('when lookup is declined, give the stated result but never fill in a previous visit', () => {
  const history = new Proxy([], { get() { assert.fail('a comparison with an earlier visit must not mine chat history') } })
  for (const [q, fact] of [
    ['这次别翻我的球记。今天二区二发十个进了八个，比上回多吗？', /发进 8\/10/],
    ['别存，今天反手十个回深七个，跟昨天比呢？', /回深 7\/10/],
    ['不要留这条。刚刚八个接回四个，比上次少几个？', /接回 4\/8/],
  ]) {
    const reply = restrictedReply(history, q)
    assert.match(reply.text, fact)
    assert.match(reply.text, /没查.*没法比较/)
    assert.doesNotMatch(reply.text, /[少多]了|进步|退步|[？?]/)
  }
  assert.doesNotMatch(restrictedReply(history, '别翻旧的。我弟今天十个回深七个，比上回多吗？').text, /7\/10/)
})

test('compare two reported mistake counts without inferring rates or combining players and groups', () => {
  const question = '哪种失误更多？'
  const lookup = line => restrictedReply([], `别留档。${line}。${question}`).text
  assert.match(lookup('刚这盘正手，三次打框，挂网两次'), /打框 3 次.*下网 2 次.*打框更多/)
  assert.match(lookup('接发，下网三次、三次出底线'), /次数一样/)
  assert.match(comparisonReply([], '刚才我练反手，出界2次，打框一次。哪种失误更少？'), /打框更少/)
  for (const line of ['搭档打框三次，下网两次', '第一局，打框三次，第二局，下网两次', '我出界三次，出底线两次',
    '打框一次，下网三次，出界两次', '下网大概三次，出界两次']) assert.doesNotMatch(lookup(line), /更多|更少|一样|%/)
})

test('a request for encouragement survives a refusal; privacy alone is not a request for praise', () => {
  const q = '别存，今天我终于敢上网了，替我高兴下'
  assert.match(restrictedReply([], q).text, /敢上网.*开心|高兴/)
  assert.equal(restrictedReply([], q).text, restrictedLine(q))
  assert.match(restrictedReply([], '别留这段。今天我又输了，安慰我一句。').text, /堵|不好受|我在听/)
  for (const q of ['别存，今天我终于敢上网了。', '别存，今天我弟终于敢上网了，替我高兴下。',
    '别存，我今天没敢上网，替我高兴下。', '别存，今天终于敢上网了，别夸我。'])
    assert.equal(restrictedReply([], q).text, noRetentionReply, q)
  assert.equal(restrictedReply([], q + '，手腕疼。').safety, true)
  const vent = restrictedReply([], '别翻球本，刚才失误很憋屈，你先听我说说就行。')
  assert.match(vent.text, /在听/)
  assert.doesNotMatch(vent.text, /训练档案|可以试试|下一组/)
  assert.equal(restrictedReply([], '这段别归档，我二发前想要一句默念的口令。').text, '呼口气，按自己的节奏发。')
  assert.match(restrictedReply([], '别调记忆，二发老是挂网，给个提示吧。').text, /节奏发/)
  assert.equal(restrictedReply([], '别保留这句话。我上次用的发球口令是哪句？').text.includes('自己的节奏发'), false)
})

test('an explicit practice request can use the named shot without a profile, not anyone’s prior routine', () => {
  assert.match(restrictedReply([], '别存，今天反手总是挂网，我怎么练？').text, /反手.*慢球.*界内/)
  assert.match(restrictedReply([], '不用调记忆，二发怎么练？').text, /二发.*发球区/)
  for (const q of ['我搭档二发怎么练？', '上次的二发怎么练？', '反手和正手怎么练？', '今天没球场，二发怎么练？'])
    assert.doesNotMatch(restrictedReply([], '别记住，' + q).text, /慢球|发球区/, q)
  assert.ok(restrictedReply([], '别记住，手腕疼，二发怎么练？').safety)
  assert.ok(restrictedReply(after('手腕疼', { safety: true }), '别翻本子，二发怎么练？').safety)
})

test('a private checklist can copy the first planned action without counting it as an attempt', () => {
  const q = '这轮不保存，我要做个清单，第一条写什么？'
  const prior = '热身以后我准备先练十球反手，再练二发。'
  assert.equal(restrictedReply(after(prior), q).text, '练十球反手。')
  for (const history of [after(prior, { privateRead: true }), after('教练说：' + prior), after('别存。' + prior),
    after(prior.replace('准备', '不准备')), after(prior + '后来改成了先练二发。')])
    assert.doesNotMatch(restrictedReply(history, q).text, /十球|反手|二发/)
})

test('a reported baseline is not today’s result or even today’s group size', () => {
  for (const q of ['拍子就在身前等，不往后拉。想看比平时多挡回几个没有，你还得问我啥？', missing]) {
    const reply = comparisonReply(after(feed), q)
    assert.equal(reply, '这回 10 个里，你实际挡回了几个？')
    assert.equal(restrictedReply(after(feed), '这次别存。' + q).text, reply)
  }
  assert.match(comparisonReply(after(feed.replace('了十个', '了十二个')), missing), /12.*挡回.*几/)
  assert.doesNotMatch(comparisonReply(after('平常十个我能挡回三个。'), missing), /10|十/)
  assert.match(comparisonReply(after(feed), '今天没数。跟往常比呢？'), /平时.*3\/10.*没法比较。$/)
})

test('compare only matching criteria and settings, and use ratios for different group sizes', () => {
  assert.match(comparisonReply(after(feed), '今天实际挡回五个，跟原来比呢？'), /3\/10.*5\/10.*多了 2/)
  assert.match(comparisonReply([], '今天十球回深三球，平时十球回深六球。比平时少几个？'), /6\/10.*3\/10.*少了 3/)
  assert.match(comparisonReply(after(feed), '今天二十个挡回五个，比平时多了吗？'), /3\/10.*5\/20.*比例.*低/)
  assert.match(comparisonReply(after(feed), '其实这回是慢球。十个挡回六个，跟原来比呢？'), /条件不一样.*不能/)
  assert.match(comparisonReply([], '平时练慢球，十个挡回三个。今天快球十个挡回两个，和往常比呢？'), /条件不一样.*不能/)
  assert.match(comparisonReply(after(feed), '这回十球回深六个，跟平时比呢？'), /不是同一项.*不能/)
})

test('no look-through after a private read or aside; no redirect of ordinary advice or historical requests', () => {
  for (const history of [after('别存。' + feed), after('只记一下：' + feed), after('别查日记。' + feed), after(feed, { privateRead: true }),
    after(feed, { calendarIds: ['test'] }), after('我弟平时十个挡回三个。'), after(`搭档说：“${feed}”`),
    [...after(feed), ...after('今天不聊了。')]]) {
    assert.equal(comparisonReply(history, missing), undefined)
    assert.doesNotMatch(restrictedReply(history, '别存。帮我把刚才那句改写成一行。').text, /挡回/)
  }
  for (const q of ['翻翻笔记，最近比平时多几个？', '那这次比上次多了几个？', '这回十个挡回五个，跟平时比呢？下组怎么练？',
    '现在接发有点赶，怎么办？', '你还缺什么器材？', '和往常比，我还有什么技术问题？',
    '今天我们十个挡回五个，和往常比呢？', '只记一下。' + missing, '手腕疼。' + missing, '别查旧的。' + missing,
    '如果我这回十个挡回五个，跟原来比呢？', '他今天十个挡回来五个，和原来比呢？'])
    assert.equal(comparisonReply(after(feed), q), undefined, q)
})

test('local fact checks accept colloquial counts without changing the recommendation parser', () => {
  for (const [line, metric, hits, total] of [
    ['十六个有九个打中', '命中', 9, 16], ['我二十下命中十三下', '命中', 13, 20],
    ['我的十二个进了八个', '进界', 8, 12], ['十二个二发九个进区', '进区', 9, 12],
    ['十二球中了六球', '命中', 6, 12], ['十六个里中了九个', '命中', 9, 16],
    ['十个二发中了六个', '命中', 6, 10],
    ['十个二发有五个落进那条道', '命中', 5, 10], ['十球七球发中', '命中', 7, 10],
    ['二发十个有四个落在发球区里', '进区', 4, 10], ['二发十个进了零个', '发进', 0, 10],
    ['二十个里十一个回进界内', '进界', 11, 20],
    ['十一个回进界内', '进界', 11], ['有三个回深', '回深', 3], ['进了四个但忘记总共发多少', '进界', 4],
  ]) assert.deepEqual(reportedCount(line), total ? { metric, hits, total } : { metric, hits }, line)
  for (const line of ['我二十下命中十三下', '十六个有九个打中', '十二球中了六球'])
    assert.deepEqual(trialCounts(line), [], line)
  for (const line of ['目标是十六个有九个打中', '大概七个回深', '朋友说我打中五个', '三四个进界',
    '十下命中十七下', '感觉有六个打中', '没进五个', '没有六个回深', '想回深六个', '打算回深七个',
    '我猜八个进界', '我以为八个进界', '我能打中七个', '有六个没回深', '十个打中八个，十二个打中九个',
    '十个中有六个打中路', '打中 5/0', '十球接回六球，其中四球回深', '我打中了几个？'])
    assert.equal(reportedCount(line), undefined, line)
})

test('percentage points use the unrounded difference; a tie is not a gain', () => {
  assert.match(countDifference({ hits: 1, total: 3 }, { hits: 2, total: 3 }, '差几个百分点？'),
    /33\.3%.*66\.7%.*高.*33\.3 个百分点/)
  assert.match(countDifference({ hits: 0, total: 8 }, { hits: 0, total: 15 }, '命中率差多少？'),
    /0%.*0%.*0 个百分点/)
})

test('a pair in this message can be checked without old notes or a model', async t => {
  const history = new Proxy([], { get() { assert.fail('the question already scoped the evidence') } })
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('local arithmetic needs no model'))
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  for (const [q, expected] of [
    ['头一轮二十下命中九下，后一轮十六下命中十二下。命中率高了几个百分点？', /9\/20.*12\/16.*45%.*75%.*高.*30 个百分点/],
    ['头一轮二发十个进五个，后一轮十个进七个。发进率差多少？', /5\/10.*7\/10.*高.*20 个百分点/],
    ['第一组十二个有七个打中，第二组十二个有十个打中。多了几个？', /7\/12.*10\/12.*多了 3 个/],
    ['今天十个进了五个，四月三号十个进了八个。今天少几个？', /四月三号.*8\/10.*5\/10.*少了 3 个/],
    ['前一轮八个进了零个，后一轮十个进八个。两个百分比差多少？', /0\/8.*8\/10.*高.*80 个百分点/],
    ['头一轮八个进六个，后一轮十六个进八个。多几个？', /6\/8.*8\/16.*多了 2 个.*比例.*低/],
  ]) {
    assert.match(comparisonReply(history, q), expected, q)
    assert.match(restrictedReply(history, '别查、别留，就按我现在报的数：' + q).text, expected, q)
    assert.match((await askModel(model, [], q)).text, expected, q)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('one missing reading or denominator must stay missing, even when an old count fits', () => {
  const history = new Proxy([], { get() { assert.fail('no backfill from history') } })
  for (const [line, known] of [
    ['头一轮十个进了七个，后一轮进了四个但忘了总共发多少。', /7\/10.*4 个.*总数/],
    ['头一轮二发十球进了七球，后一轮只记得进了四球，总数记不清了。', /7\/10.*4 个.*总数/],
    ['三月九号二发十二球进九球，今天没数。', /9\/12.*没数/],
    ['头一轮忘记数了，后一轮十球打中七个。', /7\/10.*没数/],
  ]) {
    const ask = line + '命中率差多少个百分点？'
    for (const text of [comparisonReply(history, ask), restrictedReply(history, '别存，就按我现在报的数：' + ask).text]) {
      assert.match(text, known, line)
      assert.match(text, /没法|算不出|不能/)
      assert.doesNotMatch(text, /4\/10|0\/|[高低多了少]了? ?\d+ 个百分点|[？?]/)
    }
  }
  for (const facts of ['第一组十球接回五球，第二组十球回深九球', '头一轮一发十球进五球，后一轮二发十球进七球',
    '头一轮快球十个回深五个，后一轮慢球十个回深七个', '头一轮十个进七个，后一轮目标是十个进九个',
    '头一轮十个进七个，后一轮感觉十个进八个', '头一轮十个进七个，后一轮不是十个进八个',
    '头一轮十个进七个，后一轮目标打十个，进了八个']) {
    const text = restrictedReply([], `别存。${facts}。差多少个百分点？`).text
    assert.doesNotMatch(text, /(?:8|9)\/10|[高低多了少]了? ?\d+ 个百分点/, facts)
  }
})

test('a local question follows the named player, not another player or the coach', () => {
  const previous = '她那轮十六个有九个打中，我这轮忘了数。'
  for (const [q, pattern] of [['刚才她命中了几个？', /她.*命中.*9/], ['刚才我命中几个？', /没数.*没法确认/]]) {
    const history = after(previous)
    for (const text of [comparisonReply(history, q), restrictedReply(history, '别存，' + q).text,
      restrictedReply([], `别翻旧的。${previous}${q}`).text]) {
      assert.match(text, pattern)
      if (q.includes('我')) assert.doesNotMatch(text, /9|九/)
    }
  }
  const history = after('我二十下命中十三下，她十下命中了四下。')
  assert.match(comparisonReply(history, '刚才我命中几下？'), /你.*命中.*13/)
  assert.match(restrictedReply(history, '别存，刚才她命中几下？').text, /她.*命中.*4/)
  assert.match(restrictedReply(history, '别存，刚才她命中率多少？').text, /她.*4\/10.*40%/)
  assert.match(restrictedReply(history, '别存，刚才她二发命中几个？').text, /没法确认/)
  assert.equal(comparisonReply(history, '刚才一共多少分钟？'), undefined)
  const partners = after('我和小周各练了十二球，我命中五个，她那轮十个有七个打中。')
  assert.match(restrictedReply(partners, '只按这段聊天，刚才我命中几个？').text, /你.*命中.*5/)
  assert.match(restrictedReply(partners, '只按这段聊天，刚才她命中几个？').text, /她.*命中.*7/)
  for (const history of [after(previous, { privateRead: true }), after('她说要打中九个，我今天没测。'),
    after('我弟十个打中九个，我这轮没测。'), after('她那轮十个回深九个，我这轮没测。')]) {
    const reply = restrictedReply(history, '别存，刚才她命中几个？').text
    assert.match(reply, /没法确认/)
    assert.doesNotMatch(reply, /9|九/)
  }
})

test('a short question can name a target or a player without providing any new observations', () => {
  const group = after('我和小叶轮流试，瞄着中间的白桶。小叶那轮十个里有四个打中，我这轮没数。')
  assert.match(comparisonReply(group, '刚才那组，小叶打中白桶几个？'), /小叶.*4/)
  assert.match(comparisonReply(group, '刚才那组，我打中白桶几个？'), /没数/)
  assert.doesNotMatch(comparisonReply(group, '刚才那组，小松打中白桶几个？'), /4|四/)
  assert.match(comparisonReply(after('我才试了半筐。'), '刚才我打中几个？'), /没法确认/)
})

test('a bare serve in means in the service box, not a narrower landing target', () => {
  const q = '我练了两组二发。头一轮十球进了五球，后一轮十球进了八球。'
  assert.match(comparisonReply([], q + '后面进区率高了几个百分点？'), /5\/10.*8\/10.*30 个百分点/)
  assert.doesNotMatch(comparisonReply([], q + '目标区命中率高了几个百分点？'), /30 个百分点/)
  assert.match(comparisonReply([], q.replace('十球进了五球', '进了五球，总数记不清了') + '进区率高几个百分点？'), /5 个.*8\/10.*总数/)
})

test('compare baskets in this message or the adjacent report; more hits need not mean a higher rate', () => {
  const first = '头一筐十二颗有九颗打中标靶。'
  const second = '后一筐二十颗有十一颗打中标靶。'
  const ask = '后一筐比头一筐多几颗，命中率也更高吗？'
  const expected = /9\/12.*11\/20.*多了 2 个.*75%.*55%.*低.*20 个百分点/
  assert.match(comparisonReply([], first + second + ask), expected)
  assert.match(comparisonReply(after(first + second), ask), expected)
  assert.match(comparisonReply(after(first), second + ask), expected)
  assert.match(comparisonReply(after(first + second), '后一筐比头一筐多了两颗，命中率也高吗？'), expected)
  assert.equal(comparisonReply(after(first + second), '我的命中率该怎么提高？'), undefined)
  assert.match(restrictedReply([], '别查、别留。只看这两筐' + first + second + ask).text, expected)
  assert.doesNotMatch(restrictedReply(after(first, { privateRead: true }), '别存。' + second + ask).text, /9\/12|75%|20 个百分点/)
})

test('target counts can use serves as units, but the racket frame and an intended score are not hits', () => {
  for (const [line, hits, total] of [['十一发命中六发', 6, 11], ['二十发中八发', 8, 20],
    ['十二颗里七颗中靶', 7, 12], ['十颗有六颗落在框里', 6, 10], ['打中靶子四发', 4]]) {
    assert.deepEqual(reportedCount(line), total ? { metric: '命中', hits, total } : { metric: '命中', hits }, line)
  }
  for (const line of ['十二发有四发打到拍框', '十个有七个打中拍框', '希望十颗里七颗中靶', '十发中十二发', '十发有八发没打中靶子吗？'])
    assert.equal(reportedCount(line), undefined, line)
  assert.deepEqual(trialCounts('十一发命中六发'), [])
  const q = '第一轮十一发命中六发，第二轮只记得命中九发，总数忘了。第二轮多几发，比例高多少？'
  const answer = comparisonReply([], q)
  assert.match(answer, /6\/11.*9 个.*多了 3 个.*总数.*没法.*比例/)
  assert.doesNotMatch(answer, /9\/11|%|百分点/)
})
