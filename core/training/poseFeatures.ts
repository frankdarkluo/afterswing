import { z } from 'zod'
import { dominantHand, type DominantHand } from './visual.ts'

export const maxPoseFrames = 6
export const maxFrameLength = 220 * 1024
export const maxFrameEdge = 640
export const poseModel = 'MediaPipe Pose Landmarker Full'
export const modelVersion = 'float16/1 · tasks-vision 1.5.0'
export const posePhases = {
  start: '起点',
  end: '终点',
  preparation: '完成准备',
  ball_bounce: '来球落地',
  unit_turn: '转体',
  backswing: '引拍',
  forward_swing: '前挥',
  contact: '击球',
  follow_through: '随挥',
  recovery: '还原',
  unmarked: '未标阶段',
}
export type PosePhase = keyof typeof posePhases
export type PoseMark = { phase: PosePhase; timestampMs: number }
export type PoseView = { dominantHand: DominantHand; mirrored: boolean; frameWidth: number; frameHeight: number }

const time = z.int().nonnegative()
const unit = z.number().min(0).max(1)
const degree = z.number().min(0).max(180).optional()
const point = z.strictObject({ x: unit, y: unit, visibility: unit })
const bodyJoint = (i: number) => (i >= 11 && i <= 16) || (i >= 23 && i <= 32)
const measurements = {
  elbowDeg: degree,
  kneeDeg: degree,
  shoulderSpan: z.number().nonnegative().optional(),
  hipSpan: z.number().nonnegative().optional(),
  wristX: z.number().optional(),
  wristY: z.number().optional(),
}
const sample = z.strictObject({
  timestampMs: time,
  people: z.int().min(0).max(2),
  landmarks: z.array(point.nullable()).length(33),
  ...measurements,
}).refine(s => s.landmarks.every((p, i) => !p || (s.people === 1 && bodyJoint(i))))
export type PoseSample = z.infer<typeof sample>
export type PosePoint = z.infer<typeof point>

const features = z.strictObject({
  elbowMinDeg: degree,
  elbowMaxDeg: degree,
  kneeMinDeg: degree,
  kneeMaxDeg: degree,
  shoulderSpanChange: z.number().nonnegative().optional(),
  hipSpanChange: z.number().nonnegative().optional(),
  wristTravel: z.number().nonnegative().optional(),
  preparationToBounceMs: z.int().min(-3000).max(3000).optional(),
})
export type PoseFeatures = z.infer<typeof features>
export const poseFeatureKeys = Object.keys(features.shape) as (keyof PoseFeatures)[]
const quality = z.strictObject({
  usable: z.boolean(),
  multiplePeople: z.boolean(),
  visibility: unit,
  occlusion: z.boolean(),
  contactFeetVisible: z.boolean().optional(),
  reliableFeatures: z.array(z.enum(poseFeatureKeys)).max(poseFeatureKeys.length),
  missingFeatures: z.array(z.enum(poseFeatureKeys)).max(poseFeatureKeys.length),
})
export type PoseQuality = z.infer<typeof quality>

const frame = z.strictObject({
  id: z.string().regex(/^f[1-6]$/),
  timestampMs: time,
  phase: z.enum(Object.keys(posePhases) as PosePhase[]),
  imageDataUrl: z.string().max(maxFrameLength).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/),
})
export type PoseFrame = z.infer<typeof frame>

function timing(frames: PoseMark[]) {
  const preparation = frames.find(f => f.phase === 'preparation')
  const bounce = frames.find(f => f.phase === 'ball_bounce')
  if (preparation && bounce) return bounce.timestampMs - preparation.timestampMs
}

function chronological(rows: { timestampMs: number }[], durationMs: number) {
  return rows.length > 0 && rows.at(-1)!.timestampMs - rows[0].timestampMs <= 3600 &&
    rows.every(({ timestampMs: t }, i) => t < durationMs && (!i || rows[i - 1].timestampMs < t))
}

// Check the browser JPEG's start-of-frame dimensions before accepting stored or model-bound images.
function matchesSize(dataUrl: string, width: number, height: number) {
  const body = dataUrl.slice('data:image/jpeg;base64,'.length)
  if (body.length % 4 || body.length > maxFrameLength) return false
  try {
    if (!atob(body.slice(-8)).endsWith('\xff\xd9')) return false
    const head = atob(body.slice(0, 2048))
    const word = (p: number) => head.charCodeAt(p) * 256 + head.charCodeAt(p + 1)
    for (let i = 2; i + 8 < head.length && head.charCodeAt(i) === 255; i += 2 + word(i + 2)) {
      const marker = head.charCodeAt(i + 1)
      if (marker >= 0xc0 && marker <= 0xc2) return word(i + 5) === height && word(i + 7) === width
    }
  } catch { return false }
  return false
}

export const poseClipSchema = z.strictObject({
  videoFingerprint: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  poseModel: z.literal(poseModel),
  modelVersion: z.literal(modelVersion),
  dominantHand,
  mirrored: z.boolean(),
  frameWidth: z.int().min(1).max(maxFrameEdge),
  frameHeight: z.int().min(1).max(maxFrameEdge),
  durationMs: z.int().positive(),
  elapsedMs: time,
  inferenceMs: time.optional(),
  frames: z.array(frame).min(1).max(maxPoseFrames),
  features,
  quality,
}).refine(({ frames, features, quality, durationMs, frameWidth, frameHeight }) => {
  const marks = frames.filter(f => f.phase !== 'unmarked')
  const bounded = marks.some(m => m.phase === 'start' || m.phase === 'end')
  return quality.usable && !quality.multiplePeople && chronological(frames, durationMs) &&
    frames.every((f, i) => f.id === 'f' + (i + 1) && matchesSize(f.imageDataUrl, frameWidth, frameHeight)) &&
    (!bounded || (frames[0].phase === 'start' && frames.at(-1)!.phase === 'end' &&
      frames.at(-1)!.timestampMs - frames[0].timestampMs >= 400)) &&
    new Set(marks.map(f => f.phase)).size === marks.length &&
    (marks.length < 2 || marks.at(-1)!.timestampMs - marks[0].timestampMs <= 3000) &&
    timing(frames) === features.preparationToBounceMs &&
    features.elbowMinDeg !== undefined && features.elbowMaxDeg !== undefined &&
    features.elbowMinDeg <= features.elbowMaxDeg &&
    (features.kneeMinDeg === undefined) === (features.kneeMaxDeg === undefined) &&
    (features.kneeMinDeg ?? 0) <= (features.kneeMaxDeg ?? 180) &&
    quality.reliableFeatures.length + quality.missingFeatures.length === poseFeatureKeys.length &&
    poseFeatureKeys.every(key => quality.reliableFeatures.includes(key) === (features[key] !== undefined) &&
      quality.missingFeatures.includes(key) === (features[key] === undefined))
})

const draft = poseClipSchema.safeExtend({ samples: z.array(sample).min(3).max(48) })
export type PoseDraft = z.infer<typeof draft>

export function isPoseClip(value: unknown): value is Omit<PoseDraft, 'samples'> {
  return poseClipSchema.safeParse(value).success
}

export function isPoseDraft(value: unknown): value is PoseDraft {
  const checked = draft.safeParse(value)
  if (!checked.success) return false
  const { samples, durationMs, frames, quality, features, dominantHand } = checked.data
  if (!chronological(samples, durationMs)) return false
  if (frames[0].phase === 'start' && (frames[0].timestampMs !== samples[0].timestampMs ||
      frames.at(-1)!.timestampMs !== samples.at(-1)!.timestampMs)) return false
  const keys = Object.keys(measurements) as (keyof typeof measurements)[]
  for (const s of samples) {
    const metrics = project(s, checked.data)
    if (keys.some(k => metrics[k] !== s[k])) return false
  }
  const expected = summarizePose(samples, frames, dominantHand)
  return expected.quality.usable && expected.quality.visibility === quality.visibility &&
    expected.quality.occlusion === quality.occlusion && expected.quality.contactFeetVisible === quality.contactFeetVisible &&
    poseFeatureKeys.every(k => expected.features[k] === features[k])
}

// Keep one stroke, including all manual times. Fill unused frame slots with the most distant samples.
export function poseTimeline(durationMs: number, anchorMs: number, marks: PoseMark[], confined = false) {
  if (!Number.isSafeInteger(durationMs) || durationMs < 250 || !Number.isSafeInteger(anchorMs))
    throw Error('无法定位这一拍，请换一段至少 0.25 秒的录像。')
  if (marks.some(m => !Object.hasOwn(posePhases, m.phase) || m.phase === 'unmarked'))
    throw Error('请选择要标记的动作阶段。')
  if (marks.length > maxPoseFrames || new Set(marks.map(m => m.phase)).size !== marks.length ||
      new Set(marks.map(m => m.timestampMs)).size !== marks.length ||
      marks.some(m => !Number.isSafeInteger(m.timestampMs) || m.timestampMs < 0 || m.timestampMs >= durationMs))
    throw Error('请为不同阶段选择不同画面，最多标 6 处。')
  const keys = new Map<number, PosePhase>(marks.map(m => [m.timestampMs, m.phase]))
  if (!keys.size) keys.set(Math.max(0, Math.min(durationMs - 1, anchorMs)), 'unmarked')
  const first = Math.min(...keys.keys())
  const last = Math.max(...keys.keys())
  if (marks.some(m => (m.phase === 'start' && m.timestampMs !== first) || (m.phase === 'end' && m.timestampMs !== last)))
    throw Error('起点须在所有标记之前，终点须在所有标记之后。')
  if (last - first > 3000) throw Error('请只标同一拍，最早和最晚的标记相隔不超过 3 秒。')
  // A highlights reel may cut straight to another point. Don't pad a user-bounded shot.
  if (keys.get(first) === 'start' && keys.get(last) === 'end') confined = true
  if (confined && last - first < 400) throw Error('请在同一镜头标记两处，至少相隔 0.4 秒。')
  const span = confined ? last - first : Math.min(durationMs - 1, Math.max(2000, last - first + 600))
  const start = Math.max(0, Math.min(durationMs - 1 - span, Math.floor((first + last - span) / 2)))
  const separation = (t: number) => Math.min(...[...keys.keys()].map(k => Math.abs(k - t)))
  const times = [...keys.keys()]
  for (let t = start; t <= start + span; t += 100) if (separation(t) >= 40) times.push(t)
  while (keys.size < Math.min(maxPoseFrames, times.length)) {
    const next = times.reduce((a, b) => separation(a) >= separation(b) ? a : b)
    keys.set(next, 'unmarked')
  }
  return times.sort((a, b) => a - b).map(timestampMs => ({ timestampMs, phase: keys.get(timestampMs) }))
}

export const minVisibility = 0.6
const round = (value: number) => Math.round(value * 1000) / 1000
type XY = { x: number; y: number }
const distance = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y)
const midpoint = (a: XY, b: XY) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

function angle(a?: XY, b?: XY, c?: XY) {
  if (!a || !b || !c || distance(a, b) < 0.01 || distance(b, c) < 0.01) return
  const radians = Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)
  return Math.round(Math.acos(Math.cos(radians)) * 180 / Math.PI)
}

// Detection runs on an unmirrored image. Store points back in the original video's coordinates.
// Retain shoulders through feet only, never the face, world coordinates or segmentation masks.
export function poseSample(timestampMs: number, poses: PosePoint[][], view: PoseView): PoseSample {
  const landmarks: PoseSample['landmarks'] = Array(33).fill(null)
  const sample: PoseSample = { timestampMs, landmarks, people: Math.min(2, poses.length) }
  if (poses.length !== 1) return sample
  for (let i = 11; i <= 32; i++) {
    if (!bodyJoint(i)) continue
    const joint = poses[0][i]
    if (!joint || ![joint.x, joint.y, joint.visibility].every(n => n >= 0 && n <= 1)) continue
    const { x, y, visibility } = joint
    landmarks[i] = { x: view.mirrored ? 1 - x : x, y, visibility }
  }
  return project(sample, view)
}

function project({ timestampMs, people, landmarks }: PoseSample, view: PoseView) {
  const sample: PoseSample = { timestampMs, people, landmarks }
  // Use image-height units on both axes; screen-space angles are not 3D joint angles.
  const p = landmarks.map(point => point && point.visibility >= minVisibility
    ? { x: (view.mirrored ? 1 - point.x : point.x) * view.frameWidth / view.frameHeight, y: point.y } : undefined)
  const s = view.dominantHand === 'left' ? 0 : 1
  sample.elbowDeg = angle(p[11 + s], p[13 + s], p[15 + s])
  sample.kneeDeg = angle(p[23 + s], p[25 + s], p[27 + s])
  if (!p[11] || !p[12] || !p[23] || !p[24]) return sample
  const hips = midpoint(p[23], p[24])
  const torso = distance(midpoint(p[11], p[12]), hips)
  if (torso < 0.06) return sample
  sample.shoulderSpan = round(distance(p[11], p[12]) / torso)
  sample.hipSpan = round(distance(p[23], p[24]) / torso)
  const wrist = p[15 + s]
  if (wrist) {
    sample.wristX = round((wrist.x - hips.x) / torso)
    sample.wristY = round((wrist.y - hips.y) / torso)
  }
  return sample
}

export function clearPose(s: PoseSample): s is PoseSample & {
  shoulderSpan: number; hipSpan: number; elbowDeg: number; wristX: number; wristY: number
} {
  return s.people === 1 && s.shoulderSpan !== undefined && s.hipSpan !== undefined &&
    s.elbowDeg !== undefined && s.wristX !== undefined && s.wristY !== undefined
}

// During playback an overlay may follow the nearest 10 Hz sample. A paused
// picture, a saved frame and any numeric readout require an exact timestamp.
export function poseAt(samples: readonly PoseSample[], ms: number, playing = false) {
  if (!samples.length || ms < samples[0].timestampMs || ms > samples.at(-1)!.timestampMs) return
  const delta = (s: PoseSample) => Math.abs(s.timestampMs - ms)
  const s = samples.reduce((a, b) => delta(a) <= delta(b) ? a : b)
  if (delta(s) <= (playing ? 65 : 0) && clearPose(s)) return s
}

// Image coordinates, not torso-normalised travel or an inferred racket path.
// Break the trace at a missing joint, a missed sample or another subject.
export function wristTrail(samples: readonly PoseSample[], until: PoseSample, hand: DominantHand) {
  const trail: PosePoint[] = []
  let next = until.timestampMs
  for (let i = samples.indexOf(until); i >= 0; i--) {
    const sample = samples[i]
    const wrist = sample.landmarks[hand === 'left' ? 15 : 16]
    if (!clearPose(sample) || !wrist || wrist.visibility < minVisibility || next - sample.timestampMs > 150) break
    trail.push(wrist)
    next = sample.timestampMs
  }
  return trail.reverse()
}

export function summarizePose(samples: PoseSample[], frames: PoseMark[], hand: DominantHand) {
  const right = hand === 'right' ? 1 : 0
  const essential = [11, 12, 23, 24, 13 + right, 15 + right]
  const confidence = samples.flatMap(s => essential.map(i => s.landmarks[i]?.visibility ?? 0))
  const visibility = round(confidence.reduce((sum, n) => sum + n, 0) / Math.max(1, confidence.length))
  const minimum = Math.max(3, Math.ceil(samples.length * 0.75))
  const clear = samples.filter(clearPose)
  const multiplePeople = samples.some(s => s.people > 1)
  const usable = !multiplePeople && clear.length >= minimum && frames.length > 0 &&
    frames.every(f => clear.some(s => s.timestampMs === f.timestampMs))
  const occlusion = clear.length !== samples.length || samples.some(s => s.kneeDeg === undefined)
  const features: PoseFeatures = {}
  if (usable) {
    const elbows = clear.map(s => s.elbowDeg)
    features.elbowMinDeg = Math.min(...elbows)
    features.elbowMaxDeg = Math.max(...elbows)
    const knees = clear.flatMap(s => s.kneeDeg ?? [])
    if (knees.length >= minimum) {
      features.kneeMinDeg = Math.min(...knees)
      features.kneeMaxDeg = Math.max(...knees)
    }
    const shoulders = clear.map(s => s.shoulderSpan)
    const hips = clear.map(s => s.hipSpan)
    features.shoulderSpanChange = round(Math.max(...shoulders) - Math.min(...shoulders))
    features.hipSpanChange = round(Math.max(...hips) - Math.min(...hips))
    if (clear.length === samples.length) {
      const wrist = clear.map(s => ({ x: s.wristX, y: s.wristY }))
      features.wristTravel = round(wrist.slice(1).reduce((sum, p, i) => sum + distance(wrist[i], p), 0))
    }
    const delta = timing(frames)
    if (delta !== undefined) features.preparationToBounceMs = delta
  }
  const contact = frames.find(f => f.phase === 'contact')
  const feet = contact && samples.find(s => s.timestampMs === contact.timestampMs)?.landmarks
  const quality: PoseQuality = {
    usable, multiplePeople, visibility, occlusion,
    // The front foot cannot be inferred from handedness or stance. Require both ankles and feet.
    ...(contact && { contactFeetVisible: !!feet && [27, 28, 31, 32].every(i => (feet[i]?.visibility ?? 0) >= minVisibility) }),
    reliableFeatures: poseFeatureKeys.filter(key => features[key] !== undefined),
    missingFeatures: poseFeatureKeys.filter(key => features[key] === undefined),
  }
  return { features, quality }
}
