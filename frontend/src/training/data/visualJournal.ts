import { z } from 'zod'
import { acceptTrainingPlan, outcomeFields, recordTrainingOutcome, startTrainingPlan, trainingPlan,
  type OutcomeFields, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { validateVisualReview, visualReviewGate } from '@afterswing/core/coaching/visualReview.ts'
import { baseline, decision, episodeOf, evidenceIds, planMatchesShot,
  type Baseline, type Episode, type VisualAsset, type VisualDecision, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { focusChoices, maxTrainingShots, participates, planShot, recordShots, sameCapture, shotDetails, shotFields, withdrawn,
  type ArchiveShot, type ShotDetails } from '@afterswing/core/memory/shotArchive.ts'
import { isPoseDraft, poseClipSchema, type PoseFrame } from '@afterswing/core/training/poseFeatures.ts'
import { archiveMeta, strokeLabels, visualCardId } from '@afterswing/core/training/visual.ts'
import type { Row, Store } from './replica.ts'

export type ShotEdit = {
  id: string
  asset?: VisualAsset | null
  decision?: VisualDecision | null
  details?: ShotDetails
  fill?: z.infer<typeof framing>
}

export type VisualEdit = {
  expected: number
  shots?: ShotEdit[]
  // The original single-shot writer addresses the first slot.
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
const clipSchema = poseClipSchema.safeExtend(archiveMeta.shape)
const assetSchema = z.strictObject({ clip: clipSchema, samples: z.array(z.unknown()).optional() })
const framing = archiveMeta.pick({ context: true, cameraAngle: true }).extend({
  confirm: z.strictObject({ cardId: visualCardId, visibleBall: z.literal(true), visibleRacket: z.literal(true) }).optional(),
}).strict()

// A later review may already cite this shot, even if it has no judgment of its own.
export function shotLocked(records: readonly VisualRecord[], episode: Episode) {
  return records.some(r => r.ownerScope === episode.ownerScope && (
    r.plan?.evidenceRefs.includes(episode.id) || r.outcome?.visualEvidenceRefs.includes(episode.id) ||
    recordShots(r).some(s => s.decision && (s.episode.id === episode.id || evidenceIds(s.decision).includes(episode.id)))
  ))
}

// Neither a File, an object URL nor an unchecked provider response is a journal field.
export function checkedAsset(value: unknown, owner: string, id: string, expected: string | Episode): VisualAsset {
  const parsed = assetSchema.safeParse(value)
  check(parsed.success, '画面或姿态数据不完整，请重新分析。')
  const { clip, samples } = parsed.data
  check(clip.ownerScope === owner && clip.trainingId === id && clip.id === (typeof expected === 'string' ? expected : expected.id))
  if (typeof expected !== 'string') check(
    expected.ownerScope === owner && expected.trainingId === id && clip.date === expected.date && clip.stroke === expected.stroke &&
    clip.dominantHand === expected.dominantHand && clip.mirrored === expected.mirrored &&
    clip.context === expected.context && clip.cameraAngle === expected.cameraAngle &&
    clip.visibleBall === expected.visibleBall && clip.visibleRacket === expected.visibleRacket && sameCapture(clip, expected) &&
    clip.frames.every((f, i) => f.id === expected.frames[i].id && f.phase === expected.frames[i].phase),
    '画面与记录不符，请重新核对。')
  if (!samples) return { clip }
  const draft = { ...poseClipSchema.strip().parse(clip), samples }
  check(isPoseDraft(draft), '骨架与画面不符，请重新分析。')
  return { clip, samples: draft.samples }
}

// Never send the editor's cached frames. Re-read the selected slot at the same
// revision, including its current eligibility, before handing out picture data.
export async function readShotFrames(db: Store, owner: string, shot: ArchiveShot): Promise<PoseFrame[]> {
  check(shot.enabled && !shot.withdrawn && db.readVisual, '这拍仅供回看，不能分享。')
  const { clip } = await db.readVisual(owner, shot.trainingId, shot.revision, shot.id, true)
  check(clip.id === shot.id && clip.date === shot.date && strokeLabels[clip.stroke] === shot.stroke &&
    participates(clip) && clip.frames.length === shot.frames.length &&
    clip.frames.every((f, i) => f.id === shot.frames[i].id && f.phase === shot.frames[i].phase &&
      f.timestampMs === shot.frames[i].timestampMs), '画面已变化，请重新选择。')
  return clip.frames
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
  read: (record: VisualRecord, episode: Episode) => Promise<VisualAsset | undefined>,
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
  const assets = new Map<string, VisualAsset>()
  if (edit) check(!deleted && !next.conflict && data && 'blocks' in data && (current?.sourceRevision ?? 0) === edit.expected)
  if (next.kind === 'profile') {
    for (const r of original.values()) {
      if (r.plan && ['accepted', 'in_progress'].includes(r.plan.status)) change(r, { needsReview: true })
    }
    return { writes, assets }
  }
  const redate = !!(current && data && 'blocks' in data && current.date !== data.date)
  const shots = recordShots(current)
  const removed = new Set<string>(), revised = new Set<string>()
  if (deleted || redate) {
    for (const s of shots) removed.add(s.episode.id)
    if (shots.length && current) change(current, shotFields([]))
    shots.length = 0
  }
  const others = [...original.values()].filter(r => r.trainingId !== id)
    .flatMap(r => recordShots(r).map(s => ({ record: r, ...s })))
  if (edit && data && 'blocks' in data && (edit.shots || edit.asset !== undefined || edit.decision !== undefined)) {
    check(!redate && !(edit.shots && (edit.asset !== undefined || edit.decision !== undefined)))
    if (edit.asset && current?.episode) {
      check(current.episode.id !== edit.asset.clip.id)
      removed.add(current.episode.id)
      shots.shift()
    }
    const updates = edit.shots ?? [{ id: edit.asset?.clip.id ?? current?.episode?.id ?? '',
      asset: edit.asset, decision: edit.decision }]
    check(updates.length <= 2 * maxTrainingShots && new Set(updates.map(s => s.id)).size === updates.length)
    for (const item of updates) {
      const slot = shots.findIndex(s => s.episode.id === item.id)
      if (item.asset === null) {
        check(slot >= 0 && !item.details && !item.decision && !item.fill)
        shots.splice(slot, 1)
        removed.add(item.id)
        continue
      }
      if (item.asset) {
        check(slot === -1 && !removed.has(item.id))
        const asset = checkedAsset(item.asset, owner, id, item.id)
        const e = episodeOf(asset)
        check(e.date === data.date)
        check(!others.some(v => v.episode.videoFingerprint === e.videoFingerprint || v.episode.id === e.id),
          '这段视频已保存在另一条训练中，请回到原记录添加其他拍。')
        check(!shots.some(s => sameCapture(s.episode, e)), '这段画面已选过。请移动到另一拍再分析。')
        assets.set(e.id, asset)
        if (!edit.shots) shots.unshift({ episode: e })
        else shots.push({ episode: e })
      }
      const shot = shots.find(s => s.episode.id === item.id)
      check(shot)
      if (item.fill) {
        const e = shot.episode, filled = framing.safeParse(item.fill)
        check(current && !item.asset && item.decision === undefined && !shotLocked(all, e) && filled.success &&
          !edit.plan?.evidenceRefs.includes(e.id) && (e.context === 'unknown' || e.context === filled.data.context) &&
          (e.cameraAngle === 'unknown' || e.cameraAngle === filled.data.cameraAngle),
        '这拍已有引用或拍摄条件已变，请重新打开核对。')
        const asset = checkedAsset(await read(current, e), owner, id, e)
        const { confirm, ...conditions } = filled.data
        const changes = confirm ? { ...conditions, visibleBall: confirm.visibleBall, visibleRacket: confirm.visibleRacket } : conditions
        const clip = { ...asset.clip, ...changes }
        if (confirm) {
          check(participates(e) && !withdrawn(shot) && item.details?.enabled !== false && !(e.visibleBall && e.visibleRacket),
            '这拍无需或不能补确认。')
          const missing = visualReviewGate(clip, confirm.cardId)
          check(!missing.length, missing.join(' '))
        }
        assets.set(e.id, { ...asset, clip })
        shot.episode = { ...e, ...changes }
      }
      if (item.details) {
        const parsed = shotDetails.safeParse(item.details)
        check(parsed.success && (!parsed.data.focus || focusChoices[shot.episode.stroke].includes(parsed.data.focus)),
          '请核对这一拍的技术和备注。')
        const { enabled, feeling, coachNote, focus } = parsed.data
        shot.episode = { ...shot.episode, enabled, feeling, coachNote, focus }
      }
      if (item.decision === undefined) continue
      const e = shot.episode, before = shot.decision
      check(participates(e) && e.stroke === 'forehand', '这拍不参与正手复查。')
      if (item.decision) {
        const d = decision.safeParse(item.decision)
        check(d.success && d.data.reviewedOn >= data.date, '请先核对画面和判断。')
        // A correction of a previously checked response needs no access to the original photographs.
        if (before?.model !== d.data.model || JSON.stringify(before.review) !== JSON.stringify(d.data.review)) {
          const clip = assets.get(e.id)?.clip ?? checkedAsset(current && await read(current, e), owner, id, e).clip
          const historyId = evidenceIds(d.data).find(key => key !== e.id)
          const history = others.find(v => v.episode.id === historyId && participates(v.episode) && !withdrawn(v))
          const past = history ? checkedAsset(await read(history.record, history.episode), owner,
            history.record.trainingId, history.episode).clip : undefined
          check(validateVisualReview(d.data.review, clip, past), '复查引用的画面已变化，未保存判断。')
        }
        shot.decision = d.data
      } else shot.decision = undefined
      const rejected = !shot.decision || shot.decision.assessment === 'correction' || shot.decision.observation === 'rejected'
      shot.episode = { ...e, withdrawn: rejected }
      if (rejected || (before && JSON.stringify(before.review) !== JSON.stringify(shot.decision?.review))) revised.add(e.id)
    }
    check(shots.length <= maxTrainingShots, `每次训练最多留 ${maxTrainingShots} 拍，请先移除不需要的画面。`)
    change(current ?? { ownerScope: owner, trainingId: id, date: data.date, sourceRevision: 0 }, shotFields(shots))
  }
  // Erasing one shot must not erase another from the same session. A correction
  // retires dependent comparisons, never the player's own measured result.
  if (removed.size || revised.size) for (const prior of original.values()) {
    const r = writes.get(prior.trainingId) ?? prior
    const slots = recordShots(r)
    let detached = false
    for (const slot of slots) {
      if (slot.decision && evidenceIds(slot.decision).some(key => removed.has(key) || (key !== slot.episode.id && revised.has(key)))) {
        slot.decision = undefined
        slot.episode = { ...slot.episode, withdrawn: true }
        detached = true
      }
    }
    if (detached) change(r, shotFields(slots))
    if (r.plan?.evidenceRefs.some(key => removed.has(key))) change(r, { plan: undefined, baseline: undefined, needsReview: undefined })
    else if (r.plan?.evidenceRefs.some(key => revised.has(key))) change(r, { needsReview: true })
    if (r.outcome?.visualEvidenceRefs.some(key => removed.has(key)))
      change(r, { outcome: { ...r.outcome, visualEvidenceRefs: r.outcome.visualEvidenceRefs.filter(key => !removed.has(key)) } })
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
          const shot = planShot({ ...r, plan })
          const allowed = r.plan?.evidenceRefs ?? (shot?.decision ? evidenceIds(shot.decision) : [shot?.episode.id])
          check(shot && shot.episode.stroke === 'forehand' && plan.evidenceRefs.length === allowed.length &&
            plan.evidenceRefs.every(key => allowed.includes(key)), '计划依据已变化，请重新核对。')
          const refs = plan.evidenceRefs
          if (plan.status !== 'skipped') check(participates(shot.episode) &&
            !others.some(v => refs.includes(v.episode.id) && !participates(v.episode)),
          '引用的画面已设为仅回看，不能据此安排练习。')
          if (!r.plan) {
            const e = shot.episode
            const clip = assets.get(e.id)?.clip ?? checkedAsset(current && await read(current, e), owner, id, e).clip
            const missing = visualReviewGate(clip, plan.technicalCardId)
            check(!missing.length, missing.join(' '))
          }
          if (plan.status !== 'skipped' && shot.decision?.review.hypothesis.cardId === plan.technicalCardId)
            check(shot.decision.observation === 'confirmed' && shot.decision.assessment !== 'correction',
              '这项判断已被撤下，不能再按它安排训练。')
        }
      }
      const unchanged = plan && plan.id === r.plan?.id && plan.revision === r.plan.revision
      r = change(r, { plan, needsReview: undefined, baseline: unchanged ? r.baseline : undefined })
    }
    if (edit.baseline) {
      const base = baseline.safeParse(edit.baseline)
      const shot = planShot(r)?.episode
      check(base.success && base.data.date === date && r.plan && shot && participates(shot) && planMatchesShot(r.plan, shot),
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
      const before = planShot(source)?.episode
      const candidates = recordShots(r).map(s => s.episode).filter(e => e.stroke === 'forehand' && participates(e))
      const retest = candidates.length === 1 ? candidates[0] : undefined
      check(input.data.userFeedback === '没做' || (sameConditions === true && (!retest ||
        (planMatchesShot(p, retest) && (!before || before.mirrored === retest.mirrored)))),
      '这次条件与原计划不同，请单独记录，不计入同条件复测。')
      const recorded = recordTrainingOutcome(p, {
        ...input.data, id: r.outcome?.id ?? uuid(), trainingId: id, date,
        visualEvidenceRefs: retest && input.data.userFeedback !== '没做' ? [retest.id] : [],
      })
      change(source, { plan: recorded.plan })
      change(r, { outcome: recorded.outcome })
    }
  }
  return { writes, assets }
}
