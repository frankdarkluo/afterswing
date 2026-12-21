import { dismissedCards, type Dismissal } from '../coaching/library.ts'
import { savedCheck } from '../coaching/rallyCheck.ts'
import { skillCheck, skillFromId } from '../coaching/skillChecks.ts'
import { appliesTo, coversSet, differentSituation, isSet, isSide, matchesConditions, practiceTags, recentOn } from '../feedback/context.mjs'
import { practiceTrend, type PracticeTrend } from '../feedback/practiceTrend.ts'
import { serveOrderQuestion } from '../feedback/intent.mjs'
import type { Training } from '../training/training.ts'
import { dateOf } from '../training/dates.ts'
import { asksToContinue } from './diaryWindow.ts'
import type { Turn } from './personal.ts'
import { matchesMotion, recallScope } from './personalQuestions.ts'
import { namedSkill, openObjections, rejectsMethod, settingLabel } from './practiceEvidence.ts'
import type { Recall } from './recall.ts'
import type { Family, shotEvidence } from './shotEvidence.ts'

type Signal = NonNullable<ReturnType<typeof shotEvidence>>
export type SkillNote = Signal & Pick<Training, 'id' | 'date' | 'kind'> & { tags: string[]; from?: string; unsuitable?: string }
export type Progress = PracticeTrend & { method: string }
export type SkillDecision = {
  family: Family
  at: string
  tags: string[]
  recent?: SkillNote
  past?: SkillNote
  objections?: SkillNote[]
  pinned?: boolean
  from?: string
  following?: boolean
  continuing?: boolean
  confirmServe?: boolean
  progress?: Progress
  immediate?: Turn['result']
  declined?: string
  resumeContext?: boolean
  // No action or feedback target when the only applicable exercises were withdrawn.
  checkId?: string
  hold?: string
}

export function progressFor(recall: Recall, method: string, tags: string[], today: string): Progress | undefined {
  const trend = practiceTrend(recall, method, tags, today)
  if (trend) return { ...trend, method }
}

// A receipt can add a new vote while this earlier explanation is open. Recheck the
// days actually used, rather than re-ranking and inventing a reason after the fact.
export function progressStillPresent(p: Progress, recall: Recall, tags: string[]) {
  const result = { keep: '有帮助', retry: '有帮助', switch: '没帮助', skipped: '没做', uncertain: '还不确定' } as const
  if (p.kind === 'veto' || p.kind === 'pause') return recall.changes.some(c => c.card === p.method &&
    appliesTo(c.tags, tags) && c.permanent === (p.kind === 'veto') && c.at === (p.days[0] ?? ''))
  const answer = result[p.kind]
  const votes = recall.ratings.filter(r => r.card === p.method && r.result === answer && appliesTo(r.tags, tags) &&
    (answer === '没帮助' ? coversSet(r.tags, tags) : matchesConditions(r.tags, tags)))
  return votes.some(v => v.at === (p.days[0] ?? '') && (p.kind !== 'keep' ||
    votes.some(r => r.series === v.series && r.at === p.days[1])))
}

const held = (p?: Progress) => p?.kind === 'veto' || p?.kind === 'pause'
const helpful = (p?: Progress) => p?.kind === 'keep' || p?.kind === 'retry'
const strength = (p?: Progress) => !p ? 0 : p.kind === 'keep' ? 3 : helpful(p) ? 2 : 1

// Bare symptoms can go straight to the public library. Keep a private correction
// effective there too, without publishing the reason or treating a loss as a veto.
export function heldReferences(recall: Recall): Dismissal[] {
  return recall.hints.flatMap<Dismissal>(h => {
    // Set-specific outcomes never go to a connected model, even with summary sharing on.
    if (h.kind !== 'helpful' && h.tags.some(isSet) && !savedCheck(h.card))
      return [{ card: h.card, tags: h.tags, ineffective: h.kind === 'ineffective' }]
    const check = h.kind === 'corrected' && skillFromId(h.card)
    return check ? [{ card: check.reference, tags: h.tags }] : []
  })
}

// Only explicit saved ratings are evidence of an effect. A diary can change
// the target, but never counts as a win or a failed attempt.
function selectExercise(d: SkillDecision, reference: string, recall: Recall, dismissed: Dismissal[],
  options: { requireHistory?: boolean; replace?: string; resume?: string; refusal?: string; notes?: SkillNote[] } = {}): SkillDecision | undefined {
  const first = skillCheck(reference)
  const other = skillCheck(reference, true)
  if (!first || !other) return
  const blocked = dismissedCards(dismissed, d.tags.join(' · '))
  const status = (id: string) => progressFor(recall, id, d.tags, d.at)
  const a = status(first.id), b = status(other.id)
  // A public card's own feedback stays on its existing path unless we have a personal check to offer.
  if (options.requireHistory && !options.refusal && !a && !b && !blocked.has(first.id) && !blocked.has(other.id)) return
  const publicResult = status(reference)
  const veto = [publicResult, a, b].find(held)
  if (veto || blocked.has(reference)) {
    return { ...d, progress: veto, hold: veto?.kind === 'pause'
      ? '这组你暂时不想练，先放一放。现在最想解决的是哪一球？'
      : '之前的判断先放下。能说说刚才那一球，你实际看到了什么吗？' }
  }
  // Spoken objections outrank past votes, but are not themselves saved ratings.
  // Don't guess between two plausible drills if the player didn't identify one.
  let replace = options.replace
  if (options.refusal) {
    replace = namedSkill(reference, options.refusal) ?? (helpful(a) !== helpful(b) ? helpful(a) ? first.id : other.id : undefined)
    if (!replace) return { ...d, hold: '先不重复那组。你试过的具体是哪种练法？' }
    d = { ...d, declined: replace, immediate: '没帮助' }
  }
  // A dated, named objection can change today's choice without becoming a vote.
  const objections = openObjections(options.notes ?? d.objections, d.tags, [first.id, a], [other.id, b])
  const blockedByNote = (id: string) => objections?.some(n => n.unsuitable === id)
  const skipFirst = replace === first.id || blockedByNote(first.id) || blocked.has(first.id) || a?.kind === 'switch' ||
    (publicResult?.kind === 'switch' && !helpful(a))
  const skipOther = replace === other.id || blockedByNote(other.id) || blocked.has(other.id) || b?.kind === 'switch'
  if (skipFirst && skipOther) return { ...d, objections, hold: '这两组都先放下。回想一下，哪一球打起来反而最顺？' }
  const preferOther = options.resume ? options.resume === other.id : strength(b) > strength(a) || (strength(b) === strength(a) &&
    (b?.days.at(-1) ?? '') > (a?.days.at(-1) ?? ''))
  const useOther = skipFirst || (!skipOther && preferOther)
  const selected = useOther ? b : a
  const previous = useOther ? a : b
  const loss = previous?.kind === 'switch' ? previous : publicResult?.kind === 'switch' ? publicResult : undefined
  const progress = loss && (!selected || (loss.days[0] ?? '') >= (selected.days.at(-1) ?? '')) ? loss : selected ?? publicResult
  return { ...d, objections, checkId: useOther ? other.id : first.id, progress: replace ? undefined : progress }
}

export function differentExercise(d: SkillDecision, recall: Recall, dismissed: Dismissal[]) {
  const last = d.checkId && skillFromId(d.checkId)
  if (!last) return
  const { family, at, tags, recent, past, pinned, objections } = d
  return selectExercise({ family, at, tags, recent, past, pinned, objections, following: true }, last.reference, recall, dismissed, { replace: last.id })
}

// A just-spoken result can guide this conversation, but is never a dated vote.
export function resumeSkill(d: SkillDecision, today: string, recall: Recall, dismissed: Dismissal[], reaction?: string, update?: Signal) {
  const last = d.checkId && skillFromId(d.checkId)
  if (!last) return
  const { family, tags, recent, past, pinned, objections } = d
  const base = { family, tags, recent, past, pinned, objections, at: today, following: true, continuing: true }
  if (update?.family === family && update.observed && update.card && update.card !== last.reference)
    return selectExercise({ ...base, continuing: false }, update.card, recall, dismissed)
  if (reaction === '纠正' && update?.avoid?.includes(last.reference))
    return { ...base, hold: family === 'sv' ? '先不练刚才那组。你最想重来的那次发球，最后落在哪儿？'
      : '先不练刚才那组。上次打球时，哪一球你最想重来？' }
  if (reaction === '纠正') return { ...base, hold: '先不沿用刚才的建议。那一球跟我想的有什么不同？' }
  if (reaction === '暂时停用') return { ...base, hold: '这组先放一放。等条件合适再说。' }
  const next = selectExercise(base, last.reference, recall, dismissed, {
    resume: last.id, replace: reaction === '没帮助' ? last.id : undefined,
  })
  if (!next?.checkId) return next
  if (reaction === '没帮助') {
    next.immediate = reaction
    next.declined = last.id
  } else if (next.checkId === last.id && !helpful(next.progress)) {
    if (reaction === '有帮助' || reaction === '没做' || reaction === '还不确定') next.immediate = reaction
    else if (!next.progress) next.immediate = d.immediate
  }
  return next
}

// A disambiguation belongs to this chat only. Keep the original note reference live.
export function answerServeOrder(d: SkillDecision, q: string, today: string, recall: Recall, dismissed: Dismissal[]) {
  const answer = q.replace(/[，,。！!]/g, '').replace(/^(?:对|是的|我说的|指的|就是)/, '')
  const { recent, past, pinned } = d
  if (!recent?.serveOrder) return
  const base = { family: d.family, at: today, recent, past, pinned, tags: recent.tags, following: true }
  if (/^是?(?:同一分(?:里)?的?|一发没进(?:后|之后)的?)?(?:二发|前者|第一个)(?:没错|怎么练[？?]?)?$/.test(answer))
    return selectExercise({ ...base, tags: practiceTags(['二发', ...recent.tags].join(' · ')) }, 'sv-20', recall, dismissed)
  if (/^(?:不是(?:二发)?|后者|第二个|(?:是|就是)?(?:连续)?练(?:习)?发球时?的?第二个球)$/.test(answer))
    return { ...base, hold: '明白了，先不按二发判断。连着发两球时，两次抛球的位置一样吗？' }
  if (/^(?:是的?|对|没错|不确定|说不清|不记得|不知道)$/.test(q.replace(/[，,。！!]/g, '')))
    return { ...base, hold: '先不猜是哪种发球。下次只留意一下，是不是一发没进以后才会收着挥。' }
}

// A question about *this* serve or side cannot borrow the other side's result.
const required = (tag: string) => isSide(tag) || isSet(tag) || ['一发', '二发', '单打', '双打'].includes(tag)
function previousCard(recall: Recall, query: Signal, tags: string[], today: string,
  motion: ReturnType<typeof recallScope>, continuing: boolean) {
  const ref = (id: string) => skillFromId(id)?.reference ?? id
  const matches = recall.ratings.filter(r => r.card.startsWith(query.family + '-') && recentOn(r.at, today)
    && (!query.card || ref(r.card) === query.card) && (query.family !== 'vo' || matchesMotion(r.card, motion))
    && tags.filter(required).every(t => r.tags.includes(t)) && !differentSituation(tags, r.tags)
    && (r.tags.every(t => tags.includes(t)) || (continuing && tags.every(t => r.tags.includes(t)))))
  const last = matches[0]
  if (!last) return
  // A tie on two different strokes or conditions isn't a chronological winner.
  if (matches.some(r => r.at === last.at && (ref(r.card) !== ref(last.card) || r.tags.join() !== last.tags.join()))) return
  return { reference: ref(last.card), tags: last.tags }
}

export function decideSkill(
  query: Signal, scope: string, today: string, notes: SkillNote[], recall: Recall,
  dismissed: Dismissal[], explicit: boolean, following: boolean, from?: string,
): SkillDecision | undefined {
  const { family } = query
  const target = practiceTags(scope.replace(/训练(?:日记|笔记|记录)|练习(?=记录|笔记|反馈)|比赛策略/g, ''))
  const continuation = asksToContinue.test(scope)
  const base = { family, at: today, tags: target, following, continuing: continuation, from }
  if (query.ambiguous) return
  if (!query.card && query.avoid?.length) return { ...base, hold: '好，不按之前那一点练了。这次你先注意到的是什么？' }
  const motion = recallScope(scope)
  const compatible = notes.filter(n => !differentSituation(n.tags, target) &&
    target.filter(required).every(t => n.tags.includes(t) || (t === '二发' && n.serveOrder && explicit)) &&
    (!n.card || family !== 'vo' || matchesMotion(n.card, motion)))
  const latest = compatible[0]
  const conflict = latest && compatible.some(n => n.id !== latest.id && n.date === latest.date &&
    (n.card !== latest.card || n.observed !== latest.observed || n.unsuitable !== latest.unsuitable || n.tags.join() !== latest.tags.join()))
  if (!conflict && latest?.serveOrder && explicit && !query.card)
    return { ...base, tags: latest.tags, recent: latest, confirmServe: true,
      hold: dateOf(latest.date, today) + serveOrderQuestion }
  if ((!query.card && (conflict || latest?.ambiguous || latest?.avoid?.length && !latest.card)) ||
      (query.card && !query.observed && latest?.avoid?.includes(query.card)))
    return { ...base, hold: '我还拿不准这次该练哪一点。能说说最近最想重来的一球吗？' }
  const recent = !conflict && latest?.observed && (!query.card || query.card === latest.card) ? latest : undefined
  const saved = !explicit && !recent && (continuation || !query.card)
    ? previousCard(recall, query, target, today, motion, continuation) : undefined
  const reference = query.card ?? recent?.card ?? saved?.reference
  if (!reference) {
    if (rejectsMethod(scope)) return { ...base, hold: '先不重复那组。你试过的具体是哪种练法？' }
    if (continuation) return { ...base, hold: '还没找到能对上的反馈。上次试的是哪一组，练完感觉怎么样？' }
    if (family === 'tc' && !explicit) return { ...base, hold: '想先看哪一分？比如被拉开时怎么守，还是相持时什么时候变线？' }
    return
  }
  if (explicit && !recent && !query.observed) return
  const tags = practiceTags([...target, ...(recent?.tags ?? saved?.tags ?? [])].join(' · '))
  const resumeContext = !!saved && tags.some(t => !target.includes(t))
  const past = !following && recent && !query.observed && compatible.find(n => n.date < recent.date &&
    n.observed && n.card !== reference && !differentSituation(n.tags, tags) &&
    !(family === 'vo' && [n.card, reference].some(id => id === 'vo-06' || id === 'vo-07')) &&
    n.tags.filter(required).join() === recent.tags.filter(required).join())
  const requireHistory = !recent && !continuation && !(query.observed && (compatible.length || from)) &&
    family !== 'tc' && reference !== 'dr-05'
  const refusal = rejectsMethod(scope) ? scope : undefined
  return selectExercise({ ...base, recent, past: past || undefined, tags, resumeContext }, reference, recall, dismissed,
    { requireHistory, refusal, notes: compatible })
}

export function feedbackLine(p: Progress, today: string, tags: string[]) {
  const setting = settingLabel(tags)
  const scope = setting ? `${setting}的话，` : ''
  const days = p.days.map(day => dateOf(day, today)).join('、')
  const check = savedCheck(p.method)
  // A short on-device observation never inherits credit for the complete card drill.
  const publicCard = !check
  const cue = check ? `「${check.cue}」` : '技术卡里的练习'
  switch (p.kind) {
    case 'keep': return `${scope}${days}，你都觉得${cue}有帮助。${publicCard ? '这次保留那个重点，先试个短版。' : '这次先不换练法。'}`
    case 'retry': return `${scope}${days}你觉得${cue}有帮助。${publicCard ? '沿着这个方向试几球。' : '今天再试一次，看看感觉还在不在。'}`
    case 'switch': return `${scope}${days ? days + '你说' : '你说过'}${cue}没帮上忙。这次换个办法。`
    case 'uncertain': return scope + '上次你还拿不准效果。先别急着换。'
    case 'skipped': return scope + '上次还没试过，不用急着换。'
    case 'veto': return '你已经纠正过这条建议了。'
    case 'pause': return '这组你说过暂时不适用。'
  }
}

const justNow = {
  有帮助: '刚才这组有帮助，先照样再试一次。',
  没帮助: '刚才那组没帮上忙。这次换个办法。',
  还不确定: '效果还说不准。先照原样再试一组。',
  没做: '还没试过，先不用换。',
}

export function diaryObjection(n: Pick<SkillNote, 'date' | 'tags' | 'unsuitable'>, today: string) {
  const prior = n.unsuitable && savedCheck(n.unsuitable)
  if (!prior) return ''
  const setting = settingLabel(n.tags)
  return `${dateOf(n.date, today)}你说，${setting ? setting + '时' : ''}「${prior.cue}」没帮上忙。`
}

export function skillReply(d: SkillDecision, intro: string) {
  const check = d.checkId && skillFromId(d.checkId)
  if (!check) return { text: intro + d.hold, check: undefined }
  const { recent, past, progress, at } = d
  const note = (n: SkillNote) => {
    const side = n.tags.find(isSide)
    const prefix = side && /^(?:截击|截放|半截击|放小球)/.test(n.observed ?? '') ? side : ''
    const where = n.from || n.tags.some(isSet) ? settingLabel(n.tags) : ''
    return diaryObjection(n, at) || `${dateOf(n.date, at)}你提到，${where}${prefix}${n.observed}。`
  }
  const objection = d.objections?.[0]
  const opening = d.immediate ? justNow[d.immediate] : progress ? feedbackLine(progress, at, d.resumeContext ? [] : d.tags) : d.following ? ''
    : objection ? diaryObjection(objection, at) + '这次换个办法。'
    : recent ? (past && !intro ? note(past) + '不过 ' : '') + note(recent) : ''
  const unknown = d.continuing && !progress && !d.immediate && !objection ? '还没看到这组练完的反馈，先试一轮再决定要不要换。' : ''
  const scope = d.resumeContext ? [settingLabel(d.tags), ...d.tags.filter(t => isSide(t) || t === '一发' || t === '二发')].filter(Boolean) : []
  const from = d.from || recent?.from
  const contrast = from && !d.following && !progress && !recent ? `${from}和${settingLabel(d.tags)}分开看。` : ''
  const lead = intro + contrast + (scope.length ? `如果还是${scope.join('的')}，` : '') + opening + unknown
  return { text: (lead ? lead + '\n\n' : '') + check.how + check.check, check }
}

export function skillWhy(d: SkillDecision, comparing = false) {
  const check = d.checkId && skillFromId(d.checkId)
  if (!check) return d.hold
  if (d.immediate === '没帮助') return '你刚说这招没帮上忙，先按这次的感受换一组。' + check.why
  if (comparing && !d.immediate && (!d.progress || helpful(d.progress))) return check.why
  const kind = d.immediate === '有帮助' ? 'retry' :
    d.immediate ? 'uncertain' : d.progress?.kind
  const basis = !d.immediate && helpful(d.progress) && d.progress?.method !== check.id
    ? '之前有用的是技术卡里的练习，今天这组短练的效果要分开看。'
    : kind === 'keep' ? '两天都帮到了你，先照原样练，看看换一天还管不管用。'
    : kind === 'retry' ? '只试出一次好感觉，还不能说每次都适合。'
    : kind === 'switch' ? '上次的反馈让我换了练法，不是说你练错了。'
    : kind === 'uncertain' || kind === 'skipped' ? '还不知道这组管不管用，不急着把它排除。'
    : d.recent && d.past && d.recent.card !== d.past.card ? '这两次说的是不同的事，我先按你最近看到的情况来。' : ''
  return basis + check.why
}
