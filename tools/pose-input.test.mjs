import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import {
  isPoseClip, isPoseDraft, maxFrameLength, maxPoseFrames, poseAt, poseSample, poseTimeline, summarizePose, wristTrail,
} from '../core/training/poseFeatures.ts'
import { analyzePose, videoFingerprint } from '../frontend/src/training/poseAnalyzer.ts'
import { dragCrop, originalPoint, validCrop, videoPoint } from '../frontend/src/training/videoCrop.ts'
import { decodedFrame, matchesStep, replayTime, stepTime } from '../frontend/src/training/videoFrames.ts'
import { syntheticLandmarks, syntheticPoseDraft } from './pose-fixture.ts'

const view = { dominantHand: 'right', mirrored: false, frameWidth: 640, frameHeight: 320 }
const marks = [{ phase: 'ball_bounce', timestampMs: 2711 }, { phase: 'preparation', timestampMs: 2492 }]

test('paused joint overlays require the exact sample; wrist trails stop at missing poses and never project future frames', () => {
  const samples = [0, 100, 200, 300, 400, 700].map((t, i) => {
    const joints = syntheticLandmarks()
    joints[16].x = .5 + i / 20
    return poseSample(t, i === 2 ? [] : [joints], view)
  })
  assert.equal(poseAt(samples, 99), undefined)
  assert.equal(poseAt(samples, 99, true), samples[1])
  assert.equal(poseAt(samples, 700), samples.at(-1))
  for (const t of [-1, 200, 600, 701]) assert.equal(poseAt(samples, t, true), undefined)
  assert.deepEqual(wristTrail(samples, samples[1], 'right'), [samples[0].landmarks[16], samples[1].landmarks[16]])
  assert.deepEqual(wristTrail(samples, samples[4], 'left'), [samples[3].landmarks[15], samples[4].landmarks[15]])
  assert.deepEqual(wristTrail(samples, samples[5], 'right'), [samples[5].landmarks[16]])
  assert.deepEqual(wristTrail(samples, samples[2], 'right'), [])
  assert.deepEqual(wristTrail(samples, { ...samples[1] }, 'right'), [])
  const mirrored = [poseSample(0, [syntheticLandmarks()], { ...view, mirrored: true })]
  const [wrist] = wristTrail(mirrored, mirrored[0], 'right')
  assert.equal(wrist.x, .4)
  assert.deepEqual(originalPoint(wrist, { left: 320, right: 520, top: 0, bottom: 200 }), [400, 80])
})

test('a bounded single-stroke timeline preserves manual media times without assuming a frame rate', () => {
  const samples = poseTimeline(600000, 530000, marks)
  assert.deepEqual(samples.filter(s => s.phase && s.phase !== 'unmarked'), marks.toReversed())
  assert.equal(samples.filter(s => s.phase).length, maxPoseFrames)
  assert.ok(samples.every((s, i) => i === 0 || samples[i - 1].timestampMs < s.timestampMs))
  assert.ok(samples.at(-1).timestampMs - samples[0].timestampMs <= 3600)
  for (const t of [0, 500, 1000]) {
    const plan = poseTimeline(1000, t, [])
    assert.ok(plan.some(s => s.timestampMs === Math.min(t, 999) && s.phase === 'unmarked'))
    assert.ok(plan.every(s => s.timestampMs >= 0 && s.timestampMs < 1000))
  }
  for (const duration of [0, 100, Infinity, NaN]) assert.throws(() => poseTimeline(duration, 0, []))
  assert.throws(() => poseTimeline(6000, 0, [...marks, { phase: 'contact', timestampMs: 5600 }]))
  assert.throws(() => poseTimeline(3000, 0, [...marks, { phase: 'contact', timestampMs: 2492 }]))
  assert.throws(() => poseTimeline(3000, 0, [...marks, { ...marks[0], timestampMs: 1000 }]))
  for (const phase of ['unmarked', 'not-a-phase', 'toString'])
    assert.throws(() => poseTimeline(3000, 0, [{ phase, timestampMs: 222 }]))
})

test('a confined shot never samples past the first or last mark, even at a hard cut', () => {
  const first = { phase: 'unit_turn', timestampMs: 1033 }
  const end = timestampMs => ({ phase: 'contact', timestampMs })
  for (const last of [1433, 1778, 4033]) {
    const timeline = poseTimeline(6000, 5000, [end(last), first], true)
    assert.deepEqual(timeline[0], first)
    assert.deepEqual(timeline.at(-1), end(last))
    assert.ok(timeline.every(f => f.timestampMs >= first.timestampMs && f.timestampMs <= last))
  }
  for (const invalid of [[], [first], [first, end(1432)]])
    assert.throws(() => poseTimeline(6000, 2000, invalid, true), /0.4 秒/)
  const window = [{ phase: 'start', timestampMs: 33610 }, { phase: 'end', timestampMs: 34356 }]
  assert.deepEqual(poseTimeline(115610, 35000, window), poseTimeline(115610, 35000, window, true))
  assert.deepEqual(poseTimeline(115610, 35000, window, true).map(f => f.timestampMs),
    [33610, 33710, 33810, 33910, 34010, 34110, 34210, 34310, 34356])
  for (const timestampMs of [33600, 34360])
    assert.throws(() => poseTimeline(115610, 34000, [...window, { phase: 'contact', timestampMs }]), /起点/)
})

test('a saved range must include both edges in the right order and no samples from another shot', () => {
  const bounded = syntheticPoseDraft()
  bounded.frames[0].phase = 'start'
  assert.equal(isPoseDraft(bounded), false)
  bounded.frames.at(-2).phase = 'contact'
  bounded.frames.at(-1).phase = 'end'
  const { samples, ...clip } = bounded
  assert.equal(isPoseClip(clip), true)
  assert.equal(isPoseDraft(bounded), true)
  assert.equal(isPoseDraft({ ...bounded, samples: [...samples, { ...samples.at(-1), timestampMs: 1100 }] }), false)
  bounded.frames[0].phase = 'end'
  bounded.frames.at(-1).phase = 'start'
  assert.equal(isPoseClip(clip), false)
})

test('dragging in either direction clips letterbox and pillarbox padding to the source picture', () => {
  const bounds = { left: 20, top: 100, width: 320, height: 260 }
  const at = (clientX, clientY, w = 1920, h = 1080) => videoPoint({ clientX, clientY }, bounds, w, h)
  assert.deepEqual(at(20, 100), { x: 0, y: 0 })
  assert.deepEqual(at(180, 230), { x: 960, y: 540 })
  assert.deepEqual(dragCrop(at(380, 390), at(180, 130)), { left: 960, top: 0, right: 1920, bottom: 1080 })
  assert.deepEqual(at(20, 230, 100, 200), { x: 0, y: 100 })
  assert.deepEqual(at(245, 295, 100, 200), { x: 100, y: 150 })
  const box = dragCrop(at(20, 101), at(330, 138))
  assert.equal(validCrop(box, 1920, 1080), false) // entirely in the top black bar
  const crop = { left: 100, top: 40, right: 500, bottom: 240 }
  assert.ok(validCrop(crop, 640, 320))
  for (const change of [{ left: -1 }, { right: 641 }, { bottom: 321 }, { top: NaN }, { left: 480 }, { top: 44.5 }])
    assert.equal(validCrop({ ...crop, ...change }, 640, 320), false)
  const points = syntheticLandmarks()
  points[16] = { x: 0.75, y: 0.5, visibility: 1 }
  const wrist = poseSample(0, [points], { ...view, mirrored: true }).landmarks[16]
  assert.deepEqual(originalPoint(wrist, crop), [200, 140]) // the model's mirror correction is undone exactly once
})

test('frame stepping checks both PTS and duration in either direction, not just a changed playback clock', () => {
  const current = { timestampUs: 366667, durationUs: 33333 }
  const next = { timestampUs: 400000, durationUs: 33333 }
  const forward = { from: current, direction: 1 }
  const back = { from: next, direction: -1 }
  assert.equal(stepTime(forward), 0.401)
  assert.equal(stepTime(back), 0.399)
  assert.equal(matchesStep(forward, next), true)
  assert.equal(matchesStep(back, current), true)
  assert.equal(matchesStep(forward, { ...next, timestampUs: 400001 }), true)
  for (const invalid of [undefined, current, { ...next, timestampUs: 433333 }, { ...next, timestampUs: 333333 },
    { ...next, durationUs: 16667 }, { ...next, durationUs: null }]) assert.equal(matchesStep(forward, invalid), false)
  assert.equal(stepTime({ from: { ...current, durationUs: null }, direction: 1 }), undefined)
  assert.equal(replayTime(33, true), 0.034)
  assert.equal(replayTime(33, false), 0.033)
})

test('59 fps on a 90 kHz clock: adjacent pictures pass in both directions, skipped frames do not', () => {
  const a = { timestampUs: 25305100, durationUs: 16944 }
  const b = { timestampUs: 25322056, durationUs: 16956 }
  assert.ok(matchesStep({ from: a, direction: 1 }, b))
  assert.ok(matchesStep({ from: b, direction: -1 }, a))
  assert.equal(matchesStep({ from: a, direction: 1 }, { ...b, timestampUs: 25339000 }), false)
  assert.equal(matchesStep({ from: a, direction: 1 }, { ...b, durationUs: 16667 }), false)
})

test('read the decoded picture, close it even for invalid timestamps, and fall back on unsupported formats', t => {
  const original = globalThis.VideoFrame
  t.after(() => {
    if (original) globalThis.VideoFrame = original
    else delete globalThis.VideoFrame
  })
  const video = { currentTime: 0.832, duration: 1, readyState: 2, pts: 800000 }
  let closed = 0
  globalThis.VideoFrame = class {
    constructor(v) {
      if (v.unsupported) throw Error('Not supported')
      this.timestamp = v.pts
      this.duration = 33333
    }
    close() { closed++ }
  }
  assert.deepEqual(decodedFrame(video), { timestampMs: 800, timestampUs: 800000, durationUs: 33333 })
  for (const change of [{ pts: -1 }, { pts: 1000000 }, { seeking: true }, { readyState: 1 }, { unsupported: true }])
    assert.equal(decodedFrame({ ...video, ...change }), undefined)
  assert.equal(closed, 3)
  delete globalThis.VideoFrame
  assert.equal(decodedFrame(video), undefined)
})

test('2D projection accounts for aspect ratio, actual hand and corrected mirrored video', () => {
  const points = syntheticLandmarks()
  points[14] = { x: 0.7, y: 0.4, visibility: 1 }
  points[16] = { x: 0.8, y: 0.2, visibility: 1, z: 0.7 }
  const right = poseSample(1, [points], view)
  const left = poseSample(1, [points], { ...view, dominantHand: 'left' })
  const mirrored = poseSample(1, [points], { ...view, mirrored: true })
  assert.equal(right.elbowDeg, 90)
  assert.equal(left.elbowDeg, 180)
  assert.equal(right.wristX, 2)
  assert.equal(mirrored.elbowDeg, right.elbowDeg)
  assert.equal(mirrored.wristX, right.wristX)
  assert.equal(mirrored.landmarks[16].x, 1 - points[16].x)
  assert.ok(right.landmarks.slice(0, 11).every(p => p === null))
  assert.ok(!('z' in right.landmarks[16]))
  assert.ok(right.landmarks[31] && right.landmarks[32])
})

test('multiple people, missing subject, invisible marked wrist or short torso cannot produce evidence', () => {
  const points = syntheticLandmarks()
  const { samples, frames } = syntheticPoseDraft()
  const multiple = poseSample(0, [points, points], view)
  const missing = poseSample(0, [], view)
  points[16].visibility = 0.4
  const wrist = poseSample(0, [points], view)
  points[16].visibility = 1
  points[11].y = points[12].y = 0.5
  const small = poseSample(0, [points], view)
  for (const s of [multiple, missing, wrist, small]) {
    const result = summarizePose([s, ...samples.slice(1)], frames, 'right')
    assert.equal(result.quality.usable, false)
    assert.deepEqual(result.features, {})
    assert.equal(result.quality.multiplePeople, s === multiple)
  }
  assert.equal(summarizePose([], [], 'left').quality.visibility, 0)
  assert.equal(wrist.wristX, undefined)
  assert.ok(multiple.landmarks.every(p => !p))
})

test('only visible features are reported; wrist travel is not interpolated across gaps, timing requires both marks', () => {
  const points = syntheticLandmarks()
  points[28].x = 1.1
  const samples = Array.from({ length: 8 }, (_, i) => poseSample(i * 100, [points], view))
  const frames = [{ phase: 'preparation', timestampMs: 500 }, { phase: 'ball_bounce', timestampMs: 400 }]
  const { features, quality } = summarizePose(samples, frames, 'right')
  assert.equal(quality.usable, true)
  assert.equal(quality.occlusion, true)
  assert.ok(quality.missingFeatures.includes('kneeMinDeg'))
  assert.equal(features.kneeMinDeg, undefined)
  assert.equal(features.wristTravel, 0)
  assert.equal(features.preparationToBounceMs, -100)
  samples[1] = poseSample(100, [], view)
  const partial = summarizePose(samples, frames.slice(1), 'right')
  assert.equal(partial.quality.usable, true)
  assert.equal(partial.features.preparationToBounceMs, undefined)
  assert.equal(partial.features.wristTravel, undefined)
  samples[2] = poseSample(200, [], view)
  samples[3] = poseSample(300, [], view)
  assert.equal(summarizePose(samples, frames, 'right').quality.usable, false)
})

test('local records reject malformed frames, unrelated payloads and evidence inconsistent with stored joints', () => {
  const good = syntheticPoseDraft()
  const { samples, ...clip } = good
  assert.equal(isPoseDraft(JSON.parse(JSON.stringify(good))), true)
  assert.equal(isPoseClip(clip), true)
  assert.equal(isPoseClip(good), false)
  assert.equal(isPoseDraft(clip), false)
  for (const change of [
    d => { d.uri = 'blob:local' }, d => { d.samples[1].landmarks[0] = samples[1].landmarks[11] },
    d => { d.durationMs = 4000; d.frames.at(-1).timestampMs = d.samples.at(-1).timestampMs = 3200 },
    d => { d.samples[0].landmarks[14].x = 0.65 }, d => { d.quality.usable = false },
    d => { d.quality.reliableFeatures.push('elbowMinDeg') }, d => { d.frames.reverse() },
    d => { d.frames[1].id = 'f1' }, d => { d.frames[2].timestampMs++ }, d => { d.samples[2].timestampMs++ },
    d => { d.frames[0].imageDataUrl = 'https://example.invalid/clip.jpg' },
    d => { d.frames[0].imageDataUrl = 'data:image/jpeg;base64,/9j/AAAA' },
    d => { d.frames[0].imageDataUrl += 'a'.repeat(maxFrameLength) }, d => { d.frameWidth = 63 },
    d => { d.features.preparationToBounceMs *= -1 }, d => { d.features.hipSpanChange = 99 },
  ]) {
    const bad = structuredClone(good)
    change(bad)
    assert.equal(isPoseDraft(bad), false, String(change))
  }
})

test('content fingerprint ignores the file name, checks every chunk and respects cancellation', async t => {
  const prefix = new Blob([new Uint8Array(8 * 1024 * 1024)])
  const signal = new AbortController().signal
  const file = new File([prefix, 'a'], 'one.mp4')
  const reads = t.mock.method(file, 'slice')
  const id = await videoFingerprint(file, signal)
  assert.match(id, /^sha256:[a-f0-9]{64}$/)
  assert.equal(reads.mock.callCount(), 2)
  assert.equal(await videoFingerprint(file, signal), id)
  assert.equal(reads.mock.callCount(), 2)
  await assert.rejects(videoFingerprint(file, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(id, await videoFingerprint(new File([prefix, 'a'], 'again.mp4'), signal))
  assert.notEqual(id, await videoFingerprint(new File([prefix, 'b'], 'one.mp4'), signal))
  await assert.rejects(videoFingerprint(prefix, AbortSignal.abort()), { name: 'AbortError' })
  const run = new AbortController()
  const lastDigest = videoFingerprint(new Blob(), run.signal)
  run.abort()
  await assert.rejects(lastDigest, { name: 'AbortError' })
  await assert.rejects(analyzePose(undefined, 0, [], 'right', false, signal, assert.fail), /选择一段本机视频/)
  await assert.rejects(analyzePose(new File(['x'], 'not.mp4'), 0, [], 'right', false, signal, assert.fail), /选择一段本机视频/)
})

test('the isolated worker requests only local runtime assets and forwards the media timestamps to VIDEO mode', async () => {
  const requests = [], closed = [], events = [], stamps = []
  const self = {
    location: new URL('https://example.test/afterswing/frontend/assets/pose/poseWorker.js'),
    fetch: async url => requests.push(url), postMessage: message => events.push(message),
  }
  const Vision = {
    FilesetResolver: { forVisionTasks: path => path },
    PoseLandmarker: { createFromOptions: async (path, options) => {
      assert.equal(options.runningMode, 'VIDEO')
      assert.equal(options.numPoses, 2)
      await self.fetch(path + '/vision_wasm_internal.wasm')
      await self.fetch(options.baseOptions.modelAssetPath)
      return {
        close: () => closed.push('detector'),
        detectForVideo(_, timestamp) {
          stamps.push(timestamp)
          return { landmarks: [], close: () => closed.push('frame') }
        },
      }
    } },
  }
  runInNewContext(readFileSync(new URL('../frontend/src/training/poseWorker.js', import.meta.url), 'utf8'), {
    self, URL, Request, Vision, performance, importScripts: src => assert.equal(src, './vision_bundle.js'),
    OffscreenCanvas: class { getContext() {} },
  })
  await self.onmessage({ data: { type: 'start' } })
  assert.equal(events[0].ready, true)
  for (const timestampMs of [333, 454]) {
    await self.onmessage({ data: { timestampMs, last: timestampMs === 454, bitmap: { close() {} } } })
  }
  assert.deepEqual(stamps, [333, 454])
  assert.ok(events.slice(1).every(e => Number.isFinite(e.inferenceMs) && e.inferenceMs >= 0))
  assert.deepEqual(closed, ['frame', 'frame', 'detector'])
  assert.deepEqual(requests, ['wasm/vision_wasm_internal.wasm', 'pose_landmarker_full.task']
    .map(file => new URL(file, self.location).href))
  await assert.rejects(self.fetch('https://other.invalid/metrics', { method: 'POST' }))
  await assert.rejects(self.fetch(requests[0], { method: 'POST' }))
  await assert.rejects(self.fetch(requests[0] + '?x=1'))
  assert.equal(requests.length, 2)
})
