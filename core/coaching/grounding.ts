import { otherSetting } from '../feedback/context.mjs'
import { decline, declinedReply, noRetention, noRetentionReply, notebookStop, quiet, restrictedLine, safety, writingTask } from '../feedback/intent.mjs'
import { countDifference, countOf, countPercent, countWords, reportedCount, resultReply, trialCounts } from '../feedback/results.ts'
import { otherPlayer, reported } from '../feedback/subjects.ts'
import { goalIn, separateTrials, statedFeeling, trialQuestion, trialTags, trialTopics } from '../feedback/trials.ts'
import { chatMeaning, historyTermQuestion, isTermTurn } from '../feedback/wording.ts'
import type { Answer, Message } from './api.ts'

// Never search backwards for a convenient answer. An intervening private
// read or a turn the player didn't want retained is a boundary, not a gap.
function adjacent(history: readonly Message[], q: string) {
  if (currentOnly.test(q) || priorComparison.test(q)) return ''
  if (wantsComparison(q)) {
    const report = clauses(q).filter(s => !compare.test(s)).join('')
    if (earlier.test(report) && present.test(report)) return ''
  }
  const last = history.at(-1)
  if (!last || 'privateRead' in last || 'calendarIds' in last) return ''
  const user = last.role === 'user' ? last : history.at(-2)
  if (user?.role !== 'user' || 'privateRead' in user || 'calendarIds' in user) return ''
  const text = user.text
  return noRetention(text) || decline.test(text) || quiet(text) || safety(text) ? '' : text
}

const usual = /平[常时日]|往常|通常|原[来先]|[以之]前/
const present = /今天|今儿|现在|这[次回组轮筐]|刚[刚才]|(?:后[一1]?|第[二2])[轮组筐]/
const earlier = /(?:头[一1]?|前[一1]?|上[一1]?|首|第[一1])[轮组筐]|[昨前]天|上[次回]|[\d０-９一二三四五六七八九十]{1,2}月[\d０-９一二三四五六七八九十]{1,3}[号日]/
const currentOnly = /(?:只|光|就|仅)(?:看|听|按|照|凭|根据|依据|参考|用)(?:当前|眼前|现在|我){0,2}(?:这(?:一?句|条(?:消息|(?=[，,。:：]|$)))|(?:本条|当前)消息|(?:这次|刚[才刚]?)?[报给说]的(?:这[些两组]+)?数)/
const dated = /[昨前]天|上[回次]|最近|最早|第一[次回]|哪[天次]|[年月]|[这本上前每\d一二两三四五六七八九十]个?周|周[一二三四五六日天末]|[日笔球手]记|档案|记录|日历|查|翻/
const priorComparison = /比(?:起)?(?:上[个回次周月]|[昨前]天|之前那|以前那)|[跟和拿与](?:上[个回次周月]|[昨前]天|之前那|以前那).{0,12}比/
const missing = /还(?:得|要|需要?)?(?:再|追)?问我|(?:缺|差|少|还要我[补报]).{0,6}(?:什么|啥|哪|那个).{0,5}数/
const compare = /比(?:起|照)?(?:平[常时日]|往常|原[来先]|[以之]前|[前头第][一1]?[轮组筐])|[跟和拿与].{1,16}比|[高低多少差](?:[打发命]?[中进]|[接挡]回)?[了出]?(?:几[个球次下颗发]|多少)|百分点|相差|(?:比例|占比|率).{0,10}[高低]|哪[一1]?[轮组筐].{0,10}[高低多少准]/
const numeric = /几[个球次下颗发成]|多少|百分之几|百分点/
const notCounted = /没有?[数统测]|忘[了记]数/
const unmeasured = /没有?[记数统测]|忘[了记]|记不清|不确定/
const advice = /下[一次回组]|继续|怎么办|怎么[练打接改做]|怎[么样]提[高升]|如何|为何|为啥|为什么|建议|要不要|该不该|怎么能|想练|技术问题/
const totalBalls = /(?:[练打喂试接发来送]|一共|总共|今天|这[次回组轮])(?:给我|我|了|也|还|又|是|有|这){0,4}([0-9０-９零〇一二两俩三仨四五六七八九十百]{1,5})(?:[个颗]球?|球)(?![接挡]回|回深|过网|进[区了界])/g
const clauses = (text: string) => text.match(/[^，,。；;！!？?：:\n]+[，,。；;！!？?：:\n]?/g) ?? []

function ownCounts(text: string) {
  const facts = text.replace(/(?:搭档|教练|老师|球友|队友|朋友|对[手面方])(?:今天|刚才|照常|照老样子|还是|又){0,2}给我(?=[喂送发])/g, '给我')
  if (otherPlayer(facts) || reported(facts) || /[他她哥姐弟妹]|我[们俩]|搭档|教练|老师|球友|队友|朋友|对手|[小老阿][一-鿿](?:今天|平[时常]|刚才)|不是我|假[如设]|如果|要是|说错|记错|写错|转述|听说|[“「『‘"']/.test(facts)) return
  return facts
}

function different(a: string, b: string) {
  if (!a || !b) return false
  const topics = trialTopics(a)
  return separateTrials(trialTags(a), trialTags(b)) || topics.length > 0 && trialTopics(b).some(t => !topics.includes(t))
}

function groups(prior: string, question: string, comparePair = false) {
  const facts = ownCounts(countWords(`${dated.test(prior) ? '' : prior}。${question}`))
  if (!facts) return
  let before = '', now = '', baseline = false
  for (const clause of clauses(facts)) {
    if ((missing.test(clause) || compare.test(clause)) && !reportedCount(clause)) continue
    if (present.test(clause)) baseline = false
    else if (earlier.test(clause) || usual.test(clause) && !/照平[时常]|像平[时常]|和平[时常]一样/.test(clause)) baseline = true
    if (baseline) before += clause
    else now += clause
    if (/[。；;！!？?\n]$/.test(clause)) baseline = false
  }
  if (comparePair && !before) {
    const [a, b, extra] = clauses(now).filter(s => reportedCount(s))
    if (a && b && !extra && !/其中|剩下|其余/.test(b)) {
      const split = now.indexOf(b, now.indexOf(a) + a.length)
      return { before: now.slice(0, split), now: now.slice(split) }
    }
  }
  return { before, now }
}

// An isolated hit count may use an explicitly stated total for THIS group,
// never the denominator in “平时十个能挡回三个”.
function latest(now: string) {
  const count = reportedCount(now)
  const [balls, more] = now.matchAll(totalBalls)
  const total = balls && !more ? countOf(balls[1]) : 0
  if (!count && balls && total > 0 && !unmeasured.test(now) && !trialCounts(now).length) {
    const left = now.slice(0, balls.index)
    const partial = reportedCount(left + '，' + now.slice(balls.index + balls[0].length))
    if (!/[没未不]$/.test(left) && partial && !partial.total && partial.hits <= total)
      return { count: { ...partial, total }, total }
  }
  return { count, total }
}

const unknown = '只看这段话，还没法确认这个数。'
function wrongGoal(ask: string, metric: string) {
  if (metric === '发进') {
    if (/目标区|[内外]角|落点/.test(ask)) return true
    if (/进区率/.test(ask) && !/回深|得分|接回/.test(ask)) return false
  }
  const goal = goalIn(ask, true)
  if (goal) return goal !== metric
  if (/命中|打中|发中/.test(ask)) return !/^(命中|进界|发进|进区)$/.test(metric)
  if (/进了?(?:几个|多少)|进球率/.test(ask)) return !/^(进界|发进|进区)$/.test(metric)
  return false
}

function compareHere(prior: string, report: string, ask: string, restricted: boolean) {
  if (earlier.test(report) || trialCounts(report).length >= 2) prior = ''
  const data = groups(prior, report, true)
  if (!data || !ownCounts(ask)) return
  const { before, now } = data
  const a = latest(before).count
  const { count: b, total } = latest(prior && reportedCount(report)?.total ? report : now)
  const one = a ?? b
  if (!one) return earlier.test(report) ? unknown : undefined
  if (otherSetting.test(before + now) || different(before, now) || different(countWords(prior), countWords(report)) ||
      different(before + now, ask)) return '两组条件不一样，不能直接比较。'
  // “二发，头一轮进了…，后一轮进了…” names the stroke just once.
  const topics = trialTopics(before + now + '。' + ask)
  if (topics.length === 1 && topics[0] === '发球' && !/界内|进界|进场/.test(before + now)) {
    if (a?.metric === '进界') a.metric = '发进'
    if (b?.metric === '进界') b.metric = '发进'
  }
  const goal = goalIn(report) ?? goalIn(prior)
  if (wrongGoal(ask, one.metric) || goal && goal !== one.metric || a && b && b.metric !== a.metric)
    return '现在说的和原来数的不是同一项，还不能直接比较。'
  const metric = one.metric === '接回' && /挡回/.test(before + now) ? '挡回' : one.metric
  const first = earlier.exec(before)?.[0] ?? (usual.test(before) ? '平时' : '前一组')
  const second = present.exec(now)?.[0] ?? (first === '平时' ? '这回' : '后一组')
  if (a?.total && !b && first === '平时' && !unmeasured.test(now) && !/别问|不用问/.test(now))
    return `这回${total > 0 ? ` ${total} 个里` : '一共几个'}，你实际${metric}了几个？`
  if (!a?.total || !b?.total) {
    if (!a && !before && !restricted) return
    const known = [a && `${first}${metric} ${a.hits}${a.total ? '/' + a.total : ' 个'}`,
      b && `${second}${metric} ${b.hits}${b.total ? '/' + b.total : ' 个'}`].filter(Boolean).join('，')
    const gap = !a && !before && priorComparison.test(ask) ? '没查之前的球记'
      : !a || !b ? `${!a ? first : second}${notCounted.test(!a ? before : now) ? '没数' : '没有确切的数'}`
      : `${!a.total && !b.total ? '两组都' : !a.total ? first : second}缺总数`
    if (a && b) return `${known}，${countDifference(a, b, ask)}。${gap}，没法比较比例。`
    return `${known}。${gap}，暂时没法比较。`
  }
  const diff = countDifference(a, b, ask)
  return `${first}${metric} ${a.hits}/${a.total}，${second} ${b.hits}/${b.total}，${diff}。`
}

const errorQuestion = /哪一?[种类项个](?:失误|错误)(?:次数)?更?[多少]/
const mistake = /出底线|出界|下网|挂网|双误|打框/
const tally = /([零一二两三四五六七八九十百\d]+)[球次个]/
const countedError = new RegExp(`^(?:我|有|一共)?(?:${tally.source}(${mistake.source})|(${mistake.source})了?${tally.source})$`)
// Two raw error tallies in the same report are comparable as counts only.
function errorCounts(report: string, ask: string) {
  if (!ownCounts(report) || !ownCounts(ask) || dated.test(report) || trialTopics(report).length > 1 ||
      /[没不未约]|目标|希望|打算|大概|差不多|平时|上次|[一二三四五六七八九十\d][盘局组轮筐]|百分|率|比例/.test(report + ask)) return
  const parts = report.split(/[，,。；;！!、\n]/).filter(Boolean)
  const context = parts.slice(0, -2).join('').replace(/[一二]发/g, '')
  if (mistake.test(context) || tally.test(context)) return
  const tallies = parts.slice(-2).map(s => {
    const hit = countedError.exec(s)
    if (hit) return { name: (hit[2] ?? hit[3]).replace('挂网', '下网'), n: countOf(hit[1] ?? hit[4]) }
  })
  const [a, b] = tallies
  if (!a || !b || !Number.isFinite(a.n + b.n) || a.name === b.name ||
      a.name.startsWith('出') && b.name.startsWith('出')) return
  const which = ask.includes('少') ? '少' : '多'
  const pick = (a.n > b.n) === (which === '多') ? a : b
  return `${a.name} ${a.n} 次，${b.name} ${b.n} 次，${a.n === b.n ? '次数一样' : pick.name + '更' + which}。`
}

function wantsComparison(q: string) {
  return errorQuestion.test(q) || missing.test(q) && /数|比/.test(q) || (compare.test(q) || priorComparison.test(q)) && /几|哪|多少|吗|没有|[？?]|呢|算/.test(q)
}

export function comparisonReply(history: readonly Message[], question: string): string | undefined {
  if (!(wantsComparison(question) || /刚[刚才]|上[一1]句/.test(question) && numeric.test(question)) ||
      quiet(question) || decline.test(question) || noRetention(question) || safety(question)) return
  return restrictedCount(adjacent(history, question), question, false)
}

// Resolve only an explicitly named player in this exchange. Never carry a
// number over a switch of subject, even when only one player kept score.
function visiblePlayer(facts: string, ask: string) {
  const peer = /[小老阿](?!球|是|练|臂|腿|碎步)[一-鿿]/g
  const own = ownCounts(facts)
  if (own && ownCounts(ask) && !(facts + ask).match(peer)) return { facts: own, player: '你' }
  const players = new RegExp(`我[弟哥姐妹]|[他她我]|搭档|球友|队友|朋友|${peer.source}`, 'g')
  const name = ask.match(peer)?.[0]
  if (name) ask = ask.replace(/(?:我的?)?(?:搭档|球友|队友|朋友)/, '')
  const [who, another] = ask.match(players) ?? []
  if (!who || another || reported(facts) || /说|告诉|听到|[“「『‘"']|不是|如果|假[设如]|我[们俩]/.test(facts)) return
  const pair = name && new Set(facts.match(peer)).size === 1 && /我[和跟与]/.test(facts) &&
    facts.includes(name) && !/搭档|球友|队友|朋友|对手|他.*她|她.*他/.test(facts)
  let selected = '', active = false
  for (const clause of clauses(facts)) {
    if (/我[和跟与].{1,8}(?:各|轮流|一起)/.test(clause)) { active = false; continue }
    const [speaker, other] = clause.match(players) ?? []
    if (other) return
    if (speaker) active = speaker === who || !!pair && /^(?:他|她)$/.test(speaker)
    if (active) selected += clause.replace(players, '')
  }
  if (ownCounts(selected)) return { facts: selected, player: who === '我' ? '你' : who.replace(/^我/, '你') }
}

function restrictedCount(prior: string, question: string, restricted = true) {
  const clean = question.replace(/[^\S\n]/g, '').replace(/(?:只|就)(?:看|按|照)这两[筐组轮][，,。:：]?/g, '')
  const parts = clauses(clean).filter(s => !decline.test(s) && !noRetention(s))
  const q = parts.join('')
  let ask = parts.at(-1) ?? ''
  const previous = parts.at(-2)
  if (previous && compare.test(previous) && !reportedCount(previous)) ask = previous + ask
  const report = q.slice(0, -ask.length)
  ask = countWords(ask)
  if (!ask || advice.test(q) || writingTask(q)) return
  if (errorQuestion.test(ask)) return errorCounts(report, ask) ?? (restricted ? unknown : undefined)
  if (wantsComparison(q)) {
    if (!restricted && dated.test(q) && (!earlier.test(report) || !present.test(report) || /[日笔球手]记|档案|记录|日历|查|翻/.test(q))) return
    return compareHere(prior, report, ask, restricted)
  }
  if (dated.test(q) || !numeric.test(ask) ||
      !goalIn(ask, true) && !/[打发命]中|[进中]了?(?:几|多少)|进球率|成功率|几成|百分之几/.test(ask)) return
  const context = report.replace(/^(?:刚才|刚刚|上[一1]句)(?:[那这][一1]?[组轮])?[，,。：:]?$/, '')
  const selected = visiblePlayer(context || (!dated.test(prior) ? prior : ''), ask)
  if (!selected) return unknown
  const data = groups('', selected.facts)
  if (!data) return unknown
  const facts = usual.test(ask) || earlier.test(ask) ? data.before : data.now
  const { count } = latest(facts)
  if (!count && notCounted.test(facts)) return `${selected.player}这轮没数，没法确认具体个数。`
  const tags = trialTags(facts)
  if (!count || wrongGoal(ask, count.metric) || different(facts, ask) || trialTags(ask).some(t => !tags.includes(t))) return unknown
  if (!count.total) return `${selected.player}这轮${count.metric}了 ${count.hits} 个，没说总数。`
  if (/命中率|打中率|进区率/.test(ask))
    return `${selected.player}这轮${count.metric} ${count.hits}/${count.total}，比例是 ${countPercent(count.hits, count.total)}%。`
  if (/率|几成|百分之几/.test(ask)) return resultReply(facts + '。' + ask) ?? unknown
  return `${selected.player}这轮 ${count.total} 个里${count.metric}了 ${count.hits} 个。`
}

function afterPractice(prior: string, question: string) {
  if (!/聊天|对话|刚才|上句/.test(question) || !/感受|感觉|觉得|体会/.test(question) ||
      advice.test(question.replace(/(?:感受|感觉|体会)如何/, ''))) return
  const unknown = '光看这段对话，还不能确认你练完的感受。'
  if (!prior || !ownCounts(prior) || !ownCounts(question) || different(prior, question)) return unknown
  if (/没(?:打成|来得及|有?练|有?做|有?试)|还没上场/.test(prior)) return '你刚才说还没练成，所以还没有练后的感受。'
  const done = /[试练打做玩](?:了|完|过)|照做了/.exec(prior)
  if (!done || /假[设如]|如果|要是|明天|下次|打算|计划|希望|[？?]/.test(prior)) return unknown
  const feel = statedFeeling(prior.slice(done.index + done[0].length))
  return feel ? `你刚才说的是「${feel}」。` : '你说练过了，但没说练完是什么感觉。'
}

export function restrictedReply(history: readonly Message[], question: string): Answer | undefined {
  const omit = noRetention(question)
  if (!omit && !decline.test(question)) return
  const stop = safety(question)
  if (stop) return stop
  const fallback = omit ? noRetentionReply : declinedReply
  if (quiet(question)) return { text: fallback, options: [], acknowledged: true }
  if (/(?:怎么|怎样|如何|咋)练|口令|提示/.test(question)) {
    const last = history.at(-1)
    if (last?.role === 'assistant' && 'safety' in last && last.safety)
      return { text: notebookStop, options: [], safety: true }
  }
  const prior = adjacent(history, question)
  const text = restrictedLine(question, prior) ?? chatMeaning(prior ? [{ role: 'user', text: prior }] : [], question) ??
    restrictedCount(prior, question) ?? afterPractice(prior, question) ??
    (/[？?]|什么|啥/.test(question) && isTermTurn(question) ? '只看这段话，我还拿不准这个说法的意思。'
      : privateLookup(question) ? '这次不查笔记。只看这段话，还没法核实那次练习。' : fallback)
  return { text, options: [], acknowledged: true }
}

export function privateLookup(question: string) {
  return historyTermQuestion(question.replace(/\s/g, '')) || !!trialQuestion(question)
}

// A model client has no original diary. Only diaryReply may resolve a lookup.
export function conversationFact(history: readonly Message[], question: string) {
  return chatMeaning(history, question) ?? comparisonReply(history, question) ??
    (privateLookup(question) ? '我在这里看不到那段球记，还不能核实。' : undefined)
}
