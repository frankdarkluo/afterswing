// A dedicated worker per review keeps synchronous VIDEO inference off the playback thread.
// Only these local assets are needed. Do not send SDK usage metrics or read arbitrary URLs.
const asset = path => new URL(path, self.location.href).href
const model = asset('pose_landmarker_full.task')
const wasm = asset('wasm/vision_wasm_internal.wasm')
const load = self.fetch.bind(self)
self.fetch = (input, options) => {
  const request = new Request(input, options)
  if (request.method !== 'GET' || (request.url !== model && request.url !== wasm))
    return Promise.reject(Error('Only local pose assets can be fetched'))
  return load(request.url, { redirect: 'error', referrerPolicy: 'no-referrer' })
}
importScripts('./vision_bundle.js')

let detector
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'start') {
      // Warm WebGL 2 before MediaPipe chooses a context, including with software rendering.
      const canvas = new OffscreenCanvas(1, 1)
      canvas.getContext('webgl2')
      const files = await Vision.FilesetResolver.forVisionTasks(asset('wasm'))
      detector = await Vision.PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: model, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 2, // An extra detection invalidates the clip; don't silently pick the first person.
        outputSegmentationMasks: false,
        canvas,
      })
      self.postMessage({ ready: true })
      return
    }
    const start = performance.now()
    const result = detector.detectForVideo(data.bitmap, data.timestampMs)
    try {
      self.postMessage({ poses: result.landmarks, inferenceMs: performance.now() - start })
    } finally {
      result.close()
      if (data.last) detector.close()
    }
  } catch {
    self.postMessage({ failed: true })
  } finally {
    data.bitmap?.close()
  }
}
