import { quiet, safety } from '../feedback/intent.mjs'
import { appliesTo, differentSituation, isSide, localDay, playFrequencies, practiceTags, recentOn } from '../feedback/context.mjs'
import { strokes } from '../training/training.ts'
import {
  withdrawnMethods, personalModel,
  type Entry, type PersonalModel, type Profile, type StrategyMemory, type Turn,
} from './personal.ts'
import { advise, lessons as notebookLessons } from '../coaching/notebook.mjs'
import { lessons, mirrorCue } from '../coaching/homeLessons.ts'
import type { Answer, CoachMemory, Message } from '../coaching/api.ts'
import {
  anotherLook, courtTrial, dismissedCards, expandPlans, feedbackTags, groups, lessonFor, planQuestion, practiceFeedback,
  publicCards, rankCards, shotQuestion, shortlist, type Dismissal,
} from '../coaching/library.ts'
import { netShot } from '../coaching/questions.ts'
import { matchesMotion, personalQuestion, recallScope, type Lookup } from './personalQuestions.ts'

type Description = { card: string; label: string; tags: string[]; at: string }
type Hint = Description & ({ kind: 'corrected' | 'ineffective'; permanent: boolean } | { kind: 'helpful'; days: string[]; steps: string })
type Rating = Description & { result: '有帮助' | '没帮助' }
export type Recall = { facts: CoachMemory; hints: Hint[]; ratings: Rating[] }

// These descriptions come from the shipped library, never a generated reply or a synced text field.
function cardLesson(cardId: string, practice: boolean) {
  const card = publicCards.find((c) => c.id === cardId)
  if (!card) return
  const topic = strokes[cardId.split('-')[0]]?.name
  const name = practice ? lessonFor(card.id) : undefined
  const trial = practice && !name ? courtTrial(card.id) : undefined
  if (!topic || (practice && !name && !trial)) return
  const example = name && lessons[name]
  return {
    id: (practice ? 'practice:' : 'card:') + card.id,
    topic, card: card.id, cue: example ? example.goal : card.cue,
    how: example ? example.drill + ' · ' + example.count : trial?.how ?? card.name,
    check: example ? example.instruction : trial?.check ?? '', guess: '',
  }
}

// Only an explicit save after responding to an offered card creates a notebook entry.
export function cardFeedback(
  offer: Partial<Answer>, question: string, feedback: string, id: string, date: string,
): Turn | undefined {
  const result = practiceFeedback(feedback, offer.hasPractice)
  if (!offer.cardId || !result || (result !== '纠正' && result !== '暂时停用' && !offer.hasPractice)) return
  const lesson = cardLesson(offer.cardId, !!offer.hasPractice)
  if (!lesson) return
  const turn: Turn = {
    type: 'coach', source: 'card-feedback', id, date, topic: lesson.topic, lesson,
    text: [...new Set([lesson.topic, ...feedbackTags(question, feedback)])].join(' · '), reply: '',
  }
  if (result === '暂时停用') {
    turn.revisions = [{ id, at: date, via: '已经变了', reason: '暂时不适用', refs: [id] }]
  } else if (result === '纠正') {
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
  const ratings: Rating[] = []
  const orient = (s: string) => facts.hand === '左手' ? mirrorCue(s) : s
  function describe(m: Method, at: string, claim?: string) {
    const lesson = publicMethod(m)
    if (!lesson || (claim && claim !== lesson.guess)) return
    // practiceContext can fall back to the entire original question. Only allow fixed tags out.
    const tags = practiceTags(lesson.topic + ' · ' + m.context)
    const trial = courtTrial(lesson.card)
    const detail = claim ? lesson.guess.replace(/。$/, '') : !trial && m.lessonId.startsWith('practice:') ? lesson.how : ''
    const title = orient(detail ? `${lesson.cue}（${detail}）` : lesson.cue)
    const subject = trial?.tag && strokes[trial.tag.split('.')[0]]?.tags[trial.tag]
    const label = Array.from([...new Set([subject || lesson.topic, ...tags, title])].join(' · ')).slice(0, 60).join('')
    return { card: lesson.card, label, tags, at }
  }
  for (const { method, at, claim, kind, permanent } of withdrawnMethods(model)) {
    const item = describe(method, at, claim)
    if (item) hints.push({ ...item, kind, permanent })
  }
  // Single trials and dated evidence are for local reviews only. Never promote a trial to a strategy here.
  const dates = new Map<string, string>()
  for (const r of model.responses) {
    if (r.result === '未知') continue
    const item = describe(r, r.at)
    if (!item) continue
    ratings.push({ ...item, result: r.result })
    if (r.result === '有帮助') dates.set(r.ref, r.at)
  }
  for (const s of model.strategies) {
    const item = describe(s, s.updatedAt)
    if (!item) continue
    const days = s.refs.flatMap((ref) => dates.get(ref) ?? [])
    if (days.length < 2) continue
    // Card labels already include their drill and rep count.
    const steps = orient(s.lessonId.startsWith('practice:') && lessonFor(item.card) ? s.check : s.drill + s.check)
    hints.push({ ...item, kind: 'helpful', days, steps })
  }
  const newest = (a: Description, b: Description) => b.at.localeCompare(a.at)
  return { facts, hints: hints.sort(newest), ratings: ratings.sort(newest) }
}

// Historical shared drills can be shown with an explicit unknown-side note.
// Never label an observed forehand as evidence for a backhand (or vice versa).
function missingSide(row: Description, shared: boolean) {
  return shared && !row.tags.some(isSide) && !row.tags.includes('两侧')
}
function matchesReview(row: Description, review: Exclude<Lookup, { kind: 'facts' }>) {
  return matchesMotion(row.card, review) && review.tags.every((tag) => row.tags.includes(tag) ||
    (isSide(tag) && (row.tags.includes('两侧') || missingSide(row, review.sharedSide))))
}

export const sharedGoal = (goal?: string) => goal && Array.from(goal).slice(0, 72).join('').trimEnd()

// Use the same evidence for the consent preview, model candidates and offline fallback.
export function selectRecall(recall: Recall, history: Message[], question: string, query = personalQuestion(history, question)) {
  const { previous, generic, search } = planQuestion(history, question, sharedGoal(recall.facts.goal), !!query)
  const review = query?.kind === 'facts' ? undefined : query
  const topic = groups(search).length || review ? search : previous?.text
  const scope = review ?? recallScope(topic ?? '')
  const { subjects } = scope
  const tags = review?.tags ?? practiceTags(topic === search ? search : question + ' ' + (topic ?? ''))
  const today = localDay()
  const relevant = recall.hints.filter((h) => {
    if (!subjects.length && !generic && !review) return false
    if (!matchesMotion(h.card, scope) || differentSituation(tags, h.tags)) return false
    if (review) return true
    return h.kind === 'helpful' ? recentOn(h.at, today) : appliesTo(h.tags, tags)
  })
  // Two new days on slow feeds can rehabilitate that specific exercise after
  // a more general loss. Neither one win nor a later vote can undo a veto.
  const retried = relevant.filter((h) => h.kind === 'helpful' && !missingSide(h, scope.sharedSide) &&
    h.tags.every((t) => tags.includes(t)))
  const negatives = relevant.filter((n) => n.kind !== 'helpful' && (n.permanent || review ||
    !retried.some((h) => h.kind === 'helpful' && h.card === n.card && h.days[h.days.length - 2] > n.at &&
      n.tags.every((t) => h.tags.includes(t) || t === '两侧'))))
  const blocked = new Set(negatives.map((h) => h.card))
  const holds = new Set(negatives)
  const usable = relevant.filter((h) => {
    if (review && (h.kind !== review.kind || !matchesReview(h, review))) return false
    if (h.kind !== 'helpful') return holds.has(h)
    if (!blocked.has(h.card)) return true
    // A failed slow-ball trial shouldn't erase a fast-ball success in a retrospective.
    return review?.kind === 'helpful' && negatives.every((n) => n.card !== h.card || differentSituation(h.tags, n.tags))
  })
  // No current shot or goal: resume a proven exercise, not a random card from the catalog.
  const resume = generic && !subjects.length && !review
  const best = !review && usable.find((h) => h.kind === 'helpful' && !missingSide(h, scope.sharedSide) &&
    !(resume && recall.facts.backhand === '单反' && h.card.startsWith('bh-')) &&
    (resume || h.tags.every((t) => tags.includes(t))))
  const practice = resume && best && lessonFor(best.card)
  const resumeText = resume && best ? [practice ? lessons[practice].question : best.label, ...best.tags].join(' · ') : ''
  return {
    search: resumeText ? `${search} · ${resumeText}` : search,
    usable, blocked, preferred: best ? best.card : undefined, hand: recall.facts.hand, backhand: recall.facts.backhand, review: review?.kind,
    sharedSide: scope.sharedSide,
  }
}

function rankedRecall(recall: Recall, history: Message[], question: string, query: Lookup | undefined, dismissed?: Dismissal[]) {
  // Interpret earlier "今天练什么" offers just as they were ranked, but never rewrite chat history on the wire.
  const previous = dismissed ? history.slice(-6) : history
  const thread = expandPlans(previous, (before, text) => selectRecall(recall, before, text).search)
  const choice = selectRecall(recall, thread, question, query)
  const { cards, excluded } = rankCards(publicCards, thread, choice.search, { ...choice, dismissed })
  const usable = choice.usable.filter((h) => h.kind !== 'helpful' || !excluded.has(h.card))
  return { cards: choice.review ? [] : cards, usable, sharedSide: choice.sharedSide }
}

export function coachInput(recall: Recall | undefined, history: Message[], question: string, dismissed?: Dismissal[]) {
  if (quiet(question) || safety(question)) return { cards: [], summary: undefined }
  const query = personalQuestion(history, question)
  if (!recall) {
    const cards = query ? [] : shortlist(publicCards, history, question, { blocked: new Set(), dismissed })
    return { cards, summary: undefined }
  }
  // An explicit profile question is not a short follow-up to the previous technical cue.
  if (query?.kind === 'facts') return { cards: [], summary: { ...recall.facts } }
  const { cards, usable, sharedSide } = rankedRecall(recall, history, question, query, dismissed)
  const summary: CoachMemory = { ...recall.facts }
  for (const kind of ['corrected', 'ineffective', 'helpful'] as const) {
    const values = new Set(usable.filter((h) => h.kind === kind && (kind !== 'helpful' || recentOn(h.at)))
      .map((h) => missingSide(h, sharedSide) ? `未区分正反手 · ${h.label}` : h.label))
    if (values.size) summary[kind] = [...values].slice(0, 3)
  }
  return { cards, summary }
}

// A local read is neither a failed model request nor a new observation for the notebook.
export function personalReply(recall: Recall | undefined, history: Message[], question: string, coachNote?: string): string | undefined {
  const query = personalQuestion(history, question)
  if (!query) return
  if (!recall) return '我还不能参考你的档案。可以在「我的 → 训练档案」开启对话记忆。'
  const { facts } = recall
  if (query.kind === 'facts') {
    // Don't add this private field to Recall: even an authorized model receives only public summary fields.
    if (query.coach) return coachNote?.trim() ? `你记下的教练要求是「${coachNote.trim()}」。` : '档案里还没记下教练的要求。'
    const lines = []
    if (query.goal) lines.push(facts.goal ? `你给自己定的目标是「${facts.goal}」。` : '档案里还没写下训练目标。')
    if (query.habit) {
      const fields = { all: '打球习惯', hand: '持拍手', backhand: '反拍技术', frequency: '打球频率' }
      const habits = [facts.hand, facts.backhand, facts.frequency].filter(Boolean).join('、')
      const known = query.habit === 'all' ? habits : facts[query.habit]
      lines.push(known ? `你在档案里记的是：${known}。` : `档案里还没填${fields[query.habit]}。`)
    }
    return lines.join('\n')
  }
  const sideNote = (row: Description) => missingSide(row, query.sharedSide) ? '这类练法的反馈没有区分正反手。\n' : ''
  if (query.kind === 'latest') {
    const row = recall.ratings.find((r) => matchesReview(r, query) && !missingSide(r, query.sharedSide)) ??
      recall.ratings.find((r) => matchesReview(r, query))
    return row ? `${sideNote(row)}你最近记下的练后反馈：\n${row.label}。当时你觉得「${row.result}」。`
      : '还没有这类练习的明确反馈，不能确定你上次试了哪一组。'
  }
  const rows = rankedRecall(recall, history, question, query).usable
  const items = [...new Set(rows.map((r) => sideNote(r) + r.label + (r.kind === 'helpful' && !recentOn(r.at)
    ? `（${r.at}，最近还没复试）` : '')))].slice(0, 3).join('\n')
  if (query.kind === 'corrected') return items ? `你纠正或停用过：\n${items}` : '还没有相符的纠正记录。'
  if (query.kind === 'ineffective') return items ? `你试过但觉得没帮助的练法：\n${items}` : '还没有相符的「没帮助」记录。'
  const first = rows[0]
  if (first?.kind !== 'helpful') return '还没有合适的记录。同一练法有两天都帮到你，我再把它列出来。'
  if (query.detail === 'steps') return `${sideNote(first)}${first.label}\n${first.steps}`
  if (query.detail === 'evidence')
    return `${sideNote(first)}${first.label}\n你在 ${first.days.slice(-2).join('、')} 都标了「有帮助」。这说明当时有用，不能据此判断原因。`
  return `你在不同训练日都觉得有帮助的练法：\n${items}`
}

// With memory off, even inferred follow-ups can see only this conversation.
export function notebookAdvice(
  text: string, current: Turn[],
  allowed?: { entries: Entry[]; profile?: Profile; model: PersonalModel; recall: Recall },
  dismissed: Dismissal[] = [],
) {
  const context = allowed?.entries ?? current
  const model = allowed?.model ?? personalModel(current)
  const recent = current.slice(-3).map((t): Message => ({ role: 'user', text: t.text }))
  const choice = selectRecall(allowed?.recall ?? coachRecall(model), recent, text)
  const subjects = groups(choice.search)
  for (const id of dismissedCards(dismissed, choice.search)) {
    if (!subjects.length || subjects.includes(id.split('-')[0])) choice.blocked.add(id)
  }
  const coaching = groups(model.facts?.coachNote ?? '')
  const requested = groups(shotQuestion(recent, text))
  const shot = netShot(choice.search)
  // Don't silently turn a net question into last week's forehand lesson.
  const catalog = subjects.length > 0 && !subjects.some((key) => ['fh', 'bh', 'sv'].includes(key))
  const follow = current.at(-1)?.reference && !subjects.length && /怎么|这样|下一|刚才|为什么|换个|落点|拍面|还[是会]/.test(text)
  const turn = advise(text, context, allowed?.profile, undefined, {
    model, choice, readback: personalReply(allowed?.recall, recent, text, model.facts?.coachNote),
    otherInstruction: requested.length > 0 && coaching.length > 0 && !coaching.some((key) => requested.includes(key)),
    catalog: catalog || follow,
    alternative: shot && choice.blocked.has(shot) ? anotherLook(shot) : undefined,
    feedbackTarget: current.at(-1)?.id ?? null,
    lookup: (q: string) => shortlist(publicCards, recent, q, choice)[0],
  }) as Turn
  // “反手截击” is a volley, not a baseline backhand. File it under the same topic as its feedback.
  if (turn.reference) turn.topic = strokes[turn.reference.id.split('-')[0]].name
  return turn
}
