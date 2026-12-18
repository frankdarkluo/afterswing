import { fstatSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import {
  askModel, availableModels, betaBase, CoachInputError, credential, leaveBeta, localBase, localModel, problem,
  redeemInvite, testQuestion,
} from '../core/coaching/api.ts'
import { publicCards as cards, shortlist } from '../core/coaching/library.ts'
import { lessons } from '../core/coaching/homeLessons.ts'
import { starters } from '../core/coaching/starters.ts'
import { personalModel } from '../core/memory/personal.ts'

let flags
try {
  flags = parseArgs({
    options: {
      beta: { type: 'boolean' },
      local: { type: 'boolean' },
      base: { type: 'string', default: localBase },
      model: { type: 'string', default: localModel },
      'key-file': { type: 'string', default: join(homedir(), '.config/afterswing/coach.key') },
    },
  }).values
  if (flags.beta && process.argv.length !== 3) throw Error()
} catch {
  // parseArgs errors may quote an accidentally supplied credential.
  console.error('参数无效。--beta 必须单独使用，不能与 --local 混用；邀请码只能通过标准输入管道提供。')
  process.exit(1)
}

const cases = Object.entries(lessons).map(([topic, lesson]) => ({
  id: topic,
  question: starters(personalModel([]), topic)[0].question,
  expected: lesson.card,
}))
const controls = [
  { id: 'weather', question: '今天天气怎么样', expected: null },
  { id: 'court-price', question: '附近球场价格', expected: null },
  { id: 'thanks', question: '谢谢，先不练了', expected: null },
]
const dataset = [...cases, ...controls]
const results = dataset.map(row => {
  const matches = shortlist(cards, [], row.question)
  return {
    id: row.id,
    expected: row.expected,
    actual: matches[0]?.id ?? null,
    invalid: matches.some(candidate => !cards.some(card => card.id === candidate.id)),
  }
})
for (let i = 0; i < 20; i++)
  for (const row of dataset) shortlist(cards, [], row.question)
const times = []
for (let i = 0; i < 200; i++) {
  for (const row of dataset) {
    const start = performance.now()
    shortlist(cards, [], row.question)
    times.push(performance.now() - start)
  }
}
const pct = (values, fraction) =>
  values.toSorted((a, b) => a - b)[Math.ceil(fraction * values.length) - 1]
const report = {
  kind: flags.beta ? 'Deterministic retrieval and invitation-only cloud Qwen inference'
    : flags.local ? 'Deterministic retrieval and explicit loopback inference' : 'Deterministic retrieval only',
  dataset: `${cases.length} existing starter questions and ${controls.length} synthetic unrelated controls`,
  limitations: 'Existing starter questions are not independent ground truth; local retrieval duration is not end-to-end UI latency',
  cases: dataset.length,
  top1Correct: results.filter(row => row.expected === row.actual).length,
  invalidCardCases: results.filter(row => row.invalid).length,
  samples: times.length,
  retrievalP50ms: pct(times, 0.50),
  retrievalP95ms: pct(times, 0.95),
  failures: results.filter(row => row.expected !== row.actual || row.invalid),
  ...(!flags.beta && { externalModelFirstVisibleResponseMs: null, externalModelCompleteAnswerMs: null }),
}
if (report.top1Correct !== dataset.length || report.invalidCardCases) process.exitCode = 1

// Opt-in only. Use the same loopback validator, transport, preview and final parser as the app.
async function measureLocal() {
  const connection = credential({
    provider: 'local', enabled: true, base: flags.base, model: flags.model,
    key: readFileSync(flags['key-file'], 'utf8').trim(),
  })
  const models = await availableModels(connection)
  if (!models.includes(connection.model)) throw new CoachInputError('本机服务未列出指定模型。')
  const start = performance.now()
  const ping = await askModel(connection, [], testQuestion)
  const connectionTestMs = Math.round(performance.now() - start)
  return measure(connection, ping.text.includes('已连接'), connectionTestMs)
}

async function measure(connection, connected = true, connectionTestMs) {
  const beta = connection.provider === 'beta'
  const rows = [], onDevice = []
  for (const conversation of [
    [
      ['serve', '我二发总是出界，怎么办？', null],
      ['serve-follow', '想往上刷，但刷不转还飞长', 'sv-18'],
    ],
    [
      ['backhand', '遇到深球，双反怎么提前准备？', 'bh-02'],
      ['backhand-follow', '想留在底线借力，但引拍太大被挤到', 'bh-05'],
    ],
    [['double-fault', '二发紧张时，怎么减少双误？', 'sv-20']],
    [['rally', '正手对拉怎么打得又深又稳？', 'fh-03']],
    [
      ['forehand', '正手遇快球来不及，怎么办？', 'fh-05'],
      ['correction', '不对，肩已经转好了，是球太贴身。', 'fh-03'],
    ],
  ]) {
    const history = []
    for (const [id, question, expected] of conversation) {
      if (beta && rows.length === 6) {
        // Keep the pilot's normal six requests/minute cap; don't relax it for a benchmark.
        console.error('已完成 6 个回合，等待下一分钟再继续。等待时间不计入延迟。')
        await new Promise((resolve) => setTimeout(resolve, 61000))
      }
      const matches = shortlist(cards, history, question)
      let firstTextMs = null, updates = 0
      const sent = performance.now()
      const answer = await askModel(connection, history, question, undefined, matches, () => {
        firstTextMs ??= Math.round(performance.now() - sent)
        updates++
      })
      const totalMs = Math.round(performance.now() - sent)
      const actual = answer.cardId ?? null
      const pass = beta
        ? updates > 0 && actual === expected && (expected !== null || answer.options.length >= 2)
        : updates > 1 && actual === expected &&
          (expected ? !answer.options.length : answer.options.join('/') === '过了发球线/偏出侧线/还不确定')
      rows.push({
        id, firstTextMs, totalMs, updates, expected, actual, pass,
        ...(beta && { optionCount: answer.options.length }),
      })
      history.push({ role: 'user', text: question }, { role: 'assistant', ...answer })
      if (id !== 'backhand' || !pass) continue
      for (const [choice, text, retire] of [
        ['helped', '刚才这个练习，有帮助。', false],
        ['no-effect', '刚才这个练习，没帮助。', true],
        ['unsure', '刚才这个练习，还不确定。', false],
        ['not-tried', '刚才这个练习我还没做。', false],
        ['correction', '这个猜想不对', true],
      ]) {
        const reply = await askModel(connection, history, text, undefined, shortlist(cards, history, text))
        const next = [...history, { role: 'user', text }, { role: 'assistant', ...reply }]
        const repeated = shortlist(cards, next, question).some((item) => item.id === actual)
        onDevice.push({ choice, pass: reply.acknowledged === true && !reply.cardId && repeated !== retire })
      }
    }
  }
  const stop = new AbortController()
  let cancelled = false
  try {
    await askModel(connection, [], '双反引拍太大', stop.signal, [], () => stop.abort())
  } catch (error) {
    cancelled = stop.signal.aborted && problem(error) === '已取消请求。'
  }
  const first = rows.map((row) => row.firstTextMs).filter((value) => value !== null)
  const totals = rows.map((row) => row.totalMs)
  const pass = connected && cancelled && [...rows, ...onDevice].every((row) => row.pass)
  return {
    model: connection.model, connectionTestMs, cancelled, pass, rows, onDevice,
    firstTextP50ms: pct(first, 0.50) ?? null, firstTextP95ms: pct(first, 0.95) ?? null,
    totalP50ms: pct(totals, 0.50), totalP95ms: pct(totals, 0.95),
    ...(beta ? {
      cardCases: rows.filter((row) => row.expected).length,
      cardHits: rows.filter((row) => row.expected && row.actual === row.expected).length,
      firstTurnFollowUp: rows[0].actual === null && rows[0].optionCount >= 2 && rows[0].optionCount <= 3,
      scope: 'Eight synthetic turns via the beta service. First text measures preview callbacks, total measures validated answers. Excludes redemption, UI paint, cancellation and on-device feedback.',
      limitations: 'Different providers, prompts and candidate counts from --local. Follow-up checks count options, not their meaning; review that manually. Not a coaching quality score or load test.',
    } : {
      scope: 'Synthetic loopback SSE, from send to app preview / validated answer; excludes weights loading and UI paint.',
      limitations: 'Checks dialogue structure and card routing, not coaching quality. Eight turns are not a load test.',
    }),
  }
}

if (flags.beta) {
  let connection
  try {
    const stdin = fstatSync(0)
    if (!betaBase.startsWith('https://') || !(stdin.isFIFO() || stdin.isSocket())) throw Error()
    const input = readFileSync(0, 'utf8').trim()
    const code = input.startsWith('{') ? JSON.parse(input).code : input
    if (typeof code !== 'string') throw Error()
    connection = await redeemInvite(code)
    report.beta = await measure(connection)
    if (!report.beta.pass) process.exitCode = 1
  } catch {
    console.error('内测实测未完成。请检查 EXPO_PUBLIC_COACH_BETA_URL（仅 HTTPS）、管道邀请码与服务。')
    console.error('8 个回合和 1 次取消需 9 次额度；请确认测试用邀请码仍有余量。')
    process.exitCode = 1
  } finally {
    if (connection) {
      try {
        await leaveBeta(connection)
      } catch {
        console.error('未能确认退出内测，请管理员按发码 ID 撤销本次会话。')
        process.exitCode = 1
      }
    }
  }
}
if (flags.local) {
  try {
    report.loopback = await measureLocal()
    if (!report.loopback.pass) process.exitCode = 1
  } catch (error) {
    console.error('本机模型实测未完成。', error.code ? '请检查私有访问码文件。' : problem(error))
    process.exitCode = 1
  }
}
console.log(JSON.stringify(report, null, 2))
