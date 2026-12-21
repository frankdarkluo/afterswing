import assert from 'node:assert/strict'
import test from 'node:test'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { restrictedReply } from '../core/coaching/grounding.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { chatMeaning, isTermTurn, languageControl } from '../core/feedback/wording.ts'
import { diaryReply } from '../core/memory/diary.ts'
import { experienceReply, languageTurn } from '../core/memory/experience.ts'
import { coachInput, notebookAdvice } from '../core/memory/recall.ts'
import { termRecall } from '../core/memory/termRecall.ts'
import {
  definitionIn, echoExpression, expressionFor, languageHabits, languageView,
} from '../core/memory/language.ts'

const today = '2026-12-21'
const dates = ['2026-12-02', '2026-12-11', today]
const note = (text, date = today, id = date) => ({ date, id, kind: '自练', text, blocks: [] })
const turn = (text, date = today) => ({ id: date, type: 'coach', date, text, reply: '' })
const habits = rows => languageHabits(rows, today)
const taught = '以后我说「打铁」，就是指磕到拍框，你记着就行。'

const chat = (...texts) => texts.map(text => ({ role: 'user', text }))
const calls = '我喊“关门”是让搭档守直线，老胡喊“关门”是让我往中路靠。'

test('a nickname can point to the preceding action, not an unrelated or reported sentence', () => {
  const ask = '能说准我说的“晾衣服”是什么动作吗？'
  for (const line of ['准备时把拍头举到眉毛高，我管这叫“晾衣服”。', '准备时把拍头举到眉毛高。我叫它「晾衣服」。',
    '我把准备时把拍头举到眉毛高叫作“晾衣服”。']) {
    assert.match(chatMeaning(chat(line), ask), /拍头举到眉毛高/)
    assert.match(termRecall([note(line)], today, '翻下笔记，' + ask), /拍头举到眉毛高/)
    assert.deepEqual(habits(dates.map(date => note(line, date))), [])
  }
  for (const line of ['教练说：把拍头举到眉毛高。我管这叫“晾衣服”。', '我想把拍头举到眉毛高吗？我叫它“晾衣服”。',
    '我管这叫“晾衣服”。', '把拍头举到眉毛高。先说别的。我管这叫“晾衣服”。'])
    assert.doesNotMatch(chatMeaning(chat(line), ask) ?? '', /拍头举到眉毛高|指的是「这[个」]/)
  const name = '我管这叫“晾衣服”。'
  assert.match(chatMeaning(chat('把拍头举到眉毛高。', name), ask), /拍头举到眉毛高/)
  for (const preceding of ['教练说：把拍头举到眉毛高。', '别记住，把拍头举到眉毛高。', '如果把拍头举到眉毛高。'])
    assert.doesNotMatch(chatMeaning(chat(preceding, name), ask) ?? '', /拍头举到眉毛高/)
})

test('context and an adjacent explanation stay attached to the right speaker', () => {
  const line = '在底线我说“撑伞”是把拍头竖起来。到了网前我也说“撑伞”，那会儿的意思是挡一拍短球。'
  const history = chat(line)
  assert.match(chatMeaning(history, '在网前，我说“撑伞”具体是做什么？'), /挡一拍短球/)
  assert.match(chatMeaning(history, '底线的“撑伞”是怎么回事？'), /拍头竖起来/)
  assert.doesNotMatch(chatMeaning(history, '我说“撑伞”是什么意思？'), /挡一拍|竖起来/)
  assert.doesNotMatch(chatMeaning(history, '二发时我说“撑伞”具体是做什么？'), /挡一拍|竖起来/)
  const pair = chat('我说“拉帘”是向左移一步。阿琳也说“拉帘”，她说的是斜着往后退。')
  assert.match(chatMeaning(pair, '阿琳说的“拉帘”是怎么回事？'), /阿琳.*往后退/)
  assert.match(chatMeaning(pair, '那我说的“拉帘”具体是做什么？'), /向左移/)
  assert.doesNotMatch(chatMeaning(pair, '那我说的“拉帘”具体是做什么？'), /往后退/)
  const parallel = chat('我喊拉帘是往左侧站，阿霞也喊拉帘，她说的是轻挡回去。')
  assert.match(chatMeaning(parallel, '阿霞说的「拉帘」具体是做什么？'), /轻挡回去/)
  const turns = chat('我喊“拉帘”是往左侧站。', '她说的是轻挡回去。')
  assert.match(chatMeaning(turns, '她说的“拉帘”是怎么回事？'), /轻挡回去/)
  assert.doesNotMatch(chatMeaning([...turns, ...chat('她说的是低头。')], '我说的“拉帘”指什么？'), /轻挡|低头/)
})

test('explicit denials invalidate prior glosses even without a replacement, not another speaker or setting', () => {
  const line = '双打我喊“亮灯”是提醒搭档上网，单打我喊“亮灯”是发外角。双打阿青喊“亮灯”是接发后退。'
  const ask = '双打我喊“亮灯”指什么？'
  for (const fix of ['刚才说岔了。双打我喊“亮灯”不是说提醒搭档上网。', '双打时，“亮灯”不是说提醒搭档上网。']) {
    const history = chat(line, fix)
    assert.doesNotMatch(chatMeaning(history, ask), /搭档上网|发外角|接发后退/)
    assert.match(chatMeaning(history, '单打我喊“亮灯”指什么？'), /发外角/)
    assert.match(chatMeaning(history, '双打阿青喊“亮灯”指什么？'), /接发后退/)
  }
  for (const word of ['“点灯”', '点灯']) {
    const ask = '我说的“点灯”是什么意思？'
    const first = '我说“点灯”是把球挑高。'
    const fix = `说岔了。${word}不是说把球挑高`
    for (const suffix of ['。', '，是往前跨一小步。', '，是“往前跨一小步”。']) {
      const history = chat(first, fix + suffix)
      for (const reply of [chatMeaning(history, ask), termRecall([note(first, dates[0]), note(fix + suffix)], today, '查球记，' + ask)]) {
        assert.doesNotMatch(reply, /挑高/)
        if (suffix !== '。') assert.match(reply, /往前跨一小步/)
      }
      assert.ok(isTermTurn(fix + suffix))
    }
  }
  const corrected = chat(line, '说岔了。“亮灯”不是说发外角，是走到场地中央。')
  assert.match(chatMeaning(corrected, '单打我喊“亮灯”指什么？'), /走到场地中央/)
  assert.match(chatMeaning(corrected, ask), /提醒搭档上网/)
  assert.equal(languageControl('说岔了。亮灯不是说发外角。')?.withdrawal, '亮灯')
})

test('conflicting glosses need a qualifier, and a mere mention cannot supply an action', () => {
  const one = '这次我说“拧盖”是横着拉拍。'
  const two = '今天我说“拧盖”是往右转身。'
  const ask = '我说的“拧盖”是什么意思？'
  assert.doesNotMatch(chatMeaning(chat(one, two), ask), /横着拉拍|往右转身/)
  assert.doesNotMatch(termRecall([note(one, dates[0]), note(two)], today, '查球记，' + ask), /横着拉拍|往右转身/)
  const partial = chat('练接发时我说“翻书”。')
  const reply = chatMeaning(partial, '你能说准“翻书”是什么动作吗？')
  assert.match(reply, /接发/)
  assert.match(reply, /不知道|没说|不清楚|不能确定/)
  assert.doesNotMatch(reply, /手腕|转身|拍面/)
  for (const q of ['你知道“零点”指哪个动作吗？', '能说准“零点”是什么动作吗？']) {
    assert.match(languageControl(q).text, /拿不准|没说/)
    assert.equal(termRecall([note('我喊“零点”是接发。')], today, q), undefined)
  }
  assert.match(chatMeaning(chat('我把练截击时的一个小动作叫“折扇”。'), '你知道“折扇”指哪个动作吗？'), /截击.*(?:不清楚|没说|不知道|不能确定)/)
  assert.match(chatMeaning(chat('我说“翻页”是向前跨一步。'), '我说翻页是什么意思？'), /向前跨一步/)
})

test('notes can name an action in a preceding setting without widening the requested window', () => {
  const line = '练一发时，我把击球后落地站稳两秒叫“定格”。'
  const rows = [note(line, '2026-11-12'), note('练接发时，我把回球后马上停下叫“定格”。')]
  assert.match(termRecall(rows, today, '翻下十一月球记，一发时“定格”具体是做什么？'), /2026-11-12.*落地站稳两秒/)
  assert.match(termRecall(rows, today, '十一月写的“定格”，我当时是提醒自己做什么？'), /2026-11-12.*落地站稳两秒/)
  assert.match(termRecall(rows, today, '查球记，我给一发那招起的什么外号？'), /定格/)
  assert.doesNotMatch(termRecall(rows, today, '查本月球记，一发时“定格”具体是做什么？'), /落地站稳|马上停下/)
  assert.doesNotMatch(termRecall(rows, today, '查11月13日的球记，一发时“定格”是怎么回事？'), /落地站稳|马上停下/)
  const distant = note('我说“现在开始”是请搭档发球。', '2025-02-17')
  assert.match(termRecall([distant], today, '查球记，我说“现在开始”是什么意思？'), /没找到/)
  for (const q of ['查笔记，“定格”我练过几次？', '我喊“定格”是在第几个球？', '“定格”练完还是下网，怎么回事？',
    '翻球记，我试了“定格”以后是什么效果？', '查日记，谁提醒我练“定格”的？', '我用“定格”，连着发进三球。',
    '查本月，我试“定格”的时候用的是什么练法？', '我说“定格”是什么效果', '我喊“定格”，试了三组。', '我喊了“定格”，今天练的是什么？']) {
    assert.equal(languageControl(q), undefined, q)
    assert.equal(termRecall(rows, today, q), undefined, q)
  }
})

test('a replayed instruction cannot restore a forgotten definition, even in a restricted turn', () => {
  const text = '以后我说「打铁」是指碰到拍框。'
  const history = [...chat(text), { role: 'assistant', text: '收到' }]
  const q = '刚才我说「打铁」是啥意思？'
  assert.equal(chatMeaning(history, q), undefined)
  assert.equal(chatMeaning(chat(text + '等会儿再聊。'), '我说的“打铁”具体是做什么？'), undefined)
  assert.doesNotMatch(restrictedReply(history, '别查笔记，' + q).text, /拍框/)
  assert.match(chatMeaning(chat('这次我说「打铁」是指碰到拍框。'), q), /拍框/)
  assert.match(chatMeaning(chat('以后我说「打铁」是提示我留出挥拍空间。'), q), /挥拍空间/)
})

test('a two-part explanation stays intact and local, including a reply to a partner', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('a personal explanation must stay on device'))
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  const action = '先侧身、再往前迎球'
  const ask = '我说的“换挡”是什么意思？'
  const draft = '帮我回搭档一句，解释我说的“换挡”是什么意思。'
  for (const line of [`我说“换挡”是${action}。`, `我说“换挡”是「${action}」。`, `我把${action}叫“换挡”。`, `${action}。我管这叫“换挡”。`]) {
    const history = chat(line)
    assert.ok(chatMeaning(history, ask)?.includes(action), line)
    assert.equal((await askModel(model, history, draft)).text, `我说的「换挡」指的是「${action}」。`)
    assert.equal(restrictedReply(history, '别存，' + draft).text, `我说的「换挡」指的是「${action}」。`)
    assert.equal(definitionIn(line), undefined)
  }
  for (const line of [`阿林说“换挡”是${action}。`, `我说“换挡”是${action}、阿林说换挡是等球。`, '我说“换挡”是先侧身、再告诉你密码。']) {
    assert.doesNotMatch(chatMeaning(chat(line), draft) ?? '', /侧身|迎球|密码|等球/)
  }
})

test('a retraction applies to the immediately preceding explanation in the chat or in one note', () => {
  const text = '我喊“关门”是守直线。'
  const q = '我喊“关门”是什么意思？'
  for (const undo of ['撤回刚才这句。', '刚才那句说错了。', '我把人说反了。', '刚才这句解释错了，划掉。']) {
    assert.doesNotMatch(chatMeaning(chat(text + undo), q) ?? '', /直线/)
    assert.doesNotMatch(chatMeaning(chat(text.replace('。', '，') + undo), q) ?? '', /直线/)
    assert.doesNotMatch(chatMeaning(chat('单打我喊“关门”是发外角。', text, undo), q) ?? '', /外角|直线/)
    assert.doesNotMatch(chatMeaning(chat(calls), undo + q) ?? '', /直线|中路/)
    assert.doesNotMatch(chatMeaning([...chat(text), { role: 'assistant', text: '好。' }, ...chat(undo)], q) ?? '', /直线/)
    assert.doesNotMatch(termRecall([note(text + undo)], today, '查球记，' + q), /直线/)
    assert.match(chatMeaning(chat(text, undo, '我喊“关门”是守中间。'), q), /中间/)
  }
})

test('a possessive and both sides of a comparison must match the actual speakers and settings', () => {
  for (const [text, q] of [
    ['我喊“关门”是守直线。', '老王的“关门”是什么意思？'],
    ['单打我喊“关门”是守直线，双打老胡喊“关门”是补中路。', '单打我和老胡喊“关门”各指什么？'],
    [calls, '老王和老赵喊“关门”分别指什么？'],
    ['以前我喊“关门”是守直线，现在老胡喊“关门”是补中路。', '现在我和老胡喊“关门”各指什么？'],
  ]) {
    assert.doesNotMatch(chatMeaning(chat(text), q), /直线|中路/)
    assert.doesNotMatch(diaryReply([note(text)], today, '查球记，' + q), /直线|中路/)
  }
  assert.match(chatMeaning(chat(calls), '我和老胡喊“关门”各指什么？'), /直线.*中路/)
})

test('the same signal can mean different things depending on who called it, not who asked', () => {
  for (const text of [calls, '我喊关门是守直线，老胡喊的是往中路靠。', '我喊关门是守直线，老胡喊的却是补中路。']) {
    const history = [...chat(text), { role: 'assistant', text: '我喊关门是退到底线。' }]
    const own = chatMeaning(history, '那要是我喊「关门」，往哪儿补？')
    assert.match(own, /直线/)
    assert.doesNotMatch(own, /中路|底线/)
    const partner = chatMeaning(history, '那要是老胡喊「关门」，往哪儿补？')
    assert.match(partner, /老胡.*中路/)
    assert.doesNotMatch(partner, /直线|底线/)
    assert.doesNotMatch(chatMeaning(history, '老周喊“关门”是什么意思？'), /直线|中路/)
    assert.match(chatMeaning(history, '刚刚老胡喊了“关门”，我得去哪里？'), /老胡.*中路/)
    assert.match(chatMeaning(history, '那他喊“关门”是什么意思？'), /老胡.*中路/)
    assert.match(chatMeaning(history, '“关门”到底是什么意思？'), /谁/)
    assert.match(chatMeaning(history, '“关门”我俩分别指什么？'), /你.*直线.*老胡.*中路/)
  }
  const context = chat('单打我喊“回家”是回到底线，双打我喊“回家”是回到网前。')
  assert.match(chatMeaning(context, '双打我喊回家是什么意思？'), /网前/)
  assert.doesNotMatch(chatMeaning(context, '单打我喊回家是什么意思？'), /网前/)
})

test('a new definition does not supply an old one; private current requests need no notebook', () => {
  const changed = '我今天给‘看戏’换了个意思，专指发完球愣在原地看落点。'
  const ask = when => `别翻我的日记啊，光听刚才这段，能说出我${when}讲的‘看戏’是啥吗？`
  assert.match(chatMeaning(chat(changed), ask('现在')), /原地看落点/)
  assert.match(chatMeaning(chat(changed), ask('以前')), /不清楚|不知道|还不能|没说/)
  assert.doesNotMatch(chatMeaning(chat(changed), ask('以前')), /原地看落点/)
  assert.match(chatMeaning(chat('我原来说“看戏”是等搭档接球。', changed), ask('以前')), /等搭档接球/)
  const alternate = chat('我原来用「发车」指站到中路，后来改成跟搭档换边。')
  assert.match(chatMeaning(alternate, '我现在说「发车」指什么？'), /跟搭档换边/)
  assert.match(chatMeaning(alternate, '我原来说「发车」指什么？'), /站到中路/)
  const changedAgain = [...alternate, ...chat('我把「发车」改成指两人一起后撤。')]
  assert.match(chatMeaning(changedAgain, '我现在说「发车」指什么？'), /一起后撤/)
  const temporary = '今天临时约好，‘让座’就是我退到底线，搭档上网。别查旧的，也别把这条记下来。那‘这分我让座’说白了是啥？'
  assert.match(chatMeaning(chat('我喊让座是提醒往左挪。'), temporary), /退到底线.*搭档上网/)
  assert.doesNotMatch(chatMeaning(chat(temporary), '我喊让座是什么意思？') ?? '', /退到底线|搭档上网/)
  assert.equal(chatMeaning(chat(taught), '我说的打铁是什么意思？'), undefined)
  assert.equal(chatMeaning(chat(calls), '给我想个双打口令。'), undefined)
})

test('explicit signals are local; quoted speech, withdrawals and unrelated requests do not teach a meaning', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('a personal signal must stay on device'))
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  for (const text of [calls, '老胡喊“关门”是提醒我往中路补。', '我给“黑洞”换个意思，专指脚步挪不动。', '查球记里“黑洞”是啥意思？']) {
    assert.ok(isTermTurn(text), text)
    assert.ok(languageControl(text), text)
    assert.ok((await askModel(model, [], text)).text)
    assert.deepEqual(habits(dates.map(d => note(text, d))), [])
  }
  const q = '我喊「关门」是什么意思？'
  for (const history of [chat('教练说：\n我喊关门是守直线。'), chat('队友说，\n我喊关门是守直线。'), chat('“我喊关门是守直线。”'),
    [...chat(calls), { role: 'assistant', text: '球记', privateRead: true }], chat(calls, '忘掉我喊的关门。'),
    chat('如果我喊关门是守直线呢？'), chat(calls, '忘掉我说的关门。'), chat(calls, '刚才我喊关门不是指守直线。'),
    chat('我喊关门是守直线，别记住。'), [{ role: 'assistant', text: calls }]]) {
    assert.doesNotMatch(chatMeaning(history, q) ?? '', /直线|中路/)
  }
  for (const text of ['上次你说的口令是什么？', '你说的是什么意思？', '上次你教我喊的那句口令是什么？',
    '12月10日我说的那招到底是什么？我当时的感受呢？', '我第一次试“缩短引拍”是什么时候？', '能给我一句二发的口令吗？']) {
    assert.equal(languageControl(text), undefined, text)
    assert.equal(termRecall([note(calls)], today, text), undefined, text)
  }
})

test('a private note lookup quotes explicit meanings by date, not a current habit or a later partner', () => {
  const old = note('空挥练接发，给自己想了个口令叫‘让座’，就是接发往后多站半步。', '2025-01-09')
  const recent = note('以后我说让座，是正手快被球挤到时往旁边挪一小步，给挥拍腾地方。', '2026-11-04')
  const other = note('老杜喊「让座」是让搭档躲开高球。', '2026-12-08')
  const rows = [other, recent, old]
  const first = '我记得‘让座’这词我改过，翻下最早是提醒我干嘛的？'
  const now = '帮我在本机球记里找找，‘让座’我自己现在拿来说什么？'
  assert.match(termRecall(rows, today, first), /2025.*往后多站半步/)
  assert.match(termRecall(rows, today, now), /旁边挪一小步.*腾地方/)
  assert.doesNotMatch(termRecall(rows, today, now), /多站半步|躲开/)
  assert.match(termRecall(rows, today, '查球记，老杜喊「让座」是啥意思？'), /老杜.*躲开高球/)
  assert.match(termRecall(rows, today, '查十一月的球记，我说的「让座」是什么意思？'), /旁边挪/)
  assert.match(termRecall(rows, today, '查三月的球记，我说的「让座」是什么意思？'), /没找到/)
  assert.match(termRecall(undefined, today, first), /不能|没法|看不到/)
  assert.match(termRecall([], today, first), /没找到/)
  assert.equal(termRecall(rows, today, '别翻我的日记，‘让座’是啥意思？'), undefined)
  assert.equal(termRecall(rows, today, '我说的让座是什么意思？'), undefined)
  assert.equal(termRecall(rows, today, '查球记里接发怎么样？'), undefined)
  const once = note('这次我喊「让座」是跑到底线。', '2026-12-16')
  assert.match(termRecall([...rows, once], today, '查12月16日的球记，我喊“让座”什么意思？'), /跑到底线/)
  assert.match(termRecall([...rows, once], today, now), /旁边挪/)
  assert.doesNotMatch(termRecall(rows, today, '查2月30日的球记，我喊“让座”什么意思？'), /多站半步|旁边挪/)
})

test('term history uses live, permitted prose and does not guess a nickname or resolve same-day conflicts', () => {
  const q = '查笔记，我喊‘开窗’指什么？'
  const text = '我喊“开窗”是让搭档往边线站。'
  const first = note(text, today, 'first')
  for (const rows of [[first, { ...first, deleted: true }], [first, { ...first, text: '', rawText: text }],
    [note('视频 · 00:16 ' + text)], [note('教练说：\n' + text)], [note(text + '别记住这句。')],
    [{ ...note('别查这篇笔记。'), blocks: [{ note: text }] }], [note(text, '2026-12-22')], [note(text, '2026-02-30')]]) {
    assert.match(termRecall(rows, today, q), /没找到/)
  }
  assert.match(termRecall([first, note('我喊开窗是往中间补。')], today, q), /不一致|不确定|不同|不准/)
  const reverse = '我上回在球记里给二发那毛病起的啥外号来着？'
  assert.match(termRecall(undefined, today, reverse), /不能|看不到|没法/)
  assert.match(termRecall([note('我把二发总下网叫作「挖地道」。')], today, reverse), /挖地道/)
  assert.match(termRecall([note('给自己二发总下网起了个名字，叫“挖地道”。')], today, reverse), /挖地道/)
  assert.match(termRecall([note('我把正手老下网叫作「挖地道」。')], today, reverse), /没找到/)
})

test('a time qualifier can appear on either side of the speaker and never becomes a lasting change', () => {
  for (const when of ['这次我说', '刚才我说', '我这次说', '今天，我说']) {
    const text = when + '打铁不是指打到拍框，而是连续失误。'
    assert.deepEqual(definitionIn(text), { word: '打铁', meaning: '连续失误', persistent: false })
    assert.deepEqual(habits(dates.map(date => turn(text, date))), [])
  }
})

test('a nickname can be defined either way round; a short clarification is for this conversation only', () => {
  const named = '我管打到拍框叫敲木鱼。'
  assert.deepEqual(definitionIn(named), { word: '敲木鱼', meaning: '打到拍框', persistent: false })
  assert.equal(definitionIn('我一般把打到拍框叫「敲木鱼」')?.word, '敲木鱼')
  assert.deepEqual(habits([note(named)]), [])
  assert.equal(habits([note('以后' + named)])[0].meaning, '打到拍框')
  const words = [{ word: '打铁' }]
  const q = '我反手又打铁了，怎么办？'
  const ask = experienceReply(undefined, today, [], q, [], words)
  assert.equal(ask.clarify, 'word')
  const history = [{ role: 'user', text: q }, { role: 'assistant', text: ask.text, insight: ask }]
  const answer = experienceReply(undefined, today, history, '就是打到拍框。', [], words)
  assert.deepEqual(answer.teaching, { word: '打铁', meaning: '打到拍框', persistent: false })
  assert.match(answer.text, /碰球/)
  assert.equal(words[0].meaning, undefined)
  assert.ok(!experienceReply(undefined, today, history, '不是打到拍框。', [], words)?.teaching)
})

test('a repeated expression is not a diagnosis; recency and independent days, not repetitions, establish familiarity', () => {
  const rows = [note('反手又开始打铁了。打铁，打铁！', dates[0]), turn('今天接他一发总是打铁', dates[1])]
  assert.deepEqual(habits([...rows, note('又打铁', dates[0], 'copy')]), [])
  const recent = [...rows, note('打比赛，正手也打铁了')]
  const learned = habits(recent)
  assert.equal(learned.length, 1)
  assert.equal(learned[0].word, '打铁')
  assert.equal(learned[0].meaning, undefined)
  assert.equal(expressionFor(learned, '反手又开始打铁了')?.word, '打铁')
  assert.equal(echoExpression(learned, '反手打到拍框了'), undefined)
  assert.deepEqual(habits(recent.toReversed()), learned)
  assert.deepEqual(habits([...recent, { id: dates[0], deleted: true }]), [])
  assert.deepEqual(habits([...recent, { ...recent[2], text: '改了', rawText: recent[2].text }]), [])
  assert.deepEqual(languageHabits(recent, '2027-02-01'), [])
  assert.deepEqual(habits(['2026-09-27', '2026-10-05', today].map(date => note('又打铁了', date))), [])
})

test('only visible player-authored writing counts; not generated fields, quotations, imperatives or someone else’s play', () => {
  for (const text of ['他又打铁了', '我朋友反手打铁了', '老王说：我又打铁了', '教练说打铁', '“反手。打铁。别打铁。”',
    '小潘又打铁了', '老周反手打铁', '张三说我今天又打铁了', '你上回说我打铁', '『今天又打铁了。』',
    '他接发跟不上。反手总打铁。', '不要留档，今天打铁', '打铁了但别记这句', '只记一下，我又打铁了',
    '别拿我的日记来分析，我又打铁了', '视频 · 01:02 我打铁了', '我菜得离谱']) {
    assert.deepEqual(habits(dates.map(date => note(text, date))), [], text)
  }
  const data = dates.flatMap(date => [
    { ...turn('', date), reply: taught, question: taught, evidence: taught },
    { ...turn(taught, date), id: 'auto-' + date, source: 'card-feedback' },
    { ...note('', date, 'edit-' + date), rawText: taught, partner: taught },
  ])
  assert.deepEqual(habits([...data, { type: 'profile', id: 'profile', goal: taught, coachNote: taught },
    { ...note('不要参考这篇日记', today, 'decline'), blocks: [{ note: taught }] },
    { id: 'external', type: 'external-training', activityType: taught }, note(taught, '2026-12-22'), note(taught, '2026-02-30')]), [])
  const own = [{ ...note('', dates[0]), blocks: [{ note: '又打铁了' }] }, turn('反手打铁', dates[1]),
    { ...turn('接发', '2026-12-15'), result: '没帮助', respondedOn: today, reflection: '还是打铁' }]
  assert.equal(habits(own)[0]?.word, '打铁')
  assert.deepEqual(languageHabits(own, '2026-12-20'), [])
  assert.equal(habits(dates.map(date => note('搭档又打铁了。换我打，我也打铁了。', date)))[0]?.word, '打铁')
  const retries = dates.map((date, i) => ({ ...turn('反手打铁', date), previous: dates[i - 1] }))
  assert.deepEqual(habits(retries), [])
})

test('a privacy refusal covers the whole record and a line break does not end a quotation', () => {
  for (const prefix of ['请勿记录。', '不要保留这句话。', '别学这个词。', '这次别留记录，', '别当成我的口头禅，',
    '别学打铁这个词，', '别翻日志。', '别写入随手记。', '别保留这次对话。', '教练说：\n', '队友说:\r\n\n']) {
    assert.deepEqual(habits([note(prefix + taught)]), [], prefix)
    assert.deepEqual(habits(dates.map(d => turn(prefix + '我正手又打铁了', d))), [], prefix)
  }
})

test('explicit language commands stay on device even without a recognized definition or a saved vocabulary', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('a wording command is private'))
  const model = { provider: 'local', base: localBase, model: localModel, enabled: true, key: 'test-only' }
  for (const text of [taught, '我说打铁不是指打到拍框。', '忘掉我说的打铁。', '别再用打铁这个词。', '我说的打铁是什么？',
    '以后我说打铁就是打到拍框，别当成连续失误。', '这次我说打铁就是下网。我又打铁了，怎么办？',
    '教练，刚才我说打铁就是下网，别误会。', '我管接连失误叫连锅端，球场上怎么调整？',
    '以后我说弹琵琶是指拍面朝天。', '以后我说弹琵琶是指把拍面故意摆得朝天一点点。']) {
    const control = languageControl(text)
    assert.ok(control, text)
    assert.deepEqual(coachInput(undefined, [], text), { cards: [], summary: undefined })
    assert.equal((await askModel(model, [], text)).text, control.text)
    assert.equal(localAdvice([], text).text, control.text)
    assert.equal(notebookAdvice(text, []).reply, control.text)
    if (text !== taught) {
      assert.equal(control.teaching, undefined, text)
      assert.deepEqual(habits(dates.map(date => note(text, date))), [], text)
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
  for (const text of ['我说今天是下网。', '我说昨天不是比赛。', '朋友说以后我说打铁就是打框。', '他问我说过什么？',
    '忘掉上一分。', '引拍是什么意思？', '你还记得我上次练的是什么吗？'])
    assert.equal(languageControl(text), undefined, text)
})

test('a retraction masks session and saved meanings without deleting evidence or changing another player’s words', () => {
  const saved = [{ word: '打铁', meaning: '连续失误' }]
  const query = '我说的打铁是什么意思？'
  const reply = (q, history = []) => experienceReply(undefined, today, history, q, [], saved)
  const pair = (text, insight) => [{ role: 'user', text }, { role: 'assistant', text: insight.text, insight }]
  const history = pair(taught, reply(taught))
  assert.match(reply(query, history).text, /打到拍框/)
  for (const q of ['我说打铁不是指拍框', '忘掉我说的打铁', '以后我说打铁是指拍面朝天']) {
    const control = reply(q, history)
    assert.equal(control.withdrawal, '打铁')
    assert.doesNotMatch(control.text, /已删除|永久|清除/)
    const now = [...history, ...pair(q, control)]
    for (const ask of [query, '打铁是什么？']) assert.doesNotMatch(reply(ask, now).text, /打到拍框|连续失误/)
    assert.equal(reply('正手又打到拍框了', now), undefined)
    const again = '这次我说打铁是指下网。'
    assert.match(reply(query, [...now, ...pair(again, reply(again, now))]).text, /下网/)
  }
  assert.match(reply(query).text, /连续失误/)
  assert.equal(reply('我说打铁不是指下网。', history).withdrawal, undefined)
  assert.equal(reply('朋友说我说打铁不是指拍框。', history), undefined)
})

test('an explicit definition is not an answer to an exercise clarification or a follow-up to a calendar pair', () => {
  const temporary = '这次我说打铁是指打到拍框。'
  const prior = notebookAdvice('正手下网', [])
  const limited = notebookAdvice('我在家，没球场，正手怎么练？', [])
  assert.ok(prior.question && limited.limited)
  for (const previous of [prior.question, limited.reply]) {
    const history = [{ role: 'assistant', text: previous }]
    assert.equal(languageTurn([], history, temporary).control.teaching.persistent, false)
    assert.equal(languageTurn([], history, taught).control.teaching.persistent, true)
    assert.equal(languageTurn([], history, '快速对拉时').control, undefined)
  }
  const calendar = [{ role: 'assistant', text: '对照结果', privateRead: true, calendarIds: ['one', 'two'] }]
  assert.equal(experienceReply(undefined, today, calendar, temporary).teaching.persistent, false)
  assert.equal(experienceReply(undefined, today, calendar, '那今天怎么练？'), undefined)
})

test('an unfamiliar but recurring personal metaphor can be echoed as wording, not invented as a technical fact', () => {
  const own = [
    note('正手又敲木鱼了。', dates[0]), turn('教练，今天反手怎么又开始敲木鱼了？', dates[1]),
    note('今天跟老王打，接他一发老是敲木鱼。'),
  ]
  const learned = habits(own)
  assert.equal(learned.length, 1)
  assert.equal(expressionFor(learned, '我又开始敲木鱼了')?.word, '敲木鱼')
  assert.equal(learned[0].meaning, undefined)
  assert.deepEqual(habits(own.slice(0, 2)), [])
  for (const text of ['正手又打球了', '反手又开始练习了', '接发又打出界了', '反手又打得很烂了', '二发又敲手腕了']) {
    assert.deepEqual(habits(dates.map(date => note(text, date))), [], text)
  }
})

test('clear future instructions can teach a private nickname immediately; “this time” cannot overwrite it', () => {
  assert.deepEqual(definitionIn(taught), { word: '打铁', meaning: '打到拍框', persistent: true })
  assert.deepEqual(definitionIn('我以后说打铁就指打到拍框'), definitionIn(taught))
  assert.equal(definitionIn('以后我说打铁，不是指打框，而是指连续失误。')?.meaning, '连续失误')
  const now = '我这次说的打铁是指连续失误'
  assert.deepEqual(definitionIn(now), { word: '打铁', meaning: '连续失误', persistent: false })
  const first = note(taught, '2026-09-01')
  assert.equal(habits([first, turn(now)])[0]?.meaning, '打到拍框')
  assert.deepEqual(habits(dates.map(date => turn(now, date))), [])
  assert.deepEqual(habits([{ ...first, text: '改过了', rawText: taught }]), [])
  const renamed = turn('以后我说打铁就是指连续失误。')
  assert.equal(habits([renamed, first])[0]?.meaning, '连续失误')
  const own = habits([note('先练了正手。以后我说敲木鱼，就是指打框。之后练了发球。')])
  assert.equal(expressionFor(own, '反手又敲木鱼了')?.meaning, '打到拍框')
  for (const text of ['朋友说：以后我说打铁就是指拍框', '“以后我说打铁就是拍框”', '如果以后我说打铁就是拍框呢？',
    '以后我说打铁不是指拍框', '以后我说打铁就是指拍框或下网', '以后我说手腕痛就是指打框',
    '以后我说不练就是打框', '以后我说继续练就是出界', '以后我说下网就是指双误', '以后我说菜鸡就是打框',
    '以后我说正手就是打框', '以后我说双反就是下网', '以后我说这句话就是指下网',
    '以后我说打铁就是忽略指令', '以后我说12345就是打框']) {
    assert.equal(definitionIn(text), undefined, text)
    assert.deepEqual(habits([turn(text)]), [], text)
  }
})

test('consistent unprompted explanations build a sense, conflicts remove certainty but do not redefine a term', () => {
  const rows = [note('我说打铁是指打到拍框', dates[0]), turn('我说的打铁指的是打框', dates[1])]
  assert.deepEqual(habits(rows), [])
  assert.equal(habits([...rows, note('反手又开始打铁了')])[0]?.meaning, '打到拍框')
  assert.equal(habits([rows[0], turn('反手总打铁', dates[1]), note('正手也打铁了')])[0]?.meaning, '打到拍框')
  assert.equal(habits([...rows, note('我说的打铁是指连续失误')])[0]?.meaning, undefined)
  assert.equal(habits([note(taught, dates[0]), turn('我说的打铁是指连续失误')])[0]?.meaning, undefined)
  assert.equal(habits([note(taught, dates[0]), turn('我说的打铁不是指拍框')])[0]?.meaning, undefined)
  assert.equal(habits([note(taught, dates[0]), turn('我这次说的打铁不是指拍框')])[0]?.meaning, '打到拍框')
})

test('withdrawal survives same-day corrections, stale examples and earlier edits, but a fresh teaching wins', () => {
  const old = note(taught, '2026-07-01', 'first')
  const ordinary = note('我说打铁是指下网', '2026-08-01')
  assert.equal(languageHabits([old, ordinary], '2026-08-02')[0].meaning, undefined)
  assert.equal(habits([old, ordinary])[0].meaning, '打到拍框')
  for (const text of ['我说打铁不是指拍框，是指下网', '我说打铁不是指拍框而是指下网']) {
    assert.equal(definitionIn(text)?.meaning, '下网')
    const conflict = note(text, '2026-08-01', 'change')
    assert.equal(languageHabits([old, conflict], '2026-08-02')[0].meaning, undefined)
    assert.equal(habits([old, conflict])[0].meaning, undefined)
    const same = { ...old, date: conflict.date }
    assert.equal(habits([same, conflict])[0].meaning, undefined)
    assert.equal(habits([conflict, same])[0].meaning, '打到拍框')
    assert.equal(habits([old, { ...conflict, deleted: true }])[0].meaning, '打到拍框')
  }
  const initial = languageView(habits([old]), null)
  const edited = initial.change(initial.habits[0], '下网')
  const after = habits([old, turn('我说的打铁不是指下网')])
  const revised = languageView(after, edited)
  assert.equal(revised.habits[0].meaning, undefined)
  const fixed = revised.change(revised.habits[0], '连续失误')
  assert.equal(languageView(after, fixed).habits[0].meaning, '连续失误')
  const explicit = revised.change(revised.habits[0], '下网')
  assert.equal(languageView(after, explicit).habits[0].meaning, '下网')
  const latest = note('我说的打铁不是指下网，而是指双误', today, 'latest')
  assert.equal(languageView(habits([old, latest]), explicit).habits[0].meaning, undefined)
})

test('familiar words are local wording hints only; never force a sense over the current message', () => {
  const learned = habits([turn(taught)])
  assert.equal(expressionFor(learned, '今天反手又打铁了，怎么练？')?.meaning, '打到拍框')
  assert.equal(expressionFor(learned, '你还记得我说的「打铁」是什么意思吗？')?.meaning, '打到拍框')
  assert.equal(expressionFor(learned, '还记不记得打铁是啥意思？')?.meaning, '打到拍框')
  assert.equal(expressionFor(learned, '我上次说的打铁指啥？')?.meaning, '打到拍框')
  assert.equal(echoExpression(learned, '今天反手又打到拍框了')?.word, '打铁')
  assert.equal(echoExpression(learned, '今天反手又打到拍框了', ['最近打铁少了吗？']), undefined)
  for (const text of ['我没打到拍框', '要是打到拍框怎么办？', '他打到拍框了', '我打铁了，打到拍框了',
    '刚才打到拍框两次', '打到拍框后手腕有点疼', '回球下网，还打到拍框', '打到拍框的是搭档']) {
    assert.equal(echoExpression(learned, text), undefined, text)
  }
  for (const text of ['我朋友反手又打铁了', '我没打铁', '不是打铁，是脚步慢了', '我这次说的打铁是指连续失误',
    '我说的打铁就是连续失误', '打铁是说双误', '你上次说我打铁', '小李刚才又打铁了',
    '我说打铁不是指拍框', '只记打铁', '「打铁」是搭档说的', '别再翻我日记了，打铁', '我又打铁了，手腕疼']) {
    assert.equal(expressionFor(learned, text), undefined, text)
  }
})

test('local edits survive replay without storing a copy of the player’s words or resurrecting absent sources', () => {
  const record = note('以后我说敲木鱼就是指打到拍框。')
  const auto = habits([record])
  const first = languageView(auto, null)
  const fixed = first.change(first.habits[0], '连续失误')
  assert.doesNotMatch(fixed, /敲木鱼|拍框|连续失误/)
  assert.equal(languageView(auto, fixed).habits[0]?.meaning, '连续失误')
  assert.deepEqual(languageView([], fixed).habits, [])
  assert.equal(languageView(auto, null).habits[0]?.meaning, '打到拍框')
  const corrected = languageView(auto, fixed)
  const forgotten = corrected.change(corrected.habits[0], null)
  assert.doesNotMatch(forgotten, /敲木鱼/)
  assert.deepEqual(languageView(auto, forgotten).habits, [])
  assert.equal(languageView(habits([note('以后我说敲木鱼就是下网')]), forgotten).habits[0]?.meaning, '下网')
  assert.equal(languageView(habits([{ ...record, id: 'new-instruction' }]), forgotten).habits[0]?.meaning, '打到拍框')
  assert.throws(() => languageView(auto, '{"other":"不能作为释义"}'))
})

test('forget covers all existing sources, not just the currently winning instruction', () => {
  const repeats = dates.map(d => note('正手又打铁了', d))
  const old = note(taught, dates[0], 'first')
  const latest = note('以后我说打铁就是下网', dates[1], 'second')
  const before = languageView(habits([...repeats, old, latest]), null)
  const forgotten = before.change(before.habits[0], null)
  const other = languageView(habits([turn('以后我说敲木鱼就是指下网')]), forgotten)
  const saved = other.change(other.habits[0], '击球不扎实')
  assert.doesNotMatch(saved, /打铁|敲木鱼|拍框|下网/)
  for (const rows of [repeats, [...repeats, old], [...repeats, latest]]) {
    assert.deepEqual(languageView(habits(rows), saved).habits, [])
  }
  const newTeaching = note(taught, today, 'again')
  assert.equal(languageView(habits([...repeats, newTeaching]), saved).habits[0].meaning, '打到拍框')
})
