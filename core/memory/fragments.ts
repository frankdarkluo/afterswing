import { setTerm } from '../feedback/context.mjs'
import { countOf, reportedCount, trialCounts } from '../feedback/results.ts'
import { quoted } from '../feedback/speech.mjs'
import { otherPlayer, reported } from '../feedback/subjects.ts'
import { attemptText, goalIn, methodLabel, methodsIn, trialSubject, rejectAdjustment, separateTrials, statedFeeling, trialTags, trialTopics, type Trial } from '../feedback/trials.ts'
import { offsetDay } from '../training/training.ts'
import { calendarDate, type visibleNotes } from './diaryWindow.ts'

export type Note = ReturnType<typeof visibleNotes>[number]
export type Action = Pick<Trial, 'topic' | 'tags' | 'method'> & { phrase?: string }
export type Count = { metric: string; hits: number; total?: number }
export const agenda = /计划|打算|准备[改练试做]|明天|下[回周次]|改天|建议|听说|要是|如果|假[设如]|在想|想象|考虑|想(?:要|着)?[试练做用]|希望|要不要|能不能|会不会|[?？]/
export const notDone = /(?:没有?|未|不曾|不敢)(?:能|敢|来得及|机会|打算|再|真的?|去|正式|实际|亲自){0,3}(?:做|用[过上]|照|尝试|试|练|打[过球]|[截接发跑]过|上场|去成|打成|轮到我)|只[是想在]?.{0,4}(?:看|听|想)|不是我|没想起|没参加/
export const did = /[试做用练改打拉接截]了|[试练做用]过|[发练打做接]完|(?:第一次|头一?回|首次)[试练做用]|试着|照做|换成|改成|练习了|真[的正]?[试用]|练(?:接发|发球|[单双]反|[正反]手|[一二]发|截击|高压)|敢(?:上网|迎|往)|没再躲/
export const correction = /[记写抄说弄搞][错反]|抄串|撤回|收回这|作废|更正|不是我(?:的|练|试|打)|的不是我/
export const guess = /好像|似乎|也许|可能|应该|不确定|大概|记不[清得]|不记得|忘了是否|没准/
export const retold = /上[个周月次回]|[昨前]天|昨晚|去年|之前那次|[一二三四五六七八九十\d]+月|星期|礼拜|周[一二三四五六日天](?!发)/
export const shortName = /^[一-鿿A-Za-z]{2,12}$/

export function description(t: Action) {
  const lane = t.tags.find(tag => /^(?:[左右一二]区|平分区|占先区)$/.test(tag)) ?? ''
  const subject = lane + trialSubject(t)
  const label = methodLabel(t)
  if (t.method === '发球前拍球') return label.replace('发球', subject || '发球').replace('拍2下', '拍两下')
  return subject + (label && subject ? '时' : '') + label
}

// Quoting the name of a drill after “我试了” isn't quoting a person's claim.
export function drillNames(text: string, phrase?: string) {
  return text.replace(quoted, (quote, index) => {
    const word = quote.slice(1, -1)
    if (!/[”」』’"']$/.test(quote) || !shortName.test(word)) return quote
    return word === phrase || /[试练用做](?:过|了|着)?(?:一下|一组)?$/.test(text.slice(0, index)) ? word : quote
  })
}

const wrongActor = /的不是我|不是我(?:的|练|试|打|做|发的|接的|[，,。；;！!]|$)|我没(?:上场|去成)|是(?:我的?)?(?:搭档|球友|队友|[他她]|[小老阿][一-鿿])(?:的|[练试打做]的)|是[^我，。]{1,5}[练试打做]的/
const wrongScore = /数字|数据|[计得]分|命中|成绩|球数|个数|统计|分母|总数|[记抄数算]错了?[几\d一二三四五六七八九十]+[球个]/
const scoreOwner = /是[^我，,。]{1,6}的(?:数字|成绩|数据|结果)|(?:发进数|数字|得分|结果|成绩|数据)(?:其实|原来)?是[^我，,。]{1,6}的/
const feelingOwner = /是[^我，,。]{1,6}的(?:感受|手感|感觉)|(?:感受|手感|感觉)是[^我，,。]{1,6}的/
type Withdrawal = 'attempt' | 'number' | 'feeling'
function correctionOf(text: string): Withdrawal | undefined {
  if (scoreOwner.test(text)) return 'number'
  if (feelingOwner.test(text)) return 'feeling'
  if (wrongActor.test(text)) return 'attempt'
  if (!correction.test(text)) return
  if (wrongScore.test(text) || text.split(/[，,]/).some(part => reportedCount(part))) return 'number'
  return /感受|手感|感觉/.test(text) ? 'feeling' : 'attempt'
}

function withdrawals(rows: Note[]) {
  const index = new Map<string, { text: string; reason: Withdrawal; local?: Note }[]>()
  for (const row of rows) {
    const { date } = row
    const body = row.prose.replace(quoted, s => shortName.test(s.slice(1, -1)) && !/[我你他她]/.test(s) ? s : '')
    for (const prose of body.split(/[。；;！!\n]/)) {
      const reason = correctionOf(prose)
      if (!reason || /是不是|可能|如果|假如|[？?]|说[：:]/.test(prose) || reported(prose)) continue
      const target = calendarDate(prose, date)
      const day = target && target.start === target.end ? target.start :
        /昨天/.test(prose) ? offsetDay(date, -1) : /前天/.test(prose) ? offsetDay(date, -2) : ''
      if (day > date || !day && retold.test(prose)) continue
      const events = index.get(day || date) ?? []
      // An undated correction refers to this note only, not every other
      // visit that happened to be saved on the same day.
      events.push({ text: prose, reason, local: day ? undefined : row })
      index.set(day || date, events)
    }
  }
  return index
}

function withdrawal(index: ReturnType<typeof withdrawals>, day: string, query: Action, row?: Note) {
  const revoked = new Set<Withdrawal>()
  for (const { text, reason, local } of index.get(day) ?? []) {
    if (local && local !== row) continue
    const label = text.match(quoted)?.[0].slice(1, -1)
    if (query.phrase && label && label !== query.phrase ||
        query.topic && trialTopics(text).some(t => t !== query.topic) || separateTrials(query.tags, trialTags(text)) ||
        query.method && methodsIn(text).some(m => m !== query.method)) continue
    revoked.add(reason)
  }
  return revoked
}

export function revokedDays(rows: Note[], query: Action) {
  const index = withdrawals(rows)
  const result = new Map<string, Set<Withdrawal>>()
  for (const day of index.keys()) {
    const reason = withdrawal(index, day, query)
    if (reason.size) result.set(day, reason)
  }
  return result
}

type Span = { start: number; end: number; text: string }
export type Fragments = Partial<Record<'subject' | 'action' | 'condition' | 'goal' | 'feeling' | 'result', Span[]>>
type Evidence = Action & {
  date: string; fragments: Fragments; counts: Count[]; quote: string; corrected: boolean
  feeling?: string; goal?: string
}
type Event = Action & { parts: Span[]; fragments: Fragments; tried: boolean; counts: Count[] }

// Work in the exact UTF-16 coordinates of the *visible* prose. Normalized
// tokens are for classification only; never search for a repeated phrase to reattach it.
function span(prose: string, start: number, end: number): Span {
  return { start, end, text: prose.slice(start, end) }
}

function quoteParts(prose: string, spans: Span[]) {
  let end = 0, text = ''
  for (const part of spans) {
    if (text) {
      const between = prose.slice(end, part.start)
      text += /^[，,。；;！!\s]*$/.test(between) ? between : '…'
    }
    text += part.text
    end = part.end
  }
  return text + (/^[。！!]/.test(prose.slice(end)) ? prose[end] : '')
}

// The denominator may have been written at the end (or in the middle)
// of the action: “我发了十个二发，进了七个”. Keep the action, not that volume.
function stripVolume(prose: string, part: Span) {
  const count = /[零一二两三四五六七八九十百\d０-９]+[个球颗次](?=(?:[一二]发)?$)/.exec(part.text)
  if (!count) return [part]
  const start = part.start + count.index
  return [span(prose, part.start, start), span(prose, start + count[0].length, part.end)].filter(s => s.text)
}

const feed = /^(?:这[组回次]|今天|还是|由|换成?|后来)*(?:教练|老师|陪练|搭档|球友|[小老阿][一-鿿]|发球机|球机|机器)(?:在|从|退到|站在?|给我|往|固定|定点|开|打|调|把球|用|对面|发球线|底线|网前|[快慢高低]|中速|一档|多球|到|向|右边|左边){0,10}(?:[喂送](?:给我)?(?:[快慢高低]|定点|反手|正手|的|球|来)*|[快慢]档|中速)$/
const setting = /室[内外]|红土|硬地|草地|[顺逆]风|练习赛|比赛|实战|自练|上课|抢[七十]|[单双]打|[一二左右]区|平分区|占先区|[内外]角|追身|[直斜]线|[快慢]档|中速|[快慢高低]球|[快慢][一二]发|喂球|定点|多球|对拉|对墙|球墙|[新旧轻重白黑蓝木]拍|发球机|球机|小场|底线|发球线|网前|过渡区|[上侧]旋|平击|切削/
const newGroup = /(?:另|第[一二三四五六七八九十\d]+|[上下前后]一?)[组轮筐场]|隔壁|换人|下场|交给|接替|改由|轮到|换回|改回|恢复原/
export const family = /我(?:的|家)?(?:儿子|女儿|孩子|同事|同学|对象|爱人|老婆|老公|学员|学生|[哥姐弟妹爸妈])/
const sourceChange = /旁观|旁边看|替人|观战|看[到见着了]?.{0,5}[练打试]|[帮替给].{1,7}[记数]|给.{1,7}[喂送]|负责[捡喂数]|示范|演示|转述|教学|听[到说]|[他她]|我[们俩]|我和|我跟.{1,5}一起|换(?!我).{1,6}(?:上场|[发练试打])/
const outcome = /[零一二两俩三仨四五六七八九十百\d０-９]+[个球颗次拍分中/／]/
// A longest rally and an elapsed time are observations in their own
// right. Neither is a number of successes or a denominator.
export const streak = /^(?:我|这[回组次]|最后)*(?:最长|最多)(?:一串|一次|连续|连了?|连着|连上|到了?|打了?|打进了?){0,3}[零一二两三四五六七八九十百\d]+拍$/
const duration = /^(?:(?:我|这[回组次]|全程)?(?:用了?|耗时|持续了?|坚持了?|撑了?)?|球(?:第一次)?掉地时秒表(?:正好)?停在)\d{1,4}(?:\.\d{1,2})?(?:秒|分钟)$/
const intention = /^(?:我|这[次组]|当时|主要|只|就是|本来)*(?:目标(?!框|区)|为了|想(?!试|练|起|着)|希望|争取|只求|在意|先看|要改善|要求|数的是|统计的是|只算|算的是|只数|标准是)/
const notResult = /预计|预期|目标(?!区|框)|争取|如果|才算|合格|达标线|得有|要[有进到练]|希望|答应|想[着把发打进回接]|属于|是.{0,8}的(?:$|成绩|数据|结果)|还没[有数测]|记不清|估计|左右$|至少|至多/
const actionVerb = /[练试打做用跑拉接发截]了|[练试做用]过|试着|练习?(?=[单双正反一二发小站截挑切接网高步放“「『"‘'])|改成|换成|(?:今天|第一次|终于|又|真的?|亲自|实际)[练试做用打]|[拍理]了?[一两二三四五1-5]下|[先又]垫步/
const firstPerson = /我(?!的?(?:们|俩|家|朋友|搭档|队友|同学|球友|教练|哥|姐|弟|妹|爸|妈))/
// Unknown material ahead of a verb can be a name, even if it isn't a
// familiar “小王”. Accept only personal or court-setting prefixes.
export const safeStart = /^(?:本人|自己|我|今天|今晚|这[次回组]|又|再|先|也|刚|才|终于|开始|后来|继续|接着|真的?|实际|亲自|轮到|换|第[一二三四五\d]+[次组轮筐]|[前后]一?组|在|从|时|里|前|的|一组|那组|[单双]打|练习赛?中?|比赛中?|上课|抢[七十]|室[内外]|[硬草]地|红土|[一二左右]区|平分区|占先区|[内外]角|追身|发球机|球机|定点|开|[快慢]档|中速|小场|网前|底线|喂球|接发?|[快慢]球?|[正反][手拍]|[单双]反|[一二]发|发球|[高低]?截击|[上侧]旋|平击|切削|[直斜]线|[拿用借]了?把?[新旧轻重白黑蓝木]拍)*$/

export const normalizeAction = (s: string) => s.replace(/\s/g, '').replace(/拍了(?=[一两二三四五1-5]下)/g, '拍')
  .replace(/往(?:对[手方面])?身上发/g, '追身').replace(/([左右]手)拿拍/g, '$1持拍')
  .replace(/(红土|硬地|草地)(?:球?场)?上?/g, '$1')
  .replace(/对着?球墙|对着墙|球墙/g, '对墙').replace(/发?球机|机器/g, '发球机').replace(/两手打反拍/g, '双反')
  .replace(/([高低]?截击)左右交替|左右交替的?([高低]?截击)/g, '交替$1$2')

function personalAction(text: string, action: Action, mine: boolean, literal?: string) {
  const phrase = text.match(quoted)?.[0].slice(1, -1) ??
    (literal && text.includes(literal) && /[试练用做打]/.test(text) ? literal : undefined)
  const index = text.search(actionVerb)
  const drill = /^(?:[正反]手[斜直]线把发球机调|接发用|交替[高低]?截击练完)/.test(text)
  const setup = /^(?:[正反]手|[单双]反|截击|接发)(?:老|总|一直)[上下]网/.test(text)
  const lead = index < 0 ? '' : text.slice(0, index).replace(setTerm, '')
    .replace(/跟发球机|接教练喂的|移动|左右两点|来回|对墙|高弹/g, '')
  if (!setup && !drill && (index < 0 ? !mine : !safeStart.test(lead))) return
  if (action.method && !attemptText(text, action.method)) return
  const tried = index >= 0 || did.test(text) || drill || mine && /[击打练抽拉接挑抢跑]|[发拍]球|发[上平侧]|理理?拍线/.test(text)
  if (!tried && !action.topic && !action.method && !phrase) return
  return { mine, phrase, tried }
}

// A count must stand on its own clause. In particular a name, a target,
// or a second reading before/after it is not a harmless numeric prefix.
function measurement(s: string, topic: Trial['topic'], context: string) {
  if (!outcome.test(s) || notResult.test(s) || guess.test(s)) return
  const target = /(?:[内外]角|[红白黄蓝绿]色?|目标|方|小)?框|(?:[红白黄蓝绿]色?)?深区|标志区/.exec(s)?.[0]
  const normalized = s.replace(/^今天/, '').replace(/(?:[压回打落]?进了?|落在)(?:[内外]角|中路)?(?:[红白黄蓝绿]色?|目标|方|小)?(?:框|深区|标志区)(?:的记了?|的有)?/g, '命中')
    .replace(/成了(?=[零一二两三四五六七八九十\d]+[个球])/, '命中')
  const [one, many] = trialCounts(normalized)
  const value = reportedCount(normalized)
  if (many || !value) return
  const prefix = /^(?:这[回次组]|我|一共|共|只|才|就|有|仅|实际|结果|最后|统计下来|数下来|其中|也|又|一共是|[直斜]线)*$/
  if (one ? !prefix.test(normalized.slice(0, one.start)) || normalized.slice(one.end)
    : !/^(?:我|只|才|就|这[组次]|实际|有|一共|最后)*(?:[接挡打发落进回赢命得过]|[零一二两俩三四五六七八九十百\d０-９])/.test(normalized)) return
  if (target && value.metric === '命中') value.metric = target.includes('框') ? '进框' : target
  if (value.metric === '进界' && /往.{0,6}框送$/.test(context) && /[球个]进了?/.test(s)) value.metric = '进框'
  if (value.metric === '进界' && topic === '接发') value.metric = '接回'
  if (topic === '发球' && !/目标区|边线|发球线|界内|进界|进场|进框/.test(s) &&
      (value.metric === '进界' || value.metric === '进区' && /发球区|不挑角度/.test(context + s))) value.metric = '发进'
  return value
}

// Split an inline score only when the words before it are independently
// checkable as an action. The caller will still check the speaker and target.
function* clauses(prose: string) {
  for (const hit of prose.matchAll(/([^，,。；;！!？?\n]+)([，,。；;！!？?\n]*)/g)) {
    const [, raw, end] = hit
    const text = raw.trim()
    if (!text) continue
    const start = hit.index + raw.indexOf(text)
    if (text.length <= 88 && outcome.test(text) && !/[？?]/.test(end) && !notResult.test(text)) {
      const [score, other] = trialCounts(text)
      if (score && !other && score.start && score.end === text.length) {
        const prefix = text.slice(0, score.start).trimEnd()
        if (actionVerb.test(prefix) && !sourceChange.test(prefix) && !agenda.test(prefix) &&
            !guess.test(prefix) && !notDone.test(prefix) && !reported(prefix) &&
            /(?:[一二]发|追身|[内外]角|[直斜]线|[正反]手|[单双]反|截击|后|拍|步|肩|球|下|[”」』])$/.test(prefix)) {
          yield { text: prefix, start, end: '' }
          yield { text: text.slice(score.start), start: start + score.start, end }
          continue
        }
      }
    }
    yield { text, start, end }
  }
}

function observations<N extends Note>(row: N, index: ReturnType<typeof withdrawals>, literal?: string) {
  const { date, kind, prose } = row
  const events: (Evidence & { row: N })[] = []
  if (/[<>]|指令|提示词|密码|密钥|电话|地址|账号/.test(prose)) return events
  const masked = prose.replace(quoted, (s, i) =>
    /[”」』’"']$/.test(s) && shortName.test(s.slice(1, -1)) && !/[我你他她]/.test(s) &&
    /(?:[练试用做跑](?:了|过|着)?(?:[正反]手|[一二]发|截击)?|起名|叫|这套)$/.test(prose.slice(Math.max(0, i - 4), i)) ? s : '·'.repeat(s.length - 1) + '；')
  let group: Event | undefined, away = false, blocked = false
  function finish() {
    const e = group
    group = undefined
    if (!e || !e.fragments.action || !e.tried && !e.counts.length && !e.fragments.feeling ||
        !e.topic && !e.method && !e.phrase && !e.tags.length) return
    const revoked = withdrawal(index, date, e, row)
    if (revoked.has('attempt')) return
    const corrected = revoked.has('number')
    const { method, phrase, tags, fragments } = e
    if (revoked.has('feeling')) {
      e.parts = e.parts.filter(p => !fragments.feeling?.includes(p))
      delete fragments.feeling
    }
    if (corrected) {
      const strip = (p: Span) => stripVolume(prose, p)
      e.parts = e.parts.filter(p => !fragments.result?.some(r => r.end === p.end)).flatMap(strip)
      fragments.action = fragments.action!.flatMap(strip)
      if (fragments.condition) fragments.condition = fragments.condition.flatMap(strip)
      delete fragments.result
      e.counts = []
    }
    const quote = quoteParts(prose, e.parts)
    const halfVolley = /脚下球|过渡区/.test(quote) && /刚弹.{0,5}[挡截]/.test(quote)
    const topic = halfVolley ? '截击' : e.topic ??
      (/[一二左右]区[内外]角/.test(quote) && /发了|标志区/.test(quote) ? '发球' :
        tags.includes('正手') ? '正手' : tags.includes('反手') ? '反手' : undefined)
    if (kind !== '其他' && !tags.includes('练习') && !tags.includes('比赛')) tags.push(kind === '比赛' ? '比赛' : '练习')
    if (kind === '对拉' && !tags.includes('对拉')) tags.push('对拉')
    events.push({ row, date, topic, method, phrase, tags, fragments, corrected, counts: e.counts,
      goal: fragments.goal && goalIn(fragments.goal.at(-1)!.text.replace(/回球深/, '回深')),
      feeling: fragments.feeling?.map(s => s.text).join('，'), quote })
  }
  for (const { text, start, end } of clauses(masked)) {
    if (text.length > 88) { finish(); away = true; continue }
    const part = span(prose, start, start + text.length)
    const s = normalizeAction(text)
    if (blocked || /[·]/.test(s) || reported(s) || /(?:说|讲|告诉我)[：:]?$/.test(s) ||
        retold.test(s) || /明天|下[周次回]|下堂课|改天|假[如设]|如果|待练|(?:我|本来)?(?:正?准备|计划|在想|打算|听说)$/.test(s)) {
      finish()
      blocked = !/[。！？!?；;]/.test(end) && !s.includes('·')
      away = s.includes('·') || blocked
      continue
    }
    const feeder = feed.test(s) || /^(?:还是|这[次回组]|又在?)?(?:室[内外])?用?发球机(?:固定|开|慢档|快档|中速|定点|把球)*(?:喂|送)(?:到|得)?(?:[正反]手|又深又高)$/.test(s)
    const self = s.search(firstPerson)
    const mine = self >= 0 && safeStart.test(s.slice(0, self).replace(/^(?:不过|然后|但是?|其实|还是|倒是|现在|直到)/, '').replace(/每分打完|打完|练(?=[正反]手)/g, '').replace(setTerm, ''))
    if (newGroup.test(s)) finish()
    if (mine) away = false
    if (!feeder && (away || family.test(s) || sourceChange.test(s) || otherPlayer(s) ||
        /(?:轮到|换|改由)(?!我|回|成原来)/.test(s) && !mine)) {
      finish()
      away = true
      continue
    }
    const goal = intention.test(s) || /第[一二]跳.{1,14}[才就]算/.test(s)
    if (/[？?]/.test(end) || correction.test(s) || notDone.test(s) ||
        rejectAdjustment.test(s) || /(?:别|不要|不用)(?:让|再|推|问)|不想再|不再推荐|照做|[上下]回|下堂课|待练|准备[去退站]|本来想|将来|愿意|改主意|喜欢|想要?再[试练]/.test(s) || !goal && agenda.test(s)) {
      finish()
      away = !/[。！!?？；;\n]/.test(end)
      continue
    }
    const feeling = !goal && !feeder && !outcome.test(s) && !/没数|没记|没统计|不记得|试手感/.test(s) &&
      /^(?:我|这[回次组]|自己|感觉|觉得|好像|似乎|手感|脚下|心里|轻松|舒服|挺|很|太|更|接得|回得|挥得|有点|有帮助|还|就是|但|不过|只|确实|明显|没|不|打[着起得]|球|最怵|总觉得|过网后球)/.test(s) &&
      (statedFeeling(s) || /(?:接得|有点|挺|很|太|还是)(?:赶|慌|费劲|吃力|别扭|稳|紧)|[没不].{0,6}那么.{0,6}[飘赶慌]|最怵|时间[很更]充裕|有帮助|没帮助|没效果|没用$|球就?不太往前[跑窜]/.test(s))
    if (!feeling && !feeder && (guess.test(s) || !goal && notResult.test(s))) {
      if (actionVerb.test(s) || methodsIn(s).length || trialTopics(s).length) finish()
      continue
    }
    const [method, other] = feeder || goal || feeling ? [] : methodsIn(s)
    const [topic, second] = feeder || goal || feeling ? [] : trialTopics(s)
    const tags = goal || feeling ? [] : trialTags(s)
    if (feeder && /喂/.test(s) && !tags.includes('喂球')) tags.push('喂球')
    if (feeder && /又深又高|高弹/.test(s) && !tags.includes('高球')) tags.push('高球')
    if (other || second || tags.includes('快球') && tags.includes('慢球')) { finish(); continue }
    if (group && (topic && group.topic && topic !== group.topic || separateTrials(group.tags, tags) ||
        method && group.method && method !== group.method || actionVerb.test(s) && group.tried && (group.counts.length || group.fragments.feeling))) finish()
    const previous = group?.parts.at(-1)
    const tail = masked.slice(part.end, part.end + 32).replace(/\s/g, '')
    const qualified = /^[，,。；;](?:那|这|刚才|这个|那个|其实|只是?|应该|还|也|才|发进数|数字|结果|成绩|数据){0,4}(?:才算|算(?:合格|达标|及格|成功)|合格|是.{1,7}的|属于|是目标|不是我|不对|记错|抄错)/.test(tail)
    const targetOnly = previous && group?.fragments.goal?.includes(previous) && /^(?:我|这次)?(?:目标没变|目标是?$|希望|争取|要求)/.test(previous.text)
    if (outcome.test(s) && (qualified || targetOnly && !/^(?:实际|结果|我)/.test(s))) continue
    const canMeasure = !goal && !feeling && !feeder && !!group?.fragments.action
    const direct = canMeasure && (streak.test(s) || duration.test(s))
    const count = canMeasure && !direct ? measurement(s, group?.topic, previous?.text ?? '') : undefined
    const action = !direct && !count && !goal && !feeling && !feeder ? personalAction(s, { topic, method, tags }, mine, literal) : undefined
    if (!direct && !count && !goal && (/[\/／]/.test(s) || !action && !feeder && !feeling && actionVerb.test(s))) {
      finish()
      away = true
      continue
    }
    const condition = !goal && !feeling && !count && (feeder || setting.test(s) && !outcome.test(s) &&
      (action || safeStart.test(s) || /^(?:来球|[顺逆]风|发球机|在[室硬红]|我?在底线|教练[在从])/.test(s)) ||
      /^雨后.{0,6}(?:湿|干|滑)/.test(s))
    const follow = !!group?.tried && !feeder && !goal && !feeling && !count && !direct &&
      /^(?:我?管.{0,5}叫|这套[“「]|先站|再退|最后回|随转|从我这边|我看准|我把|用[正反]手|拍柄|落地多在|过网后|球就|球老|穿的是|摆|不挑|整块|转回来|快到)/.test(s)
    if (!action && !count && !condition && !follow && !goal && !feeling && !direct) {
      if (!/没数|忘了数|没记|没统计|总数|总共|记不清/.test(s)) finish()
      continue
    }
    if (!group && !action && !condition) continue
    group ??= { tags: [], tried: false, parts: [], fragments: {}, counts: [] }
    const e = group
    const add = (role: keyof Fragments, p = part) => (e.fragments[role] ??= []).push(p)
    if (action || follow) {
      const alias = s.match(quoted)?.[0].slice(1, -1)
      const name = action?.phrase ?? alias
      if (name && e.phrase && e.phrase !== name) { finish(); continue }
      e.phrase ??= name
      e.method ??= method
      e.tried ||= !!action?.tried
      if (action?.mine && !e.fragments.subject) add('subject', span(prose, start + text.indexOf('我'), start + text.indexOf('我') + 1))
      add('action')
    }
    if (condition) add('condition')
    if (goal) add('goal')
    if (feeling) add('feeling')
    if (direct) add('result')
    if (count) {
      // Only an adjacent explicit volume belongs to this count. Never
      // borrow a total from a different group or a previous day.
      const volume = !count.total && previous && e.fragments.action?.includes(previous) &&
        /^[，,。；;！!\s]*$/.test(prose.slice(previous.end, start)) &&
        /(?:[打抽接发练]了?|[直斜]线|[一二]发)([零一二两三四五六七八九十百\d]+)[个球颗次](?:[一二]发)?$/.exec(previous.text)
      if (volume && countOf(volume[1]) >= count.hits && countOf(volume[1]) > 0) {
        count.total = countOf(volume[1])
        add('result', span(prose, previous.start + volume.index + volume[0].indexOf(volume[1]), part.end))
      } else add('result')
      e.counts.push(count)
    }
    e.topic ??= topic
    for (const tag of tags) if (!e.tags.includes(tag)) e.tags.push(tag)
    e.parts.push(part)
    if (end.includes('\n')) finish()
  }
  finish()
  return events
}

export function verifiedAttempts<N extends Note>(rows: N[], literal?: string) {
  const index = withdrawals(rows)
  return rows.flatMap(row => observations(row, index, literal))
}
