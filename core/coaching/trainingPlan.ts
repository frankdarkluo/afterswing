import { z } from 'zod'
import { cameraAngle, dominantHand, trainingContext, visualCardId } from '../training/visual.ts'
import { mirrorCue } from './homeLessons.ts'
import { direction, publicCards } from './library.ts'

const id = z.string().min(1).max(256).refine(s => s.trim() === s)
const references = z.array(id).max(32).refine(refs => new Set(refs).size === refs.length)
const text = (label: string, limit: number) => z.string().trim().min(1, `请填写${label}`).max(limit, `${label}最多 ${limit} 字`)
const details = z.object({
  context: trainingContext,
  cameraAngle,
  objective: text('技术目标', 80),
  cue: text('场上口令', 120),
  instruction: text('具体练法', 240),
  sets: z.int().min(1, '组数请填 1–10').max(10, '组数请填 1–10'),
  ballsPerSet: z.int().min(1, '每组球数请填 1–100').max(100, '每组球数请填 1–100'),
  successCriteria: text('达标标准', 120),
  verificationMethod: text('复测方式', 160),
})
export const trainingPlan = z.strictObject({
  id,
  revision: z.int().positive(),
  technicalCardId: visualCardId.refine(key => publicCards.some(card => card.id === key)),
  dominantHand,
  evidenceRefs: references,
  status: z.enum(['draft', 'accepted', 'in_progress', 'completed', 'skipped']),
  ...details.shape,
})
export type TrainingPlan = z.infer<typeof trainingPlan>

export const planFeedback = ['有帮助', '还不确定', '没帮助', '没做'] as const
export const outcomeFields = z.strictObject({
  attempts: z.int().min(1, '总球数请填 1–9999；没练请选「没做」').max(9999),
  successfulAttempts: z.int().nonnegative().max(9999),
  userFeedback: z.enum(planFeedback),
  userNotes: z.string().trim().max(500),
}).partial()
  .refine(o => o.userFeedback !== '没做' || (o.attempts === undefined && o.successfulAttempts === undefined),
    '选「没做」时请清空球数')
  .refine(o => o.successfulAttempts === undefined || o.attempts !== undefined, '填了达标球数，也请填实际总球数')
  .refine(o => o.successfulAttempts === undefined || o.attempts === undefined || o.successfulAttempts <= o.attempts,
    '达标球数不能超过总球数')
  .refine(o => o.attempts !== undefined || !!o.userFeedback, '请填实际总球数或选择练后感受')
export type OutcomeFields = z.infer<typeof outcomeFields>
export const trainingOutcome = outcomeFields.safeExtend({
  id, trainingId: id, date: z.iso.date(), planId: id, planRevision: z.int().positive(), visualEvidenceRefs: references,
})
export type TrainingOutcome = z.infer<typeof trainingOutcome>

type Draft = Pick<TrainingPlan, 'id' | 'technicalCardId' | 'dominantHand' | 'context' | 'cameraAngle'> &
  Partial<z.infer<typeof details> & { evidenceRefs: string[] }>

export function draftTrainingPlan(input: Draft): TrainingPlan {
  const { id, technicalCardId, dominantHand, context, cameraAngle } = input
  const card = publicCards.find(c => c.id === technicalCardId)
  if (!card) throw Error('找不到这条技术示范')
  const orient = (words: string) => dominantHand === 'left' ? mirrorCue(words) : words
  const goals = { 'fh-05': '改善正手准备时机', 'fh-02': '正手先转肩再挥拍', 'fh-03': '正手在身前击球' }
  return trainingPlan.parse({
    id, revision: 1, status: 'draft', technicalCardId, dominantHand, context, cameraAngle,
    evidenceRefs: input.evidenceRefs ?? [],
    objective: input.objective ?? goals[technicalCardId],
    instruction: input.instruction ?? orient(direction(card.sections.怎么改)),
    cue: input.cue ?? orient(card.cue),
    sets: input.sets ?? 2,
    ballsPerSet: input.ballsPerSet ?? 10,
    successCriteria: input.successCriteria ?? '球落在对面发球线与底线之间的界内深区',
    verificationMethod: input.verificationMethod ?? '保持来球和机位一致，记下达标球数和击球感受。',
  })
}

// Only edits to the exercise create a new revision. Never take identity, source or status from the editor.
export function acceptTrainingPlan(plan: TrainingPlan, edited: Partial<TrainingPlan> = {}): TrainingPlan {
  const before = trainingPlan.parse(plan)
  if (before.status !== 'draft' && before.status !== 'accepted') throw Error('已经开始的计划请另建复测')
  const next = details.parse({ ...before, ...edited })
  const changed = Object.entries(next).some(([key, value]) => before[key as keyof TrainingPlan] !== value)
  return trainingPlan.parse({ ...before, ...next, status: 'accepted', revision: before.revision + Number(changed) })
}

export function startTrainingPlan(plan: TrainingPlan): TrainingPlan {
  if (plan.status !== 'accepted') throw Error('请先确认训练计划')
  return trainingPlan.parse({ ...plan, status: 'in_progress' })
}

export function repeatTrainingPlan(plan: TrainingPlan, id: string, evidenceRefs: string[] = []): TrainingPlan {
  if (id === plan.id) throw Error('复测不能覆盖原计划')
  return trainingPlan.parse({ ...plan, id, status: 'draft', revision: 1, evidenceRefs })
}

const uncued = '无提示复测'
export const isUncuedPlan = (plan: TrainingPlan) => plan.cue === uncued

export function uncuedTrainingPlan(plan: TrainingPlan, id: string): TrainingPlan {
  if (plan.status !== 'completed' || isUncuedPlan(plan) || plan.context === 'unknown' || plan.cameraAngle === 'unknown')
    throw Error('请先完成一组条件明确的有提示练习')
  return repeatTrainingPlan({
    ...plan, sets: 1, cue: uncued,
    instruction: '保持相同的来球条件，不念动作口令，按自己的节奏打一组。',
    verificationMethod: '机位和达标标准不变，记录实际总球数、达标球数和击球感受。',
  }, id)
}

export function recordTrainingOutcome(plan: TrainingPlan, input: OutcomeFields &
  Pick<TrainingOutcome, 'id' | 'trainingId' | 'date'> & { visualEvidenceRefs?: string[] }) {
  if (plan.status === 'draft') throw Error('请先确认训练计划')
  const outcome = trainingOutcome.parse({
    ...input, visualEvidenceRefs: input.visualEvidenceRefs ?? [], planId: plan.id, planRevision: plan.revision,
  })
  const status = outcome.userFeedback === '没做' ? 'skipped' : 'completed'
  return { plan: trainingPlan.parse({ ...plan, status }), outcome }
}

export function outcomeMatchesPlan(plan: TrainingPlan, outcome: TrainingOutcome) {
  return plan.id === outcome.planId && plan.revision === outcome.planRevision &&
    plan.status === (outcome.userFeedback === '没做' ? 'skipped' : 'completed')
}
