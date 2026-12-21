import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chosenOption, observationReply, receivingSide } from '../core/coaching/questions.ts'
import { personalReply } from '../core/memory/recall.ts'

test('the same incoming ball changes sides with the receiver, not the court label', () => {
  const q = '右区接发，往我右边拐出去的外角球老慢半拍。我得专门练哪一边，怎么练？'
  for (const backhand of ['单反', '双反']) {
    const forehand = receivingSide(q, { hand: '右手', backhand })
    assert.match(forehand, /正手.*3.*外角.*引拍.*挡回中路/)
    assert.doesNotMatch(forehand, /反手|单反|双反/)
    const other = receivingSide(q, { hand: '左手', backhand })
    assert.match(other, /反手.*3.*外角.*引拍.*挡回中路/)
    assert.ok(other.includes(backhand))
    assert.doesNotMatch(other, /正手/)
  }
})

test('a request for a side alone does not assign practice; explicit self-report wins', () => {
  const q = '我站在底线中间，面朝球网，对面老往我左边打。我不绕着打的话，该让球友多喂我正手还是反手啊？'
  assert.match(receivingSide(q, { hand: '左手' }), /正手.*喂.*正手/)
  assert.match(receivingSide(q, { hand: '右手' }), /反手.*喂.*反手/)
  const today = receivingSide('我今天改用左手，球总飞到我的左侧，该叫球友喂我哪侧？', { hand: '右手' })
  assert.match(today, /左手.*正手/)
  assert.doesNotMatch(today, /右手|反手|3|引拍/)
  assert.match(receivingSide('我是右撇子，我左手边的来球算反手吗？'), /右手.*反手/)
  assert.match(receivingSide('左手持拍，来球在我右侧，练哪边？', { hand: '右手' }), /左手.*反手/)
  const changed = receivingSide('我现在打单反了，球往我左边来，先练哪侧，怎么练？', { hand: '右手', backhand: '双反' })
  assert.match(changed, /反手.*3.*中路/)
  assert.doesNotMatch(changed, /双反/)
})

test('missing handedness stays conditional and free-form values cannot become answer text', () => {
  const q = '对手是左撇子，球打向我右侧，这是正手还是反手？'
  const reply = receivingSide(q)
  assert.match(reply, /右手.*正手.*左手.*反手/)
  assert.doesNotMatch(reply, /授权|档案|开启/)
  assert.equal(receivingSide(q, { hand: '右手，合成内容', backhand: '双反' }), reply)
  assert.doesNotMatch(receivingSide(q, { hand: '左手', backhand: '合成内容' }), /合成内容/)
})

test('a prior veto can keep the direction without either a drill or a feeding instruction', () => {
  const q = '对方把球打到我身体左侧，让球友喂我哪边？怎么练？'
  const answer = receivingSide(q, { hand: '右手', backhand: '单反' }, false)
  assert.match(answer, /左边.*反手/)
  assert.doesNotMatch(answer, /喂|练|3|中路|单反/)
})

test('a switch today supersedes a general habit, but another player cannot change my hand', () => {
  const q = '球飞到我右边，练哪侧？'
  const habit = { hand: '右手', backhand: '双反' }
  for (const intro of ['我是右撇子，不过现在用左手打球。', '今天换成左手打，', '左手拿拍，'])
    assert.match(receivingSide(intro + q, habit), /左手.*反手/, intro)
  assert.match(receivingSide('对面今天换成左手打，' + q, habit), /右手.*正手/)
  for (const end of ['别打中路，怎么练？', '今天不练，怎么练明天再说吧。'])
    assert.doesNotMatch(receivingSide(q + end, habit), /中路|接 3 个/)
})

test('the same orientation also works in reverse for a partner feeding a particular wing', () => {
  const q = '想请球友喂我反手，面向球网算，往哪边喂？我两只手总挤在身上，提醒我一下。'
  for (const [hand, side] of [['左手', '右边'], ['右手', '左边']]) {
    const a = receivingSide(q, { hand, backhand: '双反' })
    assert.match(a, new RegExp(`${hand}.*反手.*${side}.*小步.*空间`))
    assert.doesNotMatch(receivingSide(q, { hand }, false), /小步|空间|喂/)
    assert.match(receivingSide('固定喂我正手，往哪边喂？', { hand }), new RegExp(`正手.*${hand[0]}边`))
  }
  assert.match(receivingSide(q), /左手.*右边.*右手.*左边/)
  for (const intro of ['想让他喂我正手和反手', '我来喂搭档打反手', '给我喂反手截击', '从镜头看喂我反手',
    '球友说他想喂我反手，我要给他回球', '想请球友喂我反手，我该往哪边回'])
    assert.equal(receivingSide(intro + '，往哪边打？', { hand: '左手' }), undefined, intro)
})

test('do not infer an incoming side from a zone, another player, a camera or an action choice', () => {
  for (const q of [
    '右区接外角，练哪边？', '球往对方的右边打，练哪一侧？', '给我喂正手截击要往哪边？',
    '球往我左边和右边轮着来，练哪侧？', '球落在我左侧，搭档该练哪一边？',
    '镜头里球打到我右侧，是正手还是反手？', '我背对球网，球到我右侧，正手还是反手？',
    '来球往我左边，是绕正手还是反手？', '我把球往我右边打，练哪边？',
    '球打到我左边，回直线还是斜线？', '球落在我右边，应该正手还是反手上网？',
    '球往我右边飞，练哪边？只能在家，怎么练？', '手腕疼，球往我左边来，该练哪一侧，怎么练？',
    '球到我右边，挡回中路没用，该练哪侧，怎么练？',
  ]) assert.equal(receivingSide(q, { hand: '右手' }), undefined, q)
})

test('a partner feeds my stated goal from my perspective, not the feeder’s', () => {
  const q = '面朝球网，想补我一直念叨的那一边，叫朋友喂我左边还是右边？'
  const facts = { goal: '反手接深球，合成内容', hand: '左手', backhand: '单反' }
  const recall = { facts, hints: [], ratings: [], changes: [] }
  const a = personalReply(recall, [], q)
  assert.match(a, /左手.*反手.*右边/)
  assert.doesNotMatch(a, /深球|合成内容|单反|左边/)
  assert.match(receivingSide(q, { ...facts, hand: '右手' }), /右手.*反手.*左边/)
  assert.match(receivingSide('我今天改用右手，' + q, facts), /右手.*反手.*左边/)
  assert.match(receivingSide('这次我想练正拍，叫朋友喂我右侧还是左侧？', facts), /左手.*正手.*左边/)
  assert.match(receivingSide('按我的训练目标，让球友往我哪一侧喂？', { ...facts, goal: '想把双反练稳' }), /反手.*右边/)
  assert.match(receivingSide('想补之前说的那一拍，往我右侧喂还是左侧喂？', facts), /反手.*右边/)
  assert.match(receivingSide('找人喂球练我的目标，往我左边送还是往我右边送？', facts), /反手.*右边/)
  assert.match(receivingSide('照档案里的目标，朋友给我喂球，往哪边喂？', { goal: '正手' }), /左手.*左边.*右手.*右边/)
  assert.match(receivingSide('球往我左边来，让朋友喂我哪边？', facts), /左边.*正手/)
  const ask = personalReply(undefined, [], q)
  assert.match(ask, /正手还是反手/)
  assert.doesNotMatch(ask, /左手|右手|左边|右边|档案/)
  for (const goal of [undefined, '上旋', '正反手都想练', '不练反手', '对手的反手', '教练说反手', '如果练正手', {}])
    assert.equal(receivingSide(q, { ...facts, goal }), ask)
  for (const intro of ['让朋友喂我左边还是右边？', '教练的目标是正手，叫朋友喂我哪边？',
    '按搭档的目标，叫朋友喂我哪边？', '不想练目标里的反手，让朋友喂我哪边？', '按我的目标，喂我左还是左？',
    '按我的目标，给朋友喂左边还是右边？', '我想补那一侧，按目标从镜头看喂我哪边？'])
    assert.equal(receivingSide(intro, facts), undefined, intro)
})

test('spoken positions bind to one visible option, not a ball, a guess or an unresolved choice', () => {
  const options = ['过了发球线', '偏出侧线', '还不确定']
  const last = { role: 'assistant', text: '落在哪里？', options }
  const pair = { ...last, options: options.slice(0, 2) }
  for (const [q, i] of [['最上面那个', 0], ['我选中间那条吧，下一球怎么试？', 1], ['底下那个', 2],
    ['最后一个', 2], ['最上面那个，不对，是底下那个', 2], ['第一项，改选中间那条', 1],
    ['中间那个，想想还是最后一个', 2], ['不是最后一个，是最上面那个', 0], ['底下那个，啊不，我说中间那条', 1]])
    assert.equal(chosenOption(last, q), options[i], q)
  assert.equal(chosenOption(pair, '最下面那个'), options[1])
  assert.equal(chosenOption(pair, '最后一个'), options[1])
  assert.equal(chosenOption(pair, '中间那个'), undefined)
  assert.equal(chosenOption({ ...last, role: 'user' }, '最后一个'), undefined)
  const report = '我以为是上面那个，问过队友说的是底下那个。'
  assert.equal(chosenOption({ ...last, text: '队友说的是哪一种？' }, report), options[2])
  assert.equal(chosenOption(last, report), undefined)
  assert.equal(observationReply([], '接对面二发总出界，怎么办？'), undefined)
  assert.equal(observationReply([{ role: 'user', text: '接他二发出界' }, last], '底下那个'), undefined)
  for (const q of ['不是最后一个', '最上面那个，不对。', '如果选中间那条', '要是我选，最后一个呢？',
    '中间那条，还是最后一个？', '最上面那个，最后一个', '第二个球', '最后一个球出界了', '连打三个球，最后一个，出界了',
    '中间那条还是底下那个？', '下一个', '最后一个，我也不确定。', '第一个，我还没决定。'])
    assert.equal(chosenOption(last, q), undefined, q)
  const result = observationReply([{ role: 'user', text: '二发出界了' }, last], '我选中间那条。')
  assert.match(result.text, /偏出同一侧/)
})
