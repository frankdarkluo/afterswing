import type { Message } from '../coaching/api.ts'
import { dismissedCards, groups, type Dismissal } from '../coaching/library.ts'
import { rallyCheck, savedCheck, type Side, type Watch } from '../coaching/rallyCheck.ts'
import { skillFromId } from '../coaching/skillChecks.ts'
import { appliesTo, differentSituation, isSet, isSide, matchesConditions, multipleSets, normalizedSituation, practiceTags, recentOn } from '../feedback/context.mjs'
import { chatPause, coachEmpathy, lessonLimit, limitedPractice, practiceFeedback, practiceObjection, quiet, rejectsLatePrep, safety } from '../feedback/intent.mjs'
import { privateLookup } from '../coaching/grounding.ts'
import { dateOf, dateScope, periodWindow } from '../training/dates.ts'
import {
  asksToContinue, asksToPractise, comparison, decline, diaryTopics, diaryWindow, otherPlayer,
  planFollowUp, previousDiaryQuery, reported, settingFollowUp,
} from './diary.ts'
import { personalReply, selectRecall, type Recall } from './recall.ts'
import { matchesMotion, personalQuestion, recallScope } from './personalQuestions.ts'
import type { MethodHistory } from './methodHistory.ts'
import { shotEvidence } from './shotEvidence.ts'
import {
  answerServeOrder, decideSkill, diaryObjection, differentExercise, feedbackLine, progressFor, progressStillPresent, resumeSkill, skillReply, skillWhy,
  type Progress, type SkillDecision, type SkillNote,
} from './skillDecision.ts'
import {
  dayKey, late, mixedResults, notFeet, notPrep, observation, openObjections, rejectsMethod, sameSpeed, settingLabel, specialty, splitSetting, withdrawal,
  type Note, type RallyIndex, type RallyNote,
} from './practiceEvidence.ts'
export { createRallyIndex } from './practiceEvidence.ts'

const noCourt = (q: string) => limitedPractice(q) || /室内|无场|对墙|打墙/.test(q)
const practiceRequest = new RegExp(`(?:${asksToPractise.source}|${asksToContinue.source}|怎么办)[呢呀啊吧]?[？?]?`, 'g')
const spokenRequest = new RegExp(`(?:还[要该能]?)?(?:${asksToPractise.source}|${asksToContinue.source})(?:下去)?[吗呢呀啊吧]?[？?。]?$`)
const situation = (q: string) => q.replace(/训练(?:日记|笔记|记录)/g, '')

export type CourtMemory = {
  notes: RallyIndex
  recall: Recall
  methods?: MethodHistory
  holds?: Dismissal[]
  instruction?: string
  condition?: string
}
type ChatLine = Message & {
  privateRead?: true; calendarIds?: string[]; decision?: PracticeDecision; checkId?: string; acknowledged?: boolean
}
type RallyDecision = {
  at: string
  side: Side
  watch: Watch
  now?: RallyNote['fact']
  recent?: RallyNote
  past?: RallyNote
  objections?: RallyNote[]
  pinned?: boolean
  declined?: string
  similar: boolean
  following?: boolean
  single?: boolean
  progress?: Progress
  from?: string
  hold?: string
  tags: string[]
}
export type PracticeDecision = (RallyDecision | SkillDecision) & {
  range?: ReturnType<typeof diaryWindow>
  retrial?: Progress
  recoveredFrom?: Note
}

const focus = (fact: RallyNote['fact']): Watch => !fact ? 'pace' : fact === 'racket' ? 'prep' : fact

function instructed(memory: CourtMemory, subject: Side | SkillNote['family']) {
  if (!memory.instruction) return false
  const topics = groups(memory.instruction)
  const group = subject === '反手' ? 'bh' : subject === '正手' ? 'fh' : subject
  return !topics.length || topics.includes(group) || topics.includes('fw') && (group === 'bh' || group === 'fh')
}

// Only an adjacent offer (or its receipt) can resolve “这组”. Never search the assistant's words.
export function adjacentOffer(history: ChatLine[]) {
  const receipt = history.at(-1)?.acknowledged && history.at(-2)
  const offer = history.at(receipt ? -3 : -1)
  if (!offer?.decision) return
  if (!receipt) return { d: offer.decision, checkId: offer.checkId }
  if (receipt.role !== 'user') return
  const result = practiceFeedback(receipt.text, true) ?? practiceObjection(receipt.text) ??
    (rulesOut(offer.decision, receipt.text) ? '纠正' : undefined)
  if (!result) return
  const correction = (result === '纠正' || result === '没帮助') &&
    !differentSituation(offer.decision.tags, practiceTags(receipt.text)) ? receipt.text : undefined
  return { d: offer.decision, checkId: offer.checkId, result, correction }
}

function subjectOf(d: PracticeDecision) {
  if (!('family' in d)) return d.single ? '单反' : d.side
  const side = d.tags.find(isSide) ?? ''
  if (d.family === 'sv') return d.tags.find(t => t === '一发' || t === '二发') ?? '发球'
  if (d.family === 'tc') return (d.tags.find(t => t === '单打' || t === '双打') ?? '') + '战术'
  if (d.family === 'dr') return side + '放小球'
  const ref = d.checkId && skillFromId(d.checkId)?.reference
  return side + (ref === 'vo-07' ? '半截击' : ref === 'vo-06' ? '截放' : side ? '截击' : '常规截击')
}

function pauseOffer(d: PracticeDecision, hold: string): PracticeDecision {
  return { ...d, progress: undefined, checkId: undefined, declined: undefined, hold }
}

function scopedReaction(memory: CourtMemory, today: string, history: ChatLine[], q: string, dismissed: Dismissal[]) {
  const last = history.at(-1)?.decision
  const mixed = last && mixedResults(q)
  if (!last || !mixed || diaryTopics(q).length || groups(q).length) return
  if (!practiceReply(last, memory, '')) return pauseOffer(last, changedNotes)
  const offers = [history.at(-1)]
  if (settingFollowUp.test(history.at(-2)?.text.replace(/\s/g, '') ?? '')) offers.push(history.at(-3))
  const failed = offers.find(m => {
    const d = m?.decision
    return d && m.checkId && subjectOf(d) === subjectOf(last) && mixed.no.every(t => d.tags.includes(t))
  })
  if (!failed?.decision || !practiceReply(failed.decision, memory, '')?.check)
    return pauseOffer(last, '这两种情况先分开看。没帮上忙的是哪一组？')
  const d = failed.decision
  const next = (asksToPractise.test(q) || asksToContinue.test(q)) && changePractice(d, memory, dismissed, today)
  const summary = `${mixed.yes}有用，${settingLabel(mixed.no)}没帮上忙。`
  if (!next) return { ...pauseOffer(d, summary + '先把不管用的那组放一放。'), declined: failed.checkId }
  return { ...next, from: mixed.yes, declined: failed.checkId }
}

function matchingNote(d: PracticeDecision, memory: CourtMemory, today: string,
  mode: 'update' | 'objection' | 'recovery', checkId?: string) {
  if (d.pinned && mode !== 'recovery') return
  const since = !('family' in d) && d.now ? d.at : d.recent?.date ?? d.at
  const motion = recallScope(subjectOf(d))
  const range = d.range ?? diaryWindow('', today)!
  return memory.notes.sorted.find(n => {
    const newer = mode === 'update' && n.date > since
    if (!newer && (!checkId || n.unsuitable !== checkId)) return false
    if (d.pinned ? n.id !== d.recent?.id && n.id !== d.past?.id : n.date > today || n.date < range.start || n.date > range.end) return false
    if (differentSituation(n.tags, d.tags)) return false
    if ('family' in d ? !('family' in n) || n.family !== d.family || (n.card && !matchesMotion(n.card, motion))
      : !('side' in n) || n.side !== d.side || (n.grip && n.grip !== (d.single ? '单反' : '双反'))) return false
    if (newer) return true
    // A sync can backfill a failed drill *before* the latest symptom. A later recovery still wins.
    if (!checkId) return false
    if (mode === 'recovery') return n.date < d.progress!.days[0] && !memory.notes.ambiguous.has(dayKey(n)) &&
      !!openObjections([n], d.tags, [checkId, undefined])
    return !!openObjections([n], d.tags, [checkId, progressFor(memory.recall, checkId, d.tags, today)])
  })
}

// Bind explanations to the evidence used now. A later sync can revise a new offer, not this one.
function issued(d: PracticeDecision, memory: CourtMemory, previous?: PracticeDecision): PracticeDecision {
  if (previous?.range) d = { ...d, range: previous.range }
  if (d.objections?.some(n => memory.notes.ambiguous.has(dayKey(n))))
    return pauseOffer({ ...d, recent: undefined, past: undefined, objections: undefined, retrial: undefined },
      '同一天的记录不太一样。你现在觉得哪一组还管用？')
  if (d.hold) return d
  const id = 'family' in d ? d.checkId : rallyCheck(d.side, d.watch).id
  if (previous && matchingNote(d, memory, d.at, 'objection', id))
    return pauseOffer(d, '这组你也试过，没帮上忙。先不重复了，哪一球打起来反而最顺？')
  const recoveredFrom = d.progress?.kind === 'keep' && d.progress.method === id
    ? matchingNote(d, memory, d.at, 'recovery', id) : undefined
  d = { ...d, recoveredFrom, retrial: undefined }
  const n = d.objections?.[0]
  if (!n?.unsuitable) return d
  const p = progressFor(memory.recall, n.unsuitable, d.tags, d.at)
  const days = p?.kind === 'retry' || p?.kind === 'keep' ? p.days.filter(day => day > n.date) : []
  return { ...d, retrial: days.length === 1 ? { method: n.unsuitable, days, kind: 'retry' } : undefined }
}

// Carry the stroke, not the old observation. An explicit calendar pair stays pinned to its two sources.
function reselect(d: PracticeDecision, memory: CourtMemory, today: string, dismissed: Dismissal[],
  continuing: boolean, setting?: string[]): PracticeDecision {
  const subject = subjectOf(d)
  const paceOnly = setting?.length === 1 && ['快球', '慢球'].includes(setting[0])
  const target = paceOnly ? [...d.tags.filter(t => t !== '快球' && t !== '慢球'), ...setting] : setting ?? d.tags
  const scope = [subject, ...target.filter(t => !subject.includes(t)), '继续练吗？'].join(' · ')
  const current = !setting && !('family' in d) && d.at === today ? d.now : undefined
  const next = selectPractice(memory, today, [], scope, dismissed, d.pinned ? d : undefined, d.range, current)
  if (!next) return pauseOffer(d, '这次我还拿不准。能说说当时那一球吗？')
  if ('family' in next) next.continuing = continuing && 'family' in d && next.checkId === d.checkId
  else next.similar = false
  if (setting) next.following = true
  return next
}

// In “我试了没用还要继续练吗？” the question is about continuing, not whether the drill worked.
function rejectsOffer(q: string) {
  if (rejectsMethod(q)) return true
  const tail = q.search(spokenRequest)
  return tail > 0 && practiceFeedback(q.slice(0, tail)) === '没帮助'
}

function continueOffer(memory: CourtMemory, today: string, previous: NonNullable<ReturnType<typeof adjacentOffer>>,
  q: string, dismissed: Dismissal[]): PracticeDecision | undefined {
  const { d, checkId } = previous
  if (!d.pinned && !recentOn(d.at, today)) return
  const result = previous.result ?? (rejectsOffer(q) ? '没帮助' : undefined)
  if (/日记|笔记|记录|明天|下周|下月|其他|别的/.test(q)) return
  const when = dateScope(q.replace(/今天|今日/g, ''))
  if (!when || (when.period && when.period !== '上次')) return
  const tags = practiceTags(q.replace(/比赛策略|这[组个]练习/g, ''))
  if (tags.some(t => !d.tags.includes(t))) return
  if (!practiceReply(d, memory, '')) {
    // An edit can move the setback between the two wins. Re-evaluate, without restoring the old receipt.
    if (!result && !d.pinned && d.recoveredFrom && practiceReply({ ...d, recoveredFrom: undefined }, memory, ''))
      return reselect(d, memory, today, dismissed, asksToContinue.test(q))
    return pauseOffer(d, changedNotes)
  }
  const detail = planFollowUp.test(q) ? previous.correction : undefined
  const answer = (detail ?? q).replace(practiceRequest, '')
  if (!('family' in d) && !specialty.test(answer) && !diaryTopics(answer).some(t => t !== d.side)) {
    const now = observation(answer)
    if (now && checkId && (!detail || focus(now) !== d.watch)) {
      const updated = choose(memory, today, d.side, d.tags.join(' · '), dismissed, { now, single: d.single }, d.objections)
      if (updated) return { ...updated, recent: d.recent, past: d.past, pinned: d.pinned }
    }
    if (rulesOutRally(d.watch, answer, d.side)) return changePractice(d, memory, dismissed, today)
  }
  const subject = shotEvidence(q, 'question')
  if (subject) {
    if (!('family' in d) || subject.family !== d.family || subject.ambiguous || subject.avoid || subject.observed ||
        (subject.card && (!d.checkId || subject.card !== skillFromId(d.checkId)?.reference)) ||
        (d.family === 'vo' && d.checkId && !matchesMotion(d.checkId, recallScope(q)))) return
  } else if (groups(q).length || diaryTopics(q).length || /下网|出界|落点|打框|失误/.test(q)) return
  // Both “今天练什么” and “二发还要继续吗” ask for a new decision. A fresh observation or reaction above wins.
  if (!result && matchingNote(d, memory, today, 'update', checkId))
    return reselect(d, memory, today, dismissed, asksToContinue.test(q))
  if (!checkId) return d.hold ? { ...d } : undefined
  if ('family' in d) return resumeSkill(d, today, memory.recall, dismissed, result, detail ? shotEvidence(detail, 'question') : undefined)
  const progress = progressFor(memory.recall, checkId, d.tags, today)
  if (result === '没帮助' || result === '纠正' || result === '暂时停用' ||
      dismissedCards(dismissed, d.tags.join(' · ')).has(checkId) ||
      progress?.kind === 'switch' || progress?.kind === 'veto' || progress?.kind === 'pause') {
    const next = changePractice(d, memory, dismissed, today) ?? pauseOffer(d, '先不重复这两组。哪一球打起来反而最顺？')
    return result === '没帮助' ? { ...next, declined: checkId } : next
  }
  return { ...d, at: today, following: true, progress }
}

// “我一周打几次？之前的二发练法还用吗？” needs both answers, but only the latter selects a drill.
function factAndPractice(text: string) {
  const split = text.search(/[?？]/)
  if (split < 0) return
  const next = text.slice(split + 1).trim()
  if (!asksToContinue.test(next) && !asksToPractise.test(next)) return
  const first = text.slice(0, split + 1)
  const fact = personalQuestion([], first)
  if (fact?.kind === 'facts' && !fact.coach) return { first, next }
}

// One local decision before either the built-in or connected coach. No model can read this view.
export function decidePractice(memory: CourtMemory | undefined, today: string, history: ChatLine[], question: string,
  dismissed: Dismissal[] = [], limited = false): PracticeDecision | undefined {
  const raw = question.replace(/\s/g, '')
  if (!memory || /怎么练的|怎么练过/.test(raw) || quiet(raw) || chatPause(history, question) || decline.test(raw) ||
      reported(raw) || otherPlayer(raw) || noCourt(raw) || privateLookup(raw)) return
  const q = normalizedSituation(factAndPractice(raw)?.next ?? raw)
  const limit = lessonLimit(raw)
  if ((limit && limit !== 'review') || safety(memory.condition ?? '') ||
      (!/有场地|在球场|上场/.test(q) && (limited || noCourt(memory.condition ?? '')))) return
  const previous = adjacentOffer(history)
  if (previous && 'family' in previous.d && previous.d.confirmServe) {
    const clarified = answerServeOrder(previous.d, q, today, memory.recall, dismissed)
    if (clarified) return practiceReply(previous.d, memory, '') ? issued(clarified, memory, previous.d) : pauseOffer(previous.d, changedNotes)
  }
  const mixed = previous && scopedReaction(memory, today, history, q, dismissed)
  if (mixed) return mixed
  const continuing = asksToContinue.test(q)
  const plan = planFollowUp.test(q)
  const switching = settingFollowUp.test(q.replace(/^我?不是(?:说|问)(?:脚步|引拍|转肩)[，,。]/, ''))
  // Listing sets is not permission to keep using the last one. A clear contrast can still identify a new target.
  if ((continuing || switching) && multipleSets(q)) {
    const shift = splitSetting(q)
    if (shift && !multipleSets(shift.current))
      return selectPractice(memory, today, history, q, dismissed, previous?.d.pinned ? previous.d : undefined)
    return previous && pauseOffer(previous.d, '不同盘的反馈分开看。你想先看哪一盘？')
  }
  const refresh = previous && !previous.d.pinned && (plan || continuing && !diaryTopics(q).length) &&
    (!recentOn(previous.d.at, today) || (previous.d.declined && previous.d.hold))
  if (previous && (switching || refresh)) {
    const { d } = previous
    if (!practiceReply(d, memory, '')) return pauseOffer(d, changedNotes)
    return reselect(d, memory, today, dismissed, continuing, switching ? practiceTags(q) : undefined)
  }
  const answer = previous && !('family' in previous.d) && !specialty.test(q) &&
    ((previous.d.watch === 'feet' && observation(q.replace(practiceRequest, '')) === 'adjust') ||
      (asksToPractise.test(q) && rulesOut(previous.d, q)))
  if (previous && q.length <= 54 && (continuing || plan || answer || (asksToPractise.test(q) && rejectsOffer(q)))) {
    const next = continueOffer(memory, today, previous, q, dismissed)
    if (next) return issued(next, memory, previous.d)
  }
  if (!continuing && !plan && !asksToPractise.test(q) && !/想练练|练啥|怎么(?:分工|分[？?]?$|办|调整|改)/.test(q)) return
  return selectPractice(memory, today, history, q, dismissed)
}

function selectPractice(memory: CourtMemory, today: string, history: ChatLine[], input: string, dismissed: Dismissal[],
  pinned?: PracticeDecision, range?: PracticeDecision['range'], current?: RallyDecision['now']): PracticeDecision | undefined {
  const shift = splitSetting(input)
  const q = shift?.current ?? input
  const continuing = asksToContinue.test(input)
  const prior = planFollowUp.test(input) ? previousDiaryQuery(history) : undefined
  if (prior && (prior.coach || prior.tags.length !== 1)) return
  const explicit = !!prior || /笔记|日记|记录/.test(input)
  const request = continuing ? q.replace(/^(?:之前|以前)的/, '') : q
  const when = prior?.when ?? (explicit ? input : request.replace(/今天|今日/g, '').replace(/(?:之前|以前)(?=练)/g, ''))
  const pair = comparison.exec(when)
  const window = pair ? undefined : range ?? diaryWindow(when, today)
  if (!pair && !window) return
  function selected(d?: PracticeDecision) {
    if (!d) return
    if (window?.fixed) d.range = window.last && d.recent
      ? { ...window, start: d.recent.date, end: d.recent.date } : window
    return issued(d, memory)
  }
  const ids = prior?.calendarIds ?? history.at(-1)?.calendarIds
  const inRange = (n: Note) => pinned ? n.id === pinned.recent?.id || n.id === pinned.past?.id
    : n.date <= today && (window ? n.date >= window.start && n.date <= window.end
    : pair!.slice(1, 3).includes(n.date))
  const validPair = (rows: Note[]) => !pair || (new Set(rows.map(n => n.id)).size === 2 &&
    pair.slice(1, 3).every(day => rows.some(n => n.date === day)) &&
    (!ids || ids.length === 2 && ids.every((id, i) => rows.some(n => n.id === id && n.date === pair[i + 1]))))
  const scope = prior?.subject ?? prior?.when ?? q
  const skill = shotEvidence(scope, 'question')
  if (skill) {
    if (instructed(memory, skill.family)) return
    const rows = memory.notes.sorted.filter((n): n is SkillNote => 'family' in n && n.family === skill.family && inRange(n))
    if (!validPair(rows)) return
    const decision = decideSkill(skill, scope, today, window?.last ? rows.filter(n => n.date === rows[0].date) : rows,
      memory.recall, dismissed, explicit || !!pinned, !!prior, shift?.from)
    // The user selected both records. Losing either must invalidate even a brief follow-up.
    if ((pair || pinned) && decision) {
      const recent = decision.recent ?? rows[0]
      return selected({ ...decision, recent, past: rows.find(r => r.id !== recent.id), pinned: true })
    }
    return selected(decision)
  }
  const [side, other] = prior?.tags ?? diaryTopics(q)
  if (specialty.test(q) || other || (side !== '正手' && side !== '反手') || instructed(memory, side)) return
  const statement = q.replace(practiceRequest, '')
  const now = current ?? observation(statement)
  const tags = practiceTags(situation(scope))
  const issue = late.test(statement) || rejectsMethod(statement)
  if (!explicit && !continuing && !now && !tags.some(isSet) && !(shift && issue)) return
  const grip = /单手?反/.test(scope) ? '单反' : /双手?反/.test(scope) ? '双反' : memory.recall.facts.backhand
  const single = side === '反手' && grip === '单反'
  if (withdrawal.test(statement)) return { at: today, side, watch: 'pace', tags, similar: false,
    hold: '好，先不沿用之前的判断。现在还有哪一球让你觉得不顺？' }
  const rows = memory.notes.sorted.filter((n): n is RallyNote => 'side' in n && n.side === side && inRange(n) &&
    !(n.grip && grip && n.grip !== grip))
  if (!validPair(rows)) return
  const specific = tags.filter(t => isSet(t) || ['快球', '慢球', '对拉', '喂球'].includes(t))
  const compatible = rows.filter(n => !differentSituation(n.tags, tags) && specific.every(t => n.tags.includes(t)))
  const recent = compatible[0]
  const objections = compatible.filter(n => n.unsuitable && (!window?.last || n.date === rows[0].date) &&
    (now || !recent.grip || !n.grip || n.grip === recent.grip))
  if (now || (shift?.from && rejectsMethod(statement)))
    return selected(choose(memory, today, side, q, dismissed, { now, single, from: shift?.from }, objections))
  if (!recent) {
    if (shift && issue) return choose(memory, today, side, q, dismissed, { single, from: shift.from })
    if (continuing && !explicit && !pinned && !dateScope(when)?.period)
      return previousRally(memory, today, side, tags, dismissed, single)
    return
  }
  if ((!recent.fact && !recent.struggle && !recent.lost) || (window?.last && rows[0].date !== recent.date)) return
  // A same-day tie has no chronological winner. Identical synced copies aren't additional votes.
  if (memory.notes.ambiguous.has(dayKey(recent)) || compatible.some(n =>
    n.id !== recent.id && n.date === recent.date && dayKey(n) !== dayKey(recent))) return
  const older = !window?.last && !recent.from && (explicit ? compatible : rows).find(n => n.date < recent.date &&
    (n.withdrawn || (n.fact && focus(n.fact) !== focus(recent.fact))))
  const past = pair || pinned ? rows.find(n => n.id !== recent.id)
    : older && !older.withdrawn && !memory.notes.ambiguous.has(dayKey(older)) ? older : undefined
  return selected(choose(memory, today, side, scope, dismissed, {
    recent, past, single: single || recent.grip === '单反', from: shift?.from, following: !!prior, pinned: !!pair || !!pinned,
  }, objections))
}

export function rulesOut(d: PracticeDecision, q: string) {
  q = splitSetting(q)?.current ?? q
  if (differentSituation(d.tags, practiceTags(q))) return false
  if ('family' in d) {
    const last = d.checkId && skillFromId(d.checkId)
    const correction = shotEvidence(q, 'question')
    return !!last && !!correction?.avoid?.includes(last.reference)
  }
  return rulesOutRally(d.watch, q, d.side)
}

function rulesOutRally(watch: Watch, q: string, side: Side) {
  if (reported(q) || otherPlayer(q) || /如果|假如|是不是|是否|不确定|吗[？?]?$/.test(q)) return false
  if (diaryTopics(q).some(t => t !== side)) return false
  if (watch === 'prep') return rejectsLatePrep(q) || notPrep.test(q)
  return (watch === 'feet' || watch === 'adjust') && notFeet.test(q)
}

// A player can keep ratings after removing a note. Resume only a known, unambiguous exercise.
function previousRally(memory: CourtMemory, today: string, side: Side, tags: string[], dismissed: Dismissal[], single: boolean) {
  const preparation = !single && rallyCheck(side, 'prep').reference
  const candidates = memory.recall.ratings.filter(r => r.tags.includes(side) && recentOn(r.at, today) &&
    tags.every(t => r.tags.includes(t)) && (savedCheck(r.card)?.topic === side || r.card === preparation))
  const last = candidates[0]
  if (!last || candidates.some(r => r.at === last.at && r.series !== last.series)) return
  const watch = last.card === preparation ? 'prep' : last.card.split('-watch-')[1] as Watch
  const progress = last.card === preparation ? progressFor(memory.recall, last.card, last.tags, today) : undefined
  return choose(memory, today, side, last.tags.join(' · '), dismissed, { single, watch, progress })
}

function choose(memory: CourtMemory, today: string, side: Side, q: string, dismissed: Dismissal[],
  options: Pick<RallyDecision, 'now' | 'recent' | 'past' | 'single' | 'from' | 'following' | 'pinned' | 'progress'> & { watch?: Watch },
  notes?: RallyNote[]): RallyDecision | undefined {
  const { now, recent, watch = focus(now ?? recent?.fact) } = options
  // Keep only known tags from the matching situation, never the older contrast or the diary text.
  const tags = practiceTags(`${side} ${situation(q)} ${recent?.tags.join(' ') ?? ''}`)
  const blocked = exclusions(memory, tags, dismissed)
  const check = rallyCheck(side, watch)
  const progress = progressFor(memory.recall, check.id, tags, today) ?? options.progress
  const declined = !options.from && rejectsMethod(q)
  const other = rallyCheck(side, 'contrast').id
  const objections = openObjections(notes, tags, [check.id, progress],
    [other, notes?.length ? progressFor(memory.recall, other, tags, today) : undefined])
  const unnamed = recent?.lost && !recent.unsuitable && !recent.fact && progress && (progress.days.at(-1) ?? '') <= recent.date
  const disputed = unnamed ? recent : objections?.find(n => n.unsuitable === check.id)
  const held = !!recent?.withdrawn || declined || disputed || blocked.has(check.id) || (!!check.reference && blocked.has(check.reference)) ||
    rulesOutRally(watch, q, side) || progress?.kind === 'switch' || progress?.kind === 'veto' || progress?.kind === 'pause'
  const similar = !!recent?.later && practiceTags(q).some(t => isSet(t) && recent.tags.includes(t))
  const choice = { ...options, at: today, side, watch, tags, objections, progress, similar }
  if (!held) return choice
  const alternative = contrastOffer(choice, memory, blocked, today)
  if (!alternative) return { ...choice, progress: undefined, hold: '这两组先放下。哪一球打起来反而最顺？' }
  const loss = progress?.kind === 'switch' ? progress : undefined
  const since = disputed?.date ?? loss?.days[0] ?? ''
  return { ...alternative, declined: declined && progress ? check.id : undefined,
    progress: (alternative.progress?.days.at(-1) ?? '') > since ? alternative.progress : loss }
}

function exclusions(memory: CourtMemory, tags: string[], dismissed: Dismissal[]) {
  const context = `${tags.join(' · ')} 脚步`
  const blocked = selectRecall(memory.recall, [], context).blocked
  for (const card of dismissedCards(dismissed, context)) blocked.add(card)
  return blocked
}

// A different check has its own trial history, including its own veto.
function contrastOffer(d: RallyDecision, memory: CourtMemory, blocked: Set<string>, today: string): RallyDecision | undefined {
  const other = rallyCheck(d.side, 'contrast').id
  if (d.watch === 'contrast' || blocked.has(other) || d.objections?.some(n => n.unsuitable === other)) return
  const progress = progressFor(memory.recall, other, d.tags, today)
  if (progress?.kind === 'switch' || progress?.kind === 'veto' || progress?.kind === 'pause') return
  return { ...d, at: today, watch: 'contrast', progress }
}

export function changePractice(d: PracticeDecision, memory: CourtMemory, dismissed: Dismissal[], today = d.at): PracticeDecision | undefined {
  if (!practiceReply(d, memory, '')?.check) return
  const next = 'family' in d ? differentExercise({ ...d, at: today }, memory.recall, dismissed)
    : contrastOffer(d, memory, exclusions(memory, d.tags, dismissed), today)
  return next && issued(next, memory, d)
}

function describe(n: RallyNote, today: string) {
  const day = dateOf(n.date, today)
  const game = n.kind === '比赛' && n.tags.includes('比赛')
  const when = n.tags.find(isSet)
  const where = n.from ? `${day}你说，${n.from}还行。${settingLabel(n.tags)}，` :
    (game ? `${day}那场比赛，` : `${day}你提到，`) + (when ?? '')
  const speed = n.same ? '来球速度差不多，' : !n.from && n.tags.includes('快球')
    ? (n.tags.includes('对拉') ? '快球对拉时' : '接快球时') : ''
  if (n.fact === 'feet') return where + speed + '先乱的是脚步。'
  if (n.fact === 'adjust') return where + '球落地时你还在找位置。'
  if (n.fact === 'racket') return where + speed + '拍子还没带到后面。'
  if (n.fact === 'prep') return where + speed + '准备动作慢了半拍。'
  if (n.lost && !n.struggle) return where + '原来的办法不太管用了。'
  return where + n.side + (n.faded ? '的状态又回到了从前。' : '又有点跟不上了。')
}

export const changedNotes = '参考的笔记有变动。想继续的话，我们按现在的记录再看。'

// Revalidate the original references. Don't silently rewrite an old decision with a new day's evidence.
export function practiceReply(d: PracticeDecision, memory: CourtMemory | undefined, question: string) {
  if (!memory || instructed(memory, 'family' in d ? d.family : d.side) || safety(memory.condition ?? '') ||
      [d.progress, d.retrial].some(p => p && !progressStillPresent(p, memory.recall, d.tags)) ||
      [d.recent, d.past, d.recoveredFrom, ...(d.objections ?? [])].some(n => n && (!memory.notes.live.has(n) || memory.notes.ambiguous.has(dayKey(n))))) return
  const combined = factAndPractice(question)
  const fact = combined && personalReply(memory.recall, [], combined.first)
  const intro = (fact ? fact + '\n' : '') + coachEmpathy(question)
  if (d.hold) return { text: intro + d.hold, check: undefined }
  const contrast = d.declined && d.from ? `${d.from}那组可以留着。${settingLabel(d.tags)}换个办法。` : ''
  if ('family' in d) return skillReply(d, intro + contrast)
  const { recent, past, now, side, watch, at } = d
  const check = rallyCheck(side, watch)
  if (d.single && check.reference === 'bh-02') check.reference = undefined
  if (d.progress) return { text: `${intro}${feedbackLine(d.progress, at, d.tags)}\n\n${check.how}${check.check}`, check }
  if (watch === 'contrast') {
    const shift = contrast || (d.objections?.length && !d.following
      ? diaryObjection(d.objections[0], at) + '先换个试法。' : '')
    return { text: `${intro}${shift ? shift + '\n\n' : ''}${check.how}${check.check}`, check }
  }
  if (intro && recent && watch === 'feet')
    return { text: `${intro}你在 ${dateOf(recent.date, at)} 那场提到，脚步先乱了。\n\n今天先不急着改挥拍。${check.how}${check.check}`, check }
  const context = d.from ? `${d.from}和${settingLabel(d.tags)}分开看。` : now || d.following || !recent ? '' :
    (past ? describe(past, at) + '但 ' : '') + describe(recent, at)
  const judgment = watch === 'adjust' ? '' : watch === 'pace' ?
    (recent?.same || sameSpeed.test(question) ? '球速差不多，先不改动作。' : '还说不准是不是球速变了。') :
    (d.similar && past && !d.following ? '我觉得今天更像后面那场，' : '') +
    (watch === 'feet' ? '先不急着改挥拍。' : '先看引拍，不急着加快挥拍。')
  return { text: `${intro}${context}${context ? '\n\n' : ''}${judgment}${check.how}${check.check}`, check }
}

export function asksWhy(text: string) {
  const q = text.replace(/\s/g, '').replace(/[？?呢呀。]+$/, '')
  if (/^(?:那|所以)?(?:为啥|为什么)(?:今天|这次)?不(?:再|继续|接着)?(?:用|练|做)上个?月(?:的|那)[套组个招]了?$/.test(q)) return true
  if (/^(?:那|所以)?(?:为什么|为啥|怎么)(?:这次|今天)?(?:和上次|跟以前|跟上个?月)?(?:不一样|变了|又?换了)(?:练法)?$/.test(q)) return true
  return /^(?:那|所以)?[，,]?(?:为什么|为啥)(?:.{0,12}(?:这么练|这样练|这么做|这样做|这组|这个练法|这条建议|继续练|还要练|坚持|不换|要换|换练法|换个练法|上个?月的练法|先看脚步|先看引拍).{0,28})?$/.test(q)
}

function objectionWhy(d: PracticeDecision, asOf: string) {
  const n = d.objections?.[0]
  if (!n?.unsuitable || d.declined || ('family' in d ? d.immediate : d.watch !== 'contrast')) return ''
  const loss = diaryObjection(n, asOf)
  if ((d.progress?.kind === 'keep' || d.progress?.kind === 'retry') && d.progress.days[0] > n.date)
    return loss + feedbackLine(d.progress, asOf, [])
  if (d.retrial) return loss + `${dateOf(d.retrial.days[0], asOf)}你又觉得有用，但光凭这一次，我还不急着换回去。`
  const recent = d.recent
  if (!recent || recent.date <= n.date || ('now' in d && d.now)) return loss
  if ('side' in recent) return loss + describe(recent, asOf)
  return recent.observed ? loss + `${dateOf(recent.date, asOf)}你又提到，${recent.observed}。` : loss
}

export function practiceReason(d: PracticeDecision, memory: CourtMemory, question: string, asOf = d.at) {
  if (!practiceReply(d, memory, '')) return changedNotes
  if (d.hold) return d.hold
  const lastMonth = /上个?月/.test(question)
  const compare = d.from || d.recent?.from || /不一样|变了|换了/.test(question)
  const history = lastMonth || compare ? previousResult(d, memory.recall, lastMonth, asOf) : ''
  if (d.recoveredFrom && d.progress?.kind === 'keep') {
    const days = d.progress.days.map(day => dateOf(day, asOf)).join('、')
    return history + diaryObjection(d.recoveredFrom, asOf) + `不过 ${days}，同样的情况下你又觉得有用，所以今天可以接着练。`
  }
  // Old praise alone would explain the opposite decision. Say what changed, using the original source.
  const loss = d.progress?.kind === 'switch' && lastMonth && (d.progress.days[0] ?? '') > periodWindow('上月', asOf).end
    ? feedbackLine(d.progress, asOf, []) : objectionWhy(d, asOf)
  if ('family' in d) {
    const check = d.checkId && skillFromId(d.checkId)
    if (loss && check && !d.immediate) return history + loss + check.why
    const latest = history && d.recent?.observed && check && d.recent.card === check.reference &&
      d.progress?.kind !== 'switch' && !d.immediate
      ? `${dateOf(d.recent.date, asOf)}你提到，${settingLabel(d.recent.tags)}${d.recent.observed}。` : ''
    return history + latest + (skillWhy(d, !!history) ?? changedNotes)
  }
  const { watch, now, recent } = d
  if (watch === 'contrast') {
    const evidence = loss || (d.progress && d.progress.kind !== 'switch' ? feedbackLine(d.progress, asOf, []) : '')
    return history + evidence + '把快球和慢球分开试，看是不是只有快球才赶。'
  }
  let basis = ''
  if (d.progress && !savedCheck(d.progress.method)) basis = feedbackLine(d.progress, asOf, [])
  else if (!history && d.progress?.kind === 'keep') basis = '同样的情况下，这组已经有两天帮到你了。'
  else if (!now && recent) {
    if (loss) basis = loss
    else if (history && recent.fact && watch !== 'adjust')
      basis = `${dateOf(recent.date, asOf)}你说，${settingLabel(recent.tags)}${watch === 'feet' ? '先乱的是脚步' : '引拍慢了半拍'}。`
    else if (d.similar) basis = `你这次和 ${dateOf(recent.date, asOf)}那次都提到${recent.tags.find(isSet)}。`
    else if (recent.same && watch === 'feet') basis = '上回球速差不多，你却觉得脚步先乱了。'
  }
  return history + basis + (watch === 'feet'
    ? `${recent?.from && history ? `这跟${recent.from}得分开看。` : ''}今天想看看，你是不是还没站稳就得出手了。`
    : watch === 'adjust' ? '你已经发现球落地时还在找位置了。最后两步收小，比较容易在碰球前站稳。'
    : watch === 'prep' ? '如果球落地时拍子已经准备好了，就不用再催自己提早引拍。'
      : '把球速放得差不多，就能看看连续接几球以后，自己会不会越来越赶。')
}

// Different conditions can explain a change, but can never supply the votes for keeping a drill.
function previousResult(d: PracticeDecision, recall: Recall, lastMonth: boolean, asOf: string) {
  const month = periodWindow('上月', asOf)
  const check = 'family' in d ? d.checkId && skillFromId(d.checkId) : rallyCheck(d.side, d.watch)
  if (!check) return ''
  const identity = (tags: string[]) => tags.filter(t => isSide(t) || ['单打', '双打', '一发', '二发'].includes(t)).join()
  const target = identity(d.tags)
  const motion = recallScope(subjectOf(d))
  // Most recent relevant result first, not the first result that confirms today's choice.
  const prior = recall.ratings.filter(r => {
    if (!r.at || r.at > asOf || identity(r.tags) !== target) return false
    if (lastMonth ? r.at < month.start || r.at > month.end :
      !recentOn(r.at, d.at) || !differentSituation(r.tags, d.tags) || r.result !== '有帮助') return false
    return 'family' in d ? r.card.startsWith(d.family + '-') && matchesMotion(r.card, motion)
      : savedCheck(r.card)?.topic === d.side || r.card === (d.side === '正手' ? 'fh-05' : 'bh-02')
  })
  const related = prior.find(r => r.at <= d.at)
  if (!related && prior.length) return `${dateOf(prior[0].at, asOf)}的反馈是在这条建议之后记的，当时还不能用它来判断。`
  if (!related) return lastMonth ? '上个月那组练完怎么样，我没看到记录。' : ''
  if (prior.some(r => r.at === related.at && r.series !== related.series))
    return '那天记了不止一组，我还不确定你指的是哪一组。'
  const same = related.card === check.id && appliesTo(related.tags, d.tags) && matchesConditions(related.tags, d.tags)
  if (same && !d.recoveredFrom && related.result === '有帮助' && d.progress?.method === check.id &&
      (d.progress.kind === 'keep' || d.progress.kind === 'retry'))
    return `${dateOf(related.at, asOf)}你给这组记的是「有帮助」。这次其实是接着练。`
  const cue = savedCheck(related.card)?.cue ?? ('family' in d ? '技术卡里的练习' : '提前准备')
  const context = settingLabel(related.tags)
  const during = context === '平时练习' ? '平时' : context && context + '时'
  const recorded = recall.hints.find(h => h.series === related.series && h.kind === 'helpful')
  const days = related.result === '有帮助' && recorded?.kind === 'helpful'
    ? recorded.days.filter(day => day <= related.at && (!lastMonth || day >= month.start)).slice(-2) : []
  const when = (days.length ? days : [related.at]).map(day => dateOf(day, asOf)).join('、')
  const exercise = related.card.endsWith('-watch-prep') ? '留意引拍时间' :
    related.card.endsWith('-watch-feet') ? '留意自己的站位' : `练「${cue}」`
  return related.result === '有帮助'
    ? `${when}，你${days.length > 1 ? '都' : ''}说${during}${exercise}有帮助。`
    : `${when}，${context ? context + '时的' : ''}「${cue}」那组你记的是「${related.result}」。`
}
