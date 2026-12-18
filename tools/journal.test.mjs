import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { advise, capture, route, compare, lessons } from '../core/coaching/notebook.mjs'

const beginner = '我刚学网球两个月，为什么正手老下网？'
const first = { ...advise(beginner, []), id: 1 }
test('反手挑高、放短和接发不会被当作底线双反或抛球；查卡不产生诊断', () => {
  const memory = {
    lookup: () => ({ id: 'lb-02', cue: '左手放开，右手送高', practice: undefined }),
    model: { facts: {} },
  }
  const prompt = '反手挑高，单手怎样把球送深？'
  const answer = advise(prompt, [], {}, undefined, memory)
  assert.deepEqual(answer.reference, { id: 'lb-02', practice: false })
  assert.equal(answer.reply, '左手放开，右手送高')
  assert.ok(!answer.lesson)
  for (const q of [prompt, '反手放小球时，怎样稳住拍面？', '接一发来不及，怎么借力挡回去？'])
    assert.ok(!advise(q, []).lesson)
  assert.ok(!advise('在家，' + prompt, [], {}, undefined, memory).reference)
  assert.ok(!advise('手腕痛，' + prompt, [], {}, undefined, memory).reference)
  memory.model.facts = { hasCoach: true, coachNote: '反手先练步法' }
  assert.match(advise(prompt, [], {}, undefined, memory).reply, /反手先练步法/)
})

test('保存原话和时长；缺失时长、比分和对手保持空白', () => {
  const text = ' 今天打了一个半小时，正手比上周稳定，但二发还是不敢发力。\n'
  assert.deepEqual(capture(text), { text, kind: '训练', minutes: 90, score: '', rival: '' })
  assert.equal(capture('正手感觉很好').minutes, null)
  const match = capture('今天和老王打了两个小时，打了两盘，6:4、3:6。')
  assert.deepEqual([match.rival, match.score, match.minutes, match.kind], ['老王', '6:4、3:6', 120, '比赛'])
})
test('只记录时跳过模型和诊断', async () => {
  const text = '只想记录一场比赛'
  let calls = 0
  await route(text, 'test', () => calls++)
  assert.equal(calls, 0)
  assert.deepEqual(advise(text, [first]), capture(text))
})
test('区分本人陈述和假设，练习有可核对的结果', () => {
  assert.equal(first.text, beginner)
  assert.match(first.lesson.guess, /可能/)
  assert.match(first.lesson.check, /6 球/)
  assert.match(first.question, /慢球/)
})
test('接续已知的训练条件和原始记录，不重复追问', () => {
  const note = { id: 3, ...capture('快速对拉时正手开始下网') }
  const next = advise('今天正手又不行了', [first, note])
  assert.equal(next.previous, 1)
  assert.equal(next.evidence, 3)
  assert.equal(next.question, null)
  assert.equal(next.lesson.id, 'early')
  assert.equal(advise('正手下网', [note]).question, null)
})
test('反馈与反例分离，否定后不再坚持旧猜想', () => {
  const prior = advise('正手快球下网', [])
  const corrected = advise('今天呢？', [{ ...prior, rejected: true, result: '有帮助' }])
  assert.notEqual(corrected.lesson.id, prior.lesson.id)
  assert.match(corrected.reply, /否定/)
  assert.equal(advise('正手快球下网', [{ ...first, result: '有帮助' }]).lesson.id, first.lesson.id)
})
test('没帮助时切换，候选耗尽后停止', () => {
  const history = []
  const tried = new Set()
  for (let i = 0; i < 3; i++) {
    const turn = advise(beginner, history)
    tried.add(turn.lesson.id)
    history.push({ ...turn, result: '没帮助' })
  }
  assert.equal(tried.size, 3)
  assert.equal(advise(beginner, history).lesson, undefined)
})
test('场地、目标和疼痛优先于之前的有效练习', () => {
  const limited = '今天没有球场、没有陪练，只有 15 分钟'
  assert.match(advise(limited, []).reply, /空手/)
  assert.match(advise(limited, [{ ...first, result: '有帮助' }]).lesson.how, /空手/)
  assert.match(advise('练什么', [], { goal: '减少正手失误', condition: '在家' }).lesson.how, /空手/)
  assert.equal(advise('手腕疼', [first]).lesson, undefined)
})
test('只比较同一练习的明确达标次数', () => {
  const a = { ...first, hits: 3, measured: '2026-12-01' }
  const b = { ...first, id: 2, hits: 6, measured: '2026-12-08' }
  assert.match(compare([a], b), /3 次 → .*6 次/)
  assert.match(compare([{ ...a, lesson: lessons.space }], b), /还没有/)
  assert.equal(compare([a], first), undefined)
})
test('模型超时、异常输出均退回本地，记录仍可用', async () => {
  for (const request of [
    async () => {
      throw Error()
    },
    async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '错误诊断' } }] }) }),
  ]) {
    assert.deepEqual(await route('老下网', 'test', request), { offline: true })
    assert.ok(advise('老下网', [first]).lesson)
    assert.equal(capture('打了半小时').minutes, 30)
  }
})
test('入门建议绑定现存技术卡和两种主题的正确示范', () => {
  const cards = Object.values(
    JSON.parse(readFileSync(new URL('../content/wiki/wiki.json', import.meta.url))).categories,
  ).flat()
  for (const l of Object.values(lessons)) {
    const c = cards.find((c) => c.id === l.card)
    assert.equal(c.review.status, '待审')
    for (const theme of ['light', 'dark'])
      assert.ok(
        existsSync(
          new URL(
            '../content/media/flat/' + c.anim.id + '-' + c.anim.phase + '-' + theme + '.png',
            import.meta.url,
          ),
        ),
      )
  }
})

test('自然语言反馈保留原话，跨轮避开无效方法', () => {
  const second = { ...advise('上次练了好几遍，没帮助', [first]), id: 2 }
  assert.equal(second.feedback.result, '没帮助')
  assert.notEqual(second.lesson.id, first.lesson.id)
  assert.notEqual(advise('正手又下网了', [first, second]).lesson.id, first.lesson.id)
  assert.equal(first.result, undefined)
  assert.equal(advise('如果没用怎么办？', [first]).feedback, undefined)
})
test('用户纠正准备时机后，下一轮仍然保留反例', () => {
  const fast = { ...advise('正手快球下网', []), id: 1 }
  const correction = { ...advise('不是准备晚，我一直都准备得很早', [fast]), id: 2 }
  assert.equal(correction.feedback.rejected, true)
  assert.notEqual(advise('正手还是快球下网', [fast, correction]).lesson.id, 'early')
})

test('模型只接收本次问题，不允许自定义诊断或写入记录', async () => {
  let messages
  const result = await route('球抛不直', 'test', async (url, options) => {
    messages = JSON.parse(options.body).messages
    return { ok: true, json: async () => ({ choices: [{ message: { content: '发球' } }] }) }
  })
  assert.deepEqual(result, { label: '发球' })
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[1], { role: 'user', content: '球抛不直' })
  assert.equal(advise('球抛不直', [], {}, result.label).lesson.id, 'toss')
})
test('模糊目标先澄清，不把力量和下网混在一起', () => {
  const clarification = advise('我的正手没有力量', [])
  assert.match(clarification.reply, /深一点/)
  assert.equal(clarification.lesson, undefined)
})

test('双反时机问题关联现有开拍技术卡，仍尊重条件、纠正和真人教练要求', () => {
  const question = '遇到深球，双反总是来不及。'
  const suggestion = { ...advise(question, []), id: 1 }
  assert.equal(suggestion.text, question)
  assert.equal(suggestion.topic, '反手')
  assert.equal(suggestion.lesson.card, 'bh-02')
  for (const text of ['双手反拍总是打晚了', '双手反手总来不及', '双反总慢半拍？'])
    assert.equal(advise(text, []).lesson.id, 'bhReady')
  assert.equal(advise('双反手腕痛', []).lesson, undefined)
  assert.equal(advise(question, [], { hasCoach: true, coachNote: '反手先练脚步' }).lesson, undefined)
  assert.notEqual(advise(question + '今天没场地', []).lesson.id, 'bhReady')
  assert.notEqual(advise('今晚双反离身体太近', []).lesson.id, 'bhReady')
  assert.notEqual(advise(question, [{ ...suggestion, rejected: true }]).lesson.id, 'bhReady')
  assert.notEqual(advise(question, [{ ...suggestion, result: '没帮助' }]).lesson.id, 'bhReady')
})
