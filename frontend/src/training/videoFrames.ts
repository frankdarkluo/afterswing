// currentTime is the seek target, not necessarily the presentation time of the decoded picture.
export function decodedFrame(video?: HTMLVideoElement) {
  if (!video || video.seeking || video.readyState < 2 || typeof VideoFrame === 'undefined') return
  try {
    const frame = new VideoFrame(video)
    try {
      const { timestamp, duration } = frame // WebCodecs uses microseconds.
      if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp >= video.duration * 1e6) return
      return {
        timestampUs: timestamp,
        timestampMs: Math.round(timestamp / 1000),
        durationUs: duration && duration > 2000 ? duration : null,
      }
    } finally {
      frame.close()
    }
  } catch {
    // Some browsers expose VideoFrame but cannot read the selected video format.
    return
  }
}

type Frame = NonNullable<ReturnType<typeof decodedFrame>>
export type FrameStep = { from: Frame; direction: -1 | 1 }

// Seek just inside the frame: rounding a fractional PTS to whole ms can land in the preceding frame.
export const replayTime = (ms: number, hasFrameTime: boolean) => (ms + (hasFrameTime ? 1 : 0)) / 1000

export function stepTime({ from, direction }: FrameStep) {
  if (!from.durationUs) return
  return (from.timestampUs + (direction === 1 ? from.durationUs + 1000 : -1000)) / 1e6
}

export function matchesStep({ from, direction }: FrameStep, to?: Frame) {
  if (!from.durationUs || !to?.durationUs) return false
  // A 59 fps MP4 with a 90 kHz time base alternates 16944 and 16956 µs.
  // Allow one container tick plus rounding, not a dropped picture.
  const toleranceUs = 13
  return Math.abs(from.durationUs - to.durationUs) <= toleranceUs &&
    Math.abs((to.timestampUs - from.timestampUs) * direction - from.durationUs) <= toleranceUs
}
