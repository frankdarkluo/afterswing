import type { Message } from '../coaching/api.ts'
import { groups, type Dismissal } from '../coaching/library.ts'
import type { Adjustment } from '../coaching/nextSet.ts'
import { isSet, multipleSets, recentOn } from '../feedback/context.mjs'
import { asksForHelp, decline, noRetention, quiet, safety, writingTask } from '../feedback/intent.mjs'
import { trialCounts } from '../feedback/results.ts'
import { quoted } from '../feedback/speech.mjs'
import { joinedSpeech, otherPlayer, reported } from '../feedback/subjects.ts'
import {
  methodsIn, rejectAdjustment, separateTrials, statedFeeling, stoppedWorking, trialSubject, trialTags, trialTopics, type Method,
} from '../feedback/trials.ts'
import { unsafeWord } from '../feedback/wording.ts'
import { dateOf } from '../training/dates.ts'
import type { Training } from '../training/training.ts'
import { requestedWindow, visibleEntries } from './diaryWindow.ts'
import { agenda, description, notDone, safeStart, shortName, verifiedAttempts, type Action } from './fragments.ts'
import { validDay } from './personal.ts'

type Entry = Action & { id: string; date: string }
type Mention = Entry & { kind: '提过' | '想试' }
type Limit = Entry & { kind: '搁置' | '停问' }
export type MethodMessage = Message & { checkIn?: { key?: string; offer?: Dismissal }; insight?: { offer?: Adjustment } }
export type MethodHistory = ReturnType<typeof methodHistory>

// Only a matching veto can stop a suggestion. Diary mentions never add votes to a card.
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

export function declinesRevisit(text: string) {
  const q = text.replace(/\s/g, '')
  if (reported(q) || otherPlayer(q) || /要不要|如果|假如|没说|以为|什么意思|(?:别|不要|不用|不想)(?:取消|关闭|停止)|不是(?:说|让你)?(?:别|不要|不用|不再)/.test(q)) return false
  return /(?:别|不要|不用|不必|不想|不需要|不再|停止|取消|关闭|拒绝|请勿)[^，,。；;]{0,6}(?:提醒|跟进|回访|追问|再问|被问|问我|问了|催|约定|下次重点)/.test(q)
}

const temporary = /今天|现在|这[次回场局周]|这[几两]天|这一?组先|暂时|先不|先别/
const ongoing = /以后|今后|往后|从此|一直|永久|再也/
const pause = /(?:别|不要|不用|不想|不打算|不愿意|不再|不允许|不许)(?:[向给让帮]我|再|继续|安排){0,3}(?:推荐|建议|推给我|提(?!醒)|练|试|用|做|拍)|(?:暂时|先|这次|今天)不[练试用做]|先放[下一]|不想碰|先搁置/
const resume = /(?:我(?:现在|又|也)?(?:愿意|想要?|决定)|我?改主意了[，,]?)(?:重新|再|继续)(?:练|试|用)|(?:可以|欢迎|允许|愿意让你)(?:再|重新|继续)?(?:给我)?推荐/
const unmute = /(?:可以|欢迎|允许)(?:再|重新|继续)?(?:回访|问我|追问|跟进|提醒我)/
const uncertain = /[？?]|如果|假如|假设|可能|以为|没说|不确定|要不要|能不能|可不可以|吗[。！!]*$|不是(?:说|让你)?(?:不|别)|并非|写错|记错|搞错|撤回|更正/
const reference = /[这那](?:一?个|一)?(?:组|招|个|种|套|办法|练法|动作)/
const planned = /(?:准备|打算|计划|想要?)[^，,。]{0,12}[试练用做]/
const heard = /(?:教练|老师|球友|朋友)(?:刚才|之前)?(?:提过|提到|建议我|让我|提醒我|推荐我)|(?:我|^)(?:只是?|之前|听人)?(?:听说|听过|听到|提过|提到)/
const foreign = /[他她]|别人|搭档|朋友|队友|球友|对象|我(?:的?[哥姐弟妹爸妈]|们)|旁观|替人|看.{0,4}[练试]|转述|听说|说[：:]|[“「『"‘']/
const helped = /^(?:当时|那次|这次|我|觉得|感觉|确实|还|挺|很|有点)*(?:有点用|有帮助|有效|有用|管用)[的了]?[，,。](?:但是?|不过|可是)?/
const protectedLine = (q: string) => !q || quiet(q) || noRetention(q) || decline.test(q) || safety(q) || writingTask(q)

// Keep a check-in receipt, not user prose or a second training record. This is a
// local deduplication key, never a credential or permission to resolve a source.
function visitKey(t: Entry) {
  const identity = [t.id, t.date, t.topic, t.method, t.phrase, ...[...t.tags].sort()].join('/')
  let key = 14695981039346656037n
  for (const ch of identity) key = BigInt.asUintN(64, (key ^ BigInt(ch.charCodeAt(0))) * 1099511628211n)
  return key.toString(16).padStart(16, '0')
}

// Only an explicit, short object of “听过 / 试试 / 练…” is a possible
// exercise name. Do not interpret a quotation as the player's preference.
function exerciseLabel(quote: string, before: string) {
  if (!/[”」』’"']$/.test(quote)) return
  const label = quote.slice(1, -1)
  if (shortName.test(label) && !unsafeWord.test(label) && !methodsIn(label).length &&
      /(?:听说|听|提|试试?|练练?|用|做)(?:过|了|一下|一组)?$/.test(before)) return label
}

function exerciseName(line: string) {
  const [hit, more] = line.matchAll(quoted)
  if (hit && !more) return exerciseLabel(hit[0], line.slice(0, hit.index))
}

function named(line: string, previous?: Action): Action | undefined {
  line = line.replace(/拍了(?=[一两二三四五1-5]下)/g, '拍')
  const phrase = exerciseName(line)
  if (phrase) line = line.replace(quoted, '')
  const [method, another] = methodsIn(line)
  const [topic, other] = trialTopics(line)
  if (other || another || multipleSets(line)) return
  const tags = trialTags(line)
  if (phrase) return method ? undefined : { topic, tags, phrase }
  if (previous && (!method || method === previous.method) && (!topic || topic === previous.topic) &&
      (reference.test(line) || !topic || method) && !/任何|所有|无论|不管|都别/.test(line)) {
    const inherited = previous.tags.filter(t => !separateTrials([t], tags))
    return { topic: topic ?? previous.topic, method: previous.method, phrase: previous.phrase, tags: [...new Set([...inherited, ...tags])] }
  }
  return { method, topic, tags }
}

// A veto, a request not to be asked, and an opinion about effectiveness are
// independent. Only a later explicit change of mind can lift the matching veto.
function preference(line: string, prior?: Action) {
  const mute = declinesRevisit(line)
  if (mute) line = line.replace(/^(?:拜托[，,]?|关于)/, '').replace(/[，,](?:可以|好|行)吗[？?。！!]*$/, '')
  if (uncertain.test(line) || foreign.test(exerciseName(line) ? line.replace(quoted, '') : line) || otherPlayer(line) || reported(line)) return
  line = line.replace(helped, '')
  const negated = /不可以|不允许|不愿意|没说|不要|不是/.test(line)
  const follow = !negated && unmute.test(line)
  const stop = pause.test(line) || rejectAdjustment.test(line.replace(/提醒/g, '问')), restart = !negated && resume.test(line)
  if (!mute && !stop && !follow && !restart) return
  // Unknown named speakers are not opt-outs on the player's behalf.
  if (!/^(?:我|请|先|在|这|那|别|不|停|取消|关闭|拒绝|暂时|以后|今后|今天|现在|后来|打|练|试|上课|比赛|实战|第|[单双]打|[正反]手|[单双]反|接|[一二]发|发球|截击|可以|欢迎|允许|改主意)/.test(line) &&
      !methodsIn(line).some(m => line.startsWith(m))) return
  const scope = named(line, prior)
  if (!scope || (!scope.method && !scope.phrase && !mute && !follow)) return
  return { scope, mute, follow, stop, restart, once: temporary.test(line) && !ongoing.test(line) }
}

function apply(limits: Limit[], change: NonNullable<ReturnType<typeof preference>>, id: string, date: string) {
  const { scope, mute, follow, stop, restart } = change
  if (restart || follow) {
    for (let i = limits.length - 1; i >= 0; i--) {
      const old = limits[i]
      if (!(old.kind === '停问' ? follow : restart) || (old.id !== id && old.date === date)) continue
      if (scope.method !== old.method || scope.phrase !== old.phrase || old.topic !== scope.topic || old.tags.length !== scope.tags.length ||
          !old.tags.every(t => scope.tags.includes(t))) continue
      limits.splice(i, 1)
    }
  }
  if (stop && (scope.method || scope.phrase)) limits.push({ id, date, ...scope, kind: '搁置' })
  if (mute) limits.push({ id, date, ...scope, kind: '停问' })
}

// A later reflection can close a question without establishing a new trial or rating.
function reflection(line: string, method: Method) {
  const self = line.indexOf('我')
  if (self < 0 || agenda.test(line) || notDone.test(line) || writingTask(line)) return false
  const lead = line.slice(0, self).replace(method, '').replace(/^(?:上次|那次|昨天|那天)|[，,]/g, '')
  return safeStart.test(lead) && (statedFeeling(line) || stoppedWorking.test(line) ||
    /有帮助|有用(?!力)|有效|管用|没感觉/.test(line) || trialCounts(line).length)
}

// Read the current account's authorized snapshots only. Attempts come from
// the same subject/correction checks as a private lookup, never from mentions.
export function methodHistory(sessions: readonly Training[], today: string) {
  const rows = validDay(today) ? visibleEntries(sessions, { start: '', end: today }) : []
  const attempts = verifiedAttempts(rows).flatMap(({ row, date, topic, method, phrase, tags, feeling, corrected, goal, fragments }) => {
    if (phrase && (!shortName.test(phrase) || unsafeWord.test(phrase))) phrase = undefined
    if (!method && !phrase) return []
    const entry = { id: row.id, date, topic, method, phrase, tags }
    const answered = !!(feeling || fragments.result)
    // Unknown qualifiers after the last verified span can already be the
    // player's answer. Keep the attempt, but do not volunteer a question.
    const end = Math.max(...Object.values(fragments).map(parts => parts.at(-1)?.end ?? 0))
    const tail = row.prose.slice(end).replace(/^[\s，,。；;！!]+/, '')
    const open = !answered && !corrected && !!fragments.subject && (!fragments.goal || !!goal) &&
      (!tail || /^没(?:数|统计|记分)[了。！!]*$/.test(tail))
    return [{ ...entry, key: visitKey(entry), kind: '试过' as const, goal, answered, open }]
  })
  const pending = attempts.filter(t => t.open && recentOn(t.date, today))
  const mentions: Mention[] = [], limits: Limit[] = []
  for (const { id, date, prose } of rows) {
    let previous: Action | undefined
    for (const line of joinedSpeech(prose).replace(quoted, (quote, i, text) => {
      const label = quote.slice(1, -1)
      if (methodsIn(label).some(m => m === label)) return label
      return exerciseLabel(quote, text.slice(0, i)) ? quote : '“”'
    }).split(/[。；;！!\n]/)) {
      if (!line) continue
      const change = preference(line, previous)
      if (change && (!change.once || date === today)) apply(limits, change, id, date)
      const action = named(line)
      previous = action?.method && !foreign.test(line) && !otherPlayer(line) && !reported(line) && !uncertain.test(line) ? action : undefined
      if (!action || !action.method && !action.phrase || uncertain.test(line) || change && !change.restart ||
          !action.phrase && /[“「『"‘']/.test(line)) continue
      const seen = heard.exec(line), plan = planned.exec(line)
      if (pending.length && action.method && previous?.topic && !seen && !plan && !change && reflection(line, action.method)) {
        for (const t of pending) {
          if (t.date < date && t.method === action.method && t.topic === action.topic && !separateTrials(t.tags, action.tags))
            t.open = false
        }
      }
      const suggestion = seen && (seen[0].endsWith('我') || safeStart.test(line.slice(0, seen.index)))
      const intention = (plan && safeStart.test(line.slice(0, plan.index).replace(/下[次周]|明天|以后|[，,]/g, '')) ||
        change?.restart) && !reported(line)
      if (!suggestion && !intention || otherPlayer(line.replace(heard, '')) ||
          /没(?:有)?[想听提]|不(?:是|打算|想)|[你他她]|替[人别]|教练自己/.test(line)) continue
      mentions.push({ id, date, ...action, kind: intention ? '想试' : '提过' })
    }
  }
  return { attempts, mentions, limits }
}

function checked(history: MethodHistory | undefined, message?: MethodMessage) {
  if (message?.role !== 'assistant') return
  const key = message.checkIn?.key
  return key ? history?.attempts.find(a => a.key === key) : message.insight?.offer
}

function currentLimits(history?: MethodHistory, recent: readonly MethodMessage[] = []) {
  if (!recent.length) return history?.limits ?? []
  const limits = [...history?.limits ?? []]
  for (const [i, message] of recent.entries()) {
    if (message.role !== 'user' || protectedLine(message.text)) continue
    const change = preference(message.text.replace(/\s/g, ''), checked(history, recent[i - 1]))
    if (change) apply(limits, change, '', '')
  }
  return limits
}

export function methodHolds(history?: MethodHistory, recent?: readonly MethodMessage[]) {
  return currentLimits(history, recent).flatMap(t => t.kind === '搁置' ? vetoCards(t) : [])
}

function pausedBy(t: Adjustment & { phrase?: string }, limits: Limit[], asking = false) {
  return limits.some(p => (asking || p.kind === '搁置') &&
    (!p.phrase || p.phrase === t.phrase) &&
    (!p.method || p.method === t.method) && (!p.topic || !t.topic || p.topic === t.topic) &&
    !separateTrials(t.tags, p.tags) && p.tags.every(tag => !isSet(tag) || t.tags.includes(tag)))
}

export function methodPaused(t: Adjustment, history?: MethodHistory, recent?: readonly MethodMessage[], asking = false) {
  return pausedBy(t, currentLimits(history, recent), asking)
}

const options = /备选|还有(?:什么|啥|哪[些种个招]|别的).{0,9}(?:能试|可[以供]?试|可以练|能练|可选|[练办方]法|招)|有没有别的.{0,5}(?:练法|办法|可试|招)/
const status = /搁置|放弃|放下|停[用练]|不想再[练用试]|不让.*推荐|别再推荐/
const intention = /想试|打算试|准备试|计划试/
const hearing = /听说|听过|听人提|提(?:起|到)?过/
const ask = /[？?吗哪啥]|有没有|什么|是不是|是否|来着|看看|列[出下]|查[查下]|帮我找/
function actionName(t: Action) {
  const setting = t.tags.find(isSet) ?? (t.tags.includes('比赛') ? '比赛' : '')
  return setting + (t.phrase ?? description(t))
}

export function methodReply(history: MethodHistory | undefined, question: string, today: string,
  blocked?: ReadonlySet<string> | (() => ReadonlySet<string>), recent: readonly MethodMessage[] = []) {
  const q = question.replace(/\s/g, '')
  if (protectedLine(q) || !validDay(today) || /什么意思|说法|外号|含义|叫法|原话|对照|怎么练|给我一组|几成|百分|几球|多少|效果|有用吗/.test(q)) return
  if (!ask.test(q) || declinesRevisit(q)) {
    const change = preference(q, checked(history, recent.at(-1)))
    if (!change) return
    if (change.stop && (change.scope.method || change.scope.phrase))
      return (helped.test(q) ? '听起来那次确实帮上忙了。' : '好，') + '这次聊天里先不推荐这招。'
    if (change.mute) return '好，这次聊天里我就不再追问了。'
    if (change.restart) return '明白了，你愿意再试这招。'
    if (change.follow) return '好，聊到这里时再看有没有必要问。'
    return
  }
  const alternative = options.test(q)
  const trace = /我|球记|笔记|以前|之前|哪些|哪几|来着/.test(q) && (status.test(q) || intention.test(q) || hearing.test(q))
  if (!alternative && (!trace || asksForHelp.test(q)) || otherPlayer(q) || reported(q)) return
  if (!history) return trace ? '我现在不能查看你的球记。' : undefined
  const target = named(q), range = requestedWindow(q, today, true)
  if (!target || !range || range.last) return '我还没对上你问的练法或时段。'
  const [literal, more] = q.match(quoted) ?? []
  const phrase = literal?.slice(1, -1)
  if (more || !alternative && !target.method && !phrase && !/哪|什么|啥|列出/.test(q))
    return '我还没对上你说的练法。'
  const fits = (t: Entry) => t.date >= range.start && t.date <= range.end && (!target.topic || target.topic === t.topic) &&
    (!target.method || target.method === t.method) && (!phrase || phrase === t.method || phrase === t.phrase) &&
    target.tags.every(tag => t.tags.includes(tag))
  const limits = currentLimits(history, recent).filter(t => t.kind === '搁置')
  const attempts = history.attempts.filter(fits)
  const mentions = history.mentions.filter(fits)
  const tried = (t: Action) => attempts.findLast(a => (t.phrase ? t.phrase === a.phrase : a.method === t.method) && (!t.topic || !a.topic || a.topic === t.topic) &&
    !separateTrials(t.tags, a.tags))
  if (alternative) {
    const avoid = typeof blocked === 'function' ? blocked() : blocked
    const option = mentions.findLast(t => t.method && !tried(t) && !pausedBy(t, limits) && !vetoCards(t).some(d => avoid?.has(d.card)))
    if (option) return `${dateOf(option.date, today)}你${option.kind}「${actionName(option)}」，我还没找到你亲自试过的记录。`
    if (!trace) return
  }
  const paused = limits.findLast(fits)
  const requested = status.test(q) ? '搁置' : intention.test(q) ? '想试' : '提过'
  const untried = /(?:还?没|未)(?:有|实际|亲自|真正)?[试练做用]|只[是]?听/.test(q) && !/还是|到底/.test(q)
  const mentioned = mentions.findLast(t => t.kind === requested && (!untried || !tried(t)))
  const actual = mentioned ? tried(mentioned) : requested === '搁置' && paused ? tried(paused)
    : target.method || phrase ? attempts.at(-1) : undefined
  const facts: string[] = []
  if (mentioned) facts.push(`${dateOf(mentioned.date, today)}你${requested}「${actionName(mentioned)}」`)
  if (actual) facts.push(`${dateOf(actual.date, today)}你试过「${actionName(actual)}」`)
  else if (mentioned) facts.push('这次查到的球记里没找到对应的实练记录')
  if (paused && (requested === '搁置' || target.method || phrase))
    facts.push(`${paused.date ? dateOf(paused.date, today) + '你说' : '这次聊天里'}「${actionName(paused)}」先放下`)
  if (requested === '搁置' && !paused && actual) facts.push('还没核实到你想停用这招')
  return facts.length ? facts.join('；') + '。' : '这次查到的球记里，我还没核实到对应的经历。'
}
