import { z } from 'zod'
import { dismissedCards, type Dismissal } from '../coaching/library.ts'
import { isUncuedPlan, outcomeMatchesPlan, trainingOutcome, trainingPlan, type TrainingOutcome, type TrainingPlan } from '../coaching/trainingPlan.ts'
import { visualCards, visualReviewSchema } from '../coaching/visualReview.ts'
import { practiceTags, recentOn, serveReturn, setTerm } from '../feedback/context.mjs'
import { decline, declinedReply, lessonLimit, safety } from '../feedback/intent.mjs'
import { otherPlayer } from '../feedback/subjects.ts'
import { compareOutcomes, ineffectivePlans, outcomeSummary, planInsight, type PlanInsight } from '../training/trainingComparison.ts'
import { cameraLabels, comparableVisualHistory, contextLabels, contextQuestion, type TrainingContext, type VisualCardId, type VisualClip } from '../training/visual.ts'
import type { PoseFrame, PoseSample } from '../training/poseFeatures.ts'
import type { Training } from '../training/training.ts'
import { requestedWindow } from './diaryWindow.ts'
import { revise, validDay, type Evidence } from './personal.ts'
import { personalQuestion } from './personalQuestions.ts'
import { selectRecall, type Recall } from './recall.ts'
import { participates, planShot, recordShots, sameCapture, shotFields, type ShotDetails } from './shotArchive.ts'

// Assets live only on this device, outside Entry, the sync outbox and text backups.
export type VisualAsset = { clip: VisualClip; samples?: PoseSample[] }
export type Episode = Omit<VisualClip, 'frames'> & Partial<ShotDetails> & {
  frames: Omit<PoseFrame, 'imageDataUrl'>[]
  hasSkeleton: boolean
  withdrawn?: boolean
}
export function episodeOf({ clip, samples }: VisualAsset): Episode {
  const frames = clip.frames.map(({ id, phase, timestampMs }) => ({ id, phase, timestampMs }))
  return { ...clip, frames, hasSkeleton: !!samples }
}

export const decision = z.strictObject({
  review: visualReviewSchema,
  model: z.string().min(1).max(150),
  observation: z.enum(['confirmed', 'rejected']),
  // Checking the picture does not check the proposed cause.
  assessment: z.enum(['open', 'support', 'counter', 'correction']),
  reviewedOn: z.iso.date(),
}).refine(d => d.assessment === 'open' || d.assessment === 'correction' ||
  (d.observation === 'confirmed' && (d.assessment === 'support') === (d.review.observation.finding === 'consistent')))
export type VisualDecision = z.infer<typeof decision>
export type RecordedShot = { episode: Episode; decision?: VisualDecision }

export const baseline = z.strictObject({
  date: z.iso.date(), attempts: z.int().min(1).max(9999), successfulAttempts: z.int().nonnegative(),
}).refine(b => b.successfulAttempts <= b.attempts)
export type Baseline = z.infer<typeof baseline>

// One row per training. The plan belongs to its source, the outcome to the actual later session.
export type VisualRecord = {
  ownerScope: string
  trainingId: string
  date: string
  sourceRevision: number
  episode?: Episode
  decision?: VisualDecision
  otherShots?: RecordedShot[]
  plan?: TrainingPlan
  baseline?: Baseline
  needsReview?: boolean
  outcome?: TrainingOutcome
}
export type PlannedSession = { source: VisualRecord; plan: TrainingPlan; outcome?: TrainingOutcome }

export function evidenceIds(d: VisualDecision) {
  return [...new Set(d.review.observation.evidenceFrames.map(f => f.episodeId))]
}

export function planMatchesShot(plan: TrainingPlan, shot: Episode | VisualClip) {
  return plan.dominantHand === shot.dominantHand && plan.cameraAngle === shot.cameraAngle && plan.context === shot.context
}

// Recheck stored index references without opening any JPEGs on the home page.
function liveDecision(e: Episode, d: VisualDecision, episodes: Map<string, Episode>, today: string) {
  if (e.stroke !== 'forehand' || !decision.safeParse(d).success || d.reviewedOn > today || d.reviewedOn < e.date) return false
  const ids = evidenceIds(d)
  const required = visualCards[d.review.hypothesis.cardId].requiredEvents
  if (!ids.includes(e.id) || ids.length !== (d.review.observation.historyFinding ? 2 : 1)) return false
  return ids.every(id => {
    const clip = episodes.get(id)
    if (!clip || (id !== e.id && !comparableVisualHistory(e, clip))) return false
    const cited = d.review.observation.evidenceFrames.filter(ref => ref.episodeId === id)
      .map(ref => clip.frames.find(f => f.id === ref.frameId && f.timestampMs === ref.timestampMs))
    return cited.every(Boolean) && required.every(phase => cited.some(f => f?.phase === phase))
  })
}

// Rebuild from current, authorized sources. Never persist the projection, a vote count or a conclusion.
export function visualMemory(all: readonly VisualRecord[], sessions: readonly Training[], owner: string, today: string) {
  const live = new Map(sessions.map(s => [s.id, s.date]))
  const rows = new Map<string, VisualRecord>()
  for (const row of all) {
    if (row.ownerScope !== owner || row.date !== live.get(row.trainingId) || !validDay(row.date) || row.date > today) continue
    if ((rows.get(row.trainingId)?.sourceRevision ?? 0) < row.sourceRevision) rows.set(row.trainingId, row)
  }
  const records: VisualRecord[] = [...rows.values()].sort((a, b) => b.date.localeCompare(a.date)).map(row =>
    ({ ...row, ...shotFields(recordShots(row).filter(({ episode }) => participates(episode))) }))
  const episodes = new Map<string, Episode>()
  const videos = new Map<string, Episode[]>()
  for (const r of records) {
    for (const { episode: e } of recordShots(r)) {
      const prior = videos.get(e.videoFingerprint) ?? []
      if (e.ownerScope !== owner || e.trainingId !== r.trainingId || e.date !== r.date ||
          !e.quality.usable || e.quality.multiplePeople || episodes.has(e.id) ||
          prior.some(p => p.trainingId !== e.trainingId || sameCapture(p, e))) continue
      episodes.set(e.id, e)
      prior.push(e)
      videos.set(e.videoFingerprint, prior)
    }
  }
  const claims = new Map<string, { cardId: VisualCardId; episode: Episode; evidence: Evidence[] }>()
  const decisions = new Map<string, VisualDecision>()
  const outcomes = new Map<string, TrainingOutcome>()
  for (const r of records) {
    const o = r.outcome
    if (o && o.trainingId === r.trainingId && o.date === r.date && trainingOutcome.safeParse(o).success)
      outcomes.set(o.planId, o)
    for (const { episode: e, decision: d } of recordShots(r)) {
      if (episodes.get(e.id) !== e || !d || !liveDecision(e, d, episodes, today)) continue
      decisions.set(e.id, d)
      if (d.assessment !== 'correction' && (d.observation === 'rejected' || !recentOn(r.date, today))) continue
      const { cardId } = d.review.hypothesis
      const key = [cardId, e.context, e.cameraAngle, e.dominantHand, e.mirrored].join(':')
      const group = claims.get(key) ?? { cardId, episode: e, evidence: [] }
      const kind = d.assessment === 'open' ? 'report' : d.assessment
      group.evidence.push({
        ref: 'video:' + e.id, at: kind === 'correction' ? d.reviewedOn : r.date, unit: 'training-day:' + r.date,
        kind, reviewedBy: 'user',
      })
      claims.set(key, group)
    }
  }
  const hypotheses = [...claims.values()].map(({ cardId, episode, evidence }) => ({
    cardId, episode, ...revise(visualCards[cardId].name, evidence),
  }))
  const plans: PlannedSession[] = []
  for (const source of records) {
    const plan = source.plan
    if (!plan || !trainingPlan.safeParse(plan).success || !plan.evidenceRefs.every(id => episodes.get(id)?.stroke === 'forehand')) continue
    const o = outcomes.get(plan.id)
    const outcome = o && o.date >= source.date && outcomeMatchesPlan(plan, o) ? o : undefined
    plans.push({ source, plan, outcome })
  }
  const holds: Dismissal[] = []
  for (const h of hypotheses) {
    if (h.status === 'rejected') holds.push({ card: h.cardId, tags: practiceTags(contextQuestion(h.episode.context)) })
  }
  const ineffective = ineffectivePlans(plans, today)
  for (const plan of ineffective) {
    // A custom cue isn't necessarily the public drill on that card.
    if (plan.cue === visualCards[plan.technicalCardId].cue)
      holds.push({ card: plan.technicalCardId, tags: practiceTags(contextQuestion(plan.context)), ineffective: true })
  }
  return { records, episodes, decisions, hypotheses, plans, holds, ineffective }
}
export type VisualMemory = ReturnType<typeof visualMemory>

export function heldVisualCards(context: TrainingContext, vetoes: Dismissal[], recall?: Recall) {
  const q = contextQuestion(context)
  const blocked = dismissedCards(vetoes, q)
  if (recall) for (const card of selectRecall(recall, [], q).blocked) blocked.add(card)
  return blocked
}

function activeSource(source: VisualRecord, today: string) {
  const d = planShot(source)?.decision
  return !source.needsReview && d?.assessment !== 'correction' && d?.observation !== 'rejected' && recentOn(source.date, today)
}

export function sessionInsight(memory: VisualMemory, task: PlannedSession, today: string, vetoes: Dismissal[] = [], recall?: Recall): PlanInsight {
  const { plan, source, outcome } = task
  if (!activeSource(source, today) || !memory.plans.some(p => p.source.trainingId === source.trainingId &&
        p.source.sourceRevision === source.sourceRevision && p.plan.id === plan.id && p.plan.revision === plan.revision &&
        p.outcome?.id === outcome?.id))
    return { blocked: true, refs: [], suggestion: '这份计划的依据、目标或适用时间已变化，先不沿用。' }
  const blocked = heldVisualCards(plan.context, vetoes, recall)
  for (const h of memory.hypotheses)
    if (h.status === 'rejected' && planMatchesShot(plan, h.episode)) blocked.add(h.cardId)
  const insight = planInsight(memory.plans, plan, today, blocked)
  const uncued = isUncuedPlan(plan)
  if (uncued && !insight.blocked && plan.status === 'completed')
    insight.suggestion = '这组已是无提示复测。保留实际结果，不据此判断原因。'
  const base = source.baseline
  const shot = planShot(source)?.episode
  if (!base || !outcome || base.date !== source.date || !recentOn(base.date, today) ||
      !shot || !planMatchesShot(plan, shot) ||
      plan.context === 'unknown' || plan.cameraAngle === 'unknown') return insight
  const diff = compareOutcomes(base, outcome, 'baseline')
  if (!diff) return insight
  return {
    ...insight, comparison: diff.text, scoreComparison: diff,
    suggestion: !uncued && !insight.blocked && diff.delta > 0
      ? '同条件下达标率提高了。下次先不念口令，复测一组，看看能否保持。' : insight.suggestion,
  }
}

function planRatingReply(memory: VisualMemory, tasks: PlannedSession[], kind: 'helpful' | 'ineffective' | 'latest',
  today: string, vetoes: Dismissal[], recall?: Recall) {
  const wanted = kind === 'helpful' ? '有帮助' : kind === 'ineffective' ? '没帮助' : undefined
  const task = tasks.find(p => !wanted || p.outcome?.userFeedback === wanted)
  if (!task?.outcome) return wanted ? `没找到符合条件、由你标为「${wanted}」的正手复测。` : '没找到符合条件的正手复测。'
  const { plan, outcome } = task
  const label = `${contextLabels[plan.context]} · ${cameraLabels[plan.cameraAngle]}机位 · ${plan.dominantHand === 'left' ? '左手' : '右手'}\n` +
    `${plan.objective} · 当时的口令「${plan.cue}」`
  const mark = outcome.userFeedback
  const fact = `${label}\n${outcome.date} ${mark ? `你标了「${mark}」` : '未填写练后感受'}。`
  if (mark === '没帮助') return fact + '这是对当时练法的反馈，不是对动作原因的判断。'
  if (mark !== '有帮助') return fact + '不计作有效或无效。'
  // Respect later vetoes, but never borrow a second positive day from outside the requested window.
  if (sessionInsight(memory, task, today, vetoes, recall).blocked)
    return fact + '这份计划仅供回看，不作为当前建议。'
  const eligible = tasks.filter(p => p.outcome?.userFeedback !== '有帮助' || activeSource(p.source, today))
  const trend = planInsight(eligible, plan, today).trend
  return trend?.kind === 'keep'
    ? `${label}\n${trend.days.join('、')} 两个不同训练日，同条件下你都标了「有帮助」。`
    : fact + '在所问时段内，这只是单日反馈，不能当作同条件下两天的支持。'
}

// Only answer from the logged conditions. A change of feed is a new question, not a score trend.
export function visualReply(memory: VisualMemory | undefined, question: string, today: string, vetoes: Dismissal[] = [], recall?: Recall) {
  if (serveReturn.test(question) || /反[手拍]|[单双]反|发球|[一二12]发(?!力)|抛球|双误|截[击球放]|半凌空|切削|高压|挑高|放小球|放短/.test(question)) return
  const asksRating = /正手/.test(question) && /复测|(?:训练|练习|正手的?|喂球|对拉|比赛)计划/.test(question) &&
    /帮助|有效|无效|有用|没(?:有)?(?:效|用)|管用|奏效/.test(question)
  const intent = asksRating ? personalQuestion([], question)?.kind : undefined
  const rating = intent === 'helpful' || intent === 'ineffective' || intent === 'latest' ? intent : undefined
  const transfer = /正手/.test(question) && /(?:定点|固定)喂球.*对拉.*(?:来不及|赶|仓促|跟不上)/.test(question)
  if (!transfer && !rating && (!/(?:上次|最近|之前|上回|历史|以前|[今昨前]天|[周月]|星期|\d{4}-)/.test(question) ||
      !/(?:正手|视频)/.test(question) || !/(?:视频|关键帧|复测|训练计划|练习计划)/.test(question))) return
  const stop = safety(question)
  if (stop) return stop.text
  if (decline.test(question) || /(?:别|不要|不准|不用|不许|勿).{0,4}(?:查|看|用|翻)/.test(question)) return declinedReply
  if (otherPlayer(question)) return '不能用你的正手记录回答别人的情况。'
  if (asksRating && !rating) return
  if (!memory) return '未查阅历史。开启「对话中参考记忆」后，可以在本机查正手视频和复测记录。'
  const range = requestedWindow(rating ? question.replace(/哪[两几]天/g, '') : question, today, true)
  const tags = practiceTags(question.replace(/(?:训练|练习)计划/g, '计划'))
  const conditions = (Object.keys(contextLabels) as TrainingContext[]).filter(c => c !== 'feed' && tags.includes(contextLabels[c]))
  const within = (day: string) => !!range && day >= range.start && day <= range.end
  const viewText = question.replace(/背面|背后机位/g, '后方')
    .replace(/镜像(?:已?关闭?|(?:未|没有?|不)(?:开启?|启用))/g, '未镜像')
  const angles = Object.values(cameraLabels).filter(label => viewText.includes(label))
  // “右手持拍，左手闲着” still asks about a right-handed shot.
  const hands = question.match(/[左右]手(?=[持握拿]拍)/g) ?? question.match(/[左右]手/g) ?? []
  const matchesView = (view: TrainingPlan | Episode) => angles.every(label => label === cameraLabels[view.cameraAngle]) &&
    hands.every(hand => view.dominantHand === (hand === '左手' ? 'left' : 'right'))
  const mirrors = Array.from(viewText.matchAll(/(未|无|非|没有?|不是?|关闭?)?(?:开启?)?镜像/g), ([, negative]) => !negative)
  const matchesMirror = (e?: Episode) => mirrors.every(value => e?.mirrored === value)
  const cues = Array.from(question.matchAll(/(无|没有?|有)提示/g), ([, cue]) => cue !== '有')
  const planOnly = question.includes('计划') && !transfer && !rating && !question.includes('复测')
  // A plan's source clip cannot establish the mirror setting of a later retest.
  const plans = memory.plans.filter(({ plan, outcome }) => matchesView(plan) &&
    cues.every(uncued => isUncuedPlan(plan) === uncued) &&
    (!mirrors.length || (planOnly ? plan.evidenceRefs : outcome?.visualEvidenceRefs)?.some(id => matchesMirror(memory.episodes.get(id)))))
  const scoped = { ...memory, plans }
  if (transfer && range && !lessonLimit(question) && !tags.includes('比赛') && !tags.includes('移动喂球')) {
    const fixed = plans.filter(p => p.plan.context === 'fixed' && p.outcome && within(p.outcome.date) &&
      recentOn(p.outcome.date, today) && p.plan.status === 'completed').sort((a, b) => b.outcome!.date.localeCompare(a.outcome!.date))[0]
    const fact = fixed && sessionInsight(scoped, fixed, today, vetoes, recall)
    const prior = fact?.comparison && !fact.blocked ? `定点喂球复测 · ${fact.comparison}\n` : ''
    return prior + '定点喂球和快速对拉不能直接比较。下一组只记「对拉」，单独标一拍，看看来球落地时脚步还在调整，还是已经站稳。先不沿用喂球时的判断。'
  }
  if (!range || conditions.length > 1 || setTerm.test(question) ||
      /[快慢](?:速|球)|球速|对墙|在家|无场地|朋友的|教练的|单打|双打|发球机/.test(question))
    return '这次条件不能直接对照。请在日历的「录像复盘与计划」中按日期查看原记录。'
  const matches = (context: TrainingContext) => (!conditions.length || conditions.includes(context)) &&
    (!tags.includes('喂球') || context === 'fixed' || context === 'moving' || context === 'feed') &&
    (!tags.includes('练习') || context !== 'match')
  if (/复测|计划/.test(question)) {
    const tasks = plans.filter(p => matches(p.plan.context) &&
      (planOnly ? within(p.source.date) : p.outcome && within(p.outcome.date)))
    if (!planOnly) tasks.sort((a, b) => b.outcome!.date.localeCompare(a.outcome!.date))
    if (rating) {
      const last = !/哪|什么|啥|列出/.test(question) && /上次|上回|是否|是不是|吗/.test(question)
      return planRatingReply(scoped, tasks, last ? 'latest' : rating, today, vetoes, recall)
    }
    const task = tasks[0]
    if (!task) return '在当前条件下没找到可核对的正手计划或复测。'
    const { source, plan, outcome } = task
    const insight = sessionInsight(scoped, task, today, vetoes, recall)
    const summary = insight.comparison ?? (outcome ? `${outcome.date}：${outcomeSummary(outcome)}` :
      plan.status === 'skipped' ? '这次没做。' : '还没记录实际结果。')
    const detail = `${source.date} · ${contextLabels[plan.context]}：${plan.objective}，${plan.sets} 组 × ${plan.ballsPerSet} 球。\n${summary}`
    return lessonLimit(question) ? detail : `${detail}\n${insight.suggestion}`
  }
  const shots = [...memory.episodes.values()].filter(e => e.stroke === 'forehand' && matches(e.context) && within(e.date) && matchesView(e) && matchesMirror(e) &&
    (!cues.length || plans.some(p => p.outcome?.visualEvidenceRefs.includes(e.id))))
  const shot = shots[0]
  if (!shot) return '在当前条件下没找到保留的正手画面。'
  const sameDay = shots.filter(e => e.date === shot.date)
  if (sameDay.length > 1)
    return `${shot.date} 有 ${sameDay.length} 拍正手录像，不能把其中一拍当作整次训练。请在日历按录像时间查看。`
  const d = memory.decisions.get(shot.id)
  const held = d && heldVisualCards(shot.context, [...vetoes, ...memory.holds], recall).has(d.review.hypothesis.cardId)
  const status = d?.assessment === 'correction' ? '你已纠正这次判断。' :
    d?.observation === 'rejected' ? '你标了画面不符，不沿用这次判断。' :
    held ? '这项判断或练法已被放下，先不沿用。' :
    d?.observation === 'confirmed' ? d.review.observation.description + ' 画面不能证明原因。' : '没有确认过的画面观察。'
  return `${shot.date} · ${contextLabels[shot.context]} · ${cameraLabels[shot.cameraAngle]}，保留了 ${shot.frames.length} 张关键帧。${status}可在日历打开当天的记录复查。`
}
