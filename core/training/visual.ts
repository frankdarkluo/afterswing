import { z } from 'zod'
import type { PoseDraft } from './poseFeatures.ts'

export const cameraAngle = z.enum(['rear', 'front', 'diagonal', 'side', 'unknown'])
export const dominantHand = z.enum(['left', 'right'])
export const trainingContext = z.enum(['fixed', 'moving', 'rally', 'match', 'unknown'])
export const archiveContext = z.enum([...trainingContext.options, 'solo', 'feed', 'machine', 'wall'])
export const visualCardId = z.enum(['fh-05', 'fh-02', 'fh-03'])
export const videoStroke = z.enum(['forehand', 'backhand', 'serve', 'return', 'volley'])
export type VideoStroke = z.infer<typeof videoStroke>
export const strokeLabels = {
  forehand: '底线正手', backhand: '反手', serve: '发球', return: '接发', volley: '截击',
} as const satisfies Record<VideoStroke, string>
export type CameraAngle = z.infer<typeof cameraAngle>
export type DominantHand = z.infer<typeof dominantHand>
export type TrainingContext = z.infer<typeof archiveContext>
export type VisualCardId = z.infer<typeof visualCardId>

export const contextLabels: Record<TrainingContext, string> = {
  fixed: '定点喂球', moving: '移动喂球', rally: '对拉', match: '比赛', unknown: '未确定',
  solo: '自练', feed: '喂球', machine: '发球机', wall: '对墙',
}
export const cameraLabels: Record<CameraAngle, string> = {
  rear: '后方', front: '正面', diagonal: '前斜', side: '侧面', unknown: '未确定',
}
export function contextQuestion(context: TrainingContext) {
  return `正手 · ${contextLabels[context]}${context === 'unknown' || context === 'match' ? '' : ' · 练习'}`
}
export const archiveMeta = z.object({
  id: z.string().min(1).max(256),
  ownerScope: z.string().min(1).max(256),
  trainingId: z.string().min(1).max(256),
  date: z.iso.date(),
  cameraAngle,
  context: archiveContext,
  visibleBall: z.boolean(),
  visibleRacket: z.boolean(),
  stroke: videoStroke,
})

// The provider's existing three checks are for forehands only. A replay-only
// clip is not eligible even if it has every mark and a usable skeleton.
export const visualMeta = archiveMeta.extend({
  stroke: z.literal('forehand'), context: trainingContext, enabled: z.literal(true).optional(),
})

// The samples are for local replay only. A provider must project individual fields, not serialize this object.
export type VisualClip = Omit<PoseDraft, 'samples'> & z.infer<typeof archiveMeta> & { enabled?: boolean }

export function comparableVisualHistory(current: Omit<VisualClip, 'frames'>, history: Omit<VisualClip, 'frames'>) {
  return current.stroke === 'forehand' && trainingContext.safeParse(current.context).success &&
    current.enabled !== false && history.enabled !== false &&
    current.ownerScope === history.ownerScope && current.trainingId !== history.trainingId &&
    current.id !== history.id && current.videoFingerprint !== history.videoFingerprint &&
    current.date > history.date && current.stroke === history.stroke && current.mirrored === history.mirrored &&
    current.context !== 'unknown' && current.context === history.context &&
    current.cameraAngle !== 'unknown' && current.cameraAngle === history.cameraAngle &&
    current.dominantHand === history.dominantHand && current.quality.usable && history.quality.usable
}
