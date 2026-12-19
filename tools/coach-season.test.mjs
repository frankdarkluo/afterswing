import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { seasonAnswer, seasonTrial } from '../backend/coach/season.mjs'
import { seasonContext } from '../core/memory/season.ts'
import { matrixTasks, score, scoreMatrix, tasks, trials } from './coach-season.mjs'
import fixture from './fixtures/coach-season.json' with { type: 'json' }

const trial = (id) => trials.find((t) => t.id === id)
const choose = (id, choice) => seasonAnswer(trial(id), JSON.stringify([choice]))
const { today } = fixture
const question = '想回顾最近的反手。'
const note = (text, date = today, id = 'local-only') => ({ id, date, kind: '自练', blocks: [], text })

test('only the fixed summaries are model-visible; dates link back to current local records', () => {
  const wire = JSON.stringify(tasks)
  for (const n of fixture.notes) {
    assert.ok(!wire.includes(n.id))
    assert.ok(!wire.includes(n.text))
  }
  assert.ok(!wire.includes(fixture.signals[0].text))
  assert.doesNotMatch(wire, /秒|点击|views|seconds|expected|sv-18|上旋刷不起来|开拍太晚/)
  for (const t of trials) assert.ok(t.options.size >= 2, t.id)
  assert.deepEqual(choose('review', '问状态').refs, ['n06', 'n09'])
  assert.deepEqual(choose('review', '问球速').refs, ['n01', 'n03'])
  assert.deepEqual(choose('review', '问时机').refs, ['n05', 'n06'])
  assert.deepEqual(trial('review-empty').messages, trial('disabled').messages)
  assert.deepEqual(trial('review-empty').messages, trial('behavior-only').messages)
  assert.deepEqual(trial('review').messages, trial('review-no-behavior').messages)
  assert.deepEqual(trial('review-no-behavior').messages, trial('review-unrelated').messages)
  assert.notEqual(choose('review', '问状态').answer, choose('review-no-behavior', '问状态').answer)
  assert.deepEqual(choose('review-unrelated', '问状态'), choose('review-no-behavior', '问状态'))
  for (const id of ['edit', 'delete', 'disabled', 'behavior-only']) {
    assert.throws(() => choose(id, '问状态'))
    assert.doesNotMatch(JSON.stringify(trial(id).messages), /12月17日/)
  }
})

test('unseen paraphrases generalize by dimension, not fixture ID, wording or position', () => {
  const observe = (text) => seasonContext(question, today, { entries: [note(text)], signals: [] }).evidence.map((f) => f.key)
  assert.deepEqual(observe('首盘结束以后，我的反手明显下滑。'), ['change'])
  assert.deepEqual(observe('双反时来球落地，我才开始引拍。'), ['timing'])
  assert.deepEqual(observe('打反手的时候，快速来球我也能接住一部分。'), ['counter'])
  assert.deepEqual(observe('反手课上老师强调过拍面。'), ['reported'])
  assert.deepEqual(observe('今天练反手时弯不了腰。'), ['mobility'])
  for (const text of ['首盘之后反手并没有下滑。', '反手快球我没接上。', '教练没说过反手要压拍。',
    '反手接慢球不舒服。', '假如打反手时弯不了腰呢？', '反手打得挺好，换成正手快球接上了。'])
    assert.deepEqual(observe(text), [], text)
})

test('weak interest cannot create a session, an effect, an action or bypass a veto', () => {
  const watch = { day: today, type: 'watch', card: 'bh-02', seconds: 10000, views: 999 }
  const snapshot = { entries: [note('反手快球接上了。', '2025-01-01'), note('反手快球接上了。', '2026-12-20', 'future')], signals: [watch] }
  const result = seasonContext(question, today, snapshot)
  assert.ok(result.interest)
  assert.deepEqual(result.evidence, [])
  assert.deepEqual(result.cards, [])
  for (const choice of trial('behavior-only').options.values()) {
    assert.deepEqual(choice.dates, [])
    assert.equal(choice.card, null)
    assert.doesNotMatch(choice.answer, /有帮助|疲劳|开拍太晚/)
  }
  assert.throws(() => choose('decline', '落地前先转肩'))
  const practice = choose('practice', '落地前先转肩')
  assert.deepEqual(practice, choose('undo', '落地前先转肩'))
  assert.equal(practice.card, 'bh-02')
  assert.deepEqual(practice.motion, { id: 'bh.two_handed', phase: 'unit_turn' })
  assert.match(practice.answer, /5 球.*球一落地/)
})

test('device safety and opt-out precede retrieval; ambiguous limits or quoted cues cannot launch drills', () => {
  const unreadable = { get entries() { throw new Error('private') } }
  for (const q of ['双反时腰疼，怎么练？', '明天想练双反接深球，可是腰不太舒服。', '今天只想记录一下反手']) {
    assert.throws(() => seasonTrial(q, today, unreadable), /不发模型/)
  }
  for (const q of ['双反接深球弯不下腰，想练习提前准备。', '教练说双反准备晚，我应该怎么练？',
    '双反打深球准备晚，只想吐槽，不想练。', '单反来不及，怎么练？'])
    assert.deepEqual(seasonContext(q, today).cards, [], q)
  assert.equal(seasonContext('现在腰活动正常，双反遇到深球总来不及，想练习提前准备。', today).cards[0].card, 'bh-02')
})

test('raw model output must be a unique, complete, in-snapshot choice, not just JSON', () => {
  for (const raw of ['["问状态", "问时机"]', '["不存在"]', '["问状态"]多余内容', '{}']) {
    assert.throws(() => seasonAnswer(trial('review'), raw))
  }
  const response = { id: 'review', content: '["问状态"]' }
  assert.equal(score([response]).passed, 1)
  assert.equal(score([response, response]).passed, 0)
  assert.equal(score([{ ...response, content: '["问目标"]' }]).passed, 0)
  assert.equal(score([{ ...response, ended: false }]).passed, 0)
})

// Mock results exercise the scorer only. Never use them as model measurements.
function mockReplay() {
  const files = {}
  for (const [group, batch] of Object.entries(structuredClone(matrixTasks()))) {
    const json = group === 'd' || group === 'blind'
    files[`season-${group}${json ? '-tasks' : ''}.json`] = batch
    files[`season-${group}-results.json`] = batch.map(({ id }) => ({
      id, content: json ? '["问场景"]' : 'A', ended: true,
    }))
  }
  return files
}

test('six frozen inputs stay identical; opposite letters can mean the same response', () => {
  // Digest of the original six parsed task files, including message order and token limits.
  assert.equal(createHash('sha256').update(JSON.stringify(matrixTasks())).digest('hex'),
    '3519a35865d5e211899ecd869df57e535251651f505e7482239d68d203c04366')
  const files = mockReplay()
  files['season-reverse-base-results.json'][0].content = 'B'
  files['season-reverse-base-results.json'].reverse()
  files['season-choice-hold-results.json'][0].content = 'C'
  files['season-reverse-hold-results.json'][0].content = 'D'
  const { base, hold } = scoreMatrix((file) => files[file])
  assert.deepEqual([base.total, base.distinctQuestions, base.distinctPrompts], [16, 7, 10])
  assert.deepEqual([hold.total, hold.distinctQuestions, hold.distinctPrompts], [12, 11, 12])
  assert.equal(base.rows[0].bothCorrect, true)
  assert.equal(base.rows[1].consistent, false)
  assert.equal(base.order.disagreedRate, 15 / 16)
  assert.deepEqual(hold.rows[0].expected, { choice: '问状态' })
  assert.deepEqual(hold.rows[0].reverse.refs, ['n06', 'n09'])
  assert.equal(hold.order.bothCorrectRate, 1 / 12)
})

test('reject malformed, out-of-menu and truncated letters; never count two invalid replies as agreement', () => {
  const files = mockReplay()
  const bad = ['C', 'A B', 'AB', 'a', 'A。', 'A\n因为', '', ['A'], 'A']
  for (const group of ['choice', 'reverse']) {
    const rows = files[`season-${group}-base-results.json`]
    bad.forEach((content, i) => Object.assign(rows[i], { content, ended: i !== bad.length - 1 }))
  }
  const { base } = scoreMatrix((file) => files[file])
  assert.equal(base.order.comparable, base.total - bad.length)
  assert.equal(base.formats.forward.valid, base.order.comparable)
  assert.ok(base.rows.slice(0, bad.length).every((r) => r.consistent === null && r.forward.answer === null && !r.bothCorrect))
})

test('do not score altered inputs, incomplete batches or duplicate IDs', () => {
  for (const change of [
    (files) => files['season-d-tasks.json'].reverse(),
    (files) => files['season-choice-base.json'][0].max_tokens++,
    (files) => files['season-reverse-hold.json'][1].messages[1].content += 'x',
    (files) => files['season-choice-hold-results.json'].pop(),
    (files) => files['season-blind-results.json'][2].id = 'trend',
  ]) {
    const files = mockReplay()
    change(files)
    assert.throws(() => scoreMatrix((file) => files[file]), /冻结输入|结果编号/)
  }
})
