import { useContext, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Platform } from 'react-native'
import Maximize from 'lucide-react-native/icons/maximize'
import Pause from 'lucide-react-native/icons/pause'
import Play from 'lucide-react-native/icons/play'
import { font, useColors, usePageSize } from '../ui'
import { ReducedMotion } from '../ui/Motion'

type Film = HTMLVideoElement & { webkitEnterFullscreen?: () => void }
export type FilmPosition = { time: number; speed: number; paused: boolean }
const control: CSSProperties = {
  display: 'grid', placeItems: 'center', minWidth: 44, minHeight: 44, padding: 0,
  border: 0, background: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer',
}

function cancelRepeat(film: HTMLVideoElement) {
  film.getAnimations?.().forEach(animation => animation.cancel())
}

export function TechniqueFilm({ source, poster, left, wide, focus, position, replay, ref }: {
  source: string
  poster?: string
  left: boolean
  wide?: boolean
  focus?: { start: number; speed: number }
  position?: React.RefObject<FilmPosition | null>
  replay?: { slow: boolean; setSlow: (slow: boolean) => void; back?: () => void }
  ref?: React.Ref<HTMLVideoElement>
}) {
  const c = useColors()
  const { compact } = usePageSize()
  const reduce = useContext(ReducedMotion)
  const video = useRef<Film>(null)
  // A theme change swaps the film, not the user's place in it.
  const replayPosition = useRef<FilmPosition>(null)
  const bookmark = replay ? replayPosition : position
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(replay && !replay.slow ? 1 : focus?.speed ?? 0.5)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [failed, setFailed] = useState(false)
  const [canExpand, setCanExpand] = useState(false)

  useImperativeHandle(ref, () => video.current!, [source])
  useLayoutEffect(() => {
    if (reduce && video.current) cancelRepeat(video.current)
  }, [reduce])
  useLayoutEffect(() => {
    const film = video.current
    if (!film) return
    // Native menus belong in fullscreen; inline they cover the feet and mirror with the stroke.
    const sync = () => { film.controls = document.fullscreenElement === film }
    film.addEventListener('fullscreenchange', sync)
    return () => {
      film.removeEventListener('fullscreenchange', sync)
      cancelRepeat(film)
      if (bookmark && film.readyState && !film.error)
        bookmark.current = { time: film.currentTime, speed: film.playbackRate, paused: film.paused }
      film.pause()
    }
  }, [bookmark, source])

  if (Platform.OS !== 'web') return null
  const percent = duration ? (time / duration) * 100 : 0
  const nextSpeed = replay ? (speed === 0.5 ? 1 : 0.5)
    : speed === 0.5 ? 0.25 : speed === 0.25 ? 1 : 0.5
  function play(film: HTMLVideoElement) {
    film.play().catch(error => {
      if (film === video.current && error.name !== 'AbortError') setFailed(true)
    })
  }
  // As in native Replay, hide the jump from the finish to the ready pose.
  function repeat(film: HTMLVideoElement) {
    if (!replay || reduce || !film.animate) return
    film.animate({ opacity: [1, 0] }, { delay: 500, duration: 250 }).onfinish = () => {
      if (!film.isConnected || !film.ended) return
      film.currentTime = 0
      film.animate({ opacity: [0, 1] }, { duration: 250, endDelay: 300 }).onfinish = () => {
        if (film.isConnected && film.paused && film.currentTime === 0) play(film)
      }
    }
  }
  function toggle() {
    const film = video.current!
    if (film.controls) return
    cancelRepeat(film)
    if (failed) {
      setFailed(false)
      setTime(0)
      film.load()
    } else if (!film.paused) return film.pause()
    else if (focus && film.ended) film.currentTime = focus.start
    film.playbackRate = speed
    play(film)
  }
  async function expand() {
    const film = video.current!
    try {
      if (document.fullscreenEnabled) await film.requestFullscreen()
      else film.webkitEnterFullscreen?.()
    } catch {
      setCanExpand(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', containerType: 'inline-size', gap: 4, color: c.ink, font: `600 13px ${font()}` }}>
      <video
        key={source}
        ref={video}
        aria-label="动作示范"
        src={source}
        poster={poster}
        playsInline
        muted={!!replay}
        preload={focus || replay ? 'auto' : 'metadata'}
        style={{
          width: '100%', maxWidth: wide ? 480 : replay ? 230 : compact ? 224 : 270, aspectRatio: wide ? '16 / 9' : '1',
          borderRadius: 12, backgroundColor: c.soft,
          alignSelf: 'center', transform: left ? 'scaleX(-1)' : undefined, cursor: 'pointer',
        }}
        onLoadedMetadata={({ currentTarget: film }) => {
          const saved = bookmark?.current
          setFailed(false)
          film.playbackRate = saved?.speed ?? speed
          setSpeed(film.playbackRate)
          const start = saved?.time ?? focus?.start
          if (start) film.currentTime = start
          setDuration(film.duration)
          setCanExpand(document.fullscreenEnabled || !!video.current?.webkitEnterFullscreen)
          if (replay && !saved?.paused) play(film)
        }}
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onRateChange={({ currentTarget: film }) => {
          setSpeed(film.playbackRate)
          replay?.setSlow(film.playbackRate === 0.5)
        }}
        onEnded={e => repeat(e.currentTarget)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
      />
      <style>{`
        .technique-seek { flex: 1 1 44px }
        @container (max-width: 239px) {
          .technique-controls { min-height: 88px; align-content: flex-end }
          .technique-seek { order: -1; flex-basis: 100% }
        }
        .technique-seek::-webkit-slider-thumb { appearance:none; width:16px; height:16px; border:2px solid ${c.ink}; border-radius:50%; background:${c.ball} }
        .technique-seek::-moz-range-thumb { width:12px; height:12px; border:2px solid ${c.ink}; border-radius:50%; background:${c.ball} }
      `}</style>
      <div className="technique-controls" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center',
        justifyContent: 'space-between', columnGap: replay?.back ? 5 : 8 }}>
        <button
          type="button"
          autoFocus={!!replay?.back}
          aria-label={failed ? '示范未能播放，点此重试' : playing ? '暂停动作' : '播放动作'}
          style={failed ? { ...control, color: c.accent, flex: 1 } : { ...control, borderRadius: '50%', background: c.accent }}
          onClick={toggle}
        >
          {failed ? '重试' : playing ? <Pause size={18} color={c.on} fill={c.on} /> : <Play size={18} color={c.on} fill={c.on} />}
        </button>
        {!failed && <>
          <input
            type="range"
            className="technique-seek"
            aria-label="动作进度"
            aria-valuetext={`${time.toFixed(2)} 秒，共 ${duration.toFixed(2)} 秒`}
            min={0}
            max={duration}
            step={1 / 30}
            value={time}
            disabled={!duration}
            style={{
              appearance: 'none', minWidth: 44, height: 44, margin: 0, cursor: 'pointer',
              background: `linear-gradient(to right,${c.accent} ${percent}%,${c.line} ${percent}%) center/100% 3px no-repeat`,
            }}
            onChange={(e) => {
              const film = video.current!
              cancelRepeat(film)
              film.pause()
              film.currentTime = e.currentTarget.valueAsNumber
              setTime(film.currentTime)
            }}
          />
          <button
            type="button"
            aria-label={replay ? speed === 0.5 ? '恢复原速' : '半速播放' : `切换速度，当前 ${speed} 倍`}
            style={{ ...control, minWidth: replay ? 44 : 'max(44px, 3.2em)' }}
            onClick={() => { video.current!.playbackRate = nextSpeed }}
          >
            {speed}×
          </button>
          <button type="button" aria-label="全屏观看" disabled={!canExpand}
            style={{ ...control, visibility: canExpand ? 'visible' : 'hidden' }} onClick={expand}>
            <Maximize size={18} color={c.muted} />
          </button>
        </>}
        {replay?.back && <button type="button" aria-label="返回分解" style={{ ...control, color: c.accent }}
          onClick={replay.back}>分解</button>}
      </div>
    </div>
  )
}
