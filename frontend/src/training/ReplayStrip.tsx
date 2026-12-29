import { useEffect, useRef, useState } from 'react'
import { posePhases, type PoseFrame } from '@afterswing/core/training/poseFeatures.ts'
import { font, useColors } from '../ui'
import { CourtText, useCourtLayout } from '../ui/Courtside'
import { decodedFrame } from './videoFrames'

// Four temporary seek targets for a newly opened local file. A separate,
// muted decoder never moves the player's clock or starts the pose model.
export function usePreviews(source?: string) {
  // Undefined reserves the strip during decoding; [] ends a failed attempt.
  const [frames, show] = useState<PoseFrame[]>()
  useEffect(() => {
    if (!source || frames) return
    if (!source.startsWith('blob:')) return show([])
    const video = document.createElement('video')
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return show([])
    const picks: PoseFrame[] = []
    let tick = 0, index = 0
    const timeout = setTimeout(finish, 8000)
    function stop() {
      clearTimeout(timeout)
      cancelAnimationFrame(tick)
      video.onloadeddata = video.onseeked = video.onerror = null
      video.removeAttribute('src')
      video.load()
    }
    function finish() {
      show(picks)
      stop()
    }
    function capture() {
      tick = requestAnimationFrame(() => {
        try {
          if (video.readyState < 2 || !Number.isFinite(video.duration) || video.duration <= 0) return finish()
          const scale = Math.min(1, 200 / Math.max(video.videoWidth, video.videoHeight))
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
          ctx!.drawImage(video, 0, 0, canvas.width, canvas.height)
          const timestampMs = decodedFrame(video)?.timestampMs ?? Math.round(video.currentTime * 1000)
          if (picks.at(-1)?.timestampMs !== timestampMs) picks.push({
            id: 'preview' + index, phase: 'unmarked', timestampMs, imageDataUrl: canvas.toDataURL('image/jpeg', .72),
          })
          if (++index === 4) return finish()
          video.currentTime = (video.duration - .001) * index / 3
        } catch { finish() } // Seeking/playback still work without thumbnail decoding.
      })
    }
    video.muted = true
    video.playsInline = true
    video.onerror = finish
    video.onloadeddata = () => {
      video.onloadeddata = null
      if (!Number.isFinite(video.duration) || video.duration <= 0) return finish()
      video.onseeked = capture
      // Some decoders report loadeddata before the initial picture can be drawn.
      video.currentTime = Math.min(.001, video.duration / 8)
    }
    video.src = source
    return stop
  }, [source, frames])
  return frames
}

export function ReplayStrip({ frames, current, pick, title, prefix, cited, unavailable }: {
  frames?: PoseFrame[]; current?: number; pick: (frame: PoseFrame) => void
  title: string; prefix: string; cited?: (frame: PoseFrame) => boolean; unavailable?: string
}) {
  const c = useColors()
  const { narrow, tint } = useCourtLayout()
  const strip = useRef<HTMLDivElement>(null)
  const selected = frames?.findIndex(f => f.timestampMs === current) ?? -1
  useEffect(() => {
    const list = strip.current
    if (!list || selected < 0) return
    const first = list.children[Math.max(0, selected - 2)] as HTMLElement
    list.scrollLeft = first.offsetLeft - 3
  }, [selected, narrow])
  if (!frames?.length && !unavailable) return null
  const failed = frames?.length === 0
  const gap = narrow ? 6 : 7
  const tile = { minWidth: 44, minHeight: 44, width: '100%', aspectRatio: '5 / 4', borderRadius: 7, background: tint }
  return (
    <div ref={strip} role={failed ? 'status' : 'group'} aria-label={failed ? undefined : title} aria-hidden={!frames}
      style={{ display: 'grid', position: 'relative', gap,
      gridAutoFlow: 'column', gridAutoColumns: `max(44px, (100% - ${gap * 3}px) / 4)`,
      overflowX: 'auto', scrollbarWidth: 'none', scrollSnapType: 'x mandatory', scrollPadding: 3, padding: 3, margin: -3 }}>
      {failed && <>
        <div aria-hidden style={{ ...tile, visibility: 'hidden' }} />
        <div style={{ position: 'absolute', inset: 3, display: 'grid', placeItems: 'center' }}>
          <CourtText size={14}>{unavailable}</CourtText>
        </div>
      </>}
      {!frames ? [0, 1, 2, 3].map(i => <div key={i} style={tile} />) : frames.map((frame, i) => {
        const used = cited?.(frame)
        const label = `${prefix}${posePhases[frame.phase]} ${(frame.timestampMs / 1000).toFixed(3)} 秒${used ? ' · 引用' : ''}`
        return <button key={frame.id} type="button" aria-label={label} title={label} aria-pressed={selected === i}
          onClick={() => pick(frame)} style={{ ...tile, position: 'relative', padding: 0, border: 0, cursor: 'pointer',
            scrollSnapAlign: 'start', overflow: 'hidden', outlineOffset: 1, outline: selected === i ? `2px solid ${c.accent}` : undefined }}>
          <img alt="" draggable={false} src={frame.imageDataUrl}
            style={{ display: 'block', objectFit: 'contain', width: '100%', height: '100%' }} />
          {used && <span style={{ position: 'absolute', bottom: 0, right: 0, background: c.accent, color: c.on,
            borderRadius: 4, padding: '1px 3px', fontFamily: font(), fontSize: 13 }}>引用</span>}
        </button>
      })}
    </div>
  )
}
