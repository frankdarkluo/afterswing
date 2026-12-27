import { outcomeFields, outcomeMatchesPlan, trainingOutcome, trainingPlan, type TrainingOutcome, type TrainingPlan } from '../coaching/trainingPlan.ts'
import { recentOn } from '../feedback/context.mjs'
import { practiceTrend, type PracticeTrend } from '../feedback/practiceTrend.ts'
import { methodKey, strategy, type Method, type Trial } from '../feedback/strategy.ts'
import { validDay } from '../memory/personal.ts'
import type { Recall } from '../memory/recall.ts'

type Session = { plan?: TrainingPlan; outcome?: TrainingOutcome }
export type PlanInsight = {
  latest?: TrainingOutcome
  previous?: TrainingOutcome
  comparison?: string
  scoreComparison?: ReturnType<typeof compareOutcomes>
  suggestion: string
  trend?: PracticeTrend
  blocked: boolean
  refs: string[]
}

// These keys stay local. A custom cue must never become a public card's feedback or a model summary.
function planMethod(plan: TrainingPlan): Method {
  return {
    topic: '正手', lessonId: plan.technicalCardId, cue: plan.cue,
    context: JSON.stringify([plan.technicalCardId, plan.context, plan.dominantHand, plan.cameraAngle, plan.objective]),
    drill: JSON.stringify([plan.instruction, plan.sets, plan.ballsPerSet]),
    check: JSON.stringify([plan.successCriteria, plan.verificationMethod]),
  }
}

type Series = { outcomes: TrainingOutcome[]; loss?: TrainingPlan }
function series(rows: readonly Session[], today: string, selected?: string) {
  // Resolve revisions before matching: an edit that changes the target retires the old series.
  const snapshots = new Map<string, Session>()
  for (const row of rows) {
    if (row.plan && (snapshots.get(row.plan.id)?.plan?.revision ?? 0) <= row.plan.revision)
      snapshots.set(row.plan.id, row)
  }
  const groups = new Map<string, Series>()
  for (const row of snapshots.values()) {
    if (!row.outcome || row.outcome.date > today) continue
    const p = trainingPlan.safeParse(row.plan)
    if (!p.success) continue
    const key = methodKey(planMethod(p.data))
    if (selected && selected !== key) continue
    const o = trainingOutcome.safeParse(row.outcome)
    if (!o.success || !outcomeMatchesPlan(p.data, o.data)) continue
    const group: Series = groups.get(key) ?? { outcomes: [] }
    if (o.data.userFeedback === '没帮助') group.loss ??= p.data
    group.outcomes.push(o.data)
    groups.set(key, group)
  }
  return groups
}

function uniqueOutcomes(candidates: TrainingOutcome[]) {
  // Duplicate imports can carry a new plan or outcome ID. One workout earns at most one vote.
  const workouts = new Set<string>(), ids = new Set<string>()
  const priority = (o: TrainingOutcome) => o.userFeedback === '没帮助' ? 3 : o.userFeedback === '有帮助' ? 2 :
    o.userFeedback === '没做' ? 0 : 1
  return candidates.sort((a, b) => priority(b) - priority(a) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .filter(o => {
      if (workouts.has(o.trainingId) || ids.has(o.id)) return false
      workouts.add(o.trainingId)
      ids.add(o.id)
      return true
    }).sort((a, b) => b.date.localeCompare(a.date))
}

// Adapt explicit ratings to the existing two-day promotion, loss cutoff and expiry rules.
const comparable = (p: TrainingPlan) => p.context !== 'unknown' && p.cameraAngle !== 'unknown'
function progress(plan: TrainingPlan, outcomes: TrainingOutcome[], today: string) {
  const method = planMethod(plan)
  const scope = { card: plan.technicalCardId, label: plan.cue, series: 1, tags: [] }
  const ratings: Recall['ratings'] = [], hints: Recall['hints'] = [], trials: Trial[] = []
  const byDay = new Map<string, string>()
  for (const { date, trainingId, userFeedback } of outcomes) {
    if (!userFeedback || (!comparable(plan) && userFeedback === '有帮助')) continue
    if (!byDay.has(date)) byDay.set(date, trainingId)
    ratings.push({ ...scope, at: date, result: userFeedback })
    if (userFeedback === '没做') continue
    trials.push({
      method, feedbackDay: date, revisions: [],
      response: { ...method, trainingId, ref: trainingId, at: date, rawContext: method.context, executed: true, result: userFeedback },
    })
  }
  const learned = strategy(trials)
  const loss = ratings.find(r => r.result === '没帮助')
  if (learned) {
    const days = new Map(outcomes.map(o => [o.trainingId, o.date]))
    hints.push({ ...scope, kind: 'helpful', at: learned.updatedAt, days: learned.refs.map(id => days.get(id)!), steps: plan.instruction })
  } else if (loss) hints.push({ ...scope, kind: 'ineffective', at: loss.at, permanent: false })
  const trend = practiceTrend({ facts: {}, changes: [], ratings, hints }, scope.card, [], today)
  const refs = trend?.kind === 'keep' && learned ? learned.refs.slice(-2) : trend?.days.flatMap(day => byDay.get(day) ?? []) ?? []
  return { trend, refs }
}

// One representative per held method, not a full history scan per negative response.
export function ineffectivePlans(rows: readonly Session[], today: string) {
  const held: TrainingPlan[] = []
  if (!validDay(today)) return held
  for (const { outcomes, loss } of series(rows, today).values()) {
    if (loss && progress(loss, uniqueOutcomes(outcomes), today).trend?.kind === 'switch') held.push(loss)
  }
  return held
}

const rounded = (value: number) => Math.round(value * 10) / 10
type Score = Pick<TrainingOutcome, 'date' | 'attempts' | 'successfulAttempts' | 'userFeedback'>
export function outcomeSummary(o: Partial<Score>) {
  if (o.userFeedback === '没做') return '没做'
  if (o.attempts === undefined) return '未记球数'
  if (o.successfulAttempts === undefined) return `${o.attempts} 球，未记达标数`
  const rate = o.successfulAttempts * 100 / o.attempts
  const percent = rate > 0 && rate < 0.1 ? '<0.1' : rate > 99.9 && rate < 100 ? '>99.9' : rounded(rate)
  return `${o.successfulAttempts}/${o.attempts} 达标（${percent}%）`
}

// A baseline has no feedback or plan completion. Callers must establish matching conditions first.
export function compareOutcomes(a: Score, b: Score, kind: 'previous' | 'baseline' = 'previous') {
  if (!a.attempts || !b.attempts || a.successfulAttempts === undefined || b.successfulAttempts === undefined ||
      !validDay(a.date) || !validDay(b.date) || a.date >= b.date) return
  for (const { attempts, successfulAttempts, userFeedback } of [a, b])
    if (!outcomeFields.safeParse({ attempts, successfulAttempts, userFeedback }).success) return
  const delta = (b.successfulAttempts * a.attempts - a.successfulAttempts * b.attempts) * 100 / (a.attempts * b.attempts)
  const points = Math.abs(delta)
  const balls = a.attempts === b.attempts && delta
    ? `${delta > 0 ? '多' : '少'}达标 ${Math.abs(b.successfulAttempts - a.successfulAttempts)} 球，` : ''
  const rate = delta ? `${delta > 0 ? '高' : '低'}${points < 0.1 ? '不到 0.1' : ` ${rounded(points)}`} 个百分点` : '相同'
  const change = `${balls}达标率${rate}`
  return {
    kind, delta, change,
    before: { date: a.date, attempts: a.attempts, successfulAttempts: a.successfulAttempts },
    after: { date: b.date, attempts: b.attempts, successfulAttempts: b.successfulAttempts },
    text: `${a.date}：${outcomeSummary(a)} → ${b.date}：${outcomeSummary(b)}。${change}。`,
  }
}

function scores(outcomes: TrainingOutcome[], plan: TrainingPlan, today: string) {
  if (!comparable(plan) || plan.status === 'skipped') return {}
  // Opening a past result must not substitute the latest two scores for the selected session.
  const selected = plan.status === 'completed' && outcomes.find(o => o.planId === plan.id)
  if (plan.status === 'completed' && !selected) return {}
  const days = new Map<string, TrainingOutcome | undefined>()
  for (const o of outcomes) {
    if (o.userFeedback === '没做' || (selected && o.date >= selected.date && o !== selected)) continue
    if (!recentOn(o.date, today) || (!days.has(o.date) && days.size === 2)) break
    // A date alone isn't a unique link when two sessions were logged.
    days.set(o.date, days.has(o.date) ? undefined : o)
  }
  const [latest, previous] = days.values()
  return { latest, previous: latest && previous }
}

// The caller supplies only authorized, live sources for one notebook. This projection is never persisted.
export function planInsight(rows: readonly Session[], current: TrainingPlan, today: string,
  blockedCards: ReadonlySet<string> = new Set()): PlanInsight {
  const parsed = trainingPlan.safeParse(current)
  if (!parsed.success || !validDay(today))
    return { blocked: true, refs: [], suggestion: '请先核对训练计划和日期。' }
  const plan = parsed.data
  const key = methodKey(planMethod(plan))
  const candidates = series(rows, today, key).get(key)?.outcomes ?? []
  const outcomes = uniqueOutcomes(candidates.filter(o => o.planId !== plan.id || o.planRevision === plan.revision))
  const { trend, refs } = blockedCards.has(plan.technicalCardId)
    ? { trend: { kind: 'veto' as const, days: [] }, refs: [] } : progress(plan, outcomes, today)
  const { latest, previous } = scores(outcomes, plan, today)
  const blocked = trend?.kind === 'veto' || trend?.kind === 'switch' || trend?.kind === 'pause'
  // An unplayed plan can show the last score, but can't claim a result or promote a drill.
  if (!blocked && plan.status === 'skipped')
    return { blocked, refs: [], suggestion: '这组没做，不计失败。' }
  if (!blocked && (plan.status === 'accepted' || plan.status === 'in_progress'))
    return { latest, blocked, refs: [], suggestion: '这组还没记结果，练完再按同一标准对照。' }
  if (!blocked && plan.status === 'completed') {
    const selected = outcomes.find(o => o.planId === plan.id)
    if (!selected) return { blocked: true, refs: [], suggestion: '找不到对应的复测结果，暂不比较。' }
    if (!recentOn(selected.date, today))
      return { blocked: true, refs: [], suggestion: '这次复测已超过 90 天，仅供回看。请在新记录中另建计划。' }
  }
  const diff = latest && previous && (plan.status === 'draft' || plan.status === 'completed')
    ? compareOutcomes(previous, latest) : undefined
  const suggestion = trend?.kind === 'switch' ? '这组练法你标过「没帮助」，先换个练法，不据此判断动作原因。'
    : blocked ? '你已排除这条建议，先不重复。'
    : plan.status === 'draft' && trend?.kind === 'skipped' ? '没做不算失败。'
    : !comparable(plan) ? '先确认来球方式和机位，再按同一标准复测。'
    : trend?.kind === 'keep' ? '你在两个不同训练日都觉得这组有帮助。下次先不念口令，同条件复测一组。'
    : diff && diff.delta > 0 ? '下次在相同条件下不念口令复测一组，看看这次变化能否保持。'
    : diff && diff.delta < 0 ? '先核对来球和目标是否一致，不凭一次波动判断原因。'
    : trend?.kind === 'retry' ? '你有一天觉得这组有帮助，换一天在相同条件下再试一组。'
    : '下次按相同条件复测，记下总球数、达标球数和击球感受。'
  return { latest, previous, comparison: diff?.text, scoreComparison: diff, trend, refs, blocked, suggestion }
}
