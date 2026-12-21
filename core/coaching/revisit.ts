import { differentSituation, practiceTags } from '../feedback/context.mjs'
import { asksForHelp, beforeDrill, declinesPractice, feedbackTip, lessonLimit, noRetention, quiet, rejectsLatePrep } from '../feedback/intent.mjs'
import { feltChanges } from '../feedback/speech.mjs'
import { methodIn, passages } from '../feedback/trials.ts'
import { trialCounts } from '../feedback/results.ts'
import { decline, diaryProse, otherPlayer, reported } from '../memory/diary.ts'
import type { Training, Turn } from '../training/training.ts'
import { lessons, type Topic } from './homeLessons.ts'
import { groups } from './library.ts'
import { netShot, volleyIssue } from './questions.ts'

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
  suspended?: boolean
  blocked?: ReadonlySet<string>
  drill?: string
}

const notMine = (text: string) => reported(text) || otherPlayer(text)

// Declining further reminders is not the same as not having had a chance to practise.
export function declinesRevisit(text: string) {
  const q = text.replace(/\s/g, '')
  if (notMine(q) || /要不要|如果|假如|(?:别|不要|不用|不想)(?:取消|关闭|停止)|不是(?:说|让你)?(?:别|不要|不用|不再)/.test(q)) return false
  return /(?:别|不要|不用|不必|不想|不需要|不再|停止|取消|关闭|拒绝|请勿).{0,6}(?:提醒|跟进|回访|追问|再问|被问|问我|问了|催|约定|下次重点)/.test(q)
}

// Only the message immediately after a check-in. Acknowledgement is not a rating or a training record.
export function revisitReply(text: string): string | undefined {
  const q = text.replace(/\s/g, '')
  if (!q || quiet(q) || decline.test(q) || beforeDrill(q) || asksForHelp.test(q) || notMine(q)) return
  if (declinesRevisit(q)) return '好，这组我就不再问了。'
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
  plan, question, today, sessions, turns = [], suspended, blocked, drill,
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
