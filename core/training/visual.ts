import { z } from 'zod'
import type { PoseDraft } from './poseFeatures.ts'

export const cameraAngle = z.enum(['rear', 'front', 'diagonal', 'side', 'unknown'])
export const dominantHand = z.enum(['left', 'right'])
export const trainingContext = z.enum(['fixed', 'moving', 'rally', 'match', 'unknown'])
export const visualCardId = z.enum(['fh-05', 'fh-02', 'fh-03'])
export type CameraAngle = z.infer<typeof cameraAngle>
export type DominantHand = z.infer<typeof dominantHand>
export type TrainingContext = z.infer<typeof trainingContext>
export type VisualCardId = z.infer<typeof visualCardId>

export const contextLabels: Record<TrainingContext, string> = {
  fixed: '定点喂球', moving: '移动喂球', rally: '对拉', match: '比赛', unknown: '未确定',
}
export const cameraLabels: Record<CameraAngle, string> = {
  rear: '后方', front: '正面', diagonal: '前斜', side: '侧面', unknown: '未确定',
}
export function contextQuestion(context: TrainingContext) {
  return `正手 · ${contextLabels[context]}${context === 'unknown' || context === 'match' ? '' : ' · 练习'}`
}
export const visualMeta = z.object({
  id: z.string().min(1).max(256),
  ownerScope: z.string().min(1).max(256),
  trainingId: z.string().min(1).max(256),
  date: z.iso.date(),
  cameraAngle,
  context: trainingContext,
  visibleBall: z.boolean(),
  visibleRacket: z.boolean(),
  stroke: z.literal('forehand'),
})

// The samples are for local replay only. A provider must project individual fields, not serialize this object.
export type VisualClip = Omit<PoseDraft, 'samples'> & z.infer<typeof visualMeta>

export function comparableVisualHistory(current: Omit<VisualClip, 'frames'>, history: Omit<VisualClip, 'frames'>) {
  return current.ownerScope === history.ownerScope && current.trainingId !== history.trainingId &&
    current.id !== history.id && current.videoFingerprint !== history.videoFingerprint &&
    current.date > history.date && current.stroke === history.stroke && current.mirrored === history.mirrored &&
    current.context !== 'unknown' && current.context === history.context &&
    current.cameraAngle !== 'unknown' && current.cameraAngle === history.cameraAngle &&
    current.dominantHand === history.dominantHand && current.quality.usable && history.quality.usable
}
