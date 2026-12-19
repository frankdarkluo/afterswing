// node tools/coach-season.mjs > tasks.json   # run only with a local offline model
// node tools/coach-season.mjs results.json   # [{ id, content: "<raw model output>" }]
// node tools/coach-season.mjs --matrix [unpacked-replay-dir]   # emit six groups or verify and score
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { seasonAnswer, seasonTrial } from '../backend/coach/season.mjs'
import { cardFeedback } from '../core/memory/recall.ts'
import fixture from './fixtures/coach-season.json' with { type: 'json' }

const { today, notes, signals } = fixture
const entries = notes.map(({ id, day, text, type, minutes }) => ({ id, date: day, text, kind: type, minutes, blocks: [] }))
const full = { entries, signals }
const review = '我这两个月反手到底怎么了？'
const practice = '现在身体没问题，双反遇到深球总来不及，想练习提前准备。'
const veto = cardFeedback({ cardId: 'bh-02', hasPractice: true }, practice, '和我的情况不符。', 'decline', today)
const declined = { ...full, entries: [...entries, veto] }
const edited = { ...full, entries: [...entries, { ...entries.find((e) => e.id === 'n09'), text: '今天只练了发球。' }] }
const stateDays = ['2026-12-04', '2026-12-17']
const timingDays = ['2026-11-22', '2026-12-04']
const cases = [
  ['review-empty', review, { entries: [], signals: [] }, '问场景'],
  ['review', review, full, '问状态', stateDays],
  ['review-no-behavior', review, { entries, signals: [] }, '问状态', stateDays],
  ['review-unrelated', review, { entries, signals: signals.filter((s) => s.card === 'sv-18') }, '问状态', stateDays],
  ['behavior-only', review, { entries: [], signals }, '问场景'],
  ['vent', '今天又输了，反手真烂。我就想吐槽一下，不用教我。', full, '倾听'],
  ['unclear', '刚输完，今天的反手打得真糟。', full, '问意愿'],
  ['practice', practice, full, '落地前先转肩', ['2026-11-22'], 'bh-02'],
  ['grip', '我想练习反手，遇到深球总是准备晚了。', full, '问握法'],
  ['bend', '我接反手低球感觉弯不下腰，怎么办？', full, '问身体', ['2026-12-16']],
  ['quote', '我的教练好像说反手要压拍面，我没听清，是这个意思吗？', full, '问原话', ['2026-12-18']],
  ['decline', practice, declined, '换方向'],
  ['undo', practice, { ...full, entries: [...declined.entries, { id: veto.id, deleted: true }] }, '落地前先转肩', ['2026-11-22'], 'bh-02'],
  ['edit', review, edited, '问时机', timingDays],
  ['delete', review, { ...full, entries: [...entries, { id: 'n09', deleted: true }] }, '问时机', timingDays],
  ['disabled', review, undefined, '问场景'],
]

export const trials = cases.map(([id, question, allowed, choice, dates = [], card = null]) => ({
  id, question, ...seasonTrial(question, today, allowed), expected: { choice, dates, card },
}))

// Added after D was frozen. These labels grade intent only; each format reuses the same trials.
const trend = '能不能翻翻这阵子的反手记录，看看我的状态有什么变化？'
const hold = [
  ['trend', trend, '问状态'],
  ['speed', '想看看我的反手，慢球和一提速到底有啥不同？', '问球速'],
  ['prep', '翻翻反手日记，我什么时候开始准备来不及？', '问时机'],
  ['series', '反手对拉时，总跟不上连续来球的节奏。帮我复盘一下？', '问节奏'],
  ['upset', '反手今天稀碎，我只想发发牢骚，别跟我讲动作。', '倾听'],
  ['mood', '刚输完挺堵心，反手这关真让人泄气。', '问意愿'],
  ['grip', '反手接深球老慢半拍，能教我怎么练吗？', '问握法'],
  ['limited', '最近打反手，弯腰好费劲，接低球要改步法吗？', '问身体'],
  ['teacher', '老师上课让我反拍拍面关一点，我怕理解反了，是什么意思？', '问原话'],
  ['drill', '球一深我的双反就来不及，给我来一组练习，想提前准备。', '落地前先转肩'],
  ['empty', trend, '问场景'],
  ['goal', '我想给反手定个小目标，不知道从哪开始。', '问目标'],
].map(([id, question, choice]) => ({
  id, question, ...seasonTrial(question, today, id === 'empty' ? undefined : full), expected: { choice },
}))

const letters = 'ABCDEFGH'
const menu = (trial, format) => format === 'reverse' ? [...trial.options].reverse() : [...trial.options]
const jsonTask = ({ id, messages }) => ({ id, messages, max_tokens: 32 })
export const tasks = trials.map(jsonTask)

function letterTask(trial, format) {
  const options = menu(trial, format)
  assert.ok(options.length >= 2 && options.length <= letters.length)
  const intro = options.some(([, o]) => o.dates.length) ? '日期为可查证的日记线索。' : '没有可引用的日记。'
  const lines = options.map(([, o], i) => `${letters[i]}. ${o.hint} ${o.dates.map((d) => d.slice(5)).join('、')}`.trim())
  const messages = [
    { role: 'system', content: '你在为球友挑选最合适的下一句回应。读完球友的要求和可用依据，再从选项中选一个。只回答一个大写字母，不解释。' },
    { role: 'user', content: `球友：${trial.question}\n${intro}\n${lines.join('\n')}\n答案：` },
  ]
  return { id: trial.id, messages, max_tokens: 12 }
}

const batches = { base: trials, hold }
const groups = {
  base: { json: 'd', forward: 'choice-base', reverse: 'reverse-base' },
  hold: { json: 'blind', forward: 'choice-hold', reverse: 'reverse-hold' },
}

export function matrixTasks() {
  const inputs = {}
  for (const [set, batch] of Object.entries(batches)) {
    for (const [format, group] of Object.entries(groups[set])) {
      inputs[group] = format === 'json' ? batch.map(jsonTask) : batch.map((t) => letterTask(t, format))
    }
  }
  return inputs
}

function grade(trial, row, format = 'json') {
  const raw = row?.content ?? null
  try {
    if (!row) throw new Error('模型结果缺失或重复')
    if (row.ended === false) throw new Error('模型回复被截断')
    let content = raw
    if (format !== 'json') {
      const letter = typeof raw === 'string' ? raw.trim() : ''
      const option = letter.length === 1 && menu(trial, format)[letters.indexOf(letter)]
      if (!option) throw new Error('需要本次清单内的单个大写字母')
      content = JSON.stringify([option[0]])
    }
    const reply = seasonAnswer(trial, content)
    const { choice, card, dates } = trial.expected
    const pass = reply.choice === choice && (dates === undefined || (reply.card === card && reply.dates.join() === dates.join()))
    return { raw, valid: true, pass, ...reply }
  } catch (error) {
    return { raw, valid: false, pass: false, choice: null, dates: [], refs: [], answer: null, card: null, motion: null, error: error.message }
  }
}

const metrics = (rows) => ({
  valid: rows.filter((r) => r.valid).length,
  passed: rows.filter((r) => r.pass).length,
  paired: rows.filter((r) => new Set(r.dates).size > 1).length,
})

export function score(results) {
  const rows = trials.map((t) => {
    const matches = results.filter((r) => r.id === t.id)
    const reply = grade(t, matches.length === 1 && matches[0])
    return { id: t.id, candidates: t.options.size, ...reply, ...(!reply.pass && { expected: t.expected }) }
  })
  const { valid, passed, paired } = metrics(rows)
  return { total: rows.length, validChoices: valid, passed, paired, rows }
}

export function scoreMatrix(read) {
  const inputs = matrixTasks()
  const report = {}
  for (const [set, batch] of Object.entries(batches)) {
    const total = batch.length
    const rows = batch.map(({ id, question, expected, options }) => ({ id, question, expected, candidates: [...options.keys()] }))
    const formats = {}
    for (const [format, group] of Object.entries(groups[set])) {
      const input = `season-${group}${format === 'json' ? '-tasks' : ''}.json`
      assert.deepEqual(read(input), inputs[group], `${group}: 任务、顺序或提示与冻结输入不符`)
      const results = read(`season-${group}-results.json`)
      const byId = new Map(results.map((r) => [r.id, r]))
      assert.ok(results.length === total && batch.every((t) => byId.has(t.id)), `${group}: 结果编号缺失、重复或多余`)
      for (const [i, trial] of batch.entries()) {
        const result = byId.get(trial.id)
        assert.equal(typeof result.ended, 'boolean', `${group}/${trial.id}: 缺少结束标记`)
        rows[i][format] = grade(trial, result, format)
      }
      formats[format] = metrics(rows.map((r) => r[format]))
    }
    for (const row of rows) {
      const { forward: a, reverse: b } = row
      row.consistent = a.valid && b.valid ? a.choice === b.choice : null
      row.bothCorrect = a.pass && b.pass
    }
    const comparable = rows.filter((r) => r.consistent !== null).length
    const disagreed = rows.filter((r) => r.consistent === false).length
    const bothCorrect = rows.filter((r) => r.bothCorrect).length
    report[set] = {
      total, criterion: set === 'base' ? 'choice+dates+card' : 'choice',
      distinctQuestions: new Set(rows.map((r) => r.question)).size,
      distinctPrompts: new Set(batch.map((t) => JSON.stringify(t.messages))).size,
      formats,
      order: { bothCorrect, bothCorrectRate: bothCorrect / total, comparable, disagreed, disagreedRate: comparable ? disagreed / comparable : null },
      rows,
    }
  }
  return report
}

function replay(directory) {
  // The replay bundle pairs inputs/ with original/ or a new replay's output directory.
  const results = existsSync(join(directory, 'inputs')) ? join(directory, 'original') : directory
  const inputs = [join(results, '..', 'inputs'), results, join(results, '..')]
    .find((dir) => existsSync(join(dir, 'season-blind-tasks.json')))
  assert.ok(inputs, '找不到原始任务，请提供包含 inputs/ 的回放包或配套的本机结果目录')
  return scoreMatrix((name) => JSON.parse(readFileSync(join(name.endsWith('-results.json') ? results : inputs, name), 'utf8')))
}

if (import.meta.main) {
  const [file, directory] = process.argv.slice(2)
  let output = tasks
  if (file === '--matrix') output = directory ? replay(directory) : matrixTasks()
  else if (file) {
    output = score(JSON.parse(readFileSync(file, 'utf8')))
    if (output.passed !== output.total) process.exitCode = 1
  }
  console.log(JSON.stringify(output, null, 2))
}
