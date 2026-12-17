import {
  methodKey, personalModel, playFrequencies, practiceContext, practiceTags, strokes,
  type Entry, type PersonalModel, type Profile, type StrategyMemory, type Turn,
} from '@afterswing/core'
import { advise, lessons as notebookLessons } from '../../../../journal/coach.mjs'
import { lessons } from '../homeLessons.ts'
import { mirrorCue } from '../teaching.ts'
import type { Answer, CoachMemory, Message } from './api.ts'
import { groups, lessonFor, practiceFeedback, publicCards, rankCards, shortlist } from './library.ts'

type Kind = 'helpful' | 'corrected' | 'ineffective'
type Hint = { kind: Kind; card: string; label: string; tags: string[]; at: string }
export type Recall = { facts: CoachMemory; hints: Hint[] }

// These descriptions come from the shipped library, never a generated reply or a synced text field.
function cardLesson(cardId: string, practice: boolean) {
  const card = publicCards.find((c) => c.id === cardId)
  if (!card) return
  const topic = strokes[cardId.split('-')[0]]?.name
  const name = practice ? lessonFor(card.id) : undefined
  if (!topic || (practice && !name)) return
  const example = name && lessons[name]
  return {
    id: (practice ? 'practice:' : 'card:') + card.id,
    topic, card: card.id, cue: example ? example.goal : card.cue,
    how: example ? example.drill + ' · ' + example.count : card.name,
    check: example ? example.instruction : '', guess: '',
  }
}

// Only an explicit save after responding to an offered card creates a notebook entry.
export function cardFeedback(
  offer: Partial<Answer>, question: string, feedback: string, id: string, date: string,
): Turn | undefined {
  const result = practiceFeedback(feedback)
  if (!offer.cardId || !result || (result !== '纠正' && !offer.hasPractice)) return
  const lesson = cardLesson(offer.cardId, !!offer.hasPractice)
  if (!lesson) return
  const turn: Turn = {
    type: 'coach', source: 'card-feedback', id, date, topic: lesson.topic, lesson,
    text: [lesson.topic, ...practiceTags(question)].join(' · '), reply: '',
  }
  if (result === '纠正') {
    // The user rejected a suggestion, not a diagnosis. Do not invent a cause or a failed attempt.
    turn.revisions = [{ id, at: date, via: '不准确', reason: '这条判断本来就不对', refs: [id] }]
  } else if (result === '有帮助' || result === '没帮助' || result === '还不确定' || result === '没做') {
    turn.result = result
    turn.respondedOn = date
  } else return
  return turn
}

type Method = Pick<StrategyMemory, 'lessonId' | 'topic' | 'cue' | 'drill' | 'check' | 'context'>
function publicMethod(m: Method) {
  const id = m.lessonId
  const lesson = Object.hasOwn(notebookLessons, id) ? notebookLessons[id]
    : id.startsWith('practice:') ? cardLesson(id.slice(9), true)
    : id.startsWith('card:') ? cardLesson(id.slice(5), false) : undefined
  if (lesson && lesson.topic === m.topic && lesson.cue === m.cue && lesson.how === m.drill && lesson.check === m.check)
    return lesson
}

export function coachRecall(model: PersonalModel): Recall {
  const facts: CoachMemory = {}
  const p = model.facts
  // Preserve the whole field for the credential check in api.ts, before the wire limit is applied.
  if (p?.goal?.trim()) facts.goal = p.goal.trim()
  if (p?.hand === '左手' || p?.hand === '右手') facts.hand = p.hand
  if (p?.backhand === '单反' || p?.backhand === '双反') facts.backhand = p.backhand
  if (p?.frequency && playFrequencies.includes(p.frequency)) facts.frequency = p.frequency
  const hints: Hint[] = []
  const active = new Set(model.strategies.map(methodKey))
  function add(m: Method, kind: Kind, at: string, claim?: string) {
    const lesson = publicMethod(m)
    if (!lesson || (claim && claim !== lesson.guess)) return
    // practiceContext can fall back to the entire original question. Only allow fixed tags out.
    const tags = practiceTags(m.context)
    const detail = claim ? lesson.guess.replace(/。$/, '') : m.lessonId.startsWith('practice:') ? lesson.how : ''
    const cue = facts.hand === '左手' ? mirrorCue(lesson.cue) : lesson.cue
    const title = detail ? `${cue}（${detail}）` : cue
    const label = Array.from([lesson.topic, ...tags, title].join(' · ')).slice(0, 60).join('')
    hints.push({ kind, card: lesson.card, label, tags, at })
  }
  for (const h of model.hypotheses)
    if (h.status === 'rejected') add(h, 'corrected', h.updatedAt, h.claim)
  for (const r of model.history)
    if (!active.has(methodKey(r))) add(r, 'corrected', r.at)
  for (const r of model.responses)
    if (r.result === '没帮助' && !active.has(methodKey(r))) add(r, 'ineffective', r.at)
  for (const s of model.strategies) add(s, 'helpful', s.updatedAt)
  return { facts, hints: hints.sort((a, b) => b.at.localeCompare(a.at)) }
}

const conditions = [['快球', '慢球'], ['一发', '二发'], ['球场', '对墙', '无场地'], ['比赛', '练习']]
function differentSituation(first: string[], other: string[]) {
  return conditions.some((set) => set.some((tag) => first.includes(tag)) &&
    set.some((tag) => other.includes(tag) && !first.includes(tag)))
}
const trainingPlan = /练什么|怎么练习|下一步|接着练|继续练|按我的目标|安排.*训练/
const goalQuery = /我的(近期|训练|当前)?目标(是什么|是啥|有哪些|呢|[？?])|记得我的目标/
const habitsQuery = /我的(打球习惯|持拍手|训练频率)|我用哪只手|我(通常|平时)?每周打几次|我是单反还是双反/
const pastMethods = /哪些练法.*有帮助|(?:之前|上次).*(?:练法|练习|方法).*(?:有帮助|有效|管用|有用)/
const pastCorrections = /我(之前)?(纠正|否定)过/
export const sharedGoal = (goal?: string) => goal && Array.from(goal).slice(0, 72).join('').trimEnd()

function planSearch(question: string, goal?: string) {
  if (!goal || !trainingPlan.test(question) || groups(question).length) return question
  const target = sharedGoal(goal)!
  return groups(target).length ? question + ' · ' + target : question
}

// Use the same evidence for the consent preview, model candidates and offline fallback.
export function selectRecall(recall: Recall, history: Message[], question: string) {
  const previous = history.slice(-6).reverse().find((m) => m.role === 'user' && groups(m.text).length)
  const generic = !groups(question).length && trainingPlan.test(question)
  const review = pastCorrections.test(question) ? 'corrected' : pastMethods.test(question) ? 'helpful' : undefined
  const search = planSearch(question, recall.facts.goal)
  const topic = groups(search).length || review ? search : previous?.text
  const subjects = topic ? groups(topic) : []
  const tags = practiceTags(topic === search ? search : question + ' ' + (topic ?? ''))
  const relevant = recall.hints.filter((h) =>
    (subjects.length ? subjects.includes(h.card.split('-')[0]) : generic || !!review) &&
    !differentSituation(tags, h.tags))
  const negatives = relevant.filter((h) => h.kind !== 'helpful')
  const blocked = new Set(negatives.map((h) => h.card))
  const usable = relevant.filter((h) => {
    if (review && h.kind !== review) return false
    if (h.kind !== 'helpful' || !blocked.has(h.card)) return true
    // A failed slow-ball trial shouldn't erase a fast-ball success in a retrospective.
    return review === 'helpful' && negatives.every((n) => n.card !== h.card || differentSituation(h.tags, n.tags))
  })
  // No current shot or goal: resume a proven exercise, not a random card from the catalog.
  const resume = generic && !subjects.length && !review
  const best = usable.find((h) => h.kind === 'helpful' &&
    !(resume && recall.facts.backhand === '单反' && h.card.startsWith('bh-')) &&
    (resume || h.tags.every((t) => tags.includes(t))))
  const practice = resume && best && lessonFor(best.card)
  return {
    search: practice ? `${search} · ${lessons[practice].question}` : resume && best ? `${search} · ${best.label}` : search,
    usable, blocked, preferred: best?.card, hand: recall.facts.hand, backhand: recall.facts.backhand, review,
  }
}

export function coachInput(recall: Recall | undefined, history: Message[], question: string) {
  if (!recall) return { cards: shortlist(publicCards, history, question), summary: undefined }
  // An explicit profile question is not a short follow-up to the previous technical cue.
  if (goalQuery.test(question) || habitsQuery.test(question)) return { cards: [], summary: { ...recall.facts } }
  // Interpret earlier "今天练什么" offers just as they were ranked, but never rewrite chat history on the wire.
  const recent = history.slice(-6).map((m) => m.role === 'user' && trainingPlan.test(m.text)
    ? { ...m, text: selectRecall(recall, [], m.text).search } : m)
  const choice = selectRecall(recall, recent, question)
  const { cards, excluded } = rankCards(publicCards, recent, choice.search, choice)
  const summary: CoachMemory = { ...recall.facts }
  for (const kind of ['corrected', 'ineffective', 'helpful'] as const) {
    const values = new Set(choice.usable
      .filter((h) => h.kind === kind && (kind !== 'helpful' || !excluded.has(h.card))).map((h) => h.label))
    if (values.size) summary[kind] = [...values].slice(0, 3)
  }
  return { cards: choice.review ? [] : cards, summary }
}

function readback(text: string, recall?: Recall) {
  const facts = recall?.facts ?? {}
  const habits = [facts.hand, facts.backhand, facts.frequency].filter(Boolean).join('、')
  let reply
  if (goalQuery.test(text))
    reply = facts.goal ? `你给自己定的目标是「${facts.goal}」。` : '档案里还没写下训练目标。'
  else if (habitsQuery.test(text))
    reply = habits ? `你在档案里记的是：${habits}。` : '档案里还没填打球习惯。'
  else if (pastMethods.test(text) || pastCorrections.test(text)) {
    const corrections = pastCorrections.test(text)
    const rows = recall ? selectRecall(recall, [], text).usable : []
    reply = rows.length
      ? `${corrections ? '你纠正或停用过' : '不同训练日里有过帮助的练法'}：${rows.slice(0, 3).map((h) => h.label).join('；')}。`
      : corrections ? '还没有记下纠正。' : '再试一次吧。相同练法有两天都帮到你，我再把它记下来。'
  }
  if (reply && !recall) return '我还不能参考你的档案。可以在「我的 → 训练档案」开启对话记忆。'
  return reply
}

// With memory off, even inferred follow-ups can see only this conversation.
export function notebookAdvice(
  text: string, current: Turn[],
  allowed?: { entries: Entry[]; profile?: Profile; model: PersonalModel; recall: Recall },
) {
  const context = allowed?.entries ?? current
  const model = allowed?.model ?? personalModel(current)
  const recent = current.slice(-3).map((t): Message => ({ role: 'user', text: t.text }))
  const choice = selectRecall(allowed?.recall ?? coachRecall(model), recent, text)
  return advise(text, context, allowed?.profile, undefined, {
    model, practiceContext, choice, readback: readback(text, allowed?.recall),
    feedbackTarget: current.at(-1)?.id ?? null,
    lookup: (q: string) => shortlist(publicCards, [], q, choice)[0],
  }) as Turn
}
