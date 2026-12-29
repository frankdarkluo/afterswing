import {
  clearPose, isPoseDraft, maxFrameEdge, maxFrameLength, modelVersion, poseModel,
  poseSample, poseTimeline, summarizePose, type PoseDraft, type PoseFrame, type PoseMark, type PoseSample,
} from '@afterswing/core/training/poseFeatures.ts'
import type { DominantHand } from '@afterswing/core/training/visual.ts'
import { assetRoot } from '../ui/design.ts'
import { validCrop, type VideoCrop } from './videoCrop.ts'
import { decodedFrame, replayTime } from './videoFrames.ts'

// Reuse a completed digest only for this exact selected File, not a name or URL.
const fingerprints = new WeakMap<File, string>()
export async function videoFingerprint(file: Blob, signal: AbortSignal) {
  signal.throwIfAborted()
  const source = typeof File !== 'undefined' && file instanceof File ? file : undefined
  const known = source && fingerprints.get(source)
  if (known) return known
  const size = 8 * 1024 * 1024
  const hashes = new Uint8Array(32 * Math.ceil(file.size / size))
  for (let offset = 0; offset < file.size; offset += size) {
    signal.throwIfAborted()
    const chunk = await file.slice(offset, offset + size).arrayBuffer()
    signal.throwIfAborted()
    const digest = await crypto.subtle.digest('SHA-256', chunk)
    hashes.set(new Uint8Array(digest), (offset / size) * 32)
  }
  signal.throwIfAborted()
  const fingerprint = await crypto.subtle.digest('SHA-256', hashes)
  signal.throwIfAborted()
  const result = 'sha256:' + Array.from(new Uint8Array(fingerprint), n => n.toString(16).padStart(2, '0')).join('')
  if (source) fingerprints.set(source, result)
  return result
}

// A seeked event can precede the decoded picture by a render tick. Bound the wait in hidden tabs.
function settlePicture(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const tick = requestAnimationFrame(done)
    const timer = setTimeout(done, 100)
    signal.addEventListener('abort', done)
    function done() {
      cancelAnimationFrame(tick)
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}

function waitFor(target: EventTarget, event: string, signal: AbortSignal, action: () => void, message: string, ms = 8000) {
  signal.throwIfAborted()
  return new Promise<Event>((resolve, reject) => {
    const timer = setTimeout(fail, ms)
    function done(e: Event) {
      cleanup()
      resolve(e)
    }
    function fail() {
      cleanup()
      reject(signal.aborted ? signal.reason : Error(message))
    }
    function cleanup() {
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      target.removeEventListener('error', fail)
      target.removeEventListener(event, done)
    }
    signal.addEventListener('abort', fail)
    target.addEventListener('error', fail)
    target.addEventListener(event, done)
    try { action() } catch { fail() }
  })
}

function jpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.8, 0.6, 0.4, 0.25]) {
    const data = canvas.toDataURL('image/jpeg', quality)
    if (data.startsWith('data:image/jpeg;base64,') && data.length <= maxFrameLength) return data
  }
  throw Error('这张画面无法导出，请换一段分辨率较低的录像。')
}

export async function analyzePose(
  file: File,
  anchorMs: number,
  marks: PoseMark[],
  dominantHand: DominantHand,
  mirrored: boolean,
  signal: AbortSignal,
  progress: (message: string) => void,
  { crop, confined }: { crop?: VideoCrop; confined?: boolean } = {},
): Promise<PoseDraft> {
  signal.throwIfAborted()
  if (!file?.size || !file.type.startsWith('video/')) throw Error('请先选择一段本机视频。')
  if (marks.some(m => m.phase === 'start') !== marks.some(m => m.phase === 'end'))
    throw Error('请补齐起点和终点。')
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' ||
      typeof createImageBitmap === 'undefined' || !globalThis.crypto?.subtle)
    throw Error('当前环境不支持本机分析。请通过 HTTPS 在新版浏览器打开，或继续手动标记。')
  const started = performance.now()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const source = URL.createObjectURL(file)
  let worker: Worker | undefined
  try {
    const decodeError = '无法读取录像画面，请换一段可播放的 MP4。'
    await waitFor(video, 'loadeddata', signal, () => { video.src = source }, decodeError)
    const durationMs = Math.round(video.duration * 1000)
    const timeline = poseTimeline(durationMs, anchorMs, marks, confined)
    if (!video.videoWidth || !video.videoHeight) throw Error(decodeError)
    const useFrameTime = !!decodedFrame(video)
    if (crop && !validCrop(crop, video.videoWidth, video.videoHeight)) throw Error('选框与原片不符，请重新框选球员。')
    const { left, top, right, bottom } = crop ?? { left: 0, top: 0, right: video.videoWidth, bottom: video.videoHeight }
    const width = right - left, height = bottom - top
    const scale = Math.min(1, maxFrameEdge / Math.max(width, height))
    const canvas = document.createElement('canvas')
    const frameWidth = canvas.width = Math.max(1, Math.round(width * scale))
    const frameHeight = canvas.height = Math.max(1, Math.round(height * scale))
    const view = { dominantHand, mirrored, frameWidth, frameHeight }
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw Error(decodeError)
    const draw = () => ctx.drawImage(video, left, top, width, height, 0, 0, frameWidth, frameHeight)
    if (mirrored) ctx.setTransform(-1, 0, 0, 1, frameWidth, 0)

    progress('正在载入本机姿态模型…')
    const modelError = '本机姿态模型暂时不可用。请检查联网和浏览器图形支持，或继续手动标记。'
    worker = new Worker(assetRoot + 'pose/poseWorker.js')
    const start = await waitFor(worker, 'message', signal, () => worker!.postMessage({ type: 'start' }), modelError, 45000)
    if (!(start as MessageEvent).data?.ready) throw Error(modelError)
    const samples: PoseSample[] = []
    const frames: PoseFrame[] = []
    let inferenceMs = 0
    for (const [i, step] of timeline.entries()) {
      signal.throwIfAborted()
      progress(`正在检查画面 ${i + 1} / ${timeline.length}`)
      const target = replayTime(step.timestampMs, useFrameTime)
      if (video.currentTime !== target) {
        await waitFor(video, 'seeked', signal, () => { video.currentTime = target }, decodeError)
        if (useFrameTime) await settlePicture(signal)
      }
      signal.throwIfAborted()
      // Use one time base throughout. Older browsers can expose only the media clock.
      const frame = useFrameTime ? decodedFrame(video) : undefined
      const timestampMs = frame?.timestampMs ?? Math.round(video.currentTime * 1000)
      const previous = samples.at(-1)?.timestampMs ?? -1
      const manual = step.phase && step.phase !== 'unmarked'
      if ((useFrameTime && !frame) || timestampMs < previous || timestampMs >= durationMs || video.readyState < 2)
        throw Error('浏览器无法精确定位这一拍，请换一段录像或继续手动标记。')
      if (manual && (timestampMs === previous || timestampMs !== step.timestampMs))
        throw Error('无法重新定位标记的画面，请移动一帧后重标。')
      // A slow or variable-rate source can repeat a picture or round just outside the stroke window.
      if (!manual && (timestampMs === previous || (samples.length && timestampMs - samples[0].timestampMs > 3600))) continue
      draw()
      const bitmap = await createImageBitmap(canvas)
      let reply: Event
      try {
        reply = await waitFor(worker, 'message', signal, () => worker!.postMessage({
          bitmap, timestampMs, last: i === timeline.length - 1,
        }, [bitmap]), modelError)
      } finally {
        bitmap.close()
      }
      const data = (reply as MessageEvent).data
      const poses = data?.poses
      if (!Array.isArray(poses)) throw Error(modelError)
      inferenceMs += data.inferenceMs
      if (poses.length > 1) throw Error('检测到多人，也可能是重复识别。请重新框选一人，或换一段画面。')
      const sample = poseSample(timestampMs, poses, view)
      samples.push(sample)
      if (!step.phase || (step.phase === 'unmarked' && !clearPose(sample))) continue
      if (mirrored) {
        // Keep the original orientation for review; only the detector sees the corrected image.
        ctx.save()
        ctx.resetTransform()
        draw()
        ctx.restore()
      }
      frames.push({ id: `f${frames.length + 1}`, timestampMs, phase: step.phase, imageDataUrl: jpeg(canvas) })
    }
    const result = summarizePose(samples, frames, dominantHand)
    if (!result.quality.usable) throw Error(samples.some(s => s.people)
      ? '肩、髋或持拍手看不清。请换一个无遮挡的时间点，尽量让全身入镜。'
      : '这段画面没有检测到人。请换一段光线充足、全身入镜的单人录像。')
    worker.terminate()
    worker = undefined
    progress('正在核对录像…')
    const fingerprint = await videoFingerprint(file, signal)
    const elapsedMs = Math.round(performance.now() - started)
    const draft = { ...view, ...result, videoFingerprint: fingerprint, poseModel, modelVersion, durationMs, elapsedMs, samples, frames,
      ...(Number.isFinite(inferenceMs) && { inferenceMs: Math.round(inferenceMs) }) }
    if (!isPoseDraft(draft)) throw Error('姿态数据不完整，请换一段录像。')
    return draft
  } finally {
    worker?.terminate()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(source)
  }
}
