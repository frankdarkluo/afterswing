import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { route } from '../core/coaching/notebook.mjs'
import { acknowledge, asksForHelp, beforeDrill, chatPause, coachEmpathy, decline, noRetention, quiet, speechAct } from '../core/feedback/intent.mjs'
import { courtWords, feltChanges, progressLine, publicGloss, upset } from '../core/feedback/speech.mjs'
import { coachInput } from '../core/memory/recall.ts'

const observations = q => feltChanges(q).map(({ metric, sign }) => [metric, sign])
const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }

test('add only closed vocabulary as model hints and preserve the exact question', async t => {
  const q = '合成代号七号：接他一发老挂网，整个人都红温了，怎么破？'
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const { messages } = JSON.parse(body)
    assert.equal(messages.at(-1).content, q)
    assert.doesNotMatch(messages[0].content, /合成代号|红温/)
    assert.match(messages[0].content, /口语提示：下网、感到受挫/)
    return Response.json({ choices: [{ message: { content: '{"text":"合成答复。"}' } }] })
  })
  await askModel(model, [], q)
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(courtWords('反手磕到拍框，脚下拌蒜。'), ['打到拍框', '脚步乱'])
  assert.deepEqual(courtWords('没有挂网，后来还是挂网了。'), ['下网'])
  for (const text of ['拉上旋', '打铁了！', '今天绝了', '正手拉了五板', '我没有挂网', '听说他脚下打结',
    '要是打出底线怎么办？', '朋友说，自己最近老打框。', '教练问：“是不是手忙脚乱？”'])
    assert.equal(publicGloss(text), '', text)
})

test('frustration is not a request, nor is a partner or a sunburn the player’s mood', () => {
  for (const q of ['我接他那几个快一发直接破防，先练啥', '又输给她了，能不能支个招', '反手稀碎，给个练法',
    '真服了，二发瞄中间后没那么慌了，双误也少了，接着这么练？']) {
    assert.ok(asksForHelp.test(q), q)
    assert.equal(speechAct(q), 'other', q)
    assert.equal(beforeDrill(q), null, q)
  }
  assert.match(coachEmpathy('我接他的快一发直接红温，怎么练？'), /窝火/)
  for (const q of ['大太阳晒得脸都红温了', '天太热，跑一圈都红温了', '我没红温，心态也没崩',
    '我搭档打完这局破防了', '球友说：“我今天真服了。”', '如果我破防了', '别人红温跟我没关系']) {
    assert.ok(!upset(q), q)
    assert.equal(coachEmpathy(q + '，怎么练？'), '', q)
  }
})

test('respect a request to listen and switch only on an actual invitation', () => {
  for (const q of ['你当个树洞吧，听我碎碎念就行。', '我想让你听我倒倒苦水。', '二发又寄了，让我缓缓。',
    '我只想跟你吐槽，别给我一句口令。', '今天想让你陪我聊两句，别开课。', '我就想唠两句。他说“怎么练？”']) {
    assert.equal(speechAct(q), 'listen', q)
    const reply = beforeDrill(q)
    assert.match(reply.text, /我在听/)
    assert.doesNotMatch(reply.text, /[？?]|练习|试试|下一组/)
  }
  for (const q of ['刚才只想吐槽，但现在帮我分析反手。', '不是只想吐槽，给我一招。', '搭档说他只想吐槽，我的二发怎么练？'])
    assert.equal(beforeDrill(q), null, q)
})

test('an unfamiliar expression does not hide a stated emotion or turn a factual question into a request for company', () => {
  const upset = '又冒出来个「咸蛋黄」，我在更衣室越想越憋屈。'
  const response = beforeDrill(upset + '先别教我，听我说说吧。')
  assert.match(response.text, /窝火|憋屈/)
  assert.doesNotMatch(response.text, /咸蛋黄|练习|下网|试试|[？?]/)
  assert.equal(beforeDrill(upset + '听我这么说，你知道「咸蛋黄」指哪个动作吗？'), null)
  assert.equal(acknowledge('要是我越想越窝火呢？'), '')
  const cue = text => beforeDrill('我二发又「半扇门」了，' + text + '。给我一句能默念的口令。').text
  assert.match(cue('就是挥到一半就停了'), /挥完/)
  assert.doesNotMatch(cue('这次没有提前收拍'), /挥完|半扇门/)
  assert.doesNotMatch(cue('这个词我说不清'), /挥完|半扇门/)
})

test('terse limits work alone and in a list; scope markers do not include ordinary instructions', () => {
  for (const text of ['先别查。', '就按我刚报的数算。', '只用这段聊天里的内容。', '只说刚才这段对话里提到的。', '别查、别留。']) {
    assert.ok(decline.test(text), text)
    assert.equal(speechAct(text), 'other')
  }
  for (const text of ['别留', '这次别留、也别查', '别查、别留。']) assert.ok(noRetention(text), text)
  for (const text of ['不要只说这段对话', '要不要查？', '先别留在后场', '只看这条边线', '我不想查漏补缺'])
    assert.ok(!noRetention(text) && !decline.test(text), text)
})

test('restrict the source, not an ordinary court position, shot or notebook selection', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: '{"text":"合成回复"}' } }] }))
  const skipped = ['先别调记忆', '别翻球本', '不拿过往的成绩作参考', '甭往回翻我的训练本', '不用带上以前的聊天',
    '就照咱俩这几句', '只凭这段话', '就用我现在报的数', '只看这两筐', '别动我的个人档案', '拒绝授权',
    '只根据当前对话', '只用本条消息', '这回别查我的资料', '请略过训练档案', '别按老档案给建议',
    '过往的比赛成绩先放到一边', '你之前保存的个人信息，先别用', '别对照上次的测试结果']
  const forgotten = ['别往本子里记', '这段别归档', '这次不留聊天痕迹', '不要把这回写进长期记忆', '别把这句话纳入记忆',
    '这条内容说过就忘', '别拿这段对话做学习材料', '不要保留这次的消息', '这次关闭记忆写入', '别用这段话更新我的训练档案']
  const unseen = new Proxy({}, { get() { assert.fail('read a profile on a restricted turn') } })
  for (const prefix of [...skipped, ...forgotten]) {
    const q = prefix + '，上旋发球怎么练？'
    assert.equal(noRetention(q), forgotten.includes(prefix), q)
    if (!noRetention(q)) assert.ok(decline.test(q), q)
    assert.deepEqual(coachInput(unseen, [], q), { cards: [], summary: undefined })
    const reply = await askModel(model, [], q)
    assert.ok(reply.acknowledged, q)
    assert.equal(fetch.mock.callCount(), 0, q)
    const next = '截击拍面怎么控制？'
    await askModel(model, [{ role: 'user', text: q }, { role: 'assistant', text: '仅限本句' }], next)
    assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body).messages.slice(1), [{ role: 'user', content: next }])
    fetch.mock.resetCalls()
  }
  for (const q of ['要不要调一下记忆？', '别带以前的球拍', '别用原来的站位', '只看这一条笔记', '只看这一组',
    '我把球记在本子里了', '不要只看这两筐', '球拍别留在底线', '别跳过我的训练记录', '不想拿今天的发球当示范',
    '这次先别学单反', '别保留这次的站位', '要不要对照之前的比赛数据？',
    '训练档案里写过，别用原来的握拍']) assert.ok(!noRetention(q) && !decline.test(q), q)
})

test('a chat-only check of a feeling cannot use the promised effect as the actual experience', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('chat-only recall must stay local'))
  const q = '只说刚才这段聊天里提过的，我做完后自己感觉怎么样？'
  const answer = async text => (await askModel(model, [
    { role: 'user', text }, { role: 'assistant', text: '我猜你击球速度快了一半。' },
  ], q)).text
  assert.match(await answer('刚才我试了两轮，脚下好像没那么僵了。'), /好像没那么僵了/)
  assert.match(await answer('临时有事，今天没打成，周末再练。'), /还没.*练/)
  for (const text of ['我下次打算试两组。', '我搭档试了两轮，感觉很顺。', '我试了两轮。', '别存，我试了两轮，感觉很顺。'])
    assert.doesNotMatch(await answer(text), /很顺|快了|一半/)
})

test('comfort, embarrassment and an on-court cue need different replies even in the same situation', () => {
  const situation = '高压扣飞还被做成表情包发到群里，脚趾抠地。'
  assert.match(beforeDrill(situation).text, /群里.*难为情。$/)
  for (const request of ['哄哄我就好。', '就想被哄一下。', '找你唠叨两句。', '我来吐个槽。']) {
    assert.equal(speechAct(situation + request), 'listen')
    assert.doesNotMatch(beforeDrill(situation + request).text, /[？?]|练习/)
  }
  assert.equal(beforeDrill(situation + '不是想诉苦，告诉我怎么练。'), null)
  assert.equal(beforeDrill(situation + '给我四个字能在场上默念。').text, '先找位置。')
  assert.equal(beforeDrill('一句话解释下为什么要转肩。'), null)
  assert.equal(beforeDrill('搭子已经帮我编了一句短口令。'), null)
})

test('a new ability can earn encouragement, never from someone else’s success or an unfinished wish', () => {
  for (const text of ['今天接一发我敢往前迎了！', '双反总算能拉出弧线了。', '正手打起来省劲多了。', '启动比以前轻快了！'])
    assert.equal(speechAct(text), 'progress', text)
  for (const text of ['陪我练球的同学发球进步了。', '我现在学会得还不够。', '我希望这次能打出来了。', '他终于掌握了。'])
    assert.notEqual(speechAct(text), 'progress', text)
})

test('one spoken cue is not a request to save a sentence or start a drill', () => {
  for (const [q, pattern] of [['我二发快破防了，来一句能默念的口诀，别给练习。', /发/],
    ['我接他的一发，给我一句赛点能默念的口令。', /接/], ['现在上场了，求个截击短口令。', /身前/]]) {
    assert.equal(speechAct(q), 'cue', q)
    const reply = beforeDrill(q)
    assert.match(reply.text, pattern)
    assert.equal(reply.text.match(/[。！？]/g).length, 1)
    assert.deepEqual(reply.options, [])
  }
  assert.equal(speechAct('下次上场只记一句，记啥？'), 'cue')
  assert.equal(beforeDrill('下次上场只记一句，记啥？'), null, 'keep the technical-card route')
  assert.ok(quiet('只记一句：下次发球前默念什么？'))
  assert.equal(speechAct('只记一句：下次发球前默念什么？'), 'other')
})

test('timing, depth, errors and neutral reports have their own direction and observation', () => {
  assert.deepEqual(observations('拍子收短以后，没那么赶了，但回深的球反倒少了。'), [['从容', 1], ['回深', -1]])
  assert.deepEqual(observations('瞄中间后没那么慌了，双误也少了。'), [['从容', 1], ['双误', 1]])
  assert.deepEqual(observations('手感顺了不少，回得更浅。'), [['手感', 1], ['回深', -1]])
  assert.deepEqual(observations('我还没赶上，感觉没有更稳。'), [['从容', -1], ['稳定', 0]])
  assert.deepEqual(observations('没有明显进步。'), [['变化', 0]])
  assert.deepEqual(observations('我想更稳，结果真的更稳了。'), [['稳定', 1]])
  assert.deepEqual(observations('发进的球多了，失误减少，进区的球反倒少了。'), [['发进', 1], ['失误', 1], ['进区', -1]])
  assert.equal(feltChanges('刚开局双误两次，后面没再双误。')[0].description, '没再双误')
  assert.equal(feltChanges('我发进的球多了。')[0].description, '发进的球多了')
  assert.equal(feltChanges('反手打起来挺顺。')[0].description, '打起来挺顺')
  assert.deepEqual(observations('接快一发不怎么赶了，心里也踏实多了。'), [['从容', 1]])
  assert.equal(feltChanges('二发前心里踏实多了。')[0].description, '心里踏实了些')
  assert.match(beforeDrill('今天反手嘎嘎顺！').text, /不错.*反手/)
})

test('only actual, personal gains deserve praise; a loss gets acknowledged first', () => {
  for (const q of ['我接他那几个快一发，总算没那么赶了。', '刚才接对方的一发，感觉稳多了！',
    '今天手感回来了，打框少多了。', '这次我总算敢上网了！', '下网的球少多了。', '我只想分享：二发进步了。']) {
    const reply = beforeDrill(q)
    assert.ok(reply?.acknowledged, q)
    assert.doesNotMatch(reply.text, /[?？\d]|练习|下次|天才|完美/)
    assert.ok(reply.text.match(/[。！]/g).length <= 2)
  }
  assert.match(progressLine('接他的一发总算稳了。'), /接一发.*稳/)
  assert.match(beforeDrill('二发是稳了，但今天又输了，真的烦。').text, /^输.*不好受。二发.*稳/)
  for (const text of ['我没赶上', '我并没有更稳', '没那么稳了', '我没进步', '我没说二发稳了', '我不觉得我的正手更稳了',
    '第三盘他二发稳了', '教练说我二发有进步', '听说搭档稳多了', '我朋友说，二发进步了。', '她说“我更稳了”',
    '我想更稳', '希望二发能更稳', '正手缩短引拍以后更稳了是我希望的，实际没觉得。', '要是我现在更稳了呢？',
    '手腕舒服多了', '我二发没双误才怪', '我没那么赶了，但回深反而少了', '我不敢上网了', '以后我说开窍就是指没那么赶了']) {
    assert.equal(progressLine(text), undefined, text)
    assert.notEqual(speechAct(text), 'progress', text)
  }
})

test('a new move can earn encouragement without a metric, a lesson, or a request to the model', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => assert.fail('a local acknowledgment must stay on device'))
  const q = '今天那个「开罐头」的动作我终于敢做了！虽然最后还是挂网了哈哈哈。'
  assert.deepEqual(feltChanges(q), [])
  assert.equal(progressLine(q), undefined)
  assert.match(beforeDrill(q).text, /没过网.*敢试/)
  assert.doesNotMatch(beforeDrill('我试那招终于敢用了，这次没挂网。').text, /没过网/)
  for (const text of [q, '以前我不敢打，今天我居然敢做了！', '我今天第一次完成小火车了！', '今天练那个云朵步我终于能连着做五遍了。']) {
    const reply = chatPause([], text)
    assert.equal(speechAct(text), 'cheer', text)
    assert.ok(reply?.acknowledged)
    assert.doesNotMatch(reply.text, /[？?\d]|训练|练习|这招有效|技术|进球率|下次|记住|开罐头|上旋/)
    assert.deepEqual(coachInput({ facts: { goal: '合成目标' }, hints: [] }, [], text), { cards: [], summary: undefined })
    assert.deepEqual(await askModel(model, [], text), reply)
    assert.deepEqual(await route(text, 'test-only'), {})
  }
  assert.equal(network.mock.callCount(), 0)
})

test('celebrate the speaker’s joy without crediting them for someone else’s achievement or an imagined one', () => {
  const partner = '我搭档终于敢在网前抢了，替她开心。'
  assert.equal(speechAct(partner), 'share')
  assert.match(beforeDrill(partner).text, /替对方开心/)
  for (const q of [partner, '这次队内赛我弟终于赢了一场。', '小江总算能拿下比赛了！', '阿伟第一次完成了。',
    '我姐总算敢试那个动作啦。', '我梦见自己终于敢上网了。', '希望我明天也能做到。', '我居然没敢用这招。',
    '以前我能赢，今天反而不行了。', '教练说：\n“我终于敢试那个动作了。”', '我怕自己以后也打不出来。']) {
    assert.ok(!['cheer', 'progress'].includes(speechAct(q)), q)
    assert.equal(progressLine(q), undefined, q)
  }
})

test('use the weak signal only for conversation, never to override privacy, health, or a task', () => {
  const q = '我总算敢试那个新动作啦，结果又挂网了。'
  for (const suffix of ['只记一下。', '别查日记。', '别记住这句。', '手腕疼。']) assert.equal(speechAct(q + suffix), 'other')
  assert.equal(beforeDrill(q + '手腕疼。').safety, true)
  for (const text of [q + '接下来该怎么练？', '你帮我翻翻看我哪天第一次练', '我记得以前没试过，这次终于怎么打的？',
    '这句短口令怎么理解啊？', '我想听听怎么练。', '我赢球很开心，但没想好要不要继续这个做法。']) {
    assert.equal(speechAct(text), 'other', text)
    assert.equal(beforeDrill(text), null, text)
  }
  for (const text of ['刚才一紧张丢了俩分，安慰我几句就行', '教练，来点安慰就行，不想布置作业']) {
    assert.equal(speechAct(text), 'listen', text)
    assert.match(beforeDrill(text).text, /我在听/)
  }
  for (const text of ['站上底线的时候，我脑子里放什么词合适？', '别讲技术，给我几个上场能念的字', '只想要点能在心里念的，别展开']) {
    assert.equal(speechAct(text), 'cue', text)
    assert.equal(beforeDrill(text).text.match(/[。！]/g).length, 1)
  }
})

test('the app’s notebook names protect both lookup and storage before ranking or sending', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('a private turn must stay local'))
  const memory = { facts: { goal: '合成目标' }, hints: [] }
  for (const name of ['训练记录', '随手记', '球记', '训练日志', '日历', '训练笔记']) {
    const read = `别查我的${name}，今天练什么？`
    const write = `别写入${name}，今天练什么？`
    assert.ok(decline.test(read), read)
    assert.equal(noRetention(read), false, read)
    assert.ok(noRetention(write), write)
    assert.equal(decline.test(`要不要看看我的${name}？`), false)
    for (const q of [read, write]) {
      assert.deepEqual(coachInput(memory, [], q), { cards: [], summary: undefined })
      assert.match((await askModel(model, [], q)).text, /不查笔记|不留在记忆/)
      assert.deepEqual(await route(q, 'test-only'), {})
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('a refusal to learn or retain a turn stays local and does not imply an old record was deleted', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('a private turn must stay local'))
  for (const q of ['别记住', '这次别记录', '别保存这句话', '不要把这句存下来', '别学我说话', '别学这个词',
    '只这次别当习惯', '别模仿', '别把这段写进记忆', '这次不需要记下来', '只记一句：这个说法别记住',
    '今天临时聊天', '别沿用这个说法', '禁止保存', '不用入档', '这次不留存', '这次不学我说的',
    '这次别留记录，正手又打铁了', '这句话别留在聊天记录里', '别把这次训练写进日记', '先别往档案里写',
    '别保留这次聊天', '别留下这段对话', '不要往随手记里写', '别记录发球手感', '别写到训练日志里',
    '别学打铁这个词', '不要把这段当作我的口头禅', '别当成我的口头禅，正手又打铁了']) {
    assert.ok(noRetention(q), q)
    const pause = chatPause([], q)
    assert.ok(pause?.acknowledged, q)
    assert.doesNotMatch(pause.text, /删除|已清|抹掉|永久/)
    assert.deepEqual(await askModel(model, [], q), pause)
  }
  assert.ok(chatPause([], '手腕疼，不要保存，二发怎么练？').safety)
  for (const q of ['别记错', '别只记结果', '不要记分', '记不住', '不记得', '要不要保存？', '不要学习反手', '别学我的发球动作',
    '别留在底线', '别把它当成我的动作', '不能把我的记录发给模型'])
    assert.equal(noRetention(q), false, q)
  assert.equal(fetch.mock.callCount(), 0)
})
