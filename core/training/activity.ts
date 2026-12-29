import { actualSituation, methods, practiceName, recordedServes, shotName, strokes, summarize, weeklyRates, type Block, type Training } from './training.ts'
import { dateScope, periodWindow, type Period } from './dates.ts'
import { decline, noRetention, playerBoundary, quiet, safety, writingTask } from '../feedback/intent.mjs'
import type { Message } from '../coaching/api.ts'
import { groups } from '../coaching/library.ts'
import { netShot } from '../coaching/questions.ts'

type Query = {
  period?: Period
  metric: 'date' | 'minutes' | 'count' | 'balls' | 'hits' | 'rate' | 'inRate' | 'exercises'
  category?: string
  tag?: string
  serve?: Block['serve']
  method?: string
  kind?: Training['kind']
  limitation?: string
}

const kinds = ['比赛', '上课', '自练'] as const
const unsided = (tag?: string) => tag === 'vo.half_volley' || tag === 'vo.drop_volley'

function shotFilter(topic: string, shot: string | undefined, prior?: Query) {
  if (!shot) return { category: prior?.category, tag: prior?.tag, serve: prior?.serve, limitation: prior?.limitation }
  const side = /反[手拍]/.test(topic) ? 'backhand' : /正[手拍]/.test(topic) ? 'forehand' : undefined
  // An explicit groundstroke starts a new scope. A bare "那反手呢？" keeps the stroke family.
  const previous = prior?.category
  const switchSide = previous && side && (shot === 'bh' || shot === 'fh') &&
    strokes[previous].tags[`${previous}.${side}`] && !/底线|[单双]反|上旋|平击/.test(topic)
  const category = switchSide ? previous : shot
  const tags = strokes[category].tags
  const net = netShot(topic)
  let tag = Object.keys(tags).find((key) => topic.includes(tags[key]))
  if (switchSide && unsided(prior.tag)) tag = prior.tag
  else if (net === 'vo-06') tag = 'vo.drop_volley'
  else if (net === 'vo-07') tag = 'vo.half_volley'
  else if (category === 'sv' && /[一二]发/.test(topic) && !topic.includes('一发和二发'))
    return { category, tag, serve: topic.includes('一发') ? '一发' as const : '二发' as const }
  else if (side && tags[`${category}.${side}`]) tag = `${category}.${side}`
  if (side && unsided(tag))
    return { category, tag, limitation: `记录中的${tags[tag]}不分正反手，不能单算一侧。` }
  return { category, tag }
}

function logQuestion(text: string) {
  if (safety(text) || quiet(text) || noRetention(text) || decline.test(text) || playerBoundary(text) || writingTask(text)) return
  const q = text.replace(/\s/g, '').replace(/实发(?=的?[进入]界率)/g, '发球')
    .replace(/([进入]界率)(?:如何|怎样|怎么样)(?=[呢呀？?。]*$)/, '$1')
  // A particular attempt or a quotation is not the period's aggregate.
  if (/[进入]界率/.test(q) && /原话|试过|这组|那组|第[一二三四五六七八九十\d]+组|改成|换成|对比|提高|提升|[「“]/.test(q)) return
  if (/目标|习惯|频率|每[周月天]|平时|一般|反馈|纠正|否定|帮助|有效|没用|练法|教练要求/.test(q)) return
  if (/明天|下周|下次|下回|下个?月|建议|计划|应该|合适|比较好|打算|要练|怎么|如何|怎样|要不要/.test(q)) return
  return q
}

function queryScope(q: string) {
  const input = q.replace(/发球机的?喂球/g, '发球机').replace(/一二发/g, '一发和二发')
  const scope = dateScope(input)
  if (!scope) return
  const { period: date, rest } = scope
  const range = date ?? (/累计|[总一]共|所有记录|全部记录/.test(q) ? '累计' : undefined)
  // These questions need more than one filter of the same kind. Don't silently pick the first.
  if (/分别|各(?:几|多少)|和|与|、|或者|正[手拍]?反[手拍]|反[手拍]?正[手拍]/.test(q.replace(/一发和二发/g, ''))) return
  const topic = input.replace(/发球机|移动喂球|训练量/g, '').replace(/上网后?放/g, '网前放')
    .replace(/半截(?![击球])/g, '半截击').replace(/截放(?![小短])/g, '截击放短')
  const shots = groups(topic).filter((s, _, all) => !all.includes('sl') || (s !== 'fh' && s !== 'bh'))
  const feeds = methods.filter((m) => m !== '其他' && m !== '自练' && input.includes(m) &&
    (m !== '喂球' || !/(定点|移动)喂球/.test(input)))
  const types = kinds.filter((name) => q.includes(name))
  if (shots.length > 1 || feeds.length > 1 || types.length > 1) return
  return { date, rest, range, topic, shot: shots[0], feed: feeds[0], kind: types[0] }
}

// No notebook access. Only clarify an explicit training-log request we cannot aggregate faithfully.
export function activityClarification(question: string) {
  const q = logQuestion(question)
  if (!q || !/[练打记][了过]|训练时长|上场|球数|进球率|进界率|命中率/.test(q)) return
  if (!/练[了过]|训练|打球|网球|上场|分项|打了(?:多久|(?:几|多少)个?球)[？?。]*$/.test(q) && !groups(q).length) return
  if (!/多久|时长|几(?:次|天|场|分钟|小时|球|个球)|多少|球数|进球率|进界率|命中率|[练打记][了过]些?(?:什么|啥|哪几项|哪些)/.test(q)) return
  if (!queryScope(q)) return '我一次能查一个时段、一项技术，或全部训练。可以分开问，比如：本月截击练了几球？'
}

function parse(text: string, previous?: Query): Query | undefined {
  const q = logQuestion(text)
  if (!q) return
  const scope = queryScope(q)
  if (!scope) return
  const { date, rest, range, topic, shot, feed, kind } = scope
  // Require a concrete period and a completed action. "我最近练了什么" can refer to drill feedback.
  const recap = date && /^(?:那|我|都|一共|总共|训练|练球|打球|课上|[，,])*[练打](?:了|过)些?(?:什么|啥|哪几项|哪些)(?:项目|内容|技术|动作)?[呢呀啊]?[？?。]*$/
    .test(rest.replace(feed ?? '', '').replace(kind ?? '', ''))
  const metric = /哪一?天|几号|什么时候/.test(q) ? 'date'
    : /[进入]界率/.test(q) ? 'inRate'
    : /进球率|命中率|成功率/.test(q) ? 'rate'
    : /多久|多长时间|时长|(?:几|多少)(?:个?小时|分钟)/.test(q) ? 'minutes'
    : /进了?(?:几|多少)|进球数|命中(?:了)?(?:几|多少)/.test(q) ? 'hits'
    : /(?:几|多少)个?球|球数/.test(q) ? 'balls'
    : /(?:几|多少)[天回场次条]|记录数|天数|次数/.test(q) ? 'count' : recap ? 'exercises' : undefined
  const follow = previous && q.length <= 16 && (/^(?:那|还有|只看)|呢[？?]*$/.test(q) ||
    (!previous.period && date && /^[？?。]*$/.test(rest)))
  if (!metric && !(follow && (range || shot || feed || kind))) return
  // "那截击呢？" can inherit the last metric. "那截击的握拍呢？" is a coaching question.
  if (!metric) {
    const name = rest.replace(/^(?:那|还有|只看)|的|呢[？?]*$|[？?]+$/g, '').replace(feed ?? '', '').replace(kind ?? '', '')
    if (name && ![strokes[shot]?.name, ...Object.values(strokes[shot]?.tags ?? {})].includes(name) &&
      !/^(?:[正反]手)?(?:(?:截击|网前|上网后?)?放(?:短球?|小球)|截放(?:小球|短球?)?|半截[击球]?|半凌空|挑高|一发|二发)$/.test(name)) return
  }
  // Don't answer "今天练几球?" with yesterday's performance.
  if (!recap && !follow && !shot && !feed && !kind && !/练|球|上场|上了.{1,4}场|记录|记了|命中|打[了过]?(?:几[次场天]|多久|多长时间)[？?]*$/.test(q)) return
  if ((!range || range === '本周' || range === '本月' || range === '今天') && !/共|已经|累计/.test(q) &&
    /(?:练|打)(?:多久|几|多少)/.test(q)) return
  const period = range ?? previous?.period
  const prior = follow || !range ? previous : undefined
  const query: Query = {
    period, metric: metric ?? previous!.metric, ...shotFilter(topic, shot, prior),
    method: feed ?? prior?.method, kind: kind ?? prior?.kind,
  }
  if (period || serveIn(query)) return query
}

function label({ category, tag, serve }: Pick<Query, 'category' | 'tag' | 'serve'>) {
  return category ? shotName({ category, tag, serve }) : ''
}

function activityQuery(history: readonly Message[], question: string) {
  let query: Query | undefined
  for (const m of history.slice(-10))
    if (m.role === 'user') query = parse(m.text, query)
  return parse(question, query)
}

const serveIn = (query?: Query) => query?.metric === 'inRate' && query.category === 'sv'

// Explicit serve-in statistics precede diary phrase lookup, not other coaching questions.
export function isServeLookup(history: readonly Message[], question: string) {
  const rate = /[进入]\s*界\s*率/
  if (!question.trim() || !rate.test(question) && !history.slice(-10).some(m => m.role === 'user' && rate.test(m.text))) return false
  return serveIn(activityQuery(history, question))
}

// Only read dated, structured fields. A mention in a note isn't a counted exercise.
export function activityReply(sessions: Training[] | undefined, today: string,
  history: readonly (Message & { calendarIds?: readonly string[] })[], question: string, expectedIds?: readonly string[]) {
  const query = activityQuery(history, question)
  if (!query) return
  if (!sessions) return '我还不能查看你的训练记录。可以在「我的 → 训练档案」开启对话记忆。'
  if (expectedIds || history.at(-1)?.calendarIds) return '刚才只选了两篇球记，不能据此统计整个时段。'
  if (query.limitation) return query.limitation
  const { period, category, tag, method, metric, kind, serve } = query
  if (!period) return '想查哪段时间的进界率？可以说「今天」或「本周」。'
  const { start, end } = periodWindow(period, today)
  const scope = [kind, label(query), method].filter(Boolean).join(' · ')
  const inRate = serveIn(query)
  const partial = new Set<string>()
  let rows = sessions.flatMap(s => {
    if (s.date < start || s.date > end || (kind === '上课' && s.kind !== kind)) return []
    if (!scope || (!category && !method && !s.blocks.length && !s.practiced?.length && s.kind === kind)) return [s]
    const matches = (b: Pick<Block, 'category' | 'tag' | 'serve' | 'method' | 'match'>) => {
      const context = actualSituation(s, b)
      if (kind && (kind === '上课' ? context === '比赛' : context !== kind)) return false
      if (method && context !== method && !(method === '喂球' && context?.endsWith('喂球'))) return false
      if (category && b.category !== category || serve && b.serve !== serve) return false
      if (inRate && !b.serve) return false
      if (tag === 'sv.first_second' && (inRate || b.tag !== tag)) return b.serve === '一发' || b.serve === '二发'
      return !tag || b.tag === tag
    }
    const blocks = s.blocks.filter(matches)
    const practiced = s.practiced?.filter(matches)
    if (!blocks.length && !practiced?.length) return []
    if (blocks.length !== s.blocks.length || practiced?.length !== s.practiced?.length) partial.add(s.date)
    return [{ ...s, blocks, practiced }]
  })
  const noSample = () => `${period}${kind ?? ''}${method ?? ''}${!tag && serve ? serve : label(query)}没有统计实发进界率。`
  if (!rows.length && inRate) return noSample()
  if (!rows.length && serve) return `没有明确标为${serve}的记录。未区分一二发的球不能单独统计。`
  if (!rows.length) return `${period === '上次' ? '' : period}还没有${scope || '训练'}记录。`
  const last = rows.reduce((day, s) => day > s.date ? day : s.date, '')
  if (metric === 'date') return `${period === '上次' ? '' : period}最近一次${scope || '训练'}记录在 ${last}。`
  if (period === '上次') rows = rows.filter((s) => s.date === last)
  const when = period === '上次' ? `${last} 当天` : period
  const prefix = [when, scope].filter(Boolean).join(' · ')
  const stats = summarize(rows)
  if (metric === 'count') return `${prefix}有 ${stats.count} 条记录，共 ${stats.days} 天。`
  if (metric === 'minutes') {
    if (category || method || (period === '上次' ? partial.has(last) : partial.size))
      return `${prefix}有 ${stats.count} 条记录。时长按整场记，不能单算这一项。`
    const missing = rows.filter((s) => s.minutes === undefined).length
    if (!stats.minutes) return `${prefix}有 ${stats.count} 条记录，都没填时长。`
    return `${prefix}共记了 ${stats.minutes} 分钟${missing ? `，另有 ${missing} 条没填时长` : ''}。`
  }
  if (inRate) {
    const serves = recordedServes(rows)
    if (!serves.length) return noSample()
    return `${when}进界率 · 只算统计过的球\n${serves.join('\n')}`
  }
  const blocks = rows.flatMap(r => r.blocks)
  const practiced = rows.flatMap(r => r.practiced ?? [])
  if (metric === 'exercises') {
    if (!blocks.length && !practiced.length) return `${prefix}有训练记录，但没有填写分项，还不知道练了什么。`
    const totals = new Map<string, number>()
    for (const b of blocks) {
      const name = label(b) + (b.tag ? '' : '（未细分）')
      totals.set(name, (totals.get(name) ?? 0) + b.balls)
    }
    const other = new Map<string, typeof practiced[number]>()
    for (const p of practiced) {
      const key = `${shotName(p)}/${p.match ?? ''}/${p.unit ?? ''}`
      const previous = other.get(key)
      other.set(key, p.amount && previous?.amount ? { ...p, amount: previous.amount + p.amount } : p)
    }
    const details = [...totals].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n} 球`)
    details.push(...[...other.values()].map(practiceName))
    const lines = details.slice(0, 4)
    if (details.length > lines.length) lines.push(`另有 ${details.length - lines.length} 项，可按技术追问。`)
    const missing = rows.filter((s) => !s.blocks.length && !s.practiced?.length).length
    if (missing) lines.push(`另有 ${missing} 条记录没有填写分项。`)
    return `${prefix}的练习：\n${lines.join('\n')}`
  }
  const balls = stats.balls
  if (!balls) return `${prefix}${practiced.length ? '练过，未记球数' : '还没填练习球数'}。`
  if (metric === 'rate' || metric === 'inRate') {
    const rates = weeklyRates(rows).sort((a, b) => b.week.localeCompare(a.week) || b.balls - a.balls)
    if (!rates.length) return `${prefix}还不能算进球率。同一周、相同技术和练习方式，至少要有 20 球记了进球数。`
    const lines = rates.slice(0, 3).map((r) =>
      `${period.endsWith('月') || period === '过去 7 天' || period === '累计' ? `${r.week} 起 · ` : ''}${label(r)} · ${r.method}：${r.hits}/${r.balls}（${r.rate}%）`)
    if (rates.length > lines.length) lines.push(`另有 ${rates.length - lines.length} 组，可按技术追问。`)
    return `${prefix}的进球率：\n${lines.join('\n')}`
  }
  const total = `${prefix}共记了 ${balls} 球${practiced.length ? '（另有练习未计球数）' : ''}`
  if (metric === 'balls') return `${total}。`
  const unknown = blocks.reduce((n, b) => n + (b.hits === undefined ? b.balls : 0), 0)
  if (unknown === balls) return `${total}，没填进球数。`
  const hits = blocks.reduce((n, b) => n + (b.hits ?? 0), 0)
  return `${total}，已知进了 ${hits} 球${unknown ? `，另有 ${unknown} 球没填进球数` : ''}。`
}
