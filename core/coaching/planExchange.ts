import { z } from 'zod'
import { validDay } from '../memory/personal.ts'
import { savedMemory, type SavedMemory } from '../memory/planNotes.ts'
import { containsPlanResult, memorySuggestion, noteTypes, selectedNoteTypes, safePlanText as words } from './planText.ts'
import { planRun, runMatchesPlan } from '../training/planRuns.ts'
import { offsetDay } from '../training/training.ts'
import { focuses, focusFor, isServe, situations, type Situation } from './planCatalog.ts'
import { outcomeFields } from './trainingPlan.ts'

export { focuses, focusFor }

const day = z.iso.date().refine(validDay)
const minutes = z.union([z.literal(10), z.literal(20), z.literal(30)])
const target = { cardId: z.string(), situation: z.enum(situations) }
const volume = z.strictObject({ sets: z.int().min(1).max(20), reps: z.int().min(1).max(100) })
// Only explicit edits travel with the target. Fill the other number from each draft separately.
export const volumeEdits = volume.partial().refine(v => v.sets !== undefined || v.reps !== undefined)
const selectionTarget = { ...target, alternate: z.literal(true).optional(), volume: volumeEdits.optional() }
const supported = (s: { cardId: string; situation: Situation }) =>
  focuses.some(f => f.id === s.cardId && f.settings.includes(s.situation))
const key = z.string().trim().min(1).max(256)
const image = z.strictObject({ shotId: key, frameId: key })
export const packSettings = z.strictObject({
  ...selectionTarget, minutes,
  more: z.array(z.strictObject(selectionTarget).refine(supported)).max(7).optional(),
  profile: z.boolean(), practice: z.boolean(), visual: z.boolean(),
  notes: z.union([z.boolean(), z.array(z.enum(noteTypes)).max(noteTypes.length)
    .refine(list => new Set(list).size === list.length)]).optional(),
  images: z.array(image).max(6).refine(list => new Set(list.map(i => JSON.stringify(i))).size === list.length).optional(),
}).refine(supported)
export type PackSettings = z.infer<typeof packSettings>
export type Target = Pick<PackSettings, 'cardId' | 'situation' | 'alternate' | 'volume'>
export function targetsOf({ cardId, situation, alternate, volume, more }: PackSettings): Target[] {
  return [{ cardId, situation, ...(alternate && { alternate }), ...(volume && { volume }) }, ...more ?? []]
}
export const usesMemory = (s: PackSettings) =>
  s.profile || s.practice || s.visual || !!selectedNoteTypes(s.notes).length || !!s.images?.length

// The receipt and any selected frame keys stay here, not in the model's reply.
const pendingPack = packSettings.safeExtend({
  requestId: z.uuid(), day, fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
export type PendingPack = z.infer<typeof pendingPack>
export function inTime(p: PendingPack, today: string) {
  return validDay(today) && p.day <= today && p.day >= offsetDay(today, -6)
}
const selection = packSettings.strip()
export function settingsOf(settings: PackSettings): PackSettings {
  return selection.parse(settings)
}

export const serveCriteria = '发入对应发球区'
export const validInstruction = (text: string) => !containsPlanResult(text) && !/风况|风速|风向/.test(text)
const storedExercise = z.strictObject({
  focus: z.string().trim().refine(name => focuses.some(f => f.label === name)),
  instruction: words(240),
  ...volume.shape,
  successCriteria: z.string().optional(),
}).refine(p => p.successCriteria === (isServe(p.focus) ? serveCriteria : undefined))
export const exercise = storedExercise.refine(p => validInstruction(p.instruction))
export type ExercisePlan = z.infer<typeof exercise>
const planItem = storedExercise.safeExtend({ situation: z.enum(situations) })
  .refine(p => focuses.some(f => f.label === p.focus && f.settings.includes(p.situation)))
export type PlanItem = z.infer<typeof planItem>

// A pre-upgrade plan's custom target and result cannot be reinterpreted as a
// serve-in count. Keep the original record locally, outside the new protocol.
const legacy = z.strictObject({
  plan: z.strictObject({
    cue: words(60), instruction: words(240), sets: z.int().min(1).max(3), reps: z.int().min(1).max(15),
    successCriteria: words(100), verificationMethod: words(120),
  }),
  nextCheck: words(90).refine(t => /^[^?？]+[?？]$/.test(t)).optional(),
  outcome: outcomeFields.safeExtend({ userNotes: z.never().optional(), date: day }).optional(),
})
const identity = { id: z.uuid(), date: day, minutes, source: z.enum(['local', 'external']) }
const saved = z.strictObject({
  ...identity, items: z.array(planItem).min(1).max(8), runs: z.array(planRun).optional(), legacy: legacy.optional(),
}).refine(p => p.legacy
  ? p.items.length === 1 && p.legacy.plan.instruction === p.items[0].instruction &&
    p.legacy.plan.sets === p.items[0].sets && p.legacy.plan.reps === p.items[0].reps &&
    (!p.legacy.outcome || p.legacy.outcome.date >= p.date)
  : p.items.every(item => validInstruction(item.instruction)))
  .refine(p => !p.runs || p.runs.every(r => r.date >= p.date && runMatchesPlan(r, p.items)))
export type SavedPlan = z.infer<typeof saved>
const oldSaved = legacy.safeExtend({ ...target, ...identity }).refine(supported)
  .refine(p => !p.outcome || p.outcome.date >= p.date)
  .transform(({ cardId, situation, id, date, minutes, source, ...legacy }): SavedPlan => {
    const focus = focusFor(cardId).label
    const { instruction, sets, reps } = legacy.plan
    const item = { focus, situation, instruction, sets, reps, ...(isServe(focus) && { successCriteria: serveCriteria }) }
    return { id, date, minutes, source, items: [item], legacy }
  })
export const maxSavedPlans = 100
export const maxSavedMemories = 200
export const exchangeState = z.strictObject({
  pending: pendingPack.optional(),
  plans: z.array(z.union([saved, oldSaved])).max(maxSavedPlans),
  memories: z.array(savedMemory).max(maxSavedMemories).optional(),
}).refine(s => {
  const ids = s.plans.map(p => p.id)
  const notes = (s.memories ?? []).map(m => m.id)
  const runs = s.plans.flatMap(p => p.runs?.map(r => r.trainingId) ?? [])
  return !s.plans.some(p => p.id === s.pending?.requestId) &&
    [ids, notes, runs].every(list => new Set(list).size === list.length)
})
export type ExchangeState = z.infer<typeof exchangeState>

const response = z.strictObject({
  exercises: z.array(exercise).min(1).max(8).optional(),
  memory: z.array(memorySuggestion).min(1).max(8).optional(),
}).refine(p => !!p.exercises || !!p.memory)
export type Proposal = z.infer<typeof response>

// A common mistake after switching apps is pasting the reply into the ordinary
// coach composer. Neither a pack nor its JSON belongs in a saved/online turn.
export function isPlanTransfer(text: string) {
  return /# AfterSwing 网球训练包|afterswing\.plan\.v\d+|"(?:requestId|evidenceRefs|exercises|memory|focus)"\s*:/i.test(text)
}

function overlaps(settings: PackSettings, rows: readonly { focus: string }[]) {
  const names = [settings, ...(settings.more ?? [])].map(s => focusFor(s.cardId).label)
  return rows.some(row => names.includes(row.focus))
}

export function readProposal(text: string, ticket: PendingPack): Proposal {
  if (!text.trim() || text.length > 8000) throw Error('请只粘贴这次回复里的计划代码，最多 8000 字。')
  const raw = text.trim()
  const block = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(raw)
  let data
  try {
    data = JSON.parse(block?.[1] ?? raw)
  } catch {
    throw Error('没读到完整计划。请只复制从 { 到 } 的 JSON，不要粘贴整段聊天。')
  }
  const result = response.safeParse(data)
  if (!result.success) {
    if (result.error.issues.some(issue => issue.path.includes('focus')))
      throw Error('请使用随挥训练重点里的动作名称，例如「正手上旋」。')
    throw Error('请按初稿格式返回练习或记忆，每类最多 8 条。不加链接、额外字段或训练成绩。')
  }
  const plan = result.data
  // A matching name is not proof of origin. The player reviews the draft.
  if (!overlaps(ticket, plan.exercises ?? plan.memory!)) throw Error('请至少保留一个这次选择的训练重点。')
  return plan
}

export function savePlan(state: ExchangeState, settings: PackSettings, date: string, id: string, items: PlanItem[],
  from?: { requestId: string; memories?: SavedMemory[] }): ExchangeState {
  const added = from?.memories ?? []
  if (from && (!state.pending || !inTime(state.pending, date) || from.requestId !== state.pending.requestId ||
    JSON.stringify(settingsOf(state.pending)) !== JSON.stringify(settingsOf(settings))))
    throw Error('这份回复已处理或已失效，请核对当前训练包。')
  if (items.length && state.plans.length >= maxSavedPlans) throw Error('本机已保留 100 份计划，请先移除不需要的计划。')
  if (added.length + (state.memories?.length ?? 0) > maxSavedMemories)
    throw Error('本机最多保留 200 条记忆，请先移除不需要的记忆。')
  if (added.length > 8 || added.some(m => m.date !== date)) throw Error('请核对这次保存的记忆，最多 8 条。')
  if (!overlaps(settings, items.length ? items : added)) throw Error('请至少保留一个这次选择的训练重点。')
  const { pending, ...rest } = state
  const plans = items.length ? [{ id, date, minutes: settings.minutes, source: from ? 'external' : 'local', items }, ...rest.plans] : rest.plans
  const next = exchangeState.safeParse({
    ...rest, plans, ...(!from && pending && { pending }),
    ...(added.length && { memories: [...added, ...(rest.memories ?? [])] }),
  })
  if (!next.success) throw Error('请核对练习和记忆：1–20 组，每组 1–100，使用原有的训练重点。')
  return next.data
}
