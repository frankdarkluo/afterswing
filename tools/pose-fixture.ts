import { modelVersion, poseModel, poseSample, summarizePose, type PoseDraft, type PosePhase } from '../core/training/poseFeatures.ts'

// Synthetic coordinates and a blank 64×48 JPEG. No user footage or model results.
export function syntheticLandmarks() {
  return Array.from({ length: 33 }, (_, i) => ({
    x: i % 2 ? 0.4 : 0.6,
    y: i < 11 ? 0.1 : i < 23 ? 0.2 + Math.floor((i - 11) / 2) * 0.1 : 0.5 + Math.floor((i - 23) / 2) * 0.1,
    visibility: 0.95,
  }))
}

export function syntheticPoseDraft(): PoseDraft {
  const view = { frameWidth: 64, frameHeight: 48, dominantHand: 'right' as const, mirrored: false }
  const phases: PosePhase[] = ['unit_turn', 'backswing', 'preparation', 'ball_bounce', 'forward_swing', 'contact']
  const imageDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABLAAEBAAAAAAAAAAAAAAAAAAAABwEBAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAABEBAAAAAAAAAAAAAAAAAAAAAP/AABEIADAAQAMBIgACEQADEQD/2gAMAwEAAhEDEQA/AL+AAAAAAAAAAAAAAAAAAAAAAAD/2Q=='
  const frames = phases.map((phase, i) => ({ id: 'f' + (i + 1), timestampMs: i * 200, phase, imageDataUrl }))
  const samples = frames.map(({ timestampMs }, i) => {
    const points = syntheticLandmarks()
    points[16].x += i * 0.05
    return poseSample(timestampMs, [points], view)
  })
  return {
    ...view, videoFingerprint: 'sha256:' + '1'.repeat(64), poseModel, modelVersion,
    elapsedMs: 0, durationMs: 1200, frames, samples, ...summarizePose(samples, frames, view.dominantHand),
  }
}
