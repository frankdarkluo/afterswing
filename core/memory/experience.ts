import type { Message } from '../coaching/api.ts'
import { comparisonReply, privateLookup } from '../coaching/grounding.ts'
import { dismissedCards, groups, type Dismissal } from '../coaching/library.ts'
import { adjacentTrial, adjustmentOf, choosing, findingFor, nextSet, profileGoal, type Adjustment } from '../coaching/nextSet.ts'
import { isSet, recentOn } from '../feedback/context.mjs'
import { asksForHelp, chatPause, decline, declinesPractice, lessonLimit, limitedPractice, noRetention, quiet, safety, speechAct, writingTask } from '../feedback/intent.mjs'
import { shotName, upset } from '../feedback/speech.mjs'
import { otherPlayer, reported } from '../feedback/subjects.ts'
import { goalIn, methodIn, methodLabel, rejectAdjustment, separateTrials, trainingEvents, trialSubject, trialTags, trialTopics, type Finding, type Method, type Observation } from '../feedback/trials.ts'
import { chatMeaning, definitionIn, languageControl, senseOf, type LanguageControl, type LanguageHabit } from '../feedback/wording.ts'
import { requestedWindow } from './diaryWindow.ts'
import { echoExpression, expressionFor } from './language.ts'
import type { CourtMemory } from './practiceDecision.ts'
import type { Experience } from './practiceEvidence.ts'
import { selectRecall } from './recall.ts'
import { dateOf } from '../training/dates.ts'

// Local replies, not a second transcript, a rating or a provider-facing profile.
export type Insight = LanguageControl & {
  reason?: string
  sources?: Experience[]
  clarify?: 'action' | 'setting' | 'goal' | 'word'
  goal?: string
  offer?: Adjustment
  veto?: Adjustment
}
type Turn = Message & { insight?: Insight; privateRead?: true; calendarIds?: string[]; decision?: unknown }

export function stillVisible(answer: Insight, memory: CourtMemory | undefined, habits: readonly LanguageHabit[]) {
  return (!answer.sources || answer.sources.every(source => memory?.notes.contains(source))) &&
    (!answer.habit || habits.some(h => h.word === answer.habit!.word && h.meaning === answer.habit!.meaning))
}

export function languageTurn(habits: readonly LanguageHabit[], history: Turn[], text: string) {
  // Only unsaved turns carry a session definition. Never re-learn a forgotten
  // word by mining old assistant replies or replaying a saved user message.
  const temporary = new Map<string, LanguageHabit>()
  for (const m of history) {
    if (m.role === 'assistant' && m.insight?.teaching) temporary.set(m.insight.teaching.word, m.insight.teaching)
    if (m.role === 'assistant' && m.insight?.withdrawal) temporary.set(m.insight.withdrawal, { word: m.insight.withdrawal })
    if (m.role === 'user' && temporary.size) {
      const newer = definitionIn(m.text)
      if (newer?.persistent) temporary.delete(newer.word)
    }
  }
  const active = temporary.size ? [...habits.filter(h => !temporary.has(h.word)), ...temporary.values()] : habits
  const control = languageControl(text, active)
  const taught = control?.teaching
  if (control && taught) control.habit = habits.find(h => h.word === taught.word)
  else if (control?.habit && !habits.includes(control.habit)) delete control.habit
  // A withdrawn label can still identify a private question, but cannot be echoed.
  const available = temporary.size && !control ? active.filter(h => h.meaning || !temporary.has(h.word)) : active
  return { control, available }
}

function wordTip({ word, meaning }: LanguageHabit) {
  if (!meaning) return
  if (meaning === '有点烦躁') return '先缓一口气，把注意力放回眼前这一球。'
  if (meaning === '打到拍框' || meaning === '没打到甜区' || meaning === '击球不扎实')
    return `试几个速度相近的球，留意「${word}」那几次，碰球时离身体是近了还是远了。`
  if (!/很顺|更从容/.test(meaning))
    return `下组先看「${word}」出现在什么来球上。${meaning}的那一拍，和前一拍有什么不同？`
}

function wording(habits: readonly LanguageHabit[], history: Turn[], text: string, available: readonly LanguageHabit[]): Insight | undefined {
  const last = history.at(-1)?.insight
  if (last?.clarify === 'word' && last.habit && stillVisible(last, undefined, habits)) {
    const meaning = senseOf(text.replace(/^(?:我说的|我指的|就是|是指|是)+/, '').replace(/[。！!]+$/, ''))
    if (meaning) {
      const { word } = last.habit
      const teaching = { word, meaning, persistent: false }
      return { text: wordTip(teaching) ?? `明白了，这次你指的是${meaning}。`, habit: last.habit, teaching }
    }
  }
  const term = expressionFor(available, text)
  if (/别再|不想|日记|笔记|复盘|比较|总结|上次|记录|为什么|怎么回事|换一?个|只记|口令|口诀/.test(text)) return
  const echo = term ?? echoExpression(available, text, history.filter(m => m.role === 'assistant').map(m => m.text))
  if (!echo) return
  const habit = habits.includes(echo) ? echo : undefined
  const { word, meaning } = echo
  if (choosing.test(text) || asksForHelp.test(text)) {
    if (!meaning) {
      if (/打铁|开飞机|放高炮/.test(word)) return { text: `你说的「${word}」，是球碰拍时的感觉，还是打出去的结果？`, habit, clarify: 'word' }
      return
    }
    const tip = wordTip(echo)
    if (tip) return { text: tip, habit }
  }
  if (!term && meaning && !/击球很顺|接球更从容/.test(meaning))
    return { text: `这次${shotName(text)}${text.includes('又') ? '又' : ''}「${word}」了。还记得那球是怎么过来的吗？`, habit }
}

// Only a matching veto can *stop* a suggestion. Diary mentions never add votes to a card.
const references: Partial<Record<Method, string[]>> = {
  缩短引拍: ['rt-01', 'bh-05', 'fh-04', 'vo-01', 'vo-watch-01'],
  放松握拍: ['fh-10'], 固定抛球: ['sv-01'], 抛球靠前: ['sv-01'],
  提前转肩: ['bh-02', 'fh-05'], 提早引拍: ['bh-02', 'fh-05'],
  调整小碎步: ['bh-watch-adjust', 'fh-watch-adjust', 'fw-04'], 分腿垫步: ['fw-01', 'rt-02'],
  瞄中间: ['sv-20', 'sv-21', 'sv-watch-20', 'sv-watch-21'], 降低发球速度: ['sv-21', 'sv-watch-21b'],
  多往上刷: ['sv-18', 'sv-watch-18b'], 身前触球: ['vo-02', 'vo-watch-02', 'fh-03', 'rt-03'],
  提高过网高度: ['fh-18'], 提前喊球: ['tc-05', 'tc-watch-05'],
}

export function vetoCards(t: Adjustment): Dismissal[] {
  if (!t.method) return []
  const scopes = groups(trialSubject(t))
  return (references[t.method] ?? []).filter(id => !t.topic || scopes.includes(id.split('-')[0]))
    .map(card => ({ card, tags: t.tags, ineffective: true }))
}

function methodBlocked(t: Adjustment, memory: CourtMemory | undefined, dismissed: Dismissal[], today: string, history: Turn[]) {
  if (!t.method) return false
  const q = `${trialSubject(t)} · ${t.tags.join(' · ')}`
  const scopes = groups(q)
  if (memory?.instruction) {
    const coach = groups(memory.instruction)
    if (!coach.length || !scopes.length || coach.some(g => scopes.includes(g))) return true
  }
  const refused = (n?: Adjustment) => n && n.method === t.method && (!n.topic || !t.topic || n.topic === t.topic) &&
    !separateTrials(t.tags, n.tags) && n.tags.every(tag => !isSet(tag) || t.tags.includes(tag))
  if (history.some(m => refused(m.insight?.veto)) ||
    memory?.notes.experiences.some(n => n.veto && n.date <= today && refused(n))) return true
  const blocked = dismissedCards([...dismissed, ...memory?.holds ?? []], q)
  if (memory) for (const id of selectRecall(memory.recall, [], q).blocked) blocked.add(id)
  return references[t.method]?.some(id => (!scopes.length || scopes.includes(id.split('-')[0])) && blocked.has(id)) ?? false
}

function situation(t: Adjustment) {
  const { tags } = t
  const match = tags.find(x => x === '单打' || x === '双打') ?? (tags.includes('比赛') ? '比赛' : '')
  const stage = (tags.find(isSet) ?? '') + (tags.find(x => x === '抢七' || x === '抢十') ?? '')
  const speed = t.topic === '接发' ? '' : tags.find(x => x === '快球' || x === '慢球' || x === '中速') ?? ''
  const play = tags.find(x => ['喂球', '发球机', '对拉', '对墙'].includes(x)) ?? ''
  const where = (match || (tags.includes('练习') ? play ? '平时' : '练习' : '')) + stage + play
  const lane = ['左区', '右区', '平分区', '占先区', '内角', '外角', '平击', '上旋', '底线后', '发球线附近'].filter(x => tags.includes(x)).join('')
  return (where ? `${where}时，` : '') + (speed ? `${speed}来球，` : '') + lane + trialSubject(t)
}

function dated(n: Experience, today: string, finding: Finding, contrast = false) {
  const { rates, sign, metric } = finding
  const difference = contrast && rates && n.alternative && sign
    ? `，前者比例更${(metric === '出界' ? -sign : sign) > 0 ? '高' : '低'}` : ''
  return `${dateOf(n.date, today)}，${situation(n)}${methodLabel(n)}${rates && n.alternative ? '，' : '后，'}${finding.observation}${difference}。`
}

const summarize = /总结|概括|归纳|小结/
function summary(q: string, memory: CourtMemory | undefined, today: string): Insight | undefined {
  type Point = Observation & { source?: Experience }
  const points: Point[] = trainingEvents(q).filter(t => !t.unclear && t.topic && (t.findings.length || t.reading))
  const request = points.length ? q.split(summarize).at(-1)! : q
  const asked = trialTopics(request)
  const subject = asked.length === 1 ? asked[0] : undefined
  const profile = memory?.recall.facts.goal ?? ''
  const goal = goalIn(request)
  const prefer = subject ?? trialTopics(profile)[0]
  if (!points.length) {
    if (!/日记|笔记|记录|上次|今天[的练]|最近|这[一两]个?月/.test(q)) return
    if (!memory) return { text: '我还不能查看训练笔记。可以把想总结的那段发在这里。' }
    const range = requestedWindow(q, today)
    if (!range) return { text: '想看哪一段时间的训练？' }
    const tags = trialTags(q.replace(/训练[笔日]记/g, ''))
    for (const n of memory.notes.between(range.start, range.end)) {
      if (range.last && points.length && n.date !== points[0].source?.date) break
      if (n.date <= today &&
          (n.findings.length || n.reading) && n.topic && (!asked.length || asked.includes(n.topic)) && tags.every(t => n.tags.includes(t)))
        points.push({ ...n, source: n })
    }
    if (!points.length) return { text: '这段时间的笔记里，我还没找到能对上这次问题的练后感受或结果。' }
  }
  const target = (t: Point) => goal ?? t.goal ?? profileGoal(profile, t)
  const priority = (t: Point) => (t.topic === prefer ? 4 : 0) +
    (t.findings.some(f => f.metric === target(t)) ? 2 : 0) + (t.method ? 1 : 0)
  points.sort((a, b) => priority(b) - priority(a))
  const first = points[0]
  const second = points.find(t => separateTrials(t.tags, first.tags) && t.topic === first.topic) ??
    (!subject && points.find(t => t.topic !== first.topic))
  const selected = second ? [first, second] : [first]
  const text = selected.map(t => {
    const fact = t.findings.find(f => f.metric === target(t)) ?? t.findings[0]
    const other = t.findings.find(f => f.sign !== fact.sign)
    const date = t.source && t.source.date !== today ? `${dateOf(t.source.date, today)}，` : ''
    const result = [fact?.observation, t.reading].filter(Boolean).join('，')
    return `${date}${situation(t)}${t.method ? methodLabel(t) + '后' : ''}，${result}${other ? `，但${other.observation}` : ''}。`
  }).join('')
  return { text, sources: selected.flatMap(t => t.source ?? []) }
}

function transfer(notes: readonly Experience[], today: string, q: string): Insight | undefined {
  if (upset(q) || /输|难受|难过|烦|纠结|好像|不确定|也许|可能|没用|不过|但是/.test(q)) return
  const [event, second] = trainingEvents(q)
  if (second || !event?.method || !event.tags.includes('比赛') || !event.topic || event.unclear || findingFor(event)?.sign !== 1) return
  const earlier = notes.find(n => n.date < today && recentOn(n.date, today) && n.topic === event.topic &&
    n.method === event.method && n.tags.includes('练习') &&
    n.tags.every(tag => ['练习', '喂球', '对拉'].includes(tag) || event.tags.includes(tag)))
  const changed = earlier && event.findings.find(f => f.sign > 0 && findingFor(earlier, f.metric)?.sign === 1)
  if (!earlier || !changed) return
  const stage = q.match(/抢[七十]|决胜盘|关键分/)?.[0] ?? '打分时'
  const old = findingFor(earlier, changed.metric)!
  if (old.rates || changed.rates) return
  return { text: `不错！上次练球时${methodLabel(event)}，你说${old.observation}，今天${stage}也做到了。`, sources: [earlier] }
}

// Match one exercise before comparing dates. A newer conflicting day ends a
// run, even if one entry on that day agrees. IDs never break a tie in favour.
function matchingDays(rows: Experience[], metric: string, sign: number) {
  const days = new Map<string, Experience>()
  for (const row of rows) {
    if (findingFor(row, metric)?.sign !== sign) {
      days.delete(row.date)
      break
    }
    if (!days.has(row.date)) days.set(row.date, row)
  }
  return [...days.values()].slice(0, 2)
}

const readBack = /我记[得过]|记得有|那次|那[几两]回|有一次|有次|之前我|以前我|练过|自己的记录|一开始|一直都|回回都|到底有没有|有没有改善|有效果吗|有改善吗|结果如何|效果[怎如]|证明|能确定|能断定|帮上什么|顺不顺|试下来|记混了/
function fromHistory(memory: CourtMemory, today: string, history: Turn[], q: string, blocked: (t: Adjustment) => boolean): Insight | undefined {
  const [named, other] = trialTopics(q)
  if (other || /反馈|几次|纠正|没帮助|不想|换个|别再|不是|不用|别让|失效|没用|不管用|再也|没机会|最先|引拍晚|准备晚|来不及|跟不上|慢半拍|怎么练的/.test(q.replace(/是不是/g, '是否'))) return
  const last = history.at(-1)?.insight
  const prior = last?.sources?.[0]
  const topic = last?.clarify === 'setting' && prior?.topic === '接发' &&
    /^(?:是|就|说的是)?(?:[正反]手|[快慢]球?|[一二]发){1,3}[的。！!]*$/.test(q) ? prior.topic : named
  const clarifying = !!last?.clarify && q.length < 25 && (!topic || last.sources?.some(n => n.topic === topic))
  const review = readBack.test(q)
  const plan = choosing.test(q) && !/有没有自己的记录|能确定|能断定|证明/.test(q)
  const goal = goalIn(q, clarifying || review) ?? (clarifying ? last?.goal : undefined)
  const tags = trialTags(q.replace(/训练[笔日]记/g, ''))
  const follow = prior && q.length < 25 && (clarifying ? topic || tags.length || goal : !topic && (tags.length || plan))
  const method = methodIn(q) ?? (follow ? prior.method : undefined)
  const shot = topic ?? (follow ? prior.topic : undefined)
  if ((!shot && !method) || (!plan && !follow && !(review && (method || /口令|练法|这招|记录/.test(q))))) return
  if (follow && !tags.length && last?.sources?.every(n => !separateTrials(n.tags, prior.tags))) tags.push(...prior.tags)
  const range = /上[个周月次]|这周|本周|最近[两\d]|昨天|日记|笔记|[年月日号]/.test(q) ? requestedWindow(q, today) : null
  if (range === undefined) return
  const rows = range ? memory.notes.between(range.start, range.end) : memory.notes.experiences
  const seen: Experience[] = []
  for (const n of rows) {
    if (range?.last && seen.length && n.date !== seen[0].date) break
    if (n.date > today || (!range && !recentOn(n.date, today)) || (shot && n.topic !== shot) ||
        !n.method || (method && n.method !== method) || (range?.last && !tags.every(tag => n.tags.includes(tag)))) continue
    seen.push(n)
  }
  // A recalled positive example is a lookup, never a reason to ignore a later loss in a plan.
  const example = !plan && /有一?次|那次/.test(q) && /多进|更稳|进得多|明显好|有帮助/.test(q)
  let matches = seen.filter(n => tags.every(tag => n.tags.includes(tag)) && (!example || findingFor(n, goal)?.sign === 1))
  if (!matches.length && tags.includes('对面双上网') && tags.includes('双打') && !/比赛|实战/.test(q)) {
    const drill = tags.filter(t => t !== '比赛' && t !== '双打')
    matches = seen.filter(n => n.tags.includes('练习') && drill.every(t => n.tags.includes(t)))
  }
  const first = matches[0]
  if (!first) {
    if (seen.length && method && tags.length)
      return { text: '之前试这招的条件和现在对不上。先别把那次的结果套到今天。', sources: [seen[0]] }
    return
  }
  const another = !shot && matches.find(n => n.topic !== first.topic)
  if (another) return { text: '这招你在不止一种动作上试过。今天想看哪一拍？', sources: [first, another], clarify: 'action', goal }
  const pool = matches.filter(n => n.method === first.method && (!range?.last || n.date === first.date))
  const sameScope = (n: Experience) => n.alternative === first.alternative && n.tags.length === first.tags.length && n.tags.every(t => first.tags.includes(t))
  const same = pool.filter(sameScope)
  const previous = !goal && adjacentTrial(history, q)
  const statedGoal = previous && !separateTrials(trialTags(previous.text), first.tags) ? previous.goal : undefined
  const target = goal ?? statedGoal ?? first.goal ?? profileGoal(memory.recall.facts.goal, first)
  const lead = findingFor(first, target)
  const label = methodLabel(first)
  // Looking back is not choosing a drill. Contrast the actual observations,
  // never combine rates across days or imply the two settings are equivalent.
  if (review && !plan && !example && !first.veto && lead) {
    const older = pool.find(n => n.date < first.date && !n.veto && n.alternative === first.alternative &&
      (separateTrials(first.tags, n.tags) || lead.rates && findingFor(n, lead.metric)?.rates))
    const then = older && findingFor(older, target ?? (lead.rates ? lead.metric : undefined))
    if (older && then && !/一开始|一直都|能确定|能断定|证明|原因|归因/.test(q))
      return { text: dated(older, today, then, true) + dated(first, today, lead, true), sources: [first, older] }
  }
  const distinct = pool.find(n => separateTrials(first.tags, n.tags) && (n.veto || first.veto ||
    findingFor(n, target)?.sign !== lead?.sign))
  if (distinct && !example) return { text: '你在不同场合试过这一招。今天是在哪种情况下用？', sources: [first, distinct], clarify: 'setting', goal: target }
  if (blocked(first))
    return { text: `这次先不重复「${first.method}」。先按你现在的安排来。`, sources: [first] }
  if (!first.findings.length) return first.reading && method ? {
    text: `上次${label}后，${first.reading}。这一组还不能说明有改善。`, sources: [first],
  } : undefined
  if (!lead) {
    if (target && !first.findings.some(f => f.metric === target))
      return { text: `上次${label}后，${first.findings[0].observation}。这还不能说明${target}也有改善。`, sources: [first] }
    if (target || new Set(first.findings.map(f => f.metric)).size === 1)
      return { text: '这次记录里的结果还对不上。先别急着定哪一种更好。', sources: [first] }
    return { text: '这招有得有失。你这次最想改善的是哪一点？', sources: [first], clarify: 'goal' }
  }
  // An explicit date opens old observations for review, not for renewing a recommendation.
  if (plan && !recentOn(first.date, today))
    return { text: `${dateOf(first.date, today)}，${label}后${lead.observation}。记录有点久了，先不拿它决定今天怎么练。`, sources: [first] }
  const sources = matchingDays(plan ? same.filter(n => recentOn(n.date, today)) : same, lead.metric, lead.sign)
  if (!sources.length) return { text: '同一天的记录不太一样。哪一次更像今天的情况？', sources: same.filter(n => n.date === first.date) }
  const chronological = sources.toReversed()
  const why = chronological.map(n => dated(n, today, findingFor(n, lead.metric)!)).join('')
  const frequent = sources.length > 1
  if (!plan && review) {
    if (/一开始|一直都|从来|后来呢/.test(q)) {
      const earlier = same.filter(n => n.date < sources.at(-1)!.date && findingFor(n, lead.metric)?.sign === -lead.sign)
      if (lead.sign && earlier.length) {
        const dates = (rows: Experience[]) => [...new Set(rows.map(n => dateOf(n.date, today)))].slice(0, 2).reverse().join('、')
        const [old, now] = lead.sign > 0 ? ['更差', '更好'] : ['更好', '更差']
        return { text: `${dates(earlier)}，${label}后${lead.metric}的表现${old}。到了${dates(sources)}，同样对比反而${now}。`, sources: [...sources, ...earlier] }
      }
    }
    if (/能确定|能断定|是因为|原因|归因/.test(q))
      return { text: `还不能确定原因。${frequent ? '两次' : '这次'}对比只能看出${label}后，${lead.metric}的表现${lead.sign < 0 ? '反而差些' : lead.sign ? '好些' : '相近'}。`, sources }
    return { text: dated(first, today, lead) + (frequent ? '' : '这只是当时的一次观察。'), sources: [first] }
  }
  // A plan must also respect what happened after the requested window.
  const later = range && memory.notes.experiences.find(n => n.date > first.date && n.date <= today &&
    n.method === first.method && n.topic === first.topic && sameScope(n) && findingFor(n, target))
  if (later && lead.sign > 0 && findingFor(later, target)?.sign === -1)
    return { text: `那时你说${lead.observation}，但${dateOf(later.date, today)}的结果不同。今天先不沿用这招。`, sources: [first, later] }
  if (lead.sign < 0) {
    const rates = chronological.map(n => findingFor(n, lead.metric)?.rates)
    const record = frequent && rates.every(r => r) ? `前两次${situation(first)}${label}后，${lead.metric}分别是 ${rates.map(r => r![1]).join('、')}，照常是 ${rates.map(r => r![0]).join('、')}。`
      : `上次${situation(first)}${label}后，${lead.observation}。`
    return { text: record + (first.alternative ? `这次先试${first.alternative}。` : '这次先放下这招，按平常的节奏来。'), sources, reason: why }
  }
  if (lead.sign === 0) return { text: `上次${label}后，${lead.observation}。先别急着换，保持来球相近再比一次。`, sources }
  if (!frequent && !method && !/笔记|日记|继续|接着|提醒我|选个|站哪/.test(q)) return
  const repeated = sources.every(n => findingFor(n, lead.metric)?.observation === lead.observation)
  const outcome = repeated ? lead.observation : `${lead.metric}这方面有改善`
  const result = frequent ? `前两次${situation(first)}${label}后，${lead.rates ? '' : '你都说'}${outcome}。` : why
  const action = frequent ? '这次来球相近的话，可以先沿用，再看看结果。' : '先在相同条件下再试一次，看看能不能重复。'
  return { text: result + action, reason: why, sources, offer: adjustmentOf(first) }
}

export function experienceReply(memory: CourtMemory | undefined, today: string, history: Turn[], question: string,
  dismissed: Dismissal[] = [], habits: readonly LanguageHabit[] = []): Insight | undefined {
  const q = question.replace(/[^\S\n]/g, '')
  const last = history.at(-1)
  if (!q || quiet(q) || noRetention(q) || decline.test(q)) return
  const pause = chatPause(history, q)
  if (pause) {
    if (!memory || last?.calendarIds || pause.safety || speechAct(q) !== 'progress') return
    return transfer(memory.notes.experiences, today, q)
  }
  const known = chatMeaning(history, q) ?? comparisonReply(history, q)
  if (known) return { text: known }
  if (privateLookup(q)) return
  const { control, available } = languageTurn(habits, history, q)
  if (control || last?.calendarIds || writingTask(q)) return control
  const limit = lessonLimit(q)
  if (/对照\d|约好|不[要用]分析/.test(q)) return
  if (summarize.test(q) && (!limit || limit === 'other'))
    return summary(q, limit ? undefined : memory, today)
  const offer = last?.insight?.offer
  if (!last?.decision && !last?.cardId && (declinesPractice(q) || rejectAdjustment.test(q)) &&
      !otherPlayer(q) && !reported(q) && !/[？?]|如果|假如|不是|并非|不确定|可能|要不要/.test(q)) {
    const veto = trainingEvents(q).find(t => t.veto && !t.unclear)
    if (veto) {
      const same = offer && offer.method === veto.method && (!veto.topic || offer.topic === veto.topic) &&
        !separateTrials(offer.tags, veto.tags)
      return { text: `好，先放下「${veto.method}」。`, veto: same
        ? { ...offer, tags: [...new Set([...offer.tags, ...veto.tags])] }
        : adjustmentOf(veto) }
    }
    if (offer && trialTopics(q).every(t => t === offer.topic) && !separateTrials(offer.tags, trialTags(q)))
      return { text: '好，刚才这招先放下。', veto: offer }
  }
  const restriction = memory?.condition ?? ''
  const blocked = (t: Adjustment) => methodBlocked(t, memory, dismissed, today, history)
  const restricted = !!safety(restriction) || limitedPractice(restriction)
  const current = nextSet(history, q, memory?.recall.facts, t => restricted || blocked(t))
  if (current) return current
  if (limit && limit !== 'review') return
  if (otherPlayer(q) || reported(q)) return
  if (restricted && (asksForHelp.test(q) || choosing.test(q))) return
  const phrasing = wording(habits, history, q, available)
  if (phrasing) return phrasing
  if (memory && !last?.privateRead && !last?.decision && !restricted)
    return fromHistory(memory, today, history, q, blocked)
}
