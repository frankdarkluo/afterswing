import { z } from 'zod'
import { poseFeatureKeys, type PoseFeatures, type PoseMark } from '../training/poseFeatures.ts'
import { strokes } from '../training/training.ts'
import { cameraLabels, contextLabels, strokeLabels, type VideoStroke } from '../training/visual.ts'
import type { Episode, RecordedShot, VisualRecord } from './visualMemory.ts'

export const maxTrainingShots = 12

// These are player selections, not classifications by the pose detector.
const tags = (category: string) => Object.values(strokes[category].tags)
export const focusChoices: Record<VideoStroke, string[]> = {
  forehand: [...tags('fh').map(t => t.includes('正手') ? t : '正手' + t), '正手切削', '正手挑高', '正手放小球'],
  backhand: [...tags('bh').map(t => t.endsWith('反') ? t : '反手' + t), '反手切削', '反手挑高', '反手放小球'],
  serve: ['一发', '二发', ...tags('sv').filter(t => t !== '一发和二发').map(t =>
    t === '抛球' ? '发球抛球' : t.includes('发球') ? t : t + '发球')],
  return: ['正手接发', '反手接发', ...tags('rt')],
  volley: tags('vo'),
}

const note = z.string().trim().min(1).max(240).optional()
export const shotDetails = z.strictObject({
  enabled: z.boolean(), focus: z.string().max(40).optional(), feeling: note, coachNote: note,
})
export type ShotDetails = z.infer<typeof shotDetails>

// The first slot keeps the v3 layout. The remaining slots share this training's
// revision and transaction, but never the first slot's interpretation.
export function recordShots(row?: VisualRecord): RecordedShot[] {
  if (!row?.episode) return []
  return [{ episode: row.episode, decision: row.decision }, ...(row.otherShots ?? []).map(s => ({ ...s }))]
}

export function shotFields(shots: RecordedShot[]) {
  return {
    episode: shots[0]?.episode, decision: shots[0]?.decision,
    otherShots: shots.length > 1 ? shots.slice(1) : undefined,
  }
}

export function planShot(row?: VisualRecord) {
  return recordShots(row).find(({ episode }) => row?.plan?.evidenceRefs.includes(episode.id))
}

export function participates(e: Pick<Episode, 'enabled'>) {
  return e.enabled === undefined || e.enabled === true
}

export function withdrawn({ episode, decision }: RecordedShot) {
  return !!episode.withdrawn || decision?.observation === 'rejected' || decision?.assessment === 'correction'
}

type Capture = Pick<Episode, 'videoFingerprint' | 'frames'>
export function sameCapture(a: Capture, b: Capture) {
  return a.videoFingerprint === b.videoFingerprint && a.frames.length === b.frames.length &&
    a.frames.every((f, i) => f.timestampMs === b.frames[i].timestampMs)
}

export type ArchiveShot = ShotDetails & {
  id: string
  trainingId: string
  date: string
  revision: number
  stroke: (typeof strokeLabels)[VideoStroke]
  frames: (PoseMark & { id: string })[]
  context: string
  camera: string
  hand: '左手' | '右手'
  mirrored: boolean
  hasSkeleton: boolean
  features: PoseFeatures
  quality: { visibility: number; occlusion: boolean }
  withdrawn?: boolean
}

// Local picker index, not an export. Project explicitly: no JPEGs, file hashes,
// owner IDs, joint sequences or model judgments in the picker.
export function archiveShots(records: readonly VisualRecord[]): ArchiveShot[] {
  return records.flatMap(row => recordShots(row).flatMap(({ episode: e, decision }): ArchiveShot[] => {
    if (e.ownerScope !== row.ownerScope || e.trainingId !== row.trainingId || e.date !== row.date ||
        !e.quality.usable || e.quality.multiplePeople || !Object.hasOwn(strokeLabels, e.stroke)) return []
    return [{
      id: e.id, trainingId: row.trainingId, date: row.date, revision: row.sourceRevision,
      stroke: strokeLabels[e.stroke], context: contextLabels[e.context], camera: cameraLabels[e.cameraAngle],
      enabled: participates(e), hand: e.dominantHand === 'left' ? '左手' : '右手',
      mirrored: e.mirrored, hasSkeleton: e.hasSkeleton,
      frames: e.frames.map(({ id, phase, timestampMs }) => ({ id, phase, timestampMs })),
      features: Object.fromEntries(poseFeatureKeys.filter(key => e.quality.reliableFeatures.includes(key))
        .map(key => [key, e.features[key]])),
      quality: { visibility: e.quality.visibility, occlusion: e.quality.occlusion },
      ...(withdrawn({ episode: e, decision }) && { withdrawn: true }),
      ...(e.focus && { focus: e.focus }), ...(e.feeling && { feeling: e.feeling }), ...(e.coachNote && { coachNote: e.coachNote }),
    }]
  })).sort((a, b) => b.date.localeCompare(a.date))
}
