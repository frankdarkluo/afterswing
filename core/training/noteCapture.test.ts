import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { feedbackCandidates, trainingCandidate } from './noteCapture.ts'
import { session, summarize, weeklyRates } from './training.ts'

const log = '今天正手上旋练了两组，每组10球。教练说我引拍有点晚，提前转肩之后舒服多了。二发练了30个，最后10个进了7个。'
const spin = { category: 'fh', tag: 'fh.topspin' }
const serve = { category: 'sv', tag: 'sv.first_second', serve: '二发' }
const feedback = (s: string) => feedbackCandidates(s, ['正手上旋'])

test('按组保留明确的比赛场合，不从计划或同一场其他项目猜测', () => {
  const captured = trainingCandidate('二发比赛打了30个，最后10个进了7个。正手上旋对拉55球。')!
  assert.deepEqual(captured.blocks, [
    { ...serve, match: true, balls: 20 }, { ...serve, match: true, balls: 10, hits: 7 },
    { ...spin, method: '对拉', balls: 55 },
  ])
  assert.deepEqual(trainingCandidate('正手上旋比赛练过没数。')!.practiced, [{ ...spin, match: true }])
})

test('逗号不是换人：保留教练转述，模型和不明来源不能替本人评价', () => {
  for (const prefix of ['教练说，', '教练说,', '老师提醒：', '教练认为', '教练说', '教练反馈，', '老师的意见是，', '教练点评：']) {
    const text = prefix + '正手上旋更稳了'
    assert.deepEqual(feedbackCandidates(text + '。AI认为正手上旋有帮助。'),
      [{ focus: '正手上旋', type: '教练反馈', text }])
  }
  for (const text of ['AI认为正手上旋有帮助。', 'AI说，正手上旋更稳了。', '模型建议，正手上旋更稳了。',
    'ChatGPT 认为正手上旋有帮助。', '听说，正手上旋更稳了。', '朋友说，正手上旋有效。',
    '智能体认为正手上旋有帮助。', 'AI说，\n正手上旋更稳了。', '教练复盘后，正手上旋更稳了。']) {
    assert.deepEqual(feedback(text), [], text)
  }
  assert.deepEqual(feedbackCandidates('教练说，正手上旋更稳了，但我觉得没帮助。'), [
    { type: '教练反馈', focus: '正手上旋', text: '教练说，正手上旋更稳了' },
    { type: '个人感受', focus: '正手上旋', text: '但我觉得没帮助' },
  ])
  assert.ok(feedback('教练说正手上旋更稳了，有帮助。').every(n => n.type === '教练反馈'))
  assert.deepEqual(feedbackCandidates('AI说正手上旋有帮助，我觉得正手上旋没帮助。'),
    [{ type: '个人感受', focus: '正手上旋', text: '我觉得正手上旋没帮助' }])
  assert.deepEqual(feedbackCandidates('一发手感不错。AI说，二发更稳了，但我觉得没帮助。').at(-1),
    { type: '个人感受', focus: '二发入区', text: '但我觉得没帮助' })
})

test('按原话的两组十球和二发三十球起草，最后十个进七个不是三十个进七个', () => {
  const capture = trainingCandidate(log)!
  assert.deepEqual(capture.lines, ['正手上旋 · 2 组 × 10 球', '二发 · 30 球，最后 10 球进 7 球'])
  assert.deepEqual(capture.blocks, [
    { ...spin, balls: 10 }, { ...spin, balls: 10 },
    { ...serve, balls: 20 }, { ...serve, balls: 10, hits: 7 },
  ])
  assert.deepEqual(capture.practiced, [])
  assert.doesNotMatch(JSON.stringify(capture), /教练|提前转肩|练了|\"text\"|\"rawText\"|\"date\"|\"note\"/)
  const row = session.parse({ id: randomUUID(), date: '2026-12-27', kind: '自练', text: log, blocks: capture.blocks })
  assert.equal(summarize([row]).balls, 50)
  assert.equal(row.text, log)
  assert.deepEqual(weeklyRates([row]), [])
  assert.deepEqual(feedbackCandidates(log), [
    { type: '教练反馈', focus: '正手上旋', text: '教练说我引拍有点晚' },
    { type: '个人感受', focus: '正手上旋', text: '提前转肩之后舒服多了' },
  ])
})

test('支持明确的乘法、中文数词与全角数字，保留练习单位、未计量和实发零命中', () => {
  for (const line of ['正手上旋 2 组 × 10', '正手上旋２x１０球', '今天练了正手上旋两组，每组十球', '今天正手上旋两组，每组打了 10 个球']) {
    assert.deepEqual(trainingCandidate(line)?.blocks, Array(2).fill({ ...spin, balls: 10 }))
  }
  const mixed = trainingCandidate('正手上旋对拉打了20球，二发练了三十个，前十个进了零个。')!
  assert.deepEqual(mixed.blocks, [{ ...spin, method: '对拉', balls: 20 }, { ...serve, balls: 10, hits: 0 }, { ...serve, balls: 20 }])
  const noBalls = trainingCandidate('我练了正手上旋，没数。抛球3组×5次。连续截击2组×8轮。')!
  assert.deepEqual(noBalls.blocks, [])
  assert.deepEqual(noBalls.practiced, [spin, { category: 'sv', tag: 'sv.toss', amount: 15, unit: '次' },
    { category: 'vo', amount: 16, unit: '轮' }])
  assert.deepEqual(trainingCandidate('一发练了十个，进了七个。')!.blocks,
    [{ ...serve, serve: '一发', balls: 10, hits: 7 }])
})

test('不捡计划、提问、他人、模糊数字、计分、错误单位、转述和视频标记里的练习量', () => {
  for (const text of [
    '明天正手上旋两组，每组10球。', '下次计划：\n正手上旋2×10', '计划是正手上旋2×10。', '正手上旋2×10？',
    '正手上旋2组×10球行不行', '正手上旋没练两组，每组10球', '不是我，正手上旋2×10', '朋友练了正手上旋2×10',
    '教练说：\n正手上旋两组，每组10球。', '队友正手上旋2×10', '听说，正手上旋2×10', '正手上旋差不多10球',
    '视频 · 3.17 秒　正手上旋2×10。二发30个。', '二发 6:4', '比分 2×10', '正手上旋 02:10',
    '二发练了10个，最后20个进了7个。', '二发10个进了11个', '二发进了7个', '二发30个，最后10个得了7分',
    '正手上旋2组', '正手上旋0×10', '正手上旋9999×9999', '连续截击10球', '正手上旋3轮', '抛球10次进了7次',
    '正手上旋20球，记错了。', '不要记住这条。二发30球。', '正手上旋2×10。'.repeat(9),
  ]) assert.equal(trainingCandidate(text), undefined, text)
  assert.deepEqual(trainingCandidate('正手上旋10球。\n视频 · 1.5 秒　上旋发球20个。')?.blocks,
    [{ ...spin, balls: 10 }])
})

test('分开个人感受与教练转述；只有一个可匹配的默认项才补重点，跨话题后不沿用', () => {
  assert.deepEqual(feedbackCandidates('提前转肩之后舒服多了。'), [])
  assert.deepEqual(feedbackCandidates('提前转肩之后舒服多了。', ['正手上旋', '正手深度']), [])
  assert.deepEqual(feedback('提前转肩之后舒服多了。'), [{ type: '个人感受', focus: '正手上旋', text: '提前转肩之后舒服多了' }])
  assert.deepEqual(feedbackCandidates('教练说正手引拍有点晚。', ['正手上旋', '二发入区']),
    [{ type: '教练反馈', focus: '正手上旋', text: '教练说正手引拍有点晚' }])
  assert.deepEqual(feedback('正手上旋感觉很顺。二发感觉很紧张。').map(r => r.focus), ['正手上旋', '二发入区'])
  for (const s of [
    '反手练了10球，手感很顺', '朋友说正手上旋感觉舒服', '教练说他正手上旋有点晚', '教练没说我引拍晚',
    '我不是说正手上旋很舒服', '正手上旋感觉很顺吗？', '正手上旋明天会更稳了', '换到左手之后舒服多了',
    '正手上旋感觉舒服。只在本机保存。', '正手上旋感觉很顺。不要告诉模型。', '教练说我手腕疼痛',
    '教练说我的手机号和电话不要公开', '视频 · 2.11 秒　教练说引拍晚。', '正手上旋和双反高球都感觉很顺。',
  ]) assert.deepEqual(feedback(s), [], s)
  assert.deepEqual(feedbackCandidates('单反感觉挺舒服。', ['双反准备']), [])
})
