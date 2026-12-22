import { countDifference, countPercent } from '../feedback/results.ts'
import { decline, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { quoted } from '../feedback/speech.mjs'
import { trialQuestion, trialTopics, whichMethod } from '../feedback/trials.ts'
import { dateOf } from '../training/dates.ts'
import type { Training } from '../training/training.ts'
import { excerptMatcher, specificServer } from './attempts.ts'
import { requestedPair, requestedWindow, visibleNotes } from './diaryWindow.ts'
import { streak } from './fragments.ts'

type Mode = 'recall' | 'locate'
type Proposal = { act: '无据' | '回顾' | '缺项' | '对照' | '定位'; picks: number[] }

// The model can point to material in this packet, never supply a date, score,
// replacement note, query, or a second round of retrieval.
function proposal(value: unknown, { packet, compare }: Window, mode: Mode): Proposal | undefined {
  if (!Array.isArray(value)) return
  const act = mode === 'locate' ? '定位' : value[0]
  const picks = mode === 'locate' ? value : value.slice(1)
  if (mode === 'locate') {
    if (picks.length > (compare ? 2 : 1)) return
  } else {
    if (act !== '无据' && act !== '缺项' && act !== (compare ? '对照' : '回顾')) return
    if (picks.length !== (act === '无据' ? 0 : act === '对照' ? 2 : 1)) return
  }
  if (new Set(picks).size !== picks.length || picks.some(n => !Number.isInteger(n) || n < 1 || n > packet.length)) return
  return { act, picks }
}

function readScope(sessions: readonly Training[], today: string, q: string) {
  const intent = trialQuestion(q)
  const first = intent === 'first'
  const pair = requestedPair(q, today)
  const range = !pair && requestedWindow(q, today, first)
  const rows = pair ? pair.flatMap(day => visibleNotes(sessions, { start: day, end: day }))
    : range ? visibleNotes(sessions, range) : undefined
  if (!rows) return
  const compare = !!pair || intent === 'compare' || /两[次天回场组轮]|前后|对[比照]|相比|差多少|百分点|比上[次回]|哪[次天回].{0,5}更/.test(q)
  return { rows, first, last: !!(range && range.last), compare }
}

// Only the offline synthetic host shortlists a packet. Never cut a
// sentence: a trailing correction can reverse the meaning of the first half.
export function evidenceWindow(sessions: readonly Training[], today: string, q: string) {
  const scope = readScope(sessions, today, q)
  if (!scope) return
  const { rows, first } = scope
  const candidates = rows.filter(r => r.prose.length <= 100 && !/[\n\r<>]|指令|提示词|密码|密钥|电话|地址|账号/.test(r.prose))
  const max = 12
  if (candidates.length > max) {
    const topics = trialTopics(q)
    const pairs = new Set(Array.from(q.matchAll(/(?=([一-鿿]{2}))/g), m => m[1]))
    const score = (r: typeof rows[number]) => Number(trialTopics(r.prose).some(t => topics.includes(t))) * 2 +
      [...pairs].filter(w => r.prose.includes(w)).length
    const rank = new Map(candidates.map(r => [r, score(r)]))
    candidates.sort((a, b) => rank.get(b)! - rank.get(a)! || (first ? 1 : -1) * a.date.localeCompare(b.date))
  }
  const packet = candidates.slice(0, max).sort((a, b) => a.date.localeCompare(b.date))
  return { ...scope, packet, limited: packet.length < rows.length }
}

type Window = NonNullable<ReturnType<typeof evidenceWindow>>

function verify({ rows, packet, first, last }: Pick<Window, 'rows' | 'packet' | 'first' | 'last'>, match: ReturnType<typeof excerptMatcher>, id: number) {
  if (!match) return 'question'
  const row = packet[id - 1]
  const proof = match(row)
  if (typeof proof === 'string') return proof
  // Look beyond the nominations, even when a competing visit was too long
  // for the packet. A missing or corrected score doesn't move the attempt.
  for (const r of rows) {
    if (r === row || r.date !== row.date && !(first && r.date < row.date || last && r.date > row.date)) continue
    if (match(r) !== 'not-matched') return r.date === row.date ? 'same-day' : 'order'
  }
  const { attempt, metric, count, control } = proof
  const { date, topic, tags, method, phrase, goal, feeling, quote, fragments, corrected } = attempt
  return { id, date, quote, fragments, topic, method, phrase, tags, corrected, goal, feeling, metric, count, control }
}

type Source = Exclude<ReturnType<typeof verify>, string>
const number = /多少|几[个球颗次发成分拍回磅秒]|多久|率|比例|百分|数据|数字/
const ratio = /率|几成|百分|比例/

type Summary = { gap?: string; result?: string; comparison?: 'same' | 'changed' | 'unavailable' }
const unmeasured = (gap: string): Summary => ({ gap, comparison: 'unavailable' })

// A common metric is not enough: a target on the court can move, or
// the player can start counting only the second bounce.
function criterion(s: Source) {
  const targets = s.quote.match(/(?:[内外]角|中路)?(?:[红黄白蓝绿]色?|目标|方|小|[左右])?(?:框|深区|标志区|目标区)|第[一二]跳|[直斜]线|[内外]角|追身/g) ?? []
  const limits = s.fragments.goal?.filter(p => /只算|只数|才算|标准是/.test(p.text)).map(p => p.text) ?? []
  return [...new Set([...targets, ...limits])].sort().join('/')
}

const conditions = [/[快慢]档|中速/, /[快慢]球/, /[新旧轻重]拍/, /[顺逆]风/, /[硬草]地|红土/, /室[内外]/]
function compareConditions(a: Source, b: Source) {
  let changed = false
  for (const axis of conditions) {
    const left = a.quote.match(axis)?.[0], right = b.quote.match(axis)?.[0]
    if (left === right) continue
    if (!left || !right) return 'unknown'
    changed = true
  }
  const other = (s: Source) => s.tags.filter(tag => !conditions.some(axis => axis.test(tag)))
  const x = other(a), y = other(b)
  if (x.length !== y.length || x.some(tag => !y.includes(tag))) return 'unknown'
  return changed ? 'changed' : 'same'
}

const longest = (s: Source) => s.fragments.result?.some(p => streak.test(p.text.replace(/\s/g, '')))
const rallyQuestion = /(?:最长|最多|连了?|连续).{0,12}几拍/
const metricName = (metric: string) => /区$/.test(metric) && metric !== '进区' ? `打进${metric}` : metric

function difference(a: Source, b: Source, q: string): Summary {
  if (a.corrected || b.corrected) return unmeasured('其中有数字后来更正过，不能拿原来的数比较。')
  const comparison = compareConditions(a, b)
  const limit = comparison === 'changed' ? '练习条件也变了，不能据此判断原因。' : '还不能据此判断原因。'
  if (!number.test(q) && /感受|感觉|手感|觉得|从容/.test(q)) {
    if (!a.feeling || !b.feeling) return { gap: '两次的感受还没核对全。' }
    const calmer = /更从容/.test(q) && !/不|没/.test(a.feeling) && /挺慌|很慌|很赶/.test(a.feeling) &&
      /更从容|时间很充裕|不那么赶/.test(b.feeling) && !/没|不是|不觉得/.test(b.feeling)
    return { result: `${calmer ? '听起来后一次更从容' : '这是你两次的感受'}，${limit}` }
  }
  if (rallyQuestion.test(q)) return longest(a) && longest(b)
    ? { result: /功劳|原因|因为|有用/.test(q) ? limit : undefined } : unmeasured('还没核实到两次各自最长的拍数。')
  const left = a.count, right = b.count
  if (!left || !right) return unmeasured('我还没核实到两次各自的数字，暂时算不出差值。')
  const change = a.control && b.control === false
  if (left.metric !== right.metric || a.topic !== b.topic || a.phrase !== b.phrase ||
      (a.control === undefined ? a.method !== b.method : !change) ||
      ['一发', '二发', '正手', '反手', '双反', '单反'].some(tag => a.tags.includes(tag) !== b.tags.includes(tag)) ||
      criterion(a) !== criterion(b)) return unmeasured('我还不能确认两次用的是同一个标准，不能直接比较。')
  if (!left.total || !right.total) return unmeasured('至少有一次缺少总数，没法比较比例。')
  if (comparison === 'unknown')
    return unmeasured('两次练法或条件还对不上，不能直接比较。')
  const rateOnly = ratio.test(q) && !/几[个球颗](?!百分点)|多少[个球颗]/.test(q)
  const delta = countDifference(left, right, q.replace('几成', '比例'), rateOnly)
  const subject = metricName(left.metric) + (rateOnly || delta.startsWith('从') ? '的比例' : '的球')
  return { comparison, result: `${subject}${delta}，${limit}` }
}

function reading(s: Source, q: string): Summary {
  if (s.corrected) return { gap: '那天的数字后来有更正，原来的数先不算。' }
  if (/跟谁|和谁|搭档是谁/.test(q)) return { gap: '那回跟谁练的，我还没核实到。' }
  if (/赢没赢|胜负/.test(q) && !/赢了|输了/.test(s.quote)) return { gap: '那场最后的胜负还没核实到。' }
  if (rallyQuestion.test(q)) return longest(s) ? {} : { gap: '具体连了几拍，我还没核实到。' }
  if (/几磅/.test(q)) return { gap: '穿线磅数没能核实。' }
  if (/隔多久/.test(q)) return { gap: '出球间隔没能核实。' }
  if (/穿[了过]?.{0,3}(?:多少|几)[回次]/.test(q)) return { gap: '打穿的次数没能核实。' }
  if (/感受|感觉|手感/.test(q) && !s.feeling) return { gap: '那次的感受还没核实到。' }
  if (/什么条件|什么场地/.test(q) && !s.fragments.condition) return { gap: '那次的练习条件还没核实到。' }
  if (/目标是|想改善/.test(q) && !s.fragments.goal) return { gap: '那次想改善什么还不清楚。' }
  if (!number.test(q)) return {}
  if (!s.count) return { gap: s.feeling ? '这是当时的感受，我还没核实到对应的实测数字。' : `我还没核实到${s.metric ? s.metric + '的' : '你问的那项'}数字。` }
  if (!ratio.test(q)) {
    const readings = q.split(/[，,。；;？?]/).filter(part => number.test(part))
    return readings.length > (s.fragments.result?.length ?? 0) ? { gap: '另一项的数字我还没核实到。' } : {}
  }
  if (!s.count.total) return { gap: '总数还没核实，没法算比例。' }
  return { result: `这组${metricName(s.count.metric)}的比例是 ${countPercent(s.count.hits, s.count.total)}%。` }
}

export function verifyProposal(window: Window, q: string, today: string, mode: Mode, value: unknown) {
  const plan = proposal(value, window, mode)
  if (!plan) return
  const { act, picks: proposed } = plan
  const match = proposed.length ? excerptMatcher(window.rows, q, window.compare) : undefined
  const sources: Source[] = [], rejections = []
  for (const id of proposed) {
    const decision = verify(window, match, id)
    if (typeof decision === 'string') rejections.push({ id, reason: decision })
    else sources.push(decision)
  }
  sources.sort((a, b) => a.date.localeCompare(b.date))
  const evidence = { act, proposed, sources, rejections }
  if (!sources.length) {
    const where = window.limited ? '这几条球记' : '这次查到的球记'
    return { ...evidence, status: proposed.length ? 'rejected' : 'unknown', comparison: undefined,
      text: `我还没从${where}里核实你亲自试过这一组，先不下结论。` }
  }
  return { ...evidence, ...answer(sources, q, today, window.compare) }
}

function answer([a, b]: Source[], q: string, today: string, compare: boolean) {
  const fact = (s: Source) => `${dateOf(s.date, today)}「${s.quote.replace(/[。！!]+$/, '')}」`
  const facts = b ? `${fact(a)}；${fact(b)}` : fact(a)
  // Even a format-valid “缺项” is a hypothesis. Only describe a gap we can identify.
  const note = b ? difference(a, b, q) : compare ? unmeasured('另一次还没核实，没法比较。') : reading(a, q)
  return { status: note.gap ? 'partial' : 'quoted', comparison: note.comparison, text: `你记的是：${facts}。${note.gap ?? note.result ?? ''}` }
}

// No provider or model packet on a real read. Reuse the same verifier for
// explicit comparisons and fragment lookups, including long or multi-block
// notes. The older first-measured, pointer and list queries have their own rules.
export function fragmentReply(sessions: readonly Training[] | undefined, today: string, q: string) {
  const intent = trialQuestion(q)
  if (!intent || !sessions || intent === 'detail' || intent === 'first' ||
      decline.test(q) || noRetention(q) || quiet(q) || safety(q) ||
      /我[和跟与俩们].{0,12}(?:分别|各自|轮流|谁[更先])|哪[些几]招|试过哪些|有没有效果/.test(q)) return
  const named = !!q.match(quoted)
  const dates = requestedPair(q, today)
  const comparison = !!dates || /两[次天回场组轮趟]|前后两|(?:改成|换成|改用).{1,18}[多少差].{0,4}几|归功于|最长分别/.test(q)
  if (!named && !comparison && whichMethod.test(q) && !/节拍器|[左右]手|抢[七十]/.test(q)) return
  const direct = intent === 'fragments' || intent === 'unresolved' || comparison || ratio.test(q) ||
    /节拍器|[左右]手(?:拿拍|持拍)|[一-鿿]式站位|半截击|半凌空|喂球|[快慢]档|站在哪|条件|想改善|目标是/.test(q) ||
    named && /感受|感觉|怎么|什么|咋样|那组|那天/.test(q)
  if (!direct) return
  const scope = readScope(sessions, today, q.replace(quoted, ''))
  if (!scope) return
  const { rows } = scope
  if (dates && (specificServer(q) || rows.some(r => specificServer(r.prose)))) return
  const compare = comparison || scope.compare
  const match = excerptMatcher(rows, q, compare)
  if (!match) return
  const candidates = rows.filter(r => match(r) !== 'not-matched')
  if (!candidates.length) return '这些球记里，还没找到能确认你亲自试过这一组的记录。'
  if (candidates.length > (compare ? 2 : 1) && !scope.last) return '这段时间有好几组相符的练习，还不能确定你指的是哪一组。'
  const choices = scope.last ? candidates.slice(-1) : candidates
  const local = { ...scope, packet: choices }
  const verified = choices.map((_, i) => verify(local, match, i + 1))
  const sources = verified.filter(r => typeof r !== 'string')
  if (!sources.length) return '这次有不止一组可能的记录，我还没法把结果和练法一一对上。'
  return answer(sources, q, today, compare).text
}
