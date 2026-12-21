import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groups } from '../core/coaching/library.ts'
import { advise } from '../core/coaching/notebook.mjs'
import { starters } from '../core/coaching/starters.ts'
import { decline, diaryPair, diaryReply, diaryTopics, previousDiaryQuery } from '../core/memory/diary.ts'
import { personalModel } from '../core/memory/personal.ts'
import { decidePractice } from '../core/memory/practiceDecision.ts'
import { seasonContext } from '../core/memory/season.ts'
import { shotEvidence } from '../core/memory/shotEvidence.ts'
import sample from './fixtures/coach-season.json' with { type: 'json' }

const { today, notes } = sample
const entries = notes.map(({ id, day, type, text }) => ({ id, date: day, kind: type, text, blocks: [] }))
const q = '我这两个月反手到底怎么了？'
const pair = '对照 2026-12-04 和 2026-12-17 的反手笔记'

test('local diary lookup uses contrasting dated self-reports, not a coach quote, a score or a diagnosis', () => {
  const answer = diaryReply(entries, today, q)
  assert.equal(diaryReply(entries.toReversed(), today, pair), answer)
  assert.match(answer, /12-04 · 对拉「今天反手快球倒也接上了几个」.*12-17 · 比赛.*第一盘.*变了？/s)
  assert.doesNotMatch(answer, /正手|体力|疲劳|拍面|进步|退步|转肩/)
  assert.match(diaryReply(entries, today, '翻翻我这两个月的反手笔记，教练说过什么？'), /12-18.*可能拍面.*转述/s)
  for (const question of [q, pair]) {
    assert.match(diaryReply(undefined, today, question), /开启对话记忆/)
    assert.doesNotMatch(diaryReply([], today, question), /第一盘|12-17/)
  }
})

test('attribution checks the latest relevant note before deciding who tried a change or whether it was tried', () => {
  const own = { id: 'own', date: today, kind: '比赛', text: '我反手缩短引拍后更稳了。', blocks: [] }
  for (const [question, text, explanation] of [
    ['上次笔记里的反手缩短引拍更稳了，是我自己试的吗？', '搭档跟我说他反手缩短引拍后更稳了。', /转述.*不能算成你/],
    ['上次比赛反手更稳，是因为缩短引拍吗？', '我反手本来想缩短引拍，比赛中没试，感觉更稳了。', /没照做.*不能把结果归到/],
  ]) {
    const prior = { ...own, id: 'prior', date: '2026-12-18', text }
    assert.match(diaryReply([prior], today, question), explanation)
    assert.match(diaryReply([prior], today, question.replace('缩短引拍', '提前转肩')), /不能确定/)
    assert.match(diaryReply(undefined, today, question), /不能查看/)
    assert.match(diaryReply([prior], today, '别查我的笔记。' + question), /不查笔记/)
    for (const rows of [[own, prior], [prior, own]]) {
      const answer = diaryReply(rows, today, question)
      assert.match(answer, /12-19.*我反手缩短引拍后更稳了/)
      assert.match(answer, question.includes('自己') ? /是你自己试的/ : /不能确定是这招/)
      assert.doesNotMatch(answer, /12-18|搭档|没照做/)
    }
    assert.match(diaryReply([own, { ...prior, date: today }], today, question), /不能确定|说不准/)
  }
})

test('edits, deletion, same-day ambiguity and different shots do not silently select the wrong note', () => {
  const edited = entries.map(row => row.id === 'n09' ? { ...row, rawText: row.text, text: '今天发球挺顺。' } : row)
  assert.doesNotMatch(diaryReply(edited, today, q), /第一盘|12-17/)
  assert.ok(!seasonContext(q, today, { entries: edited, signals: [] }).evidence.some(o => o.sourceRecordId === 'n09'))
  assert.match(diaryReply(edited, today, pair), /重新选/)
  assert.match(diaryReply(entries.filter(r => r.id !== 'n06'), today, pair), /重新选/)
  assert.match(diaryReply([...entries, { ...entries[5], id: 'other' }], today, pair), /重新选/)
  assert.match(diaryReply(entries, today, '回顾我最近的正手笔记'), /换到正手老打短/)
  assert.doesNotMatch(diaryReply(entries, today, '回顾我最近的正手笔记'), /反手快球/)
})

test('calendar handoff follows an edit but never a replacement note on the same date', () => {
  const ids = ['n06', 'n09']
  const read = rows => diaryReply(rows, today, pair, [], ids)
  assert.match(read(undefined), /开启对话记忆/)
  assert.equal(read(entries), diaryReply(entries, today, pair))
  const edited = entries.map(r => r.id === 'n09' ? { ...r, text: '改过的反手观察' } : r)
  assert.match(read(edited), /改过的反手观察/)
  const replaced = edited.map(r => r.id === 'n09' ? { ...r, id: 'another' } : r)
  assert.match(read(replaced), /重新选/)
  assert.doesNotMatch(read(replaced), /改过的反手观察/)
  assert.match(diaryReply(replaced, today, pair), /改过的反手观察/)
})

test('short private follow-ups keep both calendar identities until the player changes the window', () => {
  const ids = ['n06', 'n09']
  const turn = (text, calendarIds) => [
    { role: 'user', text }, { role: 'assistant', text: '不读取回复', privateRead: true, calendarIds },
  ]
  const picked = turn(pair, ids)
  const follow = [...picked, ...turn('那反手呢？')]
  const replaced = entries.map(r => r.id === 'n09' ? { ...r, id: 'another', text: '同日另一篇反手观察。' } : r)
  for (const history of [picked, follow]) {
    assert.deepEqual(previousDiaryQuery(history).calendarIds, ids)
    assert.match(diaryReply(entries, today, '那反手呢？', history), /12-04.*12-17/s)
    assert.match(diaryReply(undefined, today, '那反手呢？', history), /开启对话记忆/)
    const reply = diaryReply(replaced, today, '那反手呢？', history)
    assert.match(reply, /重新选/)
    assert.doesNotMatch(reply, /同日另一篇|n06|n09/)
  }
  assert.match(diaryReply(replaced, today, '那本月呢？', follow), /同日另一篇/)
  assert.equal(previousDiaryQuery([...follow, ...turn('那本月呢？')]).calendarIds, undefined)
  assert.equal(previousDiaryQuery([...follow, ...turn('别查笔记。')]), undefined)
  assert.equal(previousDiaryQuery([...follow, { role: 'user', text: '反手' }, { role: 'assistant', text: '公开回答' }]), undefined)
})

test('declining memory stops this request before retrieval without claiming to change permissions', () => {
  const unreadable = new Proxy({}, { get() { assert.fail('declined request read training data') } })
  const history = [{ role: 'user', text: pair }, { role: 'assistant', privateRead: true, text: '先前的笔记' }]
  for (const input of [
    '我不授权你再查我的记录', '我不允许你使用我此前的日记', '我不想让你再读笔记了', '我不让模型看训练档案',
    '别再使用我的训练笔记', '这回不使用日记', '训练记录先不要再参考了', '不要把我的笔记发给模型',
    '别查我的随手记', '别翻我的日历', '别搜训练日志', '我的球记先不用看', '不要把练球手记传给模型',
    '不要让云端模型读取我的训练档案', '请不要将训练日记给大模型', '我不希望你查我的笔记',
    '不要给模型传我的训练记录', '不能把我的记录发给模型', '不可以向模型分享我的档案', '不准传我的训练日记',
    '不要联系之前的日记', '请关闭「允许当前模型参考」',
    '先关闭对话记忆', '我想关掉记忆', '我撤回对话记忆的授权', '我撤销授权', '请你忘掉之前的记录',
    '请忽略上次的训练档案', '我不授权了', '记忆授权我已经撤回了', '把对话记忆开关关掉',
  ]) {
    const text = input + '。第二盘反手慢半拍，还要继续练吗？'
    assert.ok(decline.test(text), input)
    assert.equal(decidePractice(unreadable, today, history, text), undefined, input)
    for (const sessions of [undefined, unreadable]) {
      assert.equal(diaryReply(sessions, today, text, history),
        '这次不查笔记。若要永久停用，请到「我的 → 训练档案」关闭「对话中参考记忆」。', input)
    }
  }
  for (const text of [
    '我授权你查看我的反手笔记。', '要不要参考我的反手笔记？', '需不需要翻我的反手日记？',
    '能不能看看我的反手笔记？', '可不可以翻一下我的反手日记？',
    '不用关掉记忆，回顾我的反手笔记。', '我没有撤回授权，查看我的反手笔记。',
    '我不希望你关闭记忆，查我的反手笔记。', '我不打算撤销授权，回顾反手笔记。',
    '不是不让你看笔记，查一下我的反手日记。', '我撤回刚才说的脚步问题，翻翻我的反手笔记。',
  ]) {
    assert.equal(decline.test(text), false, text)
    assert.match(diaryReply(entries, today, text), /12-04.*12-17/s, text)
    assert.match(diaryReply(undefined, today, text), /开启对话记忆/, text)
  }
})

test('use bounded local days, not future entries or a silently broadened date range', () => {
  const rows = ['2026-06-30', '2026-07-01', '2026-07-02', '2026-08-31', '2026-09-01']
    .map(date => ({ ...entries[0], id: date, date, text: `正手，${date}` }))
  const read = when => diaryReply(rows, '2026-08-31', `回顾${when}的正手日记`)
  assert.match(read('过去两个月'), /07-02.*08-31/s)
  assert.match(diaryReply(rows.filter(r => r.date !== '2026-07-02'), '2026-08-31', '回顾过去两个月的正手日记'), /07-01.*08-31/s)
  assert.doesNotMatch(read('最近60天'), /06-30|07-01|07-02|09-01/)
  assert.match(read('上个月'), /07-01.*07-02/s)
  assert.match(read('上周三'), /不能准确对照/)
  assert.match(read('这三个月'), /不能准确对照/)
  for (const text of ['反手接深球怎么练？', '帮我回顾哪些练法有帮助', '只想记录今天的反手变化', '我上个月练了多久？',
    '我这两个月反手老下网，怎么改？', '我最近练反手腰疼，怎么了？']) {
    assert.equal(diaryReply(entries, today, text), undefined)
  }
})

test('a diary reference is not a tactical question, permission or a permanent chat topic', () => {
  const history = []
  const read = (text) => {
    const answer = diaryReply(entries, today, text, history)
    history.push({ role: 'user', text }, { role: 'assistant', text: answer, privateRead: true })
    return answer
  }
  assert.match(read('帮我看看过去两个月的正手和反手笔记'), /想先看哪一拍/)
  assert.match(read('先看反手吧'), /12-04.*12-17/s)
  assert.match(read('教练具体原话呢？'), /12-18.*转述/s)
  assert.match(read('那上周呢？'), /没找到/)
  assert.match(diaryReply(undefined, today, '那本月呢？', history), /开启对话记忆/)
  history.push({ role: 'user', text: '说说比赛规则' }, { role: 'assistant', text: '其他话题' })
  assert.equal(diaryReply(entries, today, '那上周呢？', history), undefined)
  for (const text of ['我今天发球应该如何变化落点？', '我这周在练反手，直线和斜线有什么不同？',
    '我今天反手切削和上旋有什么不同？', '我这周发球练了几次？', '我这两个月反手打得很差，只想吐槽。'])
    assert.equal(diaryReply(undefined, today, text), undefined, text)
  for (const text of ['不要读我的日记，最近我反手有什么变化？', '这次别查我的笔记，我最近反手怎么了？']) {
    assert.equal(diaryReply(entries, today, text), diaryReply(undefined, today, text))
    assert.match(diaryReply(entries, today, text), /不查笔记/)
  }
})

test('spoken returns are neither our own serve nor a groundstroke, without losing a separate shot', () => {
  for (const text of ['反手接他二发不敢挥', '接对方的一发球来不及', '正手接快发总下网']) {
    assert.deepEqual(diaryTopics(text), ['接发'])
    assert.deepEqual(groups(text), ['rt'])
    assert.equal(shotEvidence(text, 'note'), undefined)
    assert.equal(advise(text, []).lesson, undefined)
    assert.equal(starters(personalModel([{ type: 'profile', id: 'profile', goal: text }]))[0].topic, 'return')
  }
  assert.deepEqual(groups('backhand RETURN of serve'), ['rt'])
  assert.deepEqual(diaryTopics('接他二发和接对方的一发都不稳'), ['接发'])
  assert.deepEqual(diaryTopics('我练了二发和反手接他二发'), ['发球', '接发'])
  assert.deepEqual(diaryTopics('接慢发后又练反手'), ['反手', '接发'])
})

test('respect the requested speaker, timing, last session and the difference between serve and return', () => {
  const rows = [
    ...entries, { ...entries[0], text: '球友说反手挥拍有问题' },
    { ...entries[1], text: '接发球站在发球线附近。' },
  ]
  const answer = text => diaryReply(rows, today, text)
  assert.doesNotMatch(answer('翻翻我这两个月的反手笔记，教练说过什么？'), /球友|喂的|11-06/)
  assert.doesNotMatch(answer('回顾最近一次反手笔记'), /12-17|12-04/)
  assert.match(answer('回顾最近一次反手笔记'), /12-18/)
  assert.match(answer('翻翻反手日记，我什么时候开始准备来不及？'), /11-22/)
  assert.match(answer('查询我最近的接发球日记'), /发球线/)
  assert.ok(!answer('查询我最近的发球日记').includes('发球线'))
  assert.match(answer('翻翻最近的放小球笔记'), /没找到/)
  for (const when of ['上周初', '最近几天', '过去几周', '这几天'])
    assert.match(answer(`回顾${when}的反手笔记`), /不能准确对照/)
  const negative = { ...entries[7], text: '反手没接上，腰很不舒服' }
  assert.match(diaryReply([...entries, negative], today, q), /12-04.*12-17/s)
})

test('keep the stated difference and its negation together, without re-asking what changed first', () => {
  for (const stop of ['。', '，', '；']) {
    const text = `第二盘反手又跟不上了${stop}两盘来球差不多${stop}最先乱的是脚步${stop}不是转肩。`
    const changed = entries.map(r => r.id === 'n09' ? { ...r, text } : r)
    for (const question of [q, pair]) {
      const reply = diaryReply(changed, today, question)
      assert.ok(reply.includes(`12-17 · 比赛「${text.slice(0, -1)}」`), reply)
      assert.doesNotMatch(reply, /哪里先变|有什么不同|[？?]/)
    }
  }
  const rows = [entries[5], { ...entries[8], text: '反手首盘挺顺。第二盘又跟不上了。来球差不多，脚步先乱了。' }]
  const reply = diaryReply(rows, today, q)
  assert.match(reply, /第二盘.*脚步先乱了」/)
  assert.doesNotMatch(reply, /哪里先变/)
  const explicit = { ...entries[8], text: '第二盘反手又跟不上了。两盘来球差不多。我最先乱的是脚步，不是转肩。' }
  assert.match(diaryReply([entries[5], explicit], today, q), /我最先乱的是脚步，不是转肩」$/)
})

test('a different speaker, stroke, event or unconfirmed guess cannot answer a question about this match', () => {
  for (const tail of ['。两盘来球相近。换到正手，最先乱的是脚步。', '，教练说最先乱的是脚步。',
    '。球友说是转肩。最先乱的是脚步。', '，发球时最先乱的是脚步。', '。上周另一场最先乱的是脚步。']) {
    const reply = diaryReply([entries[5], { ...entries[8], text: '第二盘反手又跟不上了' + tail }], today, q)
    assert.doesNotMatch(reply, /正手|发球|转肩|脚步|教练|球友|另一场/)
    assert.match(reply, /哪里先变了？/)
  }
  for (const detail of ['不是转肩。', '最先乱的是脚步吗？', '最先乱的是脚步还是转肩。', '不确定是不是脚步先乱。']) {
    const text = `第二盘反手又跟不上了，${detail}`
    assert.match(diaryReply([entries[5], { ...entries[8], text }], today, q), /哪里先变了？/)
  }
})

test('keep a reported phase as a report, and clarify only if the phase is missing or unclear', () => {
  const question = '帮我翻翻这两个月的反手笔记，教练说过什么？'
  const ask = text => diaryReply([{ ...entries[9], text }], today, question)
  assert.match(ask('教练说我的双反要注意拍面。引拍时，不是触球时。'), /引拍时，不是触球时」\n这是笔记里的转述。$/)
  for (const stop of ['。', '，', '而']) {
    const reply = ask(`教练说我的双手反拍只在引拍时注意拍面${stop}不是触球时。`)
    assert.match(reply, /引拍时注意拍面.不是触球时」.*转述/s)
    assert.doesNotMatch(reply, /哪一拍|哪个瞬间|[？?]/)
  }
  for (const note of ['教练说我的双反要注意拍面。', '老师说双反可能是在引拍时要注意拍面。',
    '教练说双反不是触球时。', '教练说双反要注意拍面。球友说是在引拍时。',
    '教练说双反要注意拍面，我觉得是在引拍时。', '教练说双反要注意拍面。第二盘我觉得是在引拍时。',
    '老师说双反要在引拍时注意拍面。没听清。']) {
    assert.match(ask(note), /转述.*哪个瞬间/)
    assert.doesNotMatch(ask(note), /球友|我觉得/)
  }
  assert.match(ask('教练说要看脚步。第二盘反手还是跟不上。'), /没找到/)
})

test('calendar themes and exact comparisons use the same topics and exclude whole video-marker lines', () => {
  const examples = { 反手: '双反', 正手: '正拍', 发球: '二发', 截击: '截球', 放小球: '放短', 接发: '接发球站在发球线附近', 战术: '相持时过早变直线' }
  const marker = `  视频 · 1.2 秒　${Object.keys(examples).join('。')}`
  assert.deepEqual(diaryTopics(marker), [])
  assert.deepEqual(diaryTopics('接一发、接二发球和接发球。'), ['接发'])
  assert.deepEqual(diaryTopics('反手，发球，反手，正手。'), ['反手', '正手', '发球'])
  assert.deepEqual(diaryTopics('反手截击放短，第一跳落在发球区。'), ['截击'])
  assert.deepEqual(diaryTopics('反手截击放短。底线正手放小球总是太深。'), ['截击', '放小球'])
  assert.deepEqual(diaryTopics('对手站网前时，我还在硬放小球。'), ['放小球'])
  const mixed = [{ ...entries[0], date: today, text: '反手截击放短太深。反手放小球时拍面不稳。' }]
  assert.doesNotMatch(diaryReply(mixed, today, '翻翻我的放小球日记'), /截击|太深/)
  assert.doesNotMatch(diaryReply(mixed, today, '翻翻我的截击日记'), /放小球|拍面/)
  for (const [topic, text] of Object.entries(examples)) {
    assert.deepEqual(diaryTopics(`${marker}\n${text}`), [topic])
    const compare = `对照 2026-01-02 和 2026-02-03 的${topic}笔记？`
    const [first, second, recent] = ['2026-01-02', '2026-02-03', today]
      .map(date => ({ ...entries[0], id: date, date, text: `${marker}\n${text}` }))
    const videoOnly = { ...first, id: 'video', text: marker }
    assert.deepEqual(diaryPair([videoOnly, second, first], topic), [first.id, second.id])
    const answer = diaryReply([videoOnly, first, recent, second], today, compare)
    assert.match(answer, /2026-01-02.*2026-02-03/s, topic)
    assert.doesNotMatch(answer, /视频|2026-12-19/)
    assert.match(diaryReply([videoOnly, second, recent], today, compare), /重新选/)
    assert.match(diaryReply([first, { ...first, id: 'other' }, second], today, compare), /重新选/)
    assert.match(diaryReply(undefined, today, compare), /开启对话记忆/)
  }
})

test('calendar chooses the same contrast as the coach, never two reports, marks or one day', () => {
  assert.deepEqual(diaryPair(entries, '反手'), ['n06', 'n09'])
  assert.deepEqual(diaryPair(entries.toReversed(), '反手'), ['n06', 'n09'])
  const old = entries[5]
  const partner = { ...entries[7], text: '球友说我的反手快球接上了。' }
  const coach = entries[9]
  const video = { ...entries[8], text: '视频 · 1.2 秒　标记。第二盘反手跟不上。' }
  assert.deepEqual(diaryPair([partner, coach], '反手'), [])
  assert.deepEqual(diaryPair([old, { ...old, id: 'same-day' }, partner, video, coach], '反手'), [])
  assert.deepEqual(diaryPair([old, partner, entries[8], coach], '反手'), ['n06', 'n09'])
  assert.deepEqual(diaryPair([], '反手'), [])
})
