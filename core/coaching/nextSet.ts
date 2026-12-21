import { chatPause, coachEmpathy, decline, lessonLimit, limitedPractice, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { resultReply } from '../feedback/results.ts'
import { feltChanges, playerWords } from '../feedback/speech.mjs'
import { otherPlayer, reported } from '../feedback/subjects.ts'
import { goalIn, methodIn, methodLabel, preferredTrial, separateTrials, trainingEvents, trialTags, trialTopics, type Finding, type Trial } from '../feedback/trials.ts'
import type { CoachMemory, Message } from './api.ts'

export const choosing = /(?:下[一1]?组|剩下|还剩|接下来|下一[筐轮]|以后|下[次回]).{0,18}(?:[练试接选用打发做缩换]|呢|[?？])|[怎咋](?:么|样)?(?:办|练|选|接|做|调整|安排)|继续|接着(?:练|这么|这样|用)|还(?:要不要|用不用|[该要能用])?(?:缩|收|这么|这样|照旧|照做|照这|选|练|用|念)|[选用留站放]哪|选个(?:办法|练法|瞄法)|该不该|要不要|值不值得|坚持|换回|更适合|有用吗|有效吗|[我还]该.{1,18}吗|还要.{1,18}吗|提醒我一句/
const follow = /^(?:那|今天|所以|我|还|要|该|现在|好|[，,])*(?:下[一1]?组|接下来|还要|下次|继续|这么|这样|怎么练|怎么办|咋练|要不要换).{0,14}$/
const unrelated = /日记|笔记|统计|档案|没试|还没[练做]|没用过|没用上|不是我|如果|假[设如]|[“「『"]/
const past = /(?:^|[，,。；;])(?:我|在)?(?:上[个周月次]|[昨前]天|去年|上回|之前那次|\d+月\d+日)/
const missing = '你最后报的数，指的是什么结果？'
const conflict = '你这组最想改善的是哪一点？'
const clarify = {
  metric: missing,
  setting: '两组条件不一样，先别把差别算在练法上。下次用相近的来球，只改一个地方。',
  method: '这次改了不止一个地方，还分不出哪一项起了作用。下一组只改一处试试。',
  criteria: '两组数的不是同一件事。先用同一个标准比一次。',
}
export type Adjustment = Pick<Trial, 'method' | 'topic' | 'tags'>
export function adjustmentOf({ method, topic, tags }: Adjustment): Adjustment {
  return { method, topic, tags }
}

type Next = {
  text: string; direction: 'keep' | 'switch' | 'check' | 'ask'
  reason?: string; offer?: Adjustment; veto?: Adjustment
}

// Only observations of the stated goal may tip the decision. Contradictory
// observations about the same metric are not resolved by asking for a goal.
export function findingFor(t: Pick<Trial, 'findings' | 'topic'>, goal?: string): Finding | undefined {
  const failed = t.findings.find(f => f.metric === '效果' && f.sign < 0)
  if (failed) return failed
  if (goal === '失误' && t.topic === '接发' && !t.findings.some(f => f.metric === goal)) goal = '接回'
  const pool = goal ? t.findings.filter(f => f.metric === goal) : t.findings
  return pool.length && pool.every(f => f.sign === pool[0].sign) ? pool[0] : undefined
}

function check(text: string): Next {
  return { direction: text.endsWith('？') ? 'ask' : 'check', text }
}

export function adjacentTrial(history: Message[], q: string) {
  const last = history.at(-1), previous = history.at(-2)
  if (last?.role !== 'assistant' || previous?.role !== 'user' || 'privateRead' in last || 'calendarIds' in last) return
  const text = previous.text.replace(/[^\S\n]/g, '')
  if (quiet(text) || noRetention(text) || decline.test(text) || unrelated.test(text) || past.test(text) || otherPlayer(text) || reported(text)) return
  const topics = trialTopics(q)
  const previousTopics = trialTopics(text)
  if ((previousTopics.length && topics.some(t => !previousTopics.includes(t))) || separateTrials(trialTags(q), trialTags(text))) return
  return { text, reply: last.text, goal: goalIn(text), missing: last.text === missing, conflict: last.text.endsWith(conflict) }
}

// A joint drill can have two quite different bottlenecks. Only use a named
// participant's own clause in response to an explicit choice of player.
function partnerTurn(history: Message[], q: string) {
  const last = history.at(-1), prior = history.at(-2)
  if (last?.role !== 'assistant' || !/谁|哪一?位/.test(last.text) || 'privateRead' in last ||
      prior?.role !== 'user' || !/双打|搭档|队友|轮流/.test(prior.text) ||
      quiet(prior.text) || noRetention(prior.text) || decline.test(prior.text) || safety(prior.text) ||
      /[“「『"]|如果|假如|可能|说错|不是|别|不要|还没/.test(prior.text + q)) return
  const pick = /^(?:先|就|那|还是|请|给|帮|替|练|看){0,4}(我|他|她|搭档|队友)(?!俩|们|和)/.exec(q)
  if (!pick || !/练|想个办法|给个建议/.test(q) || limitedPractice(q)) return
  const mine = pick[1] === '我'
  const statements = prior.text.split(/[。；;！？!?\n]/)
  const who = mine ? /^我(?!和|跟|俩|们|搭档|队友)/ : /^(?:[他她]|我?的?(?:搭档|队友))/
  const [line, more] = statements.filter(s => who.test(s))
  if (!line || more || /[，,](?:但|可|而)?(?:[我他她]|搭档|队友)|没(?:有)?下网|不(?:再)?晚/.test(line)) return
  const player = mine ? '你' : '搭档'
  const tags = trialTags(prior.text)
  if (/启动晚|起步慢|第一步慢|来不及启动/.test(line))
    return { focus: { tags, topic: '脚步', method: '分腿垫步' } as const,
      text: `${player}先练启动：对方触球时做分腿垫步，看落地后能不能马上迈出第一步。` }
  if (/截击|抢网|截下网/.test(prior.text) && /下网|挂网/.test(line))
    return { focus: { tags, topic: '截击', method: '身前触球' } as const,
      text: `${player}先练截击过网：让球友把球送到身前，拍面稍打开，轻轻往前挡，看球能不能稳稳越过网带。` }
}

export function profileGoal(profile: string | undefined, t: Adjustment) {
  if (!profile || !t.topic || !trialTopics(profile).includes(t.topic) || separateTrials(trialTags(profile), t.tags)) return
  return goalIn(profile, true)
}

const focus: Record<string, string> = {
  从容: '出手还赶不赶', 稳定: '稳不稳', 手感: '打起来顺不顺', 回深: '回深的球有多少',
  发进: '发进的比例', 进界: '落在界内的比例', 进区: '进区的比例', 过网: '过网情况',
  双误: '还有几次双误', 得分: '能不能拿分', 打框: '还有几次打框', 失误: '失误有没有减少',
  接回: '能不能接回场内', 脚步: '能不能在球旁站稳', 出界: '出界有没有减少',
  专注: '注意力能不能回来', 相持: '能不能多打几个来回',
}

// The player can describe a change, give its result, then ask “还照这套吗？”
// Use only their own words, and stop at the first unrelated or private turn.
function recentAttempt(history: Message[], q: string) {
  if (!/这[条个一]?(?:招|套|规矩|办法|练法|做法)|照旧|还继续|接着用|还念|[完后].{0,26}怎么做/.test(q) ||
      methodIn(q) || otherPlayer(q) || /不想|没[试用]|还没|不用|别再|换了|改了|不确定/.test(q)) return
  const [now, second] = trainingEvents(q)
  if (!now || second || now.counts.length || now.unclear) return
  let result = now
  for (let i = history.length - 2; i >= 0 && i >= history.length - 4; i -= 2) {
    const user = history[i], reply = history[i + 1]
    if (user.role !== 'user' || reply.role !== 'assistant' ||
        'privateRead' in reply || 'calendarIds' in reply || 'decision' in reply || 'insight' in reply) return
    const line = user.text.replace(/\s/g, '')
    if (quiet(line) || noRetention(line) || decline.test(line) || safety(line) ||
        unrelated.test(line) || past.test(line) || /[？?]|写错|说错|不确定|别再/.test(line)) return
    const own = playerWords(line)
    if (own !== line && !/(?:^|[，,。；;])(?:但|而|可是?|这次)?我(?!俩|们|的)/.test(own)) return
    const parts = trainingEvents(own).filter(t => t.method || t.findings.length || t.counts.length)
    const [t, other] = parts
    if (!t || other || t.veto || t.unclear || t.counts.length ||
        (t.topic && result.topic && t.topic !== result.topic) || separateTrials(t.tags, result.tags)) return
    if (!result.findings.length && t.findings.length) result = t
    if (t.method) return { ...t, findings: result.findings }
    if (!t.findings.length || now.findings.length) return
  }
}

// A current comparison stays on device even with all personal memory disabled.
// Parse the previous utterance with the supplied label, never edit the source or its numbers.
export function nextSet(history: Message[], question: string, memory?: CoachMemory, blocked?: (t: Adjustment) => boolean): Next | undefined {
  const q = question.replace(/[^\S\n]/g, '')
  const last = history.at(-1)?.text
  const pending = last === missing || last?.endsWith(conflict)
  const players = last && /谁|哪一?位/.test(last)
  const stability = /更稳(?:定)?(?:了|些|一点)?(?:[吗么呢][？?。]?|[？?])$/.test(q) && !choosing.test(q)
  if (!pending && !players && !stability && !choosing.test(q) && !/率|说明什么|说明啥|白练|[进退]步/.test(q)) return
  if (quiet(q) || decline.test(q) || chatPause(history, q)) return
  const partner = players && !memory?.corrected && !memory?.ineffective && partnerTurn(history, q)
  if (partner) return check(blocked?.(partner.focus) ? '这次先不改动作，按你们原来的安排来。' : partner.text)
  const result = resultReply(q)
  if (result) return check(result)
  const limit = lessonLimit(q)
  if ((limit && limit !== 'review') || reported(q) || unrelated.test(q)) return
  if (!choosing.test(q) && /[进退]步/.test(q) && !otherPlayer(q) && !/[\d%]|以前我|曾经|能证明|能确定/.test(q)) {
    const changes = feltChanges(q).filter(f => f.metric !== '变化')
    const [a, b, more] = changes
    if (a && b && !more && a.metric !== b.metric && !/没练|没有?试|如果|怎么练|想练/.test(q)) {
      const good = a.sign > 0 ? a : b
      const other = good === a ? b : a
      if (good.sign > 0 && other.sign <= 0)
        return check(`${good.description}，这一点值得肯定。${other.description}，两件事分开看。`)
      if (!a.sign && !b.sign) return check(`${a.description}，${b.description}。这两点暂时看不出变化，也不能凭这一次判断整体水平。`)
    }
  }
  // “更稳吗” asks for a comparison, not a prescription. The question must
  // not supply an untried alternative or turn a training goal into a result.
  if (stability) {
    const ask = q.split(/[，,。；;！!\n]/).at(-1)!
    if (otherPlayer(q) || /[怎咋]么|如何|为什么/.test(ask) || goalIn(ask, true) !== '稳定') return
    const [t, more] = trainingEvents(q.slice(0, -ask.length))
    const method = methodIn(ask)
    if (!t?.method || !t.alternative || more || t.veto || t.counts.length !== 2 || (method && t.method !== method) ||
        trialTopics(ask).some(topic => topic !== t.topic) || trialTags(ask).some(tag => !t.tags.includes(tag))) return
    if (t.unclear) return check(clarify[t.unclear])
    const [f] = t.findings
    if (!f?.rates || !['发进', '进界', '接回', '进区', '命中'].includes(f.metric)) return
    const [usual, changed] = f.rates
    const difference = f.sign > 0 ? '高于' : f.sign < 0 ? '低于' : '等于'
    return check(`只看这次${f.metric}的比例，${methodLabel(t)}是 ${changed}，${difference}${t.alternative}的 ${usual}。仅凭这两组，还不能断定哪种做法长期更稳。`)
  }
  const prior = history.length ? adjacentTrial(history, q) : undefined
  const preferred = prior && preferredTrial(prior.text, q)
  if (!preferred && (/^(?:我)?(?:明天|下周)/.test(q) ||
      past.test(q) && !/(?:今天|这次|下次|下[一1]?组|接下来|现在).{0,16}(?:继续|还[要用]|[怎咋]么|怎么办|要不要)/.test(q))) return
  const answer = prior && (prior.missing || prior.conflict) && q.length <= 26 && !methodIn(q) &&
    !/[?？\d]|不是|不想|不要|上次|别人|他|她|教练/.test(q) ? goalIn(q, true) : undefined
  if (!answer && !choosing.test(q)) {
    if (prior && /^(?:不清楚|没注意|不知道|记不清|说不准|都想|都要)[了啊。！!]*$/.test(q))
      return check('那就先不定哪种更好。下次挑一项容易观察的结果，两组都只看这一项。')
    return
  }
  const preference = prior && /看重|优先|在乎|目标|改善|只选/.test(prior.reply) && goalIn(q)
  const attempt = history.length && !answer && !preferred ? recentAttempt(history, q) : undefined
  const resume = prior && (answer || ((preference || follow.test(q)) && !methodIn(q) && !/[\d十][球个拍]/.test(q)))
  const line = resume ? prior.text : q
  // Only the name of an explicitly tried adjustment can come from a suggestion.
  // Feelings and measurements must always come from the player.
  const suggested = prior && !resume && /这[一]?招|这个[方办]法|照你说|按你说|这句口令/.test(q) &&
    !otherPlayer(q) && !/别|不要|先不|放下|停用|没试|没有?用过|没机会/.test(prior.reply + q) &&
    /试|改成|改用|下一组|留意/.test(prior.reply) && methodIn(prior.reply)
  if (!attempt && !preferred && !suggested && !methodIn(line) && !/[十百\d][球个次拍]|[\d十]\/|试了|改[成了]|同时|又把/.test(line)) return
  // A goal alone is not a measurement. An explicit “只数回深” can, however,
  // resolve a bare count in the next user turn without another question.
  const previousGoal = !resume ? prior?.goal : undefined
  const criterion = prior?.missing ? answer : prior && /只[数看]|数的是|统计的是/.test(prior.text) ? previousGoal : undefined
  const events = attempt ? [attempt] : preferred ? [preferred] : trainingEvents(line, undefined, criterion)
  const reports = events.filter(t => t.counts.length || t.findings.length || t.unclear || t.veto)
  // A player may report independent outcomes and name just one setting in
  // the final request. Two halves of one invalid comparison don't qualify.
  let selected: Trial | undefined
  if (reports.length > 1 && reports.every(t => t.method && (t.findings.length || t.veto))) {
    const request = q.split(/[。；;！!\n]/).at(-1)!
    const topics = trialTopics(request), tags = trialTags(request)
    const matching = reports.filter(t => (!topics.length || t.topic && topics.includes(t.topic)) && tags.every(x => t.tags.includes(x)))
    if (matching.length === 1) selected = matching[0]
  }
  if (reports.length > 1 && !selected) {
    if (reports.some(t => t.method) && reports.some(t => t.counts.length || t.findings.length)) return check(clarify.setting)
    return
  }
  const t = selected ?? reports[0]
  if (!t) {
    if (attempt?.goal && focus[attempt.goal] && !blocked?.(attempt))
      return check(`刚才${methodLabel(attempt)}，${focus[attempt.goal]}？`)
    return
  }
  if (t.unclear) return check(clarify[t.unclear])
  if (prior && suggested && !t.method && t.findings.length && !methodIn(line)) {
    t.method = suggested
    t.topic ??= trialTopics(prior.text)[0]
    if (!t.tags.length) t.tags = trialTags(prior.text)
  }
  if (!t.method) {
    if (answer && t.counts.length === 1) {
      const { metric, hits, total } = t.counts[0]
      return check(`明白了，这组${metric}是 ${hits}/${total}。下组照常试，按同一标准对比。`)
    }
    return
  }
  const adjustment = adjustmentOf(t)
  if (t.veto) return { ...check(`好，先放下「${t.method}」，不用再试这招。`), veto: adjustment }
  if (!selected && events.some(e => e !== t && (e.topic && t.topic && e.topic !== t.topic || separateTrials(e.tags, t.tags))))
    return check(clarify.setting)
  const held = [...memory?.corrected ?? [], ...memory?.ineffective ?? []].some(note => methodIn(note) === t.method)
  if (held || blocked?.(t)) return check('这项调整先放下。按原来的安排来，不用为了对比再试一次。')
  const label = methodLabel(t)
  if (preferred) return { direction: 'keep', text: `按这次的感受，只记一句：${label}。`, offer: adjustment }
  const goal = (prior?.conflict && answer) || (selected ? undefined : goalIn(q)) || t.goal || previousGoal || profileGoal(memory?.goal, t)
  const lead = findingFor(t, goal)
  const first = lead ?? t.findings[0]
  if (lead?.metric === '效果' && lead.sign < 0)
    return { direction: 'switch', text: `既然${t.method}这次没帮上忙，下一组就先放下这招。` }
  const other = t.findings.find(f => f.sign !== first?.sign)
  const evidence = first && `${label}${attempt ? '时你觉得' : '后，'}${first.observation}${other ? `，但${other.observation}` : ''}。`
  if (!lead) {
    if (goal && !t.findings.some(f => f.metric === goal))
      return check(`${first ? `你说${first.observation}，但` : ''}这次还看不出${goal}有没有改善。下组来球相近时，只看${focus[goal] ?? goal}。`)
    if (other) return check(evidence + (goal || first.metric === other.metric ? '两种说法还对不上，先用同一个标准再比一次。' : conflict))
    if (t.counts.length) return check(`${t.reading ? `这组${t.reading}，` : ''}还缺一组能对照的结果。下一组照常试试，两组看同一个指标。`)
    return
  }
  const target = goal ?? lead.metric
  const reason = `这次看的是${focus[target] ?? target}，${lead.observation}。换了来球或场合，还要重新看。`
  if (!lead.sign) return check(evidence + '这次先别急着换练法。')
  if (t.alternative && lead.rates) {
    const [base, changed] = lead.rates
    const keep = lead.sign > 0
    const pick = keep ? label : t.alternative
    const trade = other?.rates && other.sign ? `，不过${other.metric}比另一组差些` : ''
    return { direction: keep ? 'keep' : 'switch', reason, offer: keep ? adjustment : undefined,
      text: `按这次的目标，先试${pick}。${lead.metric}是 ${keep ? changed : base}，另一组是 ${keep ? base : changed}${trade}。` }
  }
  const next = /下[回次]|明[晚天]|再打/.test(q) ? '下次' : '下一组'
  const action = next + (lead.sign < 0 ? '先回到原来的做法' : '先保留这个调整')
  const opening = coachEmpathy(q)
  const advice = action + (goal || other || target === '脚步' ? `，只看${focus[target] ?? target}` :
    t.topic === '发球' || t.method === '理拍线' ? '，再看看感觉' : '，用相近的来球再试试')
  return { direction: lead.sign < 0 ? 'switch' : 'keep', reason, offer: lead.sign > 0 ? adjustment : undefined,
    text: opening ? `${opening}${evidence.slice(0, -1)}，${advice}。` : `${evidence}${advice}。` }
}
