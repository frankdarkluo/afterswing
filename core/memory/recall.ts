import { chatPause, coachEmpathy, decline, declinesPractice, lessonLimit, ownRequest, playerBoundary, quiet, writingTask } from '../feedback/intent.mjs'
import { appliesTo, coversSet, differentSituation, isSet, isSide, localDay, matchesConditions, playFrequencies, practiceTags, recentOn } from '../feedback/context.mjs'
import { strokes } from '../training/training.ts'
import {
  methodKey, withdrawnMethods, personalModel, throughDay,
  type Entry, type PersonalModel, type Profile, type StrategyMemory, type Turn,
} from './personal.ts'
import { advise, lessons as notebookLessons } from '../coaching/notebook.mjs'
import { lessons, mirrorCue } from '../coaching/homeLessons.ts'
import { savedCheck } from '../coaching/rallyCheck.ts'
import { localAdvice } from '../coaching/localAdvice.ts'
import { conversationFact, privateLookup, restrictedReply } from '../coaching/grounding.ts'
import { nextSet } from '../coaching/nextSet.ts'
import type { Answer, CoachMemory, Message } from '../coaching/api.ts'
import {
  anotherLook, courtTrial, dismissedCards, expandPlans, feedbackTags, groups, lessonFor, planQuestion, practiceFeedback,
  publicCards, rankCards, shotQuestion, shortlist, type Dismissal,
} from '../coaching/library.ts'
import { netShot, receivingSide } from '../coaching/questions.ts'
import { matchesMotion, personalQuestion, recallScope, type Lookup, type Review } from './personalQuestions.ts'
import { languageControl } from '../feedback/wording.ts'

type Description = { card: string; label: string; tags: string[]; at: string; series: number }
type Hint = Description & ({ kind: 'corrected' | 'ineffective'; permanent: boolean } | { kind: 'helpful'; days: string[]; steps: string })
type Rating = Description & { result: NonNullable<Turn['result']> }
type Change = Description & { permanent: boolean }
export type Recall = { facts: CoachMemory; hints: Hint[]; ratings: Rating[]; changes: Change[] }
const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at)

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
  offer: Partial<Answer> & { checkId?: string }, question: string, feedback: string, id: string, date: string,
): Turn | undefined {
  const result = practiceFeedback(feedback, offer.hasPractice)
  if (!result || (result !== '纠正' && result !== '暂时停用' && !offer.hasPractice)) return
  const lesson = offer.checkId ? savedCheck(offer.checkId) : offer.cardId && cardLesson(offer.cardId, !!offer.hasPractice)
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
function knownMethod(m: Method, localChecks: boolean) {
  const id = m.lessonId
  const lesson = Object.hasOwn(notebookLessons, id) ? notebookLessons[id]
    : id.startsWith('practice:') ? cardLesson(id.slice(9), true)
    : id.startsWith('card:') ? cardLesson(id.slice(5), false) : localChecks ? savedCheck(id) : undefined
  if (lesson && lesson.topic === m.topic && lesson.cue === m.cue && lesson.how === m.drill && lesson.check === m.check)
    return lesson
}

// Keep the model/consent projection limited to public methods. Diary checks are local only.
export function coachRecall(model: PersonalModel, localChecks = false): Recall {
  const facts: CoachMemory = {}
  const p = model.facts
  // Preserve the whole field for the credential check in api.ts, before the wire limit is applied.
  if (p?.goal?.trim()) facts.goal = p.goal.trim()
  if (p?.hand === '左手' || p?.hand === '右手') facts.hand = p.hand
  if (p?.backhand === '单反' || p?.backhand === '双反') facts.backhand = p.backhand
  if (p?.frequency && playFrequencies.includes(p.frequency)) facts.frequency = p.frequency
  const hints: Hint[] = []
  const ratings: Rating[] = []
  // The full method key can contain private wording. Use only a snapshot-local number outside this function.
  const series = new Map<string, number>()
  const orient = (s: string) => facts.hand === '左手' ? mirrorCue(s) : s
  function describe(m: Method, at: string, claim?: string) {
    const lesson = knownMethod(m, localChecks)
    if (!lesson || (claim && claim !== lesson.guess)) return
    // practiceContext can fall back to the entire original question. Only allow fixed tags out.
    const tags = practiceTags(lesson.topic + ' · ' + m.context)
    const trial = courtTrial(lesson.card)
    const detail = claim ? lesson.guess.replace(/。$/, '') : !trial && m.lessonId.startsWith('practice:') ? lesson.how : ''
    const title = orient(detail ? `${lesson.cue}（${detail}）` : lesson.cue)
    const subject = trial?.tag && strokes[trial.tag.split('.')[0]]?.tags[trial.tag]
    const label = Array.from([...new Set([subject || lesson.topic, ...tags, title])].join(' · ')).slice(0, 60).join('')
    const key = methodKey(m)
    if (!series.has(key)) series.set(key, series.size)
    return { card: lesson.card, label, tags, at, series: series.get(key)! }
  }
  for (const { method, at, claim, kind, permanent } of withdrawnMethods(model)) {
    const item = describe(method, at, claim)
    if (item) hints.push({ ...item, kind, permanent })
  }
  // Single trials and dated evidence are for local reviews only. Never promote a trial to a strategy here.
  const dates = new Map<string, string>()
  for (const r of model.responses) {
    if (r.result === '未知' && r.executed !== false) continue
    const item = describe(r, r.feedbackDay ?? '')
    if (!item) continue
    ratings.push({ ...item, result: r.result === '未知' ? '没做' : r.result })
    if (r.result === '有帮助' && r.feedbackDay) dates.set(r.ref, r.feedbackDay)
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
  // A loss wins a same-day tie regardless of sync order or random record IDs.
  ratings.sort((a, b) => newest(a, b) || Number(b.result === '没帮助') - Number(a.result === '没帮助'))
  // A resolved pause is still history. Conversely, a low score is not a correction by the player.
  const changes: Change[] = []
  for (const r of model.history) {
    const item = describe(r, r.at)
    if (item) changes.push({ ...item, permanent: r.status === 'rejected' })
  }
  for (const h of model.hypotheses) {
    for (const e of h.evidence) {
      if (e.kind !== 'correction') continue
      const item = describe(h, e.undated ? '' : e.at, h.claim)
      if (item) changes.push({ ...item, permanent: true })
    }
  }
  return { facts, hints: hints.sort(newest), ratings, changes: changes.sort(newest) }
}

// Historical shared drills can be shown with an explicit unknown-side note.
// Never label an observed forehand as evidence for a backhand (or vice versa).
function missingSide(row: Description, shared: boolean) {
  return shared && !row.tags.some(isSide) && !row.tags.includes('两侧')
}
function matchesReview(row: Description, review: Review) {
  return matchesMotion(row.card, review) && review.tags.every((tag) => row.tags.includes(tag) ||
    (isSide(tag) && (row.tags.includes('两侧') || missingSide(row, review.sharedSide))))
}

function inWindow(at: string, { window }: Review) {
  return !window || (!!at && window !== 'unsupported' && at >= window.start && at <= window.end)
}

function recovered(h: Hint, n: Hint) {
  return h.kind === 'helpful' && n.kind !== 'helpful' && !n.permanent && h.card === n.card &&
    h.days[h.days.length - 2] > n.at && n.tags.every((t) => h.tags.includes(t) || t === '两侧')
}

export const sharedGoal = (goal?: string) => goal && Array.from(goal).slice(0, 72).join('').trimEnd()
// An exercise on a public card can still have a private set-specific history.
export const shareableHint = (hint: Hint) => !savedCheck(hint.card) && !hint.tags.some(isSet)

// Use the same evidence for the consent preview, model candidates and offline fallback.
export function selectRecall(recall: Recall, history: Message[], question: string, query = personalQuestion(history, question)) {
  const { previous, generic, search } = planQuestion(history, ownRequest(question), sharedGoal(recall.facts.goal), !!query)
  const review = query?.kind === 'facts' ? undefined : query
  const topic = groups(search).length || review ? search : previous?.text
  const scope = review ?? recallScope(topic ?? '')
  const { subjects } = scope
  const tags = review?.tags ?? practiceTags(topic === search ? search : question + ' ' + (topic ?? ''))
  // A fast-ball memory can provide context for a fast rally, but only
  // matching evidence below may promote a drill or reverse a loss.
  const setting = tags.filter(t => isSet(t) || ['一发', '二发', '单打', '双打', '比赛', '练习'].includes(t))
  const today = localDay()
  const relevant = recall.hints.filter((h) => {
    if (!subjects.length && !generic && !review) return false
    if (!matchesMotion(h.card, scope) || differentSituation(tags, h.tags)) return false
    if (review) return true
    if (h.kind === 'helpful') return recentOn(h.at, today) && setting.every(t => h.tags.includes(t)) && coversSet(h.tags, tags)
    return appliesTo(h.tags, tags) && (h.kind !== 'ineffective' || coversSet(h.tags, tags))
  })
  // Two new days on slow feeds can rehabilitate that specific exercise after
  // a more general loss. Neither one win nor a later vote can undo a veto.
  const retried = relevant.filter((h) => h.kind === 'helpful' && !missingSide(h, scope.sharedSide) &&
    matchesConditions(h.tags, tags))
  const negatives = relevant.filter((n) => n.kind !== 'helpful' && (review || !retried.some((h) => recovered(h, n))))
  const blocked = new Set(negatives.map((h) => h.card))
  const holds = new Set(negatives)
  const usable = relevant.filter((h) => {
    if (review && (h.kind !== review.kind || !matchesReview(h, review))) return false
    if (h.kind !== 'helpful') return holds.has(h)
    if (!blocked.has(h.card)) return true
    // A failed slow-ball trial shouldn't erase a fast-ball success in a retrospective.
    return review?.kind === 'helpful' && negatives.every((n) => n.card !== h.card || differentSituation(h.tags, n.tags) ||
      (n.kind === 'ineffective' && !coversSet(n.tags, h.tags)) || recovered(h, n))
  })
  // No current shot or goal: resume a proven exercise, not a random card from the catalog.
  const resume = generic && !subjects.length && !review
  const best = !review && usable.find((h) => h.kind === 'helpful' && !missingSide(h, scope.sharedSide) &&
    !(resume && recall.facts.backhand === '单反' && h.card.startsWith('bh-')) &&
    (resume || matchesConditions(h.tags, tags)))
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
  return { cards: choice.review ? [] : cards, usable, sharedSide: choice.sharedSide, blocked: choice.blocked, excluded }
}

export function coachInput(recall: Recall | undefined, history: Message[], question: string, dismissed?: Dismissal[]) {
  if (quiet(question) || decline.test(question) || chatPause(history, question) || playerBoundary(question) ||
      languageControl(question) || writingTask(question) || privateLookup(question))
    return { cards: [], summary: undefined }
  // Filter before ranking: even the order of public candidates must not reveal a private hint.
  if (recall?.hints.some(h => !shareableHint(h)))
    recall = { ...recall, hints: recall.hints.filter(shareableHint) }
  const query = personalQuestion(history, question)
  if (query && query.kind !== 'facts' && (query.window || query.kind === 'decline' || query.kind === 'compare' ||
    query.kind === 'skipped' || query.detail === 'later')) return { cards: [], summary: undefined }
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

// Keep a private veto out of the request, including the order of public candidates.
// A conflicting turn stays on device: filtering a card ID cannot retract streamed advice.
export function guardedAdvice(
  recall: Recall | undefined, history: Message[], question: string, dismissed: Dismissal[],
): (Answer & { offerContext?: string }) | undefined {
  if (!dismissed.length && !recall?.hints.some(h => h.kind !== 'helpful')) return
  const candidates = coachInput(undefined, history, question, []).cards
  if (!candidates.length) return
  const ranked = recall && rankedRecall(recall, history, question, undefined, dismissed)
  const { cards, excluded } = ranked ?? rankCards(publicCards, history, question, { blocked: new Set(), dismissed })
  const held = candidates.find(c => ranked?.blocked.has(c.id) || excluded.has(c.id))
  if (!held) return
  const next = cards.find(c => c.practice)
  if (!next) return {
    text: coachEmpathy(question) + (anotherLook(held.id) ?? '换个观察点：按自己的节奏打 3 球。哪一球最顺手？那次有什么不同？'),
    options: [],
  }
  const { fallback, ...answer } = localAdvice([next], question, history)
  return answer
}

const report = (row: Rating) => `${row.at || '未记日期'}「${row.result}」`
const rated = (row: Rating) => row.result === '有帮助' || row.result === '没帮助'
const reviewLabel = (row: Description, query: Review) =>
  (missingSide(row, query.sharedSide) ? '未区分正反手 · ' : '') + row.label

function since(recall: Recall, row: Description) {
  const active = recall.hints.find((h) => h.series === row.series && h.kind === 'helpful')
  const held = recall.hints.find((h) => h.kind === 'corrected' && h.card === row.card &&
    appliesTo(h.tags, row.tags) && !(active && recovered(active, h)))
  if (held) return held.at ? `${held.at} 你已纠正或停用这条建议。` : '这条建议已纠正或停用。'
  if (!row.at) return ''
  // Broader feedback can stop a recommendation without proving it failed at this speed or feed.
  const related = recall.hints.find((h) => h.kind === 'ineffective' && h.card === row.card &&
    h.tags.length < row.tags.length && h.tags.every((t) => row.tags.includes(t)) &&
    appliesTo(h.tags, row.tags) && h.at > row.at && !(active && recovered(active, h)))
  if (related) return `后来你给「${related.label}」标了「没帮助」。两次条件不一定相同，先不沿用。`
  if (active?.kind === 'helpful' && active.days.at(-2)! > row.at)
    return `后来 ${active.days.slice(-2).join('、')} 又标了「有帮助」。`
  const next = recall.ratings.find((r) => r.series === row.series && r.at > row.at && rated(r))
  return next ? `后来 ${next.at} 你标了「${next.result}」。` : ''
}

// Resolve the same first item again, even if another exercise has a more interesting follow-up.
function laterReply(recall: Recall, query: Review, row?: Description) {
  if (!row) return '还没有相符的记录可供比较。'
  return `${reviewLabel(row, query)}\n${since(recall, row) || '这组后来还没有新的明确反馈。'}`
}

// A past rating and the current recommendation are separate. The date of a suggestion isn't feedback.
function feedbackReview(recall: Recall, query: Review, available: Hint[]) {
  const byMethod = new Map<number, Rating[]>()
  const corrections = recall.hints.filter((h) => h.kind === 'corrected')
  for (const row of recall.ratings) {
    if (!matchesReview(row, query)) continue
    const entries = byMethod.get(row.series) ?? []
    entries.push(row)
    byMethod.set(row.series, entries)
  }
  const results: { row: Rating; text: string }[] = []
  for (const entries of byMethod.values()) {
    const attempts = entries.filter(rated)
    if (query.kind === 'skipped') {
      const row = entries.find((r) => r.result === '没做' && inWindow(r.at, query))
      if (row && !attempts.some((r) => inWindow(r.at, query))) results.push({ row, text: '' })
      continue
    }
    if (query.kind === 'ineffective') {
      const row = attempts.find((r) => r.result === '没帮助' && inWindow(r.at, query))
      if (row) results.push({ row, text: report(row) + '。' })
      continue
    }
    const days = attempts.filter((r, i) => r.at && attempts[i - 1]?.at !== r.at)
    const period = days.filter((r) => inWindow(r.at, query))
    const [latest, before] = period
    if (!latest) continue
    if (query.kind === 'compare') {
      if (before) results.push({ row: latest, text: `${report(before)}，${report(latest)}。` })
      continue
    }
    // For a change, the loss must fall in the requested period; the baseline can be earlier.
    const decline = query.kind === 'decline'
    if (decline && latest.result !== '没帮助') continue
    const baseline = decline ? days.filter((r) => r.at < latest.at) : period
    const i = baseline.findIndex((b, i) => {
      const a = baseline[i + 1]
      if (a?.result !== '有帮助' || b.result !== '有帮助') return false
      if (recall.changes.some((p) => p.series === b.series && !p.permanent && p.at >= a.at && p.at <= b.at)) return false
      return !corrections.some((h) => h.kind === 'corrected' && h.card === b.card && appliesTo(h.tags, b.tags) &&
        h.at <= b.at && (h.permanent || h.at >= a.at))
    })
    if (i < 0) continue
    const a = baseline[i + 1], b = baseline[i]
    const text = `${a.at}、${b.at}：有帮助。` + (decline ? `${latest.at}：没帮助。` : '')
    results.push({ row: decline ? latest : b, text })
  }
  results.sort((a, b) => newest(a.row, b.row))
  const first = results[0]
  if (query.detail === 'later') return laterReply(recall, query, first?.row)
  if (query.kind === 'helpful') {
    if (!first) return '这段时间还没有同一练法在两个不同日期都标为「有帮助」的记录。'
    if (query.detail === 'evidence') return `${reviewLabel(first.row, query)}\n${first.text}\n这是当时的反馈，不能据此判断原因。`
    if (query.detail === 'steps') {
      const current = available.find((h) => h.series === first.row.series)
      return current?.kind === 'helpful' ? `${reviewLabel(current, query)}\n${current.steps}` : '这组后来有了变化，先不按旧建议继续练。'
    }
  }
  const items = results.slice(0, 3).map(({ row, text }) =>
    [reviewLabel(row, query), text, text && since(recall, row)].filter(Boolean).join('\n')).join('\n')
  if (query.kind === 'helpful') return items
  if (query.kind === 'skipped') return items ? `${query.window ? '这段时间' : ''}你标了「没做」，没记下练后效果：\n${items}` : '还没有相符的「没做」记录。'
  if (query.kind === 'decline') return items ? `${items}\n这是当时的感受，还不能断定练法失效。` : '还没有同一练法在两天有帮助、后来没帮助的明确记录。'
  if (query.kind === 'compare') return items || '还没有同一练法、同一情境下两个不同日期的明确反馈。'
  return items ? `你试过但觉得没帮助的练法：\n${items}` : '还没有相符的「没帮助」记录。'
}

// A local read is neither a failed model request nor a new observation for the notebook.
export function personalReply(recall: Recall | undefined, history: Message[], question: string, coachNote?: string, condition?: string): string | undefined {
  if (decline.test(question) || playerBoundary(question)) return
  if (/[左右喂]/.test(question) && !quiet(question) && !chatPause(history, question) && !lessonLimit(question)) {
    const lane = receivingSide(question, recall?.facts, !coachNote && !condition &&
      !(recall && selectRecall(recall, history, question).blocked.size) &&
      !history.slice(-6).some(m => m.role === 'user' && declinesPractice(m.text)))
    if (lane) return lane
  }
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
  if (query.window === 'unsupported') return '这个时段还查不了。可以分开问，比如：上周哪些练法有帮助？'
  const sideNote = (row: Description) => missingSide(row, query.sharedSide) ? '这类练法的反馈没有区分正反手。\n' : ''
  if (query.kind === 'latest') {
    const attempts = recall.ratings.filter((r) => (rated(r) || (query.window && r.result === '还不确定')) &&
      matchesReview(r, query) && inWindow(r.at, query))
    const row = attempts.find((r) => !missingSide(r, query.sharedSide)) ?? attempts[0]
    if (query.detail === 'later') return laterReply(recall, query, row)
    return row ? `${sideNote(row)}你记下的练后反馈（${row.at || '未记日期'}）：\n${row.label}。当时你觉得「${row.result}」。`
      : '还没有这类练习的明确反馈，不能确定你上次试了哪一组。'
  }
  if (query.kind === 'corrected') {
    const rows = recall.changes.filter((r) => matchesReview(r, query) && inWindow(r.at, query))
    if (query.detail === 'later') return laterReply(recall, query, rows[0])
    const items = [...new Set(rows.map((r) => `${r.at || '未记日期'} · ${reviewLabel(r, query)}`))].slice(0, 3).join('\n')
    return items ? `你纠正或停用过：\n${items}` : '还没有相符的纠正记录。'
  }
  if (query.kind !== 'helpful' || query.window)
    return feedbackReview(recall, query, query.detail === 'steps' ? rankedRecall(recall, history, question, query).usable : [])
  const rows = rankedRecall(recall, history, question, query).usable
  if (query.detail === 'later') return laterReply(recall, query, rows[0])
  const items = [...new Set(rows.map((r) => sideNote(r) + r.label + (r.kind === 'helpful' && !recentOn(r.at)
    ? `（${r.at}，最近还没复试）` : '')))].slice(0, 3).join('\n')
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
  const today = localDay()
  current = throughDay(current, today)
  const recent = current.slice(-3).map((t): Message => ({ role: 'user', text: t.text }))
  const reply = restrictedReply(recent, text)?.text ?? (!quiet(text) && !chatPause(recent, text) && conversationFact(recent, text))
  if (reply) return { type: 'coach', text, reply } as Turn
  const context = allowed ? throughDay(allowed.entries, today) : current
  const model = allowed?.model ?? personalModel(current, today)
  const control = languageControl(text)
  if (control && !quiet(text) && !decline.test(text) && !chatPause(recent, text)) {
    const name = control.teaching
    const reply = name?.persistent && allowed ? `明白了，你说的「${name.word}」是指${name.meaning}。` : control.text
    return { type: 'coach', text, reply } as Turn
  }
  const choice = selectRecall(allowed?.recall ?? coachRecall(model), recent, text)
  const subjects = groups(choice.search)
  for (const id of dismissedCards(dismissed, choice.search)) {
    if (!subjects.length || subjects.includes(id.split('-')[0])) choice.blocked.add(id)
  }
  const coaching = groups(model.facts?.coachNote ?? '')
  const requested = groups(shotQuestion(recent, text))
  const otherInstruction = requested.length > 0 && coaching.length > 0 && !coaching.some(key => requested.includes(key))
  const selection = !allowed?.profile?.condition && (!allowed?.profile?.coachNote || otherInstruction) &&
    nextSet([], text, allowed?.recall.facts, () => choice.blocked.size > 0)
  if (selection) return { type: 'coach', text, reply: selection.text } as Turn
  const shot = netShot(choice.search)
  // Don't silently turn a net question into last week's forehand lesson.
  const catalog = subjects.length > 0 && !subjects.some((key) => ['fh', 'bh', 'sv'].includes(key))
  const follow = current.at(-1)?.reference && !subjects.length && /怎么|这样|下一|刚才|为什么|换个|落点|拍面|还[是会]/.test(text)
  const turn = advise(text, context, allowed?.profile, undefined, {
    model, choice, readback: personalReply(allowed?.recall, recent, text, model.facts?.coachNote, allowed?.profile?.condition),
    otherInstruction,
    catalog: catalog || follow,
    alternative: shot && choice.blocked.has(shot) ? anotherLook(shot) : undefined,
    feedbackTarget: current.at(-1)?.id ?? null, previousReply: current.at(-1)?.reply,
    lookup: (q: string) => shortlist(publicCards, recent, q, choice)[0],
  }) as Turn
  // “反手截击” is a volley, not a baseline backhand. File it under the same topic as its feedback.
  if (turn.reference) turn.topic = strokes[turn.reference.id.split('-')[0]].name
  return turn
}
