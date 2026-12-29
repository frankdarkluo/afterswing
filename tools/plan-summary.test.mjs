import assert from 'node:assert/strict'
import { test } from 'node:test'
import { focusByName } from '../core/coaching/planCatalog.ts'
import { chosenFrames, shotLabel } from '../core/memory/planNotes.ts'
import { drillTitle, framePreviews, notePreview, trainingSummary } from '../frontend/src/coach/planSummary.ts'

test('单拍只列阶段与时间，跨拍沿用选图来源和顺序，不改导出说明', () => {
  const shots = ['a', 'b'].map((id, i) => ({
    id, enabled: true, date: '2026-12-29', focus: '上旋发球', context: '自练', camera: '侧面',
    frames: [
      { id: 'f1', phase: 'start', timestampMs: 100 + 2000 * i },
      { id: 'f2', phase: 'contact', timestampMs: 880 + 2000 * i },
      { id: 'f3', phase: 'end', timestampMs: 1201 + 2000 * i },
    ],
  }))
  const picks = chosenFrames({ images: [
    { shotId: 'b', frameId: 'f1' }, { shotId: 'b', frameId: 'f3' },
    { shotId: 'a', frameId: 'f1' }, { shotId: 'b', frameId: 'f2' },
  ] }, shots)
  const single = framePreviews(picks.slice(0, 2))
  assert.deepEqual(single.map(p => [p.source, p.caption]), [[undefined, '起点 2.10 秒'], [undefined, '终点 3.201 秒']])
  const [a, b] = shots.map(shotLabel)
  const preview = framePreviews(picks)
  assert.deepEqual(preview.map(p => p.source), [b, undefined, a, b])
  assert.deepEqual(preview.map(p => p.label), picks.map(p => p.label))
  assert.equal(preview[0].label, '2026-12-29 · 上旋发球 · 自练 · 侧面 · 起点 2.100 秒')
})

test('训练摘要只省略相等的总数和同一练法，不省略进界样本、反例或其他练法', () => {
  const run = '3 组 × 10 球 · 实打 30 球 · 二发进界 7/10（70%）'
  assert.equal(trainingSummary(run), '3 组 × 10 球 · 二发进界 7/10（70%）')
  assert.equal(trainingSummary('2 组 × 6 次 · 12 次'), '2 组 × 6 次')
  for (const text of ['2 组 × 6 球 · 实打 11 球', '实打 12 球', '练过，没数', '已关联球记'])
    assert.equal(trainingSummary(text), text)
  const cue = '转肩后往前送。'
  const vote = '练过，没数 · 本人评价：有帮助'
  const same = `${vote} · 练法「${cue}」`
  const veto = `实打 12 球 · 本人评价：没帮助 · 不再重复「${cue}」`
  assert.equal(trainingSummary(same, cue), vote)
  assert.equal(trainingSummary(same, '别的练法'), same)
  assert.equal(trainingSummary(veto, cue), veto)
})

test('预览只缩写同项同情境的转述，保留来源、不猜测画面或缺失的情境', () => {
  const topic = '接一发 · 对拉'
  const source = '教练反馈（本人转述）'
  const quote = '教练说，动作小一点，往前送。'
  const date = '2026-12-27'
  const text = `${date} · ${topic}：${quote}`
  assert.equal(drillTitle(focusByName('接一发')), '借力挡回中路')
  assert.deepEqual(notePreview(source, text, topic), { date, body: '动作小一点，往前送。' })
  assert.equal(notePreview('个人感受', text, topic).body, quote)
  assert.equal(notePreview('AI 假设（待核对）', text, topic).body, quote)
  assert.equal(notePreview('姿态摘要', text, topic), undefined)
  for (const where of ['接一发', '接一发 · 喂球', `${topic} · 本人关联 0.20 秒`])
    assert.equal(notePreview(source, `${date} · ${where}：${quote}`, topic), undefined)
})
