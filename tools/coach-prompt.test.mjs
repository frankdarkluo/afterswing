import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, google, localBase, localModel } from '../core/coaching/api.ts'
import { publicCards, shortlist } from '../core/coaching/library.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { chosenOption, cueFollowUp } from '../core/coaching/questions.ts'
import { beforeDrill, lessonLimit, writingTask } from '../core/feedback/intent.mjs'
import { diaryReply } from '../core/memory/diary.ts'
import { coachInput, notebookAdvice, personalReply } from '../core/memory/recall.ts'
import { trials } from './coach-prompt-eval.mjs'

const local = { provider: 'local', base: localBase, model: localModel }
const providers = [local, { provider: 'compatible', base: 'https://example.com/v1', model: 'fixture' },
  { provider: 'gemini', base: google, model: 'gemini-fixture' }]
const connection = settings => ({ ...settings, key: 'synthetic-only', enabled: true })
const recall = { facts: { goal: '合成目标', hand: '左手' }, hints: [], ratings: [], changes: [] }
const thread = (question, text, details = {}) => [{ role: 'user', text: question }, { role: 'assistant', text, ...details }]

function requests(t) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const { messages, systemInstruction, contents } = JSON.parse(init.body)
    calls.push({ system: systemInstruction?.parts[0].text ?? messages[0].content, body: init.body })
    const text = '{"text":"先看这一球。","cardId":"sv-20"}'
    return Response.json(contents ? { candidates: [{ content: { parts: [{ text }] } }] }
      : { choices: [{ message: { content: text } }] })
  })
  return calls
}

test('the current speaker and the last request win over a prior drill or change of mind', () => {
  for (const q of ['我搭档二发连着双误，跟我有关系吗？', '我搭档说自己反手老下网，怎么练？',
    '他反手总慢半拍，能给点建议吗？', '我该怎么帮他练二发？', '今天对手连送三次双误。',
    '帮我朋友问，二发双误怎么练？', '我朋友最近二发双误该怎么练？']) {
    assert.equal(lessonLimit(q), 'other', q)
    assert.deepEqual(coachInput(recall, [], q), { cards: [], summary: undefined })
    assert.ok(!notebookAdvice(q, []).lesson)
  }
  assert.equal(coachInput(recall, [], '对手发球很快，我接一发来不及，怎么借力挡回去？').cards[0]?.id, 'rt-01')
  assert.equal(coachInput(recall, [], '对手发球很快，我接他一发来不及，怎么借力挡回去？').cards[0]?.id, 'rt-01')
  for (const q of ['对手发球太快，我接发要怎么练？', '我和搭档对拉，我反手慢半拍。', '我刚才只是想吐槽，但现在想练反手接深球，怎么练？',
    '我不是只想吐槽，今天双反慢半拍，怎么练？', '上周没场地，今天能上场了，二发双误怎么练？']) {
    assert.equal(beforeDrill(q), null, q)
    assert.equal(lessonLimit(q), undefined, q)
    assert.ok(coachInput(recall, [], q).cards.length, q)
  }
  assert.equal(coachInput(recall, [], '二发不敢挥是我搭档，这次是我抛球总偏，给我来个练习。').cards[0]?.id, 'sv-01')
  const prior = thread('正手遇快球来不及，怎么办？', '先转肩。', { cardId: 'fh-05' })
  const { cards } = coachInput(recall, prior, '刚看了回放，是我站得太近，不是转肩晚，换一组。')
  assert.equal(cards[0]?.id, 'fh-03')
  assert.ok(!cards.some(c => c.id === 'fh-05'))
})

test('a request to listen or not reference a profile stays on device, even for a connected model', async (t) => {
  const calls = requests(t)
  for (const q of ['这两次反手老是跟不上，你就听我说说吧。', '输得有点难受，让我先说完。'])
    assert.match((await askModel(connection(local), [], q)).text, /我在听/)
  assert.equal((await askModel(connection(local), [], '就先这样，回头聊。')).text, '好，回头聊。')
  assert.equal(beforeDrill('我先这样练，接下来正手怎么练？'), null)
  for (const q of ['别把我的个人资料发给模型，正手下网怎么办？', '不用我的训练数据，二发双误怎么练？',
    '今天不要用历史数据，我的目标是什么？', '不要访问我的训练记录，网前截击怎么练？',
    '不要给模型传我的训练记录，二发双误怎么练？', '不能把我的记录发给模型，二发双误怎么练？',
    '别跟模型共享我的训练记录，网前截击怎么练？']) {
    assert.match(diaryReply([], '2026-12-20', q), /这次不查/)
    assert.deepEqual(coachInput(recall, [], q), { cards: [], summary: undefined })
    assert.ok(!personalReply(recall, [], q)?.includes(recall.facts.goal))
    assert.match((await askModel(connection(local), [], q, undefined, [], undefined, recall.facts)).text, /这次不查/)
  }
  assert.equal(calls.length, 0)
})

test('sharing a good moment or asking for a break never turns into a movement test or homework', async t => {
  const calls = requests(t)
  const share = '决胜盘我终于敢截击了！我俩笑得直不起腰。先不复盘，就想跟你分享一下。'
  const rest = '散场了还有点难过。能让我先丧一会儿吗？'
  for (const [q, response] of [[share, /决胜盘.*截击.*笑/], [rest, /我在听/]]) {
    const reply = await askModel(connection(local), [], q)
    assert.match(reply.text, response)
    assert.doesNotMatch(reply.text, /受限|怎么练|技术|下次|[?？]/)
    assert.deepEqual(shortlist(publicCards, [], q), [])
    assert.equal(notebookAdvice(q, []).reply, reply.text)
  }
  assert.equal(calls.length, 0)
  assert.ok(beforeDrill('我俩笑得直不起腰，但我现在腰好痛。').safety)
  assert.match(beforeDrill('刚才大家都在笑，后来我真的直不起腰。').text, /受限/)
  assert.equal(beforeDrill('刚才就想分享一下，不过现在我想练发球。'), null)
})

test('drafts keep the voice and addressee without fetching or claiming to store a note', async t => {
  const calls = requests(t)
  const past = thread('旧球记仅供本机查阅', '私下读过的内容', { privateRead: true })
  for (const [q, pattern] of [
    ['帮我用我的口气写一句球记呗，决胜盘输了很憋屈。', /第一人称球记/],
    ['双打又抢到一块，替我跟搭档说一句，别给建议。', /直接对搭档说/],
  ]) {
    assert.equal(beforeDrill(q), null)
    for (const provider of providers) {
      const n = calls.length
      const reply = await askModel(connection(provider), past, q, undefined, publicCards.slice(0, 1), undefined, recall.facts)
      assert.equal(calls.length, n + 1)
      assert.equal(reply.cardId, undefined)
      assert.match(calls[n].system, pattern)
      assert.match(calls[n].system, /不声称已保存或发送/)
      assert.doesNotMatch(calls[n].system, /决胜盘|抢到一块/)
      assert.ok(calls[n].body.includes(q))
      assert.doesNotMatch(calls[n].body, /旧球记|私下读过|合成目标|cards/)
    }
  }
  assert.equal(writingTask('把这事记成一句。'), 'note')
  assert.equal(writingTask('帮我拟一句发给队友的话。'), 'partner')
  for (const q of ['不用给我写球记，听我说说。', '我跟他说了一句。', '写完日记了，发球怎么练？', '给我写一句上场默念的口令。'])
    assert.equal(writingTask(q), undefined, q)
  assert.ok(beforeDrill('写一句自己的球记，我的肩膀疼。').safety)
  const n = calls.length
  for (const q of ['帮我写一句球记。算了，只想吐槽。', '帮我写一句球记，这次别留存。', '只记一句：帮我写一句球记。'])
    assert.ok((await askModel(connection(local), [], q)).acknowledged, q)
  assert.equal(calls.length, n)
})

test('a new objection supersedes contrary praise on the wire, without changing saved feedback', async t => {
  const calls = requests(t)
  const memory = { helpful: ['曾经有用的旧练法'], frequency: '每周 1 次' }
  const refusal = '二发这组别再让我瞄中间了，不管用。'
  for (const provider of providers) {
    await askModel(connection(provider), [], refusal, undefined, [], undefined, memory)
    assert.doesNotMatch(calls.at(-1).body, /曾经有用的旧练法/)
    assert.match(calls.at(-1).body, /每周 1 次/)
    await askModel(connection(provider), [], '以前那组怎么样？', undefined, [], undefined, memory)
    assert.match(calls.at(-1).body, /曾经有用的旧练法/)
  }
  assert.equal(shortlist(publicCards, [], '反手截击时，空手应该放哪儿？')[0]?.id, 'vo-08')
  assert.equal(shortlist(publicCards, [], '不是慢球，是快球，反手截击拍面不稳。')[0]?.offerContext, '反手 · 快球 · 稳定性')
})

test('the next turn cannot inherit someone else’s stroke, rating or profile', async t => {
  const calls = requests(t)
  const past = thread('我搭档最近二发双误怎么练？', '这段是朋友的。')
  assert.equal(coachInput(undefined, past, '那我怎么练？').cards.length, 0)
  const who = '刚才双误的是谁？'
  assert.match(localAdvice([], who, past).text, /搭档/)
  assert.match(localAdvice([], who, thread('对手刚才双误了。', '好。')).text, /对手/)
  for (const prev of ['不是我搭档双误。', '我搭档双误，对手也双误。', '搭档说我双误。', '我搭档反手打短了。'])
    assert.match(localAdvice([], who, thread(prev, '好。')).text, /说不准/)
  for (const provider of providers) {
    const n = calls.length
    const answer = await askModel(connection(provider), past, who, undefined, [], undefined, recall.facts)
    assert.match(answer.text, /搭档/)
    assert.equal(calls.length, n)
    await askModel(connection(provider), past, '正手怎么练？')
    assert.doesNotMatch(calls.at(-1).body, /我搭档最近|这段是朋友的/)
  }
})

test('a local acknowledgement stays private on the next model turn, even over loopback', async t => {
  const calls = requests(t)
  const exchange = thread('二发出界，是偏出侧线。', '先不追边线。', { acknowledged: true })
  const rating = '刚才这个练习，没帮助。'
  const rated = [...thread('双反遇深球', '先转肩。', { cardId: 'bh-02' }), ...thread(rating, '本地回执', { acknowledged: true })]
  for (const provider of providers) {
    await askModel(connection(provider), exchange, '正手怎么练？')
    assert.doesNotMatch(calls.at(-1).body, /偏出侧线|先不追边线/)
    await askModel(connection(provider), rated, '发球怎么练？')
    assert.equal(calls.at(-1).body.includes(rating), provider === local)
    assert.doesNotMatch(calls.at(-1).body, /本地回执|先转肩。/)
  }
})

test('an explanation keeps the original question and closed observation, not private turns or a drill', async t => {
  const calls = requests(t)
  const history = [...thread('以后我说炸虾就是打到拍框。', '本地解释甲。'),
    ...thread('上回训练怎么调的？', '本地材料乙。', { insight: {} })]
  const q = '我接快一发，想回深。缩短引拍后回深了 6/10，另几个挂网了，为什么？'
  const card = publicCards.find(c => c.id === 'sv-20')
  for (const provider of providers) {
    const answer = await askModel(connection(provider), history, q, undefined, [card])
    const { body, system } = calls.at(-1)
    const { messages, contents } = JSON.parse(body)
    const input = contents?.[0].parts[0].text ?? messages.at(-1).content
    assert.equal(provider === local ? input : JSON.parse(input).question, q)
    assert.match(system, /口语提示：下网.*本轮自述：接快一发.*缩短引拍.*想改善回深.*观察到回深 6\/10.*不推断因果/)
    assert.doesNotMatch(body, /炸虾|本地解释甲|上回训练|本地材料乙|sv-20|二发不敢挥/)
    assert.equal(answer.cardId, undefined)
  }
  assert.equal(calls.length, providers.length)
})

test('recall a serve result from the player’s last statement, not the other serve, another set or a guess', async t => {
  const calls = requests(t)
  const q = '我刚才说首盘二发是打长了还是下网了？'
  const note = '第一盘一发都发长了，二发失误两次，都挂网了。'
  const reply = history => localAdvice([], q, history)
  const known = thread(note, '先分开看。')
  assert.match(reply(known).text, /二发.*下网/)
  assert.match(localAdvice([], '我刚说第一盘一发落在哪儿来着？', known).text, /一发.*长/)
  assert.match(reply(thread('第1盘二发出了侧线，一发下网。', '好。')).text, /二发.*侧线/)
  for (const history of [
    [], thread('第一盘一发都过了底线。二发失误两次，忘了记怎么丢的。', '我猜是挂网。'),
    thread('第一盘二发没下网。', '好。'), thread('第一盘二发有的下网，有的发长了。', '好。'),
    thread('第一盘我二发进了，第三拍下网了。', '好。'), thread('首盘我二发差点挂网。', '好。'),
    thread('第一盘二发下网，第二盘二发发长。', '好。'), thread('第二盘二发挂网了。', '好。'),
    thread('第一盘二发好像下网了。', '好。'), thread('第一盘接二发下网了。', '好。'),
    thread('第一盘对手的二发下网了。', '好。'), thread('只记一句：' + note, '好。'),
    thread('别查笔记。' + note, '好。'), thread(note, '本地', { acknowledged: true }),
    thread(note, '查阅', { privateRead: true }), thread(note, '本地', { onDevice: true }),
    [...known, ...thread('咱们说说截击。', '好。')],
  ]) {
    const answer = reply(history)
    assert.match(answer.text, /说不准|没说清|不能确定/, JSON.stringify(history))
    assert.doesNotMatch(answer.text, /下网|挂网|底线|发长/)
    assert.equal(answer.cardId, undefined)
  }
  assert.deepEqual(coachInput(recall, known, q), { cards: [], summary: undefined })
  assert.deepEqual(shortlist(publicCards, known, q), [])
  assert.match(localAdvice([], '刚才说第一局二发是怎么丢的来着？', thread('第二局二发打长了。', '好。')).text, /不能确定/)
  for (const provider of providers) {
    const n = calls.length
    const answer = await askModel(connection(provider), known, q, undefined, [], undefined, recall.facts)
    assert.deepEqual(answer, reply(known))
    assert.equal(calls.length, n)
    await askModel(connection(provider), [...known, ...thread(q, answer.text, answer)], '高压怎么练？')
    assert.doesNotMatch(calls.at(-1).body, /刚才说|首盘/)
  }
  assert.ok((await askModel(connection(local), known, q + '现在手腕疼。')).safety)
  for (const text of ['二发下网了怎么练？', '刚才二发下网了，下一球怎么改？', '我刚说要练二发，怎么减少下网？',
    '我记得二发下网了。', '我刚说二发挂网了，该怎么办？', '我刚说二发下网，为什么啊？']) {
    const n = calls.length
    await askModel(connection(local), known, text)
    assert.equal(calls.length, n + 1)
  }
})

test('a receiving-side lookup uses only the allowed grip, never sends the lookup or invents a vote', async t => {
  const calls = requests(t)
  const q = '接发球往我右侧来，练哪边？怎么练？'
  const memory = { ...recall, facts: { ...recall.facts, backhand: '双反' } }
  const localText = personalReply(memory, [], q)
  assert.match(localText, /左手.*反手.*双反/)
  assert.match(personalReply(undefined, [], q), /右手.*正手.*左手.*反手/)
  assert.doesNotMatch(personalReply(undefined, [], q), /双反/)
  assert.equal(personalReply(memory, [], '别查我的档案，' + q), undefined)
  assert.equal(personalReply(memory, [], '只记一下：' + q), undefined)
  assert.doesNotMatch(personalReply(memory, [], q, '先问真人教练'), /3|中路/)
  assert.doesNotMatch(personalReply(memory, [], q, undefined, '不带拍'), /3|中路/)
  const veto = card => ({ ...memory, hints: [{ kind: 'corrected', at: '2026-12-17', card, tags: [], permanent: true }] })
  assert.equal(personalReply(veto('sv-01'), [], q), localText)
  assert.doesNotMatch(personalReply(veto('rt-01'), [], q), /3|中路/)
  for (const provider of providers) {
    const n = calls.length
    const direct = await askModel(connection(provider), [], q, undefined, [], undefined, memory.facts)
    assert.deepEqual(direct, { acknowledged: true, text: localText, options: [] })
    assert.equal((await askModel(connection(provider), [], '手腕疼，' + q)).safety, true)
    const veto = { ...memory.facts, corrected: ['不要再要求我挡到中路'] }
    assert.doesNotMatch((await askModel(connection(provider), [], q, undefined, [], undefined, veto)).text, /3|中路/)
    assert.equal(calls.length, n)
    await askModel(connection(provider), thread(q, localText, { acknowledged: true }), '放小球怎么练？')
    assert.equal(calls.length, n + 1)
    assert.doesNotMatch(calls.at(-1).body, /往我右侧|左手持拍|双反/)
  }
})

test('only an unqualified cue follows the visible trial', () => {
  for (const q of ['上场我只记一句，记啥？', '这组该记住哪一句？', '那，给我一句口令。', '提醒我一句',
    '场上我只记一句，记啥？', '我在场上就想记一个提示，记什么？', '上场了我该记什么？'])
    assert.ok(cueFollowUp(q), q)
  for (const q of ['那二发呢，给我一句口令', '我只记一句：今天二发稳了。', '想问问我的搭档该记什么？', '这组没帮助，记啥？'])
    assert.equal(cueFollowUp(q), false, q)
})

test('spoken choices use the last visible options as data, never instructions or extra requests', async t => {
  const calls = requests(t)
  const choices = ['慢球', '快球']
  const messages = thread('正手总打短。', '哪种来球？', { options: choices })
  const q = '第一种，不对，是第二种。下一拍怎么试？'
  assert.equal(chosenOption(messages[1], q), choices[1])
  assert.equal(chosenOption(messages[1], '我选 A。'), choices[0])
  for (const answer of ['第二个球', 'B，不对。', '第一种还是第二种？', '不是第一个。', 'C', '先聊别的。'])
    assert.equal(chosenOption(messages[1], answer), undefined, answer)
  const reply = await askModel(connection(local), messages, q, undefined, shortlist(publicCards, messages, q))
  assert.equal(reply.cardId, undefined)
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0].system, /快球/)
  const user = i => JSON.parse(calls[i].body).messages.at(-1).content
  assert.deepEqual(JSON.parse(user(0)), { choice: choices[1], question: q })
  await askModel(connection(local), [messages[0], { ...messages[1], acknowledged: true }], q)
  assert.equal(user(1), q)
  const hidden = thread('不要参考我的训练记录。', '私有', { options: choices })
  await askModel(connection(local), hidden, q)
  assert.equal(user(2), q)
  assert.doesNotMatch(calls[2].body, /私有|快球|训练记录/)
  await askModel(connection(local), [], q)
  assert.equal(calls[3].body, calls[2].body)
  assert.equal(calls[3].body, calls[1].body)
})

test('a tap and a spoken choice put the same observation ahead of the stroke card', async t => {
  const calls = requests(t)
  const options = ['球没过网', '球出了底线', '拍子还没准备好']
  const history = thread('接发总回不进场。', '最常见的是哪一种？', { options })
  for (const [i, rule] of [/网带上方/, /发球线和底线之间/, /提前转肩/].entries()) {
    for (const q of [options[i], `我选第${i + 1}种，接下来试什么？`]) {
      const result = await askModel(connection(local), history, q, undefined, shortlist(publicCards, history, q))
      const { system, body } = calls.at(-1)
      assert.match(system, rule)
      assert.equal(JSON.parse(JSON.parse(body).messages.at(-1).content).choice, options[i])
      assert.ok(!result.cardId)
    }
  }
  assert.equal(calls.length, 6)
  const serve = thread('一发没进。', '是哪一种？', { options })
  await askModel(connection(local), serve, '第二种')
  assert.doesNotMatch(calls.at(-1).system, /发球线和底线之间/)
})

test('match the phase of play, available time and latest observation before repeating a drill', async t => {
  const calls = requests(t)
  const net = thread('对面在我上网后总打脚下。', '球弹起来了还是直接拦的？')
  const contact = thread('我猜正手打晚了。', '从侧面看碰球在哪儿？')
  const roles = thread('今天陪初学的朋友对拉。', '好。')
  for (const [q, history, memory, rule] of [
    ['追上了对手放的短球，救完球往哪走？', [], undefined, /回球.*封角/],
    ['没等它落地，我的反手那球很低，怎么送过去？', net, undefined, /低截击.*向前上方/],
    ['旁边人说我往前够得太远了，还要往前吗？', contact, undefined, /距离.*别.*够/],
    ['刚看了录像，球都到了身后才碰到，还需要提早吗？', contact, undefined, /提早.*身前/],
    ['正手总是打两三拍就断，也说不清哪有问题，能带我捋捋吗？', [], undefined, /只问.*不.*练习/],
    ['要睡了，明天比赛有点紧张，能鼓励我一句吗？', [], undefined, /鼓励.*不.*问/],
    ['比赛前还有一分钟，怎么练二发？', [], undefined, /一两球/],
    ['就剩一刻钟了，我一加力他就接不住，怎么打？', roles, { goal: '合成抢攻目标' }, /轻.*来回/],
    ['按平常的次数，这周接发练习时间怎么分？', [], { goal: '合成接发目标', frequency: '每周三次' }, /frequency.*目标/],
  ]) {
    const n = calls.length
    const answer = await askModel(connection(local), history, q, undefined, shortlist(publicCards, history, q), undefined, memory)
    assert.equal(calls.length, n + 1, q)
    assert.equal(answer.cardId, undefined, q)
    assert.match(calls.at(-1).system, rule, q)
    assert.doesNotMatch(calls.at(-1).system, /合成|每周三次|教练原话|旁边人说/)
  }
  const q = '没等它落地，我的反手那球很低，怎么送过去？'
  await askModel(connection(local), [net[0], { ...net[1], acknowledged: true }], q)
  assert.doesNotMatch(calls.at(-1).system, /低截击/)
})

test('a decision about an old cue distinguishes recent trouble and recent support', async t => {
  const calls = requests(t)
  const memory = { helpful: ['合成节奏口令'], ineffective: ['已失效的备用练法'] }
  for (const [experience, rule] of [['越打越乱', /先停/], ['顺了不少', /保留/]]) {
    const q = `最近两回用以前那句口令，我正手${experience}。比赛时还用它吗？`
    const answer = await askModel(connection(local), [], q, undefined, shortlist(publicCards, [], q), undefined, memory)
    assert.ok(!answer.cardId)
    assert.match(calls.at(-1).system, rule)
    assert.doesNotMatch(calls.at(-1).system, /合成节奏口令|已失效的备用练法|教练原话/)
    assert.deepEqual(JSON.parse(JSON.parse(calls.at(-1).body).messages.at(-1).content), { memory, question: q })
  }
})

test('a cooperative drill follows the player’s role in the point, not the first topic mentioned', async t => {
  const calls = requests(t)
  const doubles = thread('双打对面接发特别快。', '你们发球吗？')
  const options = ['沿边线穿过我', '一起抢中路', '被人挑过头顶']
  const menu = thread('双打上网后，我和搭档老是跑反。', '具体哪种情况？', { options })
  const returning = thread('接他二发很难回到界内。', '多数是哪种情况？', { options: ['球没过网', '球出了底线'] })
  for (const [history, q, cue] of [
    [[], '热身没事。比赛我发完球，他接回来我反手就打长，球友怎么配合？', /你发.*球友接.*下一拍/],
    [[], '热身反手能拉。换成他发球，我反手接发就长，陪我怎么练？', /球友发.*你接/],
    [[], '对方放小球，我跑去时球已经弹两次了，明天先练什么？', /启动.*第二跳/],
    [[], '被人放短丢了好几分，怎么练？', /追不到.*回不好/],
    [doubles, '对，轮到我们发，对面回得很快，我怎么办？', /你.*发球.*网前.*？/],
    [doubles, '是我们发。我在网前，对面回得很快，我怎么办？', /网前.*短挡/],
    [menu, '最下边那个，怎么分工？', /搭档.*追.*补/],
    [menu, '最上面那个，怎么分工？', /守.*边线.*中路/],
    [returning, '第一种，我接下来该怎么调？', /回球.*过网留余量/],
    [returning, '我选最后一个。', /发球线和底线之间/],
  ]) {
    const n = calls.length
    const answer = await askModel(connection(local), history, q, undefined, shortlist(publicCards, history, q))
    assert.equal(calls.length, n + 1, q)
    assert.match(calls.at(-1).system, cue, q)
    assert.ok(!answer.cardId)
  }
})

test('responding to a drop shot does not coach the opponent or carry private context', async t => {
  const calls = requests(t)
  const prior = thread('合成私人过往', '先别着急。')
  const q = '对方放小球，我每次都赶不上，怎么练？'
  await askModel(connection(local), prior, q, undefined, [], undefined, recall.facts)
  assert.doesNotMatch(calls[0].body, /合成私人过往|合成目标|左手/)
  for (const answer of [localAdvice([], q).text, notebookAdvice(q, []).reply]) assert.match(answer, /启动.*第二跳/)
  for (const text of ['替朋友问，被人放短了追不上怎么练？', '他放小球，我不想练跑动，能只解释一下吗？',
    '对方放小球，我总是追不上，但明天没场地怎么练？']) {
    await askModel(connection(local), prior, text)
    assert.doesNotMatch(calls.at(-1).system, /启动.*第二跳|追不到.*回不好/, text)
  }
})

test('a long change of context is not a request to recite the nearest card', async t => {
  const calls = requests(t)
  const prior = thread('网前截击最近总下网。', '慢球还是快球？')
  const q = '慢球没问题，今天同一侧的快球也挡回去了，可是出问题的是下一拍，来不及回位怎么办？'
  const answer = await askModel(connection(local), prior, q, undefined, shortlist(publicCards, prior, q), undefined, recall.facts)
  assert.equal(calls.length, 1)
  assert.match(calls[0].system, /最后这一问.*不重复问.*旧经验/)
  assert.doesNotMatch(calls[0].system, /教练原话|合成目标|同一侧/)
  assert.ok(!answer.cardId)
})

test('a trial count is not a result; a new miss, constraint or correction changes the advice', async t => {
  const calls = requests(t)
  const trial = thread('截击回球老是出底线。', '试着短挡几球，看还会不会出底线。')
  const wall = thread('正手总是被挤。', '可以对墙打，注意和球的距离。')
  const high = { helpful: ['底线反手高球 · 合成后退练习'] }
  const rhythm = { helpful: ['正手斜线 · 合成节奏口令'] }
  const serve = '我之前练反手接发那个方法，今天还用吗？'
  for (const [history, q, memory, cue] of [
    [trial, '刚挡了五球，接着来吗？', undefined, /先问.*结果/],
    [trial, '试了五球，有四球进网了，接着来吗？', undefined, /过网.*余量/],
    [wall, '练习墙还在维修，边上有空地。刚才那招还能练吗？', undefined, /墙.*用不了.*空挥/],
    [wall, '练习墙空出来了，只有十分钟，来得及吗？', undefined, /对墙.*距离/],
    [[], serve, { ineffective: ['反手接发 · 合成无效方法'] }, /没帮.*换/],
    [[], serve, { helpful: ['反手接发 · 合成老办法'] }, /沿用.*helpful/],
    [[], '这次在网前截高球，还照上次那样来吗？', high, /条件不同.*网前/],
    [[], '热身时正手斜线总打得急，怎么稳住？', rhythm, /沿用.*helpful/],
    [[], '热身时正手斜线总打得急，怎么稳住？', { ...rhythm, corrected: ['合成停用口令'] }, /纠正.*换/],
  ]) {
    const n = calls.length
    const answer = await askModel(connection(local), history, q, undefined, shortlist(publicCards, history, q), undefined, memory)
    assert.equal(calls.length, n + 1, q)
    assert.match(calls.at(-1).system, cue, q)
    assert.doesNotMatch(calls.at(-1).system, /合成|教练原话/)
    assert.ok(!answer.cardId)
  }
})

test('a requested reminder outranks an old failure; a change of ownership removes old praise', async t => {
  const calls = requests(t)
  const memory = { helpful: ['练习前拍两下球'], ineffective: ['连续计数'] }
  const reminder = '原来挺有效的发球小习惯是哪一个来着？'
  const answer = await askModel(connection(local), [], reminder, undefined, shortlist(publicCards, [], reminder), undefined, memory)
  assert.ok(!answer.cardId)
  assert.match(calls[0].system, /只复述.*helpful/)
  assert.doesNotMatch(calls[0].system, /拍两下球|连续计数|放慢速度|教练原话/)
  const corrected = '觉得那招好用的是队友，不是我。今天在家怎么练转体？'
  await askModel(connection(local), [], corrected, undefined, [], undefined, memory)
  assert.doesNotMatch(calls[1].body, /练习前拍两下球/)
  assert.deepEqual(memory.helpful, ['练习前拍两下球'])
  await askModel(connection(local), [], '上次好使的那招是啥来着？', undefined, [], undefined, memory)
  assert.match(calls[2].system, /只复述.*helpful/)
  await askModel(connection(local), [], '照之前试过的办法，怎么练？', undefined, [], undefined, memory)
  assert.match(calls[3].system, /当前条件.*helpful/)
  await askModel(connection(local), [], '以前这组不适合了，现在怎么练？', undefined, [], undefined, memory)
  assert.doesNotMatch(calls[4].system, /沿用 helpful/)
})

test('a planning question with a goal leaves room for a complete answer, not a forced drill or follow-up', async t => {
  const calls = requests(t)
  const plan = '这周只有四十分钟，按我的目标怎么分配？'
  await askModel(connection(local), [], plan, undefined, [], undefined, { goal: '截击稳一点' })
  const { system, body } = calls[0]
  assert.match(system, /不是指令.*当前问题.*目标/)
  assert.doesNotMatch(system, /截击稳一点|40字以内|教练原话|放慢速度/)
  assert.match(body, /截击稳一点/)
})

test('a targeted question does not inherit unrelated feedback buttons from the nearest card', async t => {
  const calls = requests(t)
  for (const [q, memory, direction] of [
    ['接发落点帮我选一个。', { goal: '接发先求稳' }, /界内区域/],
    ['正手截击想换个办法。', { ineffective: ['原来的方法'] }, /换个观察点/],
    ['给我喂正手截击要往哪边？', { hand: '左手' }, /持拍手一侧/],
    ['只能用半场，怎么练二发？', undefined, /条件和目标/],
  ]) {
    const reply = await askModel(connection(local), [], q, undefined, shortlist(publicCards, [], q), undefined, memory)
    assert.match(calls.at(-1).system, direction)
    assert.doesNotMatch(calls.at(-1).system, /教练原话|原来的方法|接发先求稳/)
    assert.ok(!reply.cardId)
  }
  assert.equal(calls.length, 4)
})

test('a recap, a recovery step, a time budget and a serving role outrank a generic lesson', async t => {
  const calls = requests(t)
  const roles = thread('我想把开局打得稳点。', '这分轮到谁发？', { options: ['我发球', '我接发'] })
  for (const [q, history, memory, rule] of [
    ['正手截击从六个进到八个，帮我用一句话总结。', [], undefined, /原始数字/],
    ['抛球稳了。发完球看着对面，要怎么动？', [], undefined, /回位.*分腿垫步/],
    ['只有半小时能练，按我的目标练哪一项？', [], { goal: '合成目标' }, /时间.*目标/],
    ['正手容易抢，比赛只记一句，记啥？', [], { helpful: ['经验证的短句'] }, /只复述.*口令/],
    ['我选第一项，想要个稳妥的开局。', roles, undefined, /发球区中间/],
    ['第二个吧，给个稳妥的套路。', roles, undefined, /接发.*中路/],
    ['我接发', roles, undefined, /接发.*中路/],
    ['第二个', roles, undefined, /接发.*中路/],
    ['第一个，想想还是我接发。给个开局。', roles, undefined, /接发.*中路/],
    ['我发球', roles, undefined, /发球区中间/],
    ['发球局最近丢分好快，先改哪？', [], undefined, /双误.*抢接.*下一拍.*？/],
  ]) {
    const n = calls.length
    const answer = await askModel(connection(local), history, q, undefined, shortlist(publicCards, history, q), undefined, memory)
    assert.equal(calls.length, n + 1)
    assert.equal(answer.cardId, undefined)
    const { system } = calls.at(-1)
    assert.match(system, rule, q)
    assert.doesNotMatch(system, /教练原话|经验证的短句|合成目标|六个进到八个/)
  }
  const specific = '发球局丢分好快，先改哪？主要是二发下网双误。'
  await askModel(connection(local), [], specific, undefined, shortlist(publicCards, [], specific))
  assert.doesNotMatch(calls.at(-1).system, /抢接.*下一拍.*？/)
})

test('a doubles positioning question does not give a partner access to the player profile', async t => {
  const calls = requests(t)
  const prior = thread('合成私人过往', '打反手。')
  for (const line of ['直线', '斜线']) {
    const q = `双打搭档发球，我在网前。对面老打${line}，下一分我怎么站？`
    await askModel(connection(local), prior, q, undefined, [], undefined, recall.facts)
    const { system, body } = calls.at(-1)
    assert.doesNotMatch(body, /合成私人过往|合成目标|左手/)
    assert.doesNotMatch(system, /帮别人问|教练原话/)
    assert.match(system, line === '直线' ? /守.*边线/ : /中路/)
    await askModel(connection(local), thread(q, '这一分的站位'), '发球抛球怎么练？', undefined, [], undefined, recall.facts)
    assert.doesNotMatch(calls.at(-1).body, /我在网前|这一分的站位/)
  }
  for (const q of ['双打我在网前，对面没打直线，我怎么站？', '我在网前，搭档发球，对方没挑过我，谁接？',
    '双打，我在网前，搭档也在网前，对面挑过我，谁追球？']) {
    await askModel(connection(local), [], q)
    assert.doesNotMatch(calls.at(-1).system, /守边线|已经过顶|后场的搭档/, q)
  }
})

test('when the contact height is explicit, use one option rather than reciting both', async t => {
  const calls = requests(t)
  for (const height of ['低', '高']) {
    const q = `正手短球，触球点比网带${height}不少，怎么处理？`
    await askModel(connection(local), [], q, undefined, shortlist(publicCards, [], q))
    const { system } = calls.at(-1)
    assert.match(system, height === '低' ? /向上提拉/ : /空当/)
    assert.doesNotMatch(system, height === '低' ? /高于|主动打/ : /低于|提拉/)
  }
})

test('the model is asked to distinguish a change in conditions, a missed session and a new result', async t => {
  const calls = requests(t)
  const memory = { helpful: ['反手 · 慢球 · 喂球 · 合成练法'], frequency: '每周 1 次' }
  for (const [q, rule] of [
    ['今天是比赛快球，上次那招在这里也算验证过了吗？', /条件不同/],
    ['今天也是反手慢球喂球，那招算验证过了吗？', /相同条件/],
    ['之前有两次好评，后来没练。坚持还是换？', /没练.*不/],
    ['后来试了没帮助。坚持还是换？', /最近.*没帮助.*换/],
    ['我一周打几次？别再建议我练那组了。', /frequency.*纠正/],
    ['约好了我练完你就问我一次。已经回答了，别再问了。', /不要.*问/],
  ]) {
    await askModel(connection(local), [], q, undefined, [], undefined, memory)
    const { system } = calls.at(-1)
    assert.match(system, rule, q)
    assert.doesNotMatch(system, /合成练法|每周 1 次/)
  }
})

test('asking to resume a specific stroke right after a safety stop does not restart training', async t => {
  const calls = requests(t)
  const hurt = '我手腕在疼，先停了一会儿。'
  const history = thread(hurt, beforeDrill(hurt).text)
  for (const q of ['那我还能练截击吗？', '我可以继续练二发吗？', '现在练反手行吗？',
    '那还能接发吗？球往我右侧来，练哪边？怎么练？', '那接下来，二发怎么练？']) {
    assert.ok(localAdvice([], q, history).safety, q)
    assert.deepEqual(coachInput(recall, history, q), { cards: [], summary: undefined })
    assert.ok((await askModel(connection(local), history, q)).safety)
  }
  assert.equal(calls.length, 0)
})

test('constraints apply before retrieval, to an already selected card and to the offline answer', async (t) => {
  const calls = requests(t)
  const previous = thread('我上回在这里写过私人背景', '上次的建议。', { cardId: 'sv-20' })
  const stale = shortlist(publicCards, [], '我二发双误')
  for (const [q, limit] of [
    ['二发总双误，我只想听解释，别布置作业。', 'explain'],
    ['别给我安排练习，我只想知道为什么截击总打飞。', 'explain'],
    ['今天没场地，反手慢半拍怎么练？', 'solo'],
    ['今天有场地，没人陪，截击后怎么准备下一球？', 'solo'],
    ['今天有搭档但没场地，网前截击怎么练？', 'solo'],
    ['今天有场地也有搭档，但没带拍，怎么练正手？', 'solo'],
    ['别再让我瞄中间了，二发试过，不管用。', 'replace'],
    ['我搭档二发连着双误，跟我有关系吗？', 'other'],
  ]) {
    assert.equal(lessonLimit(q), limit, q)
    assert.equal(beforeDrill(q), null, q)
    assert.equal(coachInput(recall, previous, q).cards.length, 0, q)
    assert.ok(!localAdvice(stale, q, previous).cardId)
    for (const provider of providers) {
      const before = calls.length
      const result = await askModel(connection(provider), previous, q, undefined, stale, undefined, recall.facts)
      assert.equal(calls.length, before + 1)
      assert.ok(!result.cardId)
      const { system, body } = calls.at(-1)
      assert.doesNotMatch(system, /合成目标|私人背景|sv-20/)
      if (provider !== local) {
        assert.match(system, /最新纠正/)
        assert.match(system, /改变建议/)
      }
      if (limit === 'other') assert.doesNotMatch(body, /合成目标|左手|私人背景|上次的建议|sv-20/)
    }
  }
})

test('the answer to a landing question changes the next observation, not the number of questions', async (t) => {
  const calls = requests(t)
  const q = '二发总是出界，怎么办？'
  const clarify = localAdvice([], q)
  const history = thread(q, clarify.text, { options: clarify.options })
  for (const [message, expected] of [
    ['通常是偏出右侧线。', /同一侧/], ['是过了发球线。', /发长/], ['还不确定', /发长.*偏出/],
    ['B', /同一侧/], ['我选第一项。', /发长/], ['是第三种', /发长.*偏出/],
    ['不是出侧线，是长了。', /只数还有几球发长/], ['不是发长，是出了左边线。', /同一侧/],
  ]) {
    const check = localAdvice([], message, history)
    assert.deepEqual(check.options, [])
    assert.match(check.text, expected)
    for (const provider of providers) {
      const reply = await askModel(connection(provider), history, message)
      assert.equal(reply.text, check.text)
      assert.ok(reply.acknowledged)
    }
  }
  assert.equal(calls.length, 0)
  assert.match(localAdvice([], '我二发总出界，是发长了。').text, /发长/)
  assert.match(localAdvice([], '二发总是出界，落在发球线后面。').text, /发长/)
  assert.doesNotMatch(localAdvice([], '不知道，换个话题。', history).text, /发长|偏出/)
  assert.equal(localAdvice([], '我二发总出界，是偏出侧线还是过了发球线我没看清。').options.length, 0)
  assert.equal(localAdvice([], '我二发总出界，不是发长。').options.length, 3)
  assert.ok(!localAdvice([], '还不确定', []).text.includes('发长'))
  assert.equal(coachInput(undefined, history, '想往上刷，但刷不转还飞长').cards[0]?.id, 'sv-18')
  assert.match(localAdvice([], '发长了，不知道怎么练。', history).text, /只数还有几球发长/)
  assert.match(localAdvice([], '我说不准是发长还是偏出侧线。', history).text, /分清/)
  assert.equal(coachInput(undefined, history, '我不知道双打中路球谁接，怎么练？').cards[0]?.id, 'tc-05')
  assert.doesNotMatch(localAdvice([], '我不知道该练点什么。', history).text, /发 5 个二发/)
})

test('clarification and a requested debrief use the nearest observation, not a new drill', async t => {
  const calls = requests(t)
  const question = '发第二颗球只敢推，这种算不算二发？'
  const clarify = await askModel(connection(local), [], question)
  assert.match(clarify.text, /同一分.*二发.*连续练/)
  assert.deepEqual(shortlist(publicCards, [], question), [])
  assert.match(beforeDrill('是前者。', clarify.text).text, /是二发/)
  assert.match(beforeDrill('后者。', clarify.text).text, /不按二发/)
  assert.doesNotMatch(beforeDrill('不确定', clarify.text).text, /[？?]/)
  assert.equal(beforeDrill('一发没进后发第二个球，只敢推，怎么练？'), null)
  assert.equal(beforeDrill('发第二个球时手腕疼怎么办？').safety, true)
  assert.equal(shortlist(publicCards, [], '双误的是他。我来接发，快球来不及。')[0]?.id, 'rt-01')
  const history = thread('我们老抢球', '先和搭档说好谁接中路。', { cardId: 'tc-05' })
  const debrief = await askModel(connection(local), history, '复盘先问我一句就好。')
  assert.match(debrief.text, /^[^？]*中路[^？]*？$/)
  assert.equal(beforeDrill('不用问我一个问题了。', history[1].text), null)
  const target = thread('小球练习', '数数有几球落进目标区。', { cardId: 'dr-04' })
  const unsure = await askModel(connection(local), target, '只有两球过网，落在哪里没看清，要换练法吗？')
  assert.match(unsure.text, /过了网.*目标区/)
  assert.equal(calls.length, 0)
})

test('paired prompt contrast keeps player input identical and the grading rubric out of both arms', () => {
  const rows = trials()
  assert.equal(rows.length, 36)
  assert.equal(new Set(rows.map(r => r.id)).size, 18)
  for (let i = 0; i < rows.length; i += 2) {
    const [a, b] = rows.slice(i, i + 2)
    assert.equal(a.id, b.id)
    assert.deepEqual([a.arm, b.arm], i % 4 ? ['policy', 'control'] : ['control', 'policy'])
    assert.deepEqual(a.messages[1], b.messages[1])
    assert.notEqual(a.messages[0].content, b.messages[0].content)
    for (const row of [a, b]) assert.ok(!JSON.stringify(row.messages).includes(row.rubric))
  }
})
