import { z } from 'zod'
import { acceptTrainingPlan, outcomeFields, recordTrainingOutcome, startTrainingPlan, trainingPlan,
  type OutcomeFields, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { validateVisualReview } from '@afterswing/core/coaching/visualReview.ts'
import { baseline, decision, episodeOf, evidenceIds, planMatchesShot,
  type Baseline, type VisualAsset, type VisualDecision, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { isPoseDraft, poseClipSchema } from '@afterswing/core/training/poseFeatures.ts'
import { visualMeta } from '@afterswing/core/training/visual.ts'
import type { Row } from './replica.ts'

export type VisualEdit = {
  expected: number
  asset?: VisualAsset | null
  decision?: VisualDecision | null
  plan?: TrainingPlan | null
  baseline?: Baseline | null
  finish?: { sourceId: string; expected: number; planId: string; fields: OutcomeFields; sameConditions: boolean }
}
export class VisualEditError extends Error {}
function check(ok: unknown, message = '本机复盘已更新，请重新打开记录后核对。'): asserts ok {
  if (!ok) throw new VisualEditError(message)
}
const clipSchema = poseClipSchema.safeExtend(visualMeta.shape)
const assetSchema = z.strictObject({ clip: clipSchema, samples: z.array(z.unknown()).optional() })

// Neither a File, an object URL nor an unchecked provider response is a journal field.
export function checkedAsset(value: unknown, owner: string, id: string, episodeId: string): VisualAsset {
  const parsed = assetSchema.safeParse(value)
  check(parsed.success, '画面或姿态数据不完整，请重新分析。')
  const { clip, samples } = parsed.data
  check(clip.ownerScope === owner && clip.trainingId === id && clip.id === episodeId)
  if (!samples) return { clip }
  const draft = { ...poseClipSchema.strip().parse(clip), samples }
  check(isPoseDraft(draft), '骨架与画面不符，请重新分析。')
  return { clip, samples: draft.samples }
}

export function needsVisualUpdate(old: Row | undefined, next: Row) {
  const previous = old?.data, current = next.data
  if (previous && 'blocks' in previous)
    return !current || !('blocks' in current) || !!next.conflict?.deleted || current.date !== previous.date
  const before = previous && 'type' in previous && previous.type === 'profile' ? previous : undefined
  const after = current && 'type' in current && current.type === 'profile' ? current : undefined
  return before?.goal !== after?.goal || before?.hand !== after?.hand
}

// Called inside the same IndexedDB write transaction as the training. The supplied
// read callback must only do IndexedDB work, never await a model or network request.
export async function reviseJournal(
  all: VisualRecord[], next: Row, edit: VisualEdit | undefined, uuid: () => string,
  read: (trainingId: string) => Promise<VisualAsset | undefined>,
) {
  const { owner, id, data } = next
  const original = new Map(all.filter(r => r.ownerScope === owner).map(r => [r.trainingId, r]))
  const writes = new Map<string, VisualRecord>()
  function change(r: VisualRecord, patch: Partial<VisualRecord>) {
    const prior = original.get(r.trainingId)
    const updated = { ...(writes.get(r.trainingId) ?? r), ...patch, sourceRevision: (prior?.sourceRevision ?? 0) + 1 }
    writes.set(r.trainingId, updated)
    return updated
  }
  const current = original.get(id)
  const deleted = !data || next.conflict?.deleted
  let asset: VisualAsset | null | undefined
  if (edit) check(!deleted && !next.conflict && data && 'blocks' in data && (current?.sourceRevision ?? 0) === edit.expected)
  if (next.kind === 'profile') {
    for (const r of original.values()) {
      if (r.plan && ['accepted', 'in_progress'].includes(r.plan.status)) change(r, { needsReview: true })
    }
    return { writes, asset }
  }
  const redate = !!(current && data && 'blocks' in data && current.date !== data.date)
  const oldEpisode = current?.episode
  // Invalidate all citations, including other sessions' comparisons. The player's
  // own counts stay with the session where they were recorded, not with an erased video.
  if (oldEpisode && (deleted || redate || edit?.asset !== undefined)) {
    asset = null
    for (const r of original.values()) {
      if (r.decision && evidenceIds(r.decision).includes(oldEpisode.id)) change(r, { decision: undefined })
      if (r.plan?.evidenceRefs.includes(oldEpisode.id)) change(r, { plan: undefined, baseline: undefined, needsReview: undefined })
      if (r.outcome?.visualEvidenceRefs.includes(oldEpisode.id))
        change(r, { outcome: { ...r.outcome, visualEvidenceRefs: [] } })
    }
    change(current, { episode: undefined })
  }
  if (deleted || redate) {
    // A removed retest is no longer evidence of completion or of failure.
    if (current?.outcome) {
      const source = all.find(r => r.plan?.id === current.outcome!.planId && r.ownerScope === owner)
      if (source?.plan && !writes.has(source.trainingId))
        change(source, { plan: { ...source.plan, status: 'accepted' }, needsReview: true })
    }
    if (current) {
      if (deleted) writes.delete(id)
      else if (data && 'blocks' in data) change(current, {
        date: data.date, baseline: undefined, outcome: undefined, needsReview: true,
      })
    }
  }
  if (edit && data && 'blocks' in data) {
    const { date } = data
    let r = writes.get(id) ?? current ?? { ownerScope: owner, trainingId: id, date, sourceRevision: 0 }
    if (edit.asset) {
      asset = checkedAsset(edit.asset, owner, id, edit.asset.clip.id)
      const e = episodeOf(asset)
      check(e.date === date && e.id !== oldEpisode?.id)
      check(![...original.values()].some(other => other.trainingId !== id &&
        (other.episode?.videoFingerprint === e.videoFingerprint || other.episode?.id === e.id)),
        '这段视频已保存在另一条训练中，请从原记录复查，别重复记。')
      r = change(r, { episode: e })
    }
    if (edit.decision !== undefined) {
      const before = r.decision
      if (edit.decision) {
        const d = decision.safeParse(edit.decision)
        check(d.success && r.episode && d.data.reviewedOn >= date, '请先核对画面和判断。')
        const e = r.episode
        // Withdrawing or correcting an already validated review never reopens an old photograph.
        const unchanged = r.decision?.model === d.data.model &&
          JSON.stringify(r.decision.review) === JSON.stringify(d.data.review)
        if (!unchanged) {
          const clip = asset?.clip ?? checkedAsset(await read(id), owner, id, e.id).clip
          const historyId = evidenceIds(d.data).find(key => key !== e.id)
          const history = historyId && [...original.values()].find(v => v.episode?.id === historyId)
          const past = history && historyId ? checkedAsset(await read(history.trainingId), owner, history.trainingId, historyId).clip : undefined
          check(validateVisualReview(d.data.review, clip, past), '复查引用的画面已变化，未保存判断。')
        }
        r = change(r, { decision: d.data })
      } else r = change(r, { decision: undefined })
      const replaced = before && JSON.stringify(before.review) !== JSON.stringify(r.decision?.review)
      if (r.plan?.evidenceRefs.length && (replaced || !r.decision ||
          r.decision.assessment === 'correction' || r.decision.observation === 'rejected'))
        r = change(r, { needsReview: true })
    }
    if (edit.plan !== undefined) {
      let plan: TrainingPlan | undefined
      check(!r.plan || r.plan.status !== 'completed', '这份计划已有结果，请从复测记录另建计划。')
      if (edit.plan) {
        const p = trainingPlan.safeParse(edit.plan)
        check(p.success && !['completed', 'draft'].includes(p.data.status), '请先确认计划内容。')
        const wanted = p.data
        if (r.plan && r.plan.id === wanted.id) {
          if (wanted.status === 'in_progress') {
            check(!r.needsReview)
            plan = startTrainingPlan(r.plan)
          } else if (wanted.status === 'skipped') plan = { ...r.plan, status: 'skipped' }
          else {
            check(r.plan.status === 'accepted' || r.needsReview)
            plan = acceptTrainingPlan({ ...r.plan, status: 'accepted' }, wanted)
          }
        } else {
          check(wanted.status === 'accepted' && (!r.plan || r.plan.status === 'skipped') &&
            ![...original.values()].some(s => s.plan?.id === wanted.id))
          // Resetting a skipped exercise on the same note cannot orphan its video provenance.
          if (r.plan) check(JSON.stringify(wanted.evidenceRefs) === JSON.stringify(r.plan.evidenceRefs))
          plan = wanted
        }
        if (plan.evidenceRefs.length) {
          const allowed = r.plan?.evidenceRefs ?? (r.decision ? evidenceIds(r.decision) : [r.episode?.id])
          check(r.episode && plan.evidenceRefs.includes(r.episode.id) && plan.evidenceRefs.length === allowed.length &&
            plan.evidenceRefs.every(key => allowed.includes(key)), '计划依据已变化，请重新核对。')
          if (plan.status !== 'skipped' && r.decision?.review.hypothesis.cardId === plan.technicalCardId)
            check(r.decision.observation === 'confirmed' && r.decision.assessment !== 'correction',
              '这项判断已被撤下，不能再按它安排训练。')
        }
      }
      const unchanged = plan && plan.id === r.plan?.id && plan.revision === r.plan.revision
      r = change(r, { plan, needsReview: undefined, baseline: unchanged ? r.baseline : undefined })
    }
    if (edit.baseline) {
      const base = baseline.safeParse(edit.baseline)
      check(base.success && base.data.date === date && r.plan && r.episode && planMatchesShot(r.plan, r.episode),
        '基线要和这次训练同日期、同机位和同一来球条件。')
      r = change(r, { baseline: base.data })
    } else if (edit.baseline === null) r = change(r, { baseline: undefined })
    if (edit.finish) {
      const { sourceId, planId, fields, expected, sameConditions } = edit.finish
      const source = original.get(sourceId)
      const p = source?.plan
      const updating = r.outcome?.planId === planId
      check(source && p && source.sourceRevision === expected && p.id === planId &&
        !writes.has(sourceId) && sourceId !== id && date >= source.date &&
        (updating || (!r.outcome && p.status === 'in_progress' && !source.needsReview)))
      const input = outcomeFields.safeParse(fields)
      check(input.success, '请核对实际球数和练后感受。')
      check(input.data.userFeedback === '没做' || (sameConditions === true && (!r.episode ||
        (planMatchesShot(p, r.episode) && (!source.episode || source.episode.mirrored === r.episode.mirrored)))),
      '这次条件与原计划不同，请单独记录，不计入同条件复测。')
      const recorded = recordTrainingOutcome(p, {
        ...input.data, id: r.outcome?.id ?? uuid(), trainingId: id, date,
        visualEvidenceRefs: r.episode && input.data.userFeedback !== '没做' ? [r.episode.id] : [],
      })
      change(source, { plan: recorded.plan })
      change(r, { outcome: recorded.outcome })
    }
  }
  return { writes, asset }
}
