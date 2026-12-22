import { differentSituation, otherSetting, practiceTags, serveReturn } from './context.mjs'
import { acknowledge } from './intent.mjs'
import { shotName } from './speech.mjs'

export type TrialCount = { metric: string; hits: number; total: number; start: number; end: number }

// Compare proportions, not raw counts. A positive sign means improvement.
export function changeSign(a: TrialCount, b: TrialCount) {
  const difference = b.hits * a.total - a.hits * b.total
  return difference && Math.sign(a.metric === '出界' ? -difference : difference)
}

const numerals = '零〇一二两俩三仨四五六七八九十百'
const number = `(?:\\d{1,4}|[${numerals}]{1,5})`
const unit = '(?:[个颗]球?|[球拍次]|分(?!钟))'
const gap = '[ \\t　]{0,4}'

const fold = (text: string) => text.replace(/[０-９／]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

export function countOf(word: string) {
  word = fold(word)
  if (!word) return NaN
  if (/^\d{1,4}$/.test(word)) return Number(word)
  const digits = word.replace(/[〇两俩仨]/g, c => c === '〇' ? '零' : c === '仨' ? '三' : '二')
    .replace(/[零一二三四五六七八九]/g, c => String('零一二三四五六七八九'.indexOf(c)))
  if (/^\d$/.test(digits)) return Number(digits)
  const parts = /^(?:([1-9])百)?(?:([1-9]?)十([1-9]?)|0([1-9]))?$/.exec(digits)
  if (!parts || (!parts[1] && parts[4])) return NaN
  const tens = parts[2] === undefined ? 0 : Number(parts[2] || 1)
  return Number(parts[1] || 0) * 100 + tens * 10 + Number(parts[3] || parts[4] || 0)
}

// “下网两球” doesn't say what happened on the other balls. Only invert a direct
// negation of the counted criterion, not an error category or a bad feeling.
const labels: [string, RegExp][] = [
  ['回深', /[回打落接]得?(?:不够|不)?深|[回打送落]?不?[到在]了?(?:对[面方]的?)?(?:深区|底线附近|发球线[以之]?后面?)|[回打送越]?不?过了?(?:对[面方]的?)?发球线/],
  ['过网', /越?过(?:了|不了)?网/],
  ['进区', /[发打落]?进了?(?:目标|发球)?区|落[在到](?:目标|发球)?区内?/],
  ['身前触球', /在?身前(?:打到|触球|击球|碰到球?)/],
  ['接回', /[挡接]不?回(?:来|去)?|回进(?:了?场)?/],
  ['发进', /[一二]?发不?进/],
  ['进界', /[打落]?进了?(?:界内|(?:[单双]打)?场(?!地))|(?:落[在回到]?|留?在)界内|进界|进球|[打落]?进/],
  ['出界', /[打飞飘]?出了?(?:界|[底边]线)|出了|飞长/],
  ['得分', /得分|拿分|拿下|赢下?/],
  ['命中', /命中|成功/],
]
const pointer = /[回打送落]?到了?那[儿里]|达标|到位/
const predicate = `(?:没有?能?|未能?|不能)?(?:${labels.map(([, re]) => re.source).join('|')}|${pointer.source})`
const qualifier = '(?:只有?|仅有?|才|就|有|能|可以|是){0,2}'
const trials = `${unit}(?:[一二]发|发球分?|[正反]手|[单双]反|截击|高压|挑高球)?(?:里面?|当中|中)?${gap}[，,]?${gap}(?:其中|里面)?我?${qualifier}`
const every = `(?:全都|全部?|都|[一1]${unit}[也都](?=没|未))`
const from = `(?:[，,]?(?:[练打]了?${number}(?:天|周|个月))?(?:也|就|才|只){0,2}从)?`
// The criterion may precede, separate or follow the two numbers.
const grouped = new RegExp(`(${number})${gap}(?:(/|分之|中了?)|(${trials})(?:${gap}(${predicate})了?的?${qualifier}${from})?)` +
  `${gap}(?:(${every})|(${number})(?![\\d${numerals}/])(?:${gap}${unit})?)|(${number})${gap}${unit}|([俩仨])`, 'g')
const header = new RegExp(`(?:每组都?|(?:前后|两组|两种(?:练法|方法)?)各)[打练接发试]?了?${gap}(${number})${gap}${unit}(?=[，,])`, 'g')
const shared = new RegExp(`${header.source}(?:[，,][^，,。；;！？!?\\n]{0,16}){1,2}$`)
const leading = new RegExp(`(${predicate})(?:率|了|的)?${gap}(?:从|是|为|[：:]|只有?|就|才)?${gap}$`)
const trailing = new RegExp(`^${gap}(?:能|可以|是|成功)?(${predicate})了?`)
const invalidStart = new RegExp(`[第几约\\d${numerals}/.+~～-]$`)
const invalidEnd = new RegExp(`^(?:[\\d${numerals}/~～%％？?+—-]|\\.\\d|左右|上下|以上|以下|吧|吗|呢|[人日号年月分秒周天局盘])`)
const qualified = /^(?:[就也][行好]|才算|[是当作].{0,5}目标|是假的|[并而]?且|同时|[，,](?:但|不过)?(?:具体)?数字?记[错不]|[，,]?(?:实际|其实)?是(?:他|她|朋友|搭档|球友))/
const nonReport = /(?:没有?|不|未|想|要|能否)$|不是|并非|没有?(?:达?到|说)|不到|至少|至多|不能|不太?确定|可能|大概|大约|估计|好像|差不多|记[错不]|希望|想[让要把]|争取|目标(?!区)|打算|下次|明天|要求|要[我让]|计划|比分|疼|痛/
const excluded = /如果|要是|假[如设]|[“「『"‘]|听说|(?:朋友|搭档|球友|队友|教练|[他她])(?:告诉我|说)/
const other = /(?:^|[，,]|我的?|[今昨]天|刚才|这次|看[到见]?|听)(?:朋友|搭[档子]|球友|队友|对[手方面]|教练|[他她]|[老小](?!碎步|球|动作|臂|腿|是)[一-鿿])/
const comparison = /^(?:(?:提高|上?升|下?降|掉|变|下滑)?(?:到|成)了?|→|[，,](?:现在|这次|[^，,。；;！？!?]{1,12}后)[，,]?)(?:只有?|只剩|才|就|是)?$/
const sameFeed = /(?:同样|同一|一样|相同)的?(?:喂球|来球|条件)|(?:速度和位置|球速和落点)(?:都)?(?:没变|相同|一样)|照.{1,8}的(?:速度和位置|球速和落点)/

// A bare second fraction needs a comparison in the same sentence. A location
// pronoun may point back one sentence, but only to an explicit landing target.
function refersBack(source: string, previous: TrialCount, start: number, word: string) {
  const bridge = source.slice(previous.end, start).replace(/[ \t　]/g, '')
  if (/[\r\n\d]|[他她]|朋友|搭档|球友|[正反]手|[一二]发|比赛|[单双]打|[得失]分|过网|下网|出界|落点|[疼痛]/.test(bridge)) return false
  if (!word) return comparison.test(bridge)
  if (!pointer.test(word)) return false
  if (/那/.test(word) && !/发球线|底线附近|深区|目标区|发球区|界内/.test(source.slice(previous.start, previous.end))) return false
  return comparison.test(bridge) || /^[。；;，,][^，,。；;！？!?]{0,12}(?:再[接打发]|后|换[成了]|再试)[，,]?$/.test(bridge)
}

// Only the immediate clarification path keeps a bounded, unlabelled pair
// (“十个就俩”). It is not a hit rate until the player supplies the criterion.
export function trialCounts(text: string, keepUnlabelled = false): TrialCount[] {
  const result: TrialCount[] = []
  // Only fold equal-width characters: callers attach each count to the original words.
  const source = fold(text)
  const body = source.replace(header, s => '·'.repeat(s.length))
  let previous: TrialCount | undefined
  for (const match of body.matchAll(grouped)) {
    const [raw, first, operator, measure, middle, all, second, single, implicit] = match
    const before = source.slice(Math.max(0, match.index - 48), match.index)
    const after = source.slice(match.index + raw.length, match.index + raw.length + 24)
    const head = leading.exec(before), tail = trailing.exec(after)
    const common = !first && shared.exec(before)
    let start = match.index - (head?.[0].length ?? 0)
    const end = match.index + raw.length + (tail?.[0].length ?? 0)
    const left = source.slice(Math.max(0, start - 48), start).split(/[。；;！？!?\n]/).at(-1)!.replace(/\s/g, '')
    const right = after.slice(tail?.[0].length).trimStart()
    const prior = previous
    previous = undefined
    if ((all && (!measure || !tail)) || (head && (middle || tail)) || (middle && tail)) continue
    if ((!head && invalidStart.test(left)) || invalidEnd.test(right) || qualified.test(right) || excluded.test(left) ||
        (!measure?.includes('我') && other.test(left)) ||
        nonReport.test(common ? left : left.split(/[，,]/).at(-1) || left)) continue

    const word = middle || tail?.[1] || head?.[1] || ''
    const negative = /没|未|不/.test(word)
    // “没进两个” might mean fewer than two. “没进的有两个” counts two misses.
    if ((middle && negative && !raw.includes('的')) || /[没未不].*[没未不]/.test(word)) continue
    if ((!word || /^(?:没有?)?(?:进|出了)$/.test(word)) && /^[\u4e00-\u9fff]/.test(right) && !/^[了的呀啊啦哈]|^变/.test(right)) continue
    let metric = labels.find(([, re]) => re.test(word))?.[0]
    if (!word && operator?.startsWith('中')) metric = '命中'
    if (!metric && first && prior && refersBack(source, prior, start, word)) metric = prior.metric
    if (!metric && keepUnlabelled && !word && measure && /只|才|就|有|仅/.test(measure)) metric = ''
    if (metric === '进界' && /进$/.test(word) && !serveReturn.test(left) && !/接了?$/.test(left) &&
        (/(?:[一二]发|发球|发了)[，,]?$/.test(left) || /[一二]发|发球/.test(measure))) metric = '发进'

    let total = first ? countOf(operator === '/' ? second : first) : 0
    const hits = all ? total : countOf(operator === '/' ? first : second || single || implicit)
    // A subset of returns is still measured per ball received. Points won
    // behind a serve, by contrast, are measured per serve that went in.
    if (!first && common && word && !/其中|其余|剩下|余下|另[外有]/.test(common[0])) total = countOf(common[1])
    else if (!first && prior?.metric) {
      const bridge = source.slice(prior.end, start).replace(/[ \t　]/g, '')
      if (/^[，,]其中(?:我|有|只|才){0,3}$/.test(bridge) && !negative && hits <= prior.hits) {
        if (prior.metric === '接回' && metric === '回深') total = prior.total
        if (prior.metric === '发进' && metric === '得分') total = prior.hits
        start = source.indexOf('其', prior.end)
      } else if (!word && ((/^(?:变[成为]?|升到|降到|到|→)$/.test(bridge) && source.slice(prior.start, prior.end).includes('从')) ||
          (/^[，,](?:今天|这次|现在)(?:也|才|就|只|有){0,3}$/.test(bridge) && sameFeed.test(left) && !otherSetting.test(left)))) {
        metric = prior.metric
        total = prior.total
      } else if (/^[，,](?:按|用|换回)(?:原来|平常|平时|正常)的?节奏(?:却|反而|倒|就|只)?$/.test(bridge)) {
        if (metric === '进界' && prior.metric === '发进' && /进$/.test(word)) metric = '发进'
        if (metric === prior.metric) total = prior.total
      }
    }
    if (metric === undefined || (/分(?!之)/.test(raw) && !/^(?:发进|得分)$/.test(metric))) continue
    if (!(total > 0 && hits >= 0 && hits <= total)) continue
    const reading = { metric, hits: negative ? total - hits : hits, total, start, end }
    result.push(reading)
    if (!negative && first) previous = reading
  }
  // “全在界内” guarantees zero out. A partial in-count does not: a ball
  // might also have hit the net.
  if (result.length === 2 && result.some(c => c.metric === '出界')) {
    const inside = result.find(c => c.metric === '进界' && c.hits === c.total && /界内/.test(source.slice(c.start, c.end)))
    if (inside) { inside.metric = '出界'; inside.hits = 0 }
  }
  return result
}

// Local recall only: one speaker, one group. Normalize colloquial phrasing
// here, not in the parser whose readings can affect recommendations.
const ballCount = new RegExp(`(${number})(?:[个颗]球?|[球次拍])`, 'g')
const hitTarget = new RegExp(`(?:([一二]发|[个颗球里次轮组筐我，,]|^)中(?=了|${number}[个颗球次](?:[，,。；;！!\\n]|$))|[打发]中)(?=了?(?:${number}|[，,。；;！!\\n]|$))`, 'g')
const target = /(?:[打击发命]?中了?(?:标靶|靶[子心]?|目标框|方框)|(?:[打发落]?进了?|落在)(?:目标|方)?框[里内]?)/g
const missingTotal = /(?:但|不过|[，,。；;])(?:总数(?:忘了|没[数记]|记不清)了?|(?:忘[记了]|没[数记]|记不清)(?:总数|[一总]共[发接打]了?多少个?))[，,。；;！!\n]*$/
// 十一发 is eleven serves, not a reference to the first serve (一发).
export function countWords(text: string) {
  return fold(text).replace(/[^\S\n]/g, '')
    .replace(/([十百][一二]|[\d零〇两俩三仨四五六七八九十百])发(?!球|力)/g, '$1次')
    .replace(target, '命中')
}

type Reading = { metric: string; hits: number; total?: number }
export function reportedCount(text: string): Reading | undefined {
  const normalized = countWords(text).replace(/([\d零〇一二两俩三仨四五六七八九十百])下(?!网|来|去)/g, '$1次')
    .replace(/回进了?界内/g, '进界').replace(/[打发落]进了?[那这]条道/g, '命中').replace(hitTarget, '$1命中')
  const source = normalized.replace(missingTotal, '')
  if (nonReport.test(source) || excluded.test(source) || other.test(source) ||
      /[？?]|也许|猜|以为|估摸|应该|想|准备|但愿|感觉|觉得|说错|写错|我[们俩]|[他她哥姐弟妹]|忘[了记]数|没有?[数测]/.test(source)) return
  const [reading, more] = trialCounts(source)
  if (more) return
  if (reading) {
    const { metric, hits, total, start, end } = reading
    if (source !== normalized || (source.slice(0, start) + '。' + source.slice(end)).match(ballCount)) return
    return { metric, hits, total }
  }
  const [ball, extra] = source.matchAll(ballCount)
  if (!ball || extra || /\/|以前|之前|平时|原来/.test(source)) return
  const left = source.slice(0, ball.index), right = source.slice(ball.index + ball[0].length)
  const head = leading.exec(left), tail = trailing.exec(right)
  const word = head?.[1] ?? tail?.[1]
  const prefix = left.slice(0, head?.index)
  if (!word || head && tail || /没|未|不/.test(word) || nonReport.test(prefix) || /(?:能|可以)$/.test(prefix) ||
      !head && invalidStart.test(left) || !/^(?:[，,。；;！!\n]|$)/.test(right.slice(tail?.[0].length))) return
  const hits = countOf(ball[1])
  const metric = labels.find(([, re]) => re.test(word))?.[0]
  if (metric && Number.isFinite(hits)) return { metric, hits }
}

type Ratio = Pick<Reading, 'hits' | 'total'>
export const countPercent = (hits: number, total: number) => `${hits * 1000 % total ? '约 ' : ''}${Math.round(hits * 1000 / total) / 10}`

// Report b relative to a. Rounding the individual percentages before
// subtracting would turn 1/3 → 2/3 into a 33.4 point gain.
export function countDifference(a: Ratio, b: Ratio, ask: string, rateOnly = false) {
  const difference = b.hits - a.hits
  const count = difference ? `${difference > 0 ? '多' : '少'}了 ${Math.abs(difference)} 个` : '个数一样'
  if (!a.total || !b.total) return count
  const change = b.hits * a.total - a.hits * b.total
  const direction = change > 0 ? '高' : '低'
  if (/百分|比例|占比|率|[高低]了?多少/.test(ask)) {
    if (rateOnly && !change) return `都是 ${countPercent(a.hits, a.total)}%，相差 0 个百分点`
    const raw = !rateOnly && (a.total !== b.total || /[多少差]了?几[个球下次颗发](?!百分点)/.test(ask)) ? `${count}，比例` : ''
    const gap = change ? `${direction}了 ${countPercent(Math.abs(change), a.total * b.total)}` : '相差 0'
    return `${raw}从 ${countPercent(a.hits, a.total)}% 到 ${countPercent(b.hits, b.total)}%，${gap} 个百分点`
  }
  if (a.total === b.total) return count
  return `${count}，但总数不同，${change ? `按比例看后者更${direction}` : '比例一样'}`
}

const rateGoal: Record<string, string[]> = {
  进球: ['进界', '发进'], 进界: ['进界'], 接回: ['接回'], 回深: ['回深'], 过网: ['过网'], 出界: ['出界'],
  成功: ['发进', '命中', '进界'], 命中: ['命中', '进界', '发进'], 得分: ['得分'],
}
const rate = new RegExp(`([一二]发|发球)?的?(${Object.keys(rateGoal).join('|')})率`, 'g')

function percentage(facts: string, ask: string, [a, b, extra]: TrialCount[]) {
  const [request, more] = ask.matchAll(rate)
  if (!a || extra || !request || more || !/多少|几成|百分之几|算|求|率呢/.test(ask)) return
  const [, stage, goal] = request
  if (stage && (serveReturn.test(facts) || !facts.includes(stage) || /一发/.test(facts) && /二发/.test(facts))) return
  // Two counts can answer a single question only if the second is explicitly
  // about the points played on those successful serves, not all points won.
  if (b && (a.metric !== '发进' || b.metric !== '得分' || b.total !== a.hits ||
      !/^[的了]?[，,](?:其中|这)/.test(facts.slice(a.end, b.end)) || goal === '得分' && stage !== '一发')) return
  const reading = goal === '得分' && b ? b : a
  const { metric, hits, total } = reading
  if (!rateGoal[goal].includes(metric) || stage && metric !== '发进' && !(b && metric === '得分')) return
  const ratio = `${hits}/${total}，${hits * 1000 % total ? '约为' : '也就是'} ${Math.round(hits * 1000 / total) / 10}%`
  const evidence = reading === b ? `一发进的 ${total} 分里拿下 ${hits} 分，`
    : b && stage === '一发' ? `${total} 个发球分里有 ${hits} 分一发进了，`
    : metric === '进界' && /没|未|不/.test(facts.slice(a.start, a.end)) ? `${total} 个里有 ${total - hits} 个没进，` : ''
  return `${evidence}${stage ?? ''}${goal}率是 ${ratio}。`
}

function changeReply(facts: string, ask: string, [a, b, extra]: TrialCount[]) {
  if (!a || !b || extra || a.metric !== b.metric) return
  const first = facts.slice(0, a.end), next = facts.slice(a.end, b.end)
  const speed = /(?:来球|喂球|球速|速度|搭档|他|她).{0,6}(?:加速|减速|更[快慢]|[快慢]了|变[快慢])/.test(next)
  const placement = /(?:位置|落点|方向)(?:也|都)?(?:变了|不同|不一样)/.test(next) ||
    /手边|中间|中路/.test(first) && /两边|两侧|边角/.test(next)
  const changed = speed && placement ? '球速和来球位置都变了' : speed ? '球速变了' : placement ? '来球位置变了'
    : otherSetting.test(facts) || differentSituation(practiceTags(first), practiceTags(next)) ? '两组条件不同' : ''
  if (changed) return `${changed}，不能直接拿这两组判断你是进步还是退步。`
  if (/今天|这次|现在/.test(first) && /昨天|上次|以前|之前/.test(next)) [a, b] = [b, a]
  const sign = changeSign(a, b)
  const count = b.total === a.total && sign ? `，${b.hits > a.hits ? '多' : '少'}了 ${Math.abs(b.hits - a.hits)} 次` : ''
  const metric = a.metric === '接回' && facts.includes('挡回') ? '挡回的球' : a.metric
  const line = `${sameFeed.test(facts) ? '同样的来球下，' : ''}${metric}从 ${a.hits}/${a.total} 到 ${b.hits}/${b.total}${count}`
  const takeaway = !sign ? '两组比例一样，还看不出趋势' : sign > 0
    ? `${ask.includes('白练') ? '不能说白练' : '是个好信号'}，还得看能不能稳定做到`
    : '这组表现确实差些，但一次下滑不等于持续退步'
  const opening = acknowledge(facts)
  return `${opening}${line}${opening ? '，' : '。'}${takeaway}。`
}

// Only a direct question about this message's counts. No diary, prior
// messages, suggestions, or inferred explanation for a difference.
export function resultReply(text: string): string | undefined {
  const q = text.replace(/[^\S\n]/g, '').replace(/[。！!？?]+$/, '')
  let ask = q.split(/[，,。！？!?；;\n]/).at(-1)!
  const ratio = ask.includes('率')
  if (!ratio && !/说明什么|说明啥|(?:有没有|能说|算|是不是).{0,6}(?:白练|[进退]步)|(?:白练|[进退]步)了?[吗没么]/.test(ask)) return
  if (ratio && ask === q) {
    const start = q.search(rate)
    if (start < 1) return
    ask = q.slice(start)
  }
  const facts = q.slice(0, q.length - ask.length)
  if (!facts || /日记|笔记|记录|怎么练|假[如设]|如果|记错|说错|不是我|不确定|听说|[“「『"‘]/.test(q)) return
  if (!facts.includes(shotName(ask)) || /[他她]|搭档|球友|队友|朋友|教练/.test(ask) ||
      ratio && /比(?!赛)|总|最近|上次|[月周年]|昨天|累计|提高|改善/.test(ask)) return
  const counts = trialCounts(facts)
  return ratio ? percentage(facts, ask, counts) : changeReply(facts, ask, counts)
}
