import { differentSituation, multipleSets, practiceTags, recentOn, setTerm } from '../feedback/context.mjs'
import { asksForHelp, beforeDrill, declinesPractice, feedbackTip, lessonLimit, noRetention, quiet, rejectsLatePrep, speechAct, writingTask } from '../feedback/intent.mjs'
import { feltChanges } from '../feedback/speech.mjs'
import { goalIn, methodsIn, methodIn, methodTag, passages, rejectAdjustment, separateTrials, trialTags, trialTopics, type Method } from '../feedback/trials.ts'
import { reportedCount, trialCounts } from '../feedback/results.ts'
import { decline, diaryProse, otherPlayer, reported } from '../memory/diary.ts'
import { description, safeStart } from '../memory/fragments.ts'
import { declinesRevisit, methodPaused, vetoCards, type MethodHistory, type MethodMessage } from '../memory/methodHistory.ts'
import { validDay } from '../memory/personal.ts'
import { dateOf } from '../training/dates.ts'
import type { Training, Turn } from '../training/training.ts'
import { lessons, type Topic } from './homeLessons.ts'
import { groups } from './library.ts'
import { netShot, volleyIssue } from './questions.ts'
export { declinesRevisit } from '../memory/methodHistory.ts'

type Request = {
  plan?: {
    focus?: Topic
    alternate?: boolean
    sourceTurn?: string
    visit?: { day?: string; result?: string }
    revisitOn?: string
  }
  question: string
  today: string
  // Absence means no local memory permission. Neither the prompt nor the evidence goes to a provider.
  sessions?: readonly Pick<Training, 'date' | 'text' | 'practice'>[]
  turns?: readonly Turn[]
  history?: MethodHistory
  recent?: readonly MethodMessage[]
  suspended?: boolean
  blocked?: ReadonlySet<string>
  drill?: string
}

const notMine = (text: string) => reported(text) || otherPlayer(text)

// Only the message immediately after a check-in. Acknowledgement is not a rating or a training record.
export function revisitReply(text: string, tried = false): string | undefined {
  const q = text.replace(/\s/g, '')
  if (!q || quiet(q) || decline.test(q) || noRetention(q) || asksForHelp.test(q) || notMine(q) || writingTask(q)) return
  const pause = beforeDrill(q)
  if (pause) return tried && speechAct(q) === 'progress' ? pause.text : undefined
  if (/[？?]|如果|假如|不是|并非|没说|以为|什么意思|[“「『"‘']/.test(q)) return
  if (declinesRevisit(q)) return '好，这组我就不再问了。'
  if (rejectAdjustment.test(q) && !/不确定/.test(q)) return '好，这组先放下。'
  // A diary follow-up asks how it felt, not whether to prescribe another set.
  if (tried && !/下次|明天|有没有|怎么|[他她]|搭档|教练|朋友|老师|吗|能否/.test(q)) {
    const result = q.split(/[，,。；;！!]/).filter(Boolean).at(-1) ?? ''
    if (/没数|没记|没统计|记不清|没感觉|感觉一般|还?不确定|说不[清好]|没变化/.test(result))
      return '没关系，这次先不急着下结论。'
    if (/^(?:我|自己|当时|[这那]次|感觉|觉得|确实|还|挺|很|有点)*(?:有用|有帮助|管用|有效)(?:了|的)?$/.test(result))
      return '不错，听起来那次帮上忙了。'
    if (/没什么用|没用|没帮助|不太?管用/.test(result)) return '好，这组先放下。'
    if (reportedCount(q) || trialCounts(q).length || /^\d+[/／]\d+[。！!]*$/.test(q))
      return '知道了，先不凭这一组数字判断这招有没有用。'
  }
  const tip = feedbackTip(q, true)
  if (tip) return declinesPractice(q) ? '好，这组先放下。' : tip
  const brief = q.replace(/[，,。；;！!～~]/g, '').replace(/^我/, '').replace(/[呢啦呀啊]$/, '')
  if (/^还?没(?:有)?(?:空|机会|时间|来得及)?(?:(?:试|练|做)过?)?$/.test(brief)) return feedbackTip('没做', true)
  const result = brief.replace(/^(?:已经|刚刚?|有)?(?:试|练|做)(?:过了?|了)(?:一下|几次|几球)?/, '')
  if ((brief && !result) || /^(?:有(?:的|机会)?|嗯+|是的?)$/.test(brief))
    return '好，不用急着给这组下结论。'
  if (/^(?:挺|还挺|蛮|很|确实|有点)?(?:有用|有帮助|有效果?|管用)的?$/.test(result)) return feedbackTip('有帮助', true)
  if (/^(?:没啥用|没什么用|没用|没帮助|不管用|不太有用)$/.test(result)) return '好，这组先放下。'
  if (/^还?(?:不好说|说不清|不知道|不确定|没感觉|没变化)$/.test(result)) return feedbackTip('还不确定', true)
}

const explicitRequest = /[?？]|什么|哪|几次|多久|吗|能否|能不能|是不是|要不要|有没有|帮我|给我|推荐|建议|示范|换一?个|来一?组|求练|练法|练练|练一|计划|安排|笔记|日记|记录|复盘|统计|记忆/
const correction = /不适合我|不是.{0,8}(?:的问题|转肩|准备晚)|猜错|不准确|不想再练/
const outcome = /(?:试|练|做)(?:完|过|了)|没(?:有|来得及|空|机会)?(?:试|练|做)|(?:有|没(?:有)?)(?:帮助|效果|用过?(?=$|[了的呢啊呀吧]|但|不过|所以))|有效|无效|管用|没变化|没改善|还不确定|好多了|稳多了|顺多了|好转/

// “试过了，还练吗？” answers the check-in; “如果试过了，没用呢？” does not.
function answered(text: string) {
  for (const part of text.split(/[，,。；;！!\n]/)) {
    if (/假如|如果|打算|计划|会不会|有没有|吗|是否|[？?]/.test(part)) return false
    if (outcome.test(part.trim()) || feltChanges(part).some(c => c.sign > 0 || methodIn(text))) return true
  }
  return trialCounts(text).length > 0
}

// Only call on a fresh user message. Undefined leaves the agreement pending;
// an object consumes it exactly once, silently when there is no question left to ask.
export function revisit({
  plan, question, today, sessions, turns = [], suspended, blocked, drill, history, recent,
}: Request): { ask?: string } | undefined {
  if (!sessions || !plan?.focus || !plan.revisitOn) return
  const since = plan.revisitOn
  const age = (Date.parse(today) - Date.parse(since)) / 86_400_000
  if (!Number.isFinite(age) || age > 14 || suspended || plan.visit?.result) return {}
  const focus = plan.focus
  const lesson = lessons[focus]
  const group = lesson.card.split('-')[0]
  const name = drill || (!plan.alternate && lesson.drill)
  const q = question.replace(/\s/g, '')
  if (quiet(q) || noRetention(q) || decline.test(q)) return
  const topics = groups(q)
  if (declinesRevisit(q) && (!topics.length || topics.includes(group))) return {}

  function related(text: string, tags = groups(text)) {
    if (notMine(text) || (group === 'bh' && /单手?反/.test(text))) return false
    if (text.includes(lesson.goal) || (name && text.includes(name))) return true
    if (group === 'vo' && (netShot(text) ?? volleyIssue(text) ?? lesson.card) !== lesson.card) return false
    if ((group === 'sl' || group === 'rt') && tags.includes(group))
      tags = tags.filter(t => t !== 'fh' && t !== 'bh')
    return tags.length === 1 && tags[0] === group &&
      !differentSituation(practiceTags(lesson.name), practiceTags(text))
  }
  if (!related(q, topics)) return
  if (blocked?.has(lesson.card) || declinesPractice(q) || rejectsLatePrep(q) || answered(q) || correction.test(q)) return {}
  if (beforeDrill(q) || lessonLimit(q) || asksForHelp.test(q) || explicitRequest.test(q) ||
    /倾诉|吐槽|难受|难过|伤心|只想聊|不想练/.test(q)) return
  if (age < 1 || (plan.visit?.day && plan.visit.day > today)) return

  const inWindow = (date: string) => date >= since && date <= today
  const source = plan.sourceTurn ? turns.find(t => t.id === plan.sourceTurn) : undefined
  if (plan.sourceTurn && (!source || source.date > today || source.lesson?.card !== lesson.card || source.rejected || source.result)) return {}
  if (source && differentSituation(practiceTags(source.text), practiceTags(q))) return
  const target = methodIn(`${lesson.goal} ${name || ''}`)
  if (methodPaused({ method: target, topic: trialTopics(lesson.name)[0], tags: trialTags(lesson.name + q) },
    history, recent, true)) return {}
  const answeredIn = (body: string) => {
    if (quiet(body) || noRetention(body) || decline.test(body)) return
    // Short answers can follow their subject across a full stop, but not a change of player.
    const lines = /[“「『"]/.test(body) ? body.match(/[^。！？；!?\n;]+[？?]?/g) ?? [] : passages(body).map(p => p.line)
    return lines.some(line => {
      const action = methodIn(line)
      return (!target || !action || action === target) && related(line) &&
        !differentSituation(practiceTags(source?.text ?? q), practiceTags(line)) && (answered(line) || correction.test(line))
    })
  }
  if (turns.some(t => {
    if (t.date > today) return false
    if ((t.lesson?.card ?? t.reference?.id) === lesson.card &&
      ((t.result && inWindow(t.respondedOn ?? t.date)) || (t.rejected && inWindow(t.correctedOn ?? t.date)))) return true
    return t !== source && inWindow(t.date) && answeredIn(t.text)
  })) return {}

  // Do not turn a viewed video, an old draft or somebody else's feedback into a result.
  if (sessions.some(row => {
    if (!inWindow(row.date)) return false
    const body = diaryProse(row.text)
    if (row.practice?.topic === focus) return row.practice.alternate === !!plan.alternate && !notMine(body)
    return answeredIn(body)
  })) return {}
  return { ask: `上次你选了「${lesson.goal}」，后来有机会试试吗？` }
}

// No general “how was practice?” queue: a fresh, matching problem must make
// the missing answer useful. An explicitly stated goal takes precedence.
const checks: Partial<Record<Method, string[]>> = {
  缩短引拍: ['从容', '接回', '回深'], 站位退后: ['从容', '接回'], 站位靠前: ['回深', '接回'],
  提前转肩: ['从容'], 提早引拍: ['从容'], 调整小碎步: ['脚步'], 分腿垫步: ['脚步', '从容'],
  发球前拍球: ['双误', '发进', '稳定', '从容'], 瞄中间: ['双误', '发进'], 降低发球速度: ['双误', '发进'],
  提高过网高度: ['过网'], 瞄向底线: ['回深'], 相持后再提速: ['相持'], 放松握拍: ['手感'],
}

export function methodCheckIn({
  history, question, today, turns = [], recent = [], asked = [], suspended, plan, blocked,
}: Request & { asked?: readonly string[] }) {
  if (!history || suspended || plan?.revisitOn || !validDay(today)) return
  const q = question.replace(/\s/g, '')
  if (!q || quiet(q) || noRetention(q) || decline.test(q) || notMine(q) || beforeDrill(q) || lessonLimit(q) ||
      speechAct(q) !== 'other' || explicitRequest.test(q) || asksForHelp.test(q) || writingTask(q) ||
      declinesRevisit(q) || declinesPractice(q) || rejectAdjustment.test(q) || correction.test(q) || answered(q) ||
      /听说|如果|假如|也许|打算|准备试|只是|只想|倾诉|吐槽|难过|难受|不想|算了|[“「『"‘']/.test(q)) return
  const [topic, other] = trialTopics(q), [method, another] = methodsIn(q)
  const issue = goalIn(q.replace(/还是/g, ''), true) ?? (/慢半拍|来不及/.test(q) ? '从容' : undefined)
  const again = /又|还是|仍|依旧|总是|一直|老是|老[赶慌慢]|反复/.exec(q)
  if (!topic || other || another || multipleSets(q) || !issue || !again ||
      !safeStart.test(q.slice(0, again.index).replace(setTerm, '').replace(/[，,]|最近|平时|这几天/g, '')) ||
      (plan?.focus && trialTopics(lessons[plan.focus].name).includes(topic)) ||
      recent.some(m => m.role === 'assistant' && m.checkIn)) return
  const tags = trialTags(q)
  const pool = history.attempts.filter(t => t.method && t.topic === topic && (!method || t.method === method) &&
    (t.goal ? t.goal === issue : checks[t.method]?.includes(issue)) && !separateTrials(t.tags, tags) &&
    tags.every(tag => t.tags.includes(tag)) && t.tags.every(tag => methodTag.test(tag) || tags.includes(tag)))
  const last = pool.at(-1)
  if (!last || !recentOn(last.date, today) || Date.parse(today) - Date.parse(last.date) < 14 * 86_400_000 ||
      !last.open || asked.includes(last.key) || pool.some(t => t !== last && t.date === last.date) ||
      methodPaused(last, history, recent, true)) return
  if (history.attempts.some(t => t !== last && t.method === last.method && t.topic === topic &&
      !separateTrials(t.tags, last.tags) && (t.date >= last.date || asked.includes(t.key)))) return
  const offers = vetoCards(last)
  if (offers.some(d => blocked?.has(d.card))) return
  const told = (text: string) => !notMine(text) && !quiet(text) && !noRetention(text) && !decline.test(text) &&
    (!methodIn(text) || methodIn(text) === last.method) && trialTopics(text).includes(topic) &&
    !separateTrials(last.tags, trialTags(text)) && (answered(text) || correction.test(text))
  if (recent.some(m => m.role === 'user' && told(m.text))) return
  const relevant = (day?: string) => validDay(day) && day >= last.date && day <= today
  if (turns.some(t => (relevant(t.date) && told(t.text)) || t.date <= today &&
      offers.some(d => d.card === (t.lesson?.card ?? t.reference?.id)) &&
      !separateTrials(last.tags, trialTags(t.text)) && ((t.result && relevant(t.respondedOn ?? t.date)) ||
        (t.rejected && relevant(t.correctedOn ?? t.date)) || t.revisions?.some(r => relevant(r.at))))) return
  return { key: last.key, ask: `${dateOf(last.date, today)}你试过「${description(last)}」，当时感觉怎么样？`,
    offer: offers.length === 1 ? { card: offers[0].card, tags: last.tags } : undefined }
}
