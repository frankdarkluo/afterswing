import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Platform } from 'react-native'
import Maximize from 'lucide-react-native/icons/maximize'
import Pause from 'lucide-react-native/icons/pause'
import Play from 'lucide-react-native/icons/play'
import { font, useColors, usePageSize } from '../ui'

type Film = HTMLVideoElement & { webkitEnterFullscreen?: () => void }
const control: CSSProperties = {
  display: 'grid', placeItems: 'center', minWidth: 44, minHeight: 44, padding: 0,
  border: 0, background: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer',
}

export function TechniqueFilm({ source, poster, left, wide, focus }: {
  source: string
  poster: string
  left: boolean
  wide: boolean
  focus?: { start: number; speed: number }
}) {
  const c = useColors()
  const { compact } = usePageSize()
  const video = useRef<Film>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(focus?.speed ?? 0.5)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [failed, setFailed] = useState(false)
  const [canExpand, setCanExpand] = useState(false)

  useEffect(() => {
    const film = video.current
    if (!film) return
    // Native menus belong in fullscreen; inline they cover the feet and mirror with the stroke.
    const sync = () => { film.controls = document.fullscreenElement === film }
    film.addEventListener('fullscreenchange', sync)
    return () => {
      film.removeEventListener('fullscreenchange', sync)
      film.pause()
    }
  }, [])

  if (Platform.OS !== 'web') return null
  const percent = duration ? (time / duration) * 100 : 0
  function toggle() {
    const film = video.current!
    if (film.controls) return
    if (failed) {
      setFailed(false)
      setTime(0)
      film.load()
    } else if (!film.paused) return film.pause()
    else if (focus && film.ended) film.currentTime = focus.start
    film.playbackRate = speed
    film.play().catch((error) => {
      if (error.name !== 'AbortError') setFailed(true)
    })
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, color: c.ink, font: `600 14px ${font()}` }}>
      <video
        ref={video}
        aria-label="动作示范"
        src={source}
        poster={poster}
        playsInline
        preload={focus ? 'auto' : 'metadata'}
        style={{
          width: '100%', maxWidth: wide ? 480 : compact ? 224 : 270, aspectRatio: wide ? '16 / 9' : '1',
          borderRadius: 12,
          alignSelf: 'center', transform: left ? 'scaleX(-1)' : undefined, cursor: 'pointer',
        }}
        onLoadedMetadata={({ currentTarget: film }) => {
          film.playbackRate = speed
          if (focus?.start) film.currentTime = focus.start
          setDuration(film.duration)
          setCanExpand(document.fullscreenEnabled || !!video.current?.webkitEnterFullscreen)
        }}
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
      />
      {failed ? (
        <button type="button" style={{ ...control, color: c.accent }} onClick={toggle}>示范未能播放，点此重试</button>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            aria-label={playing ? '暂停动作' : '播放动作'}
            style={{ ...control, borderRadius: '50%', background: c.accent }}
            onClick={toggle}
          >
            {playing ? <Pause size={18} color={c.on} fill={c.on} /> : <Play size={18} color={c.on} fill={c.on} />}
          </button>
          <style>{`
            .technique-seek::-webkit-slider-thumb { appearance:none; width:16px; height:16px; border:2px solid ${c.ink}; border-radius:50%; background:${c.ball} }
            .technique-seek::-moz-range-thumb { width:12px; height:12px; border:2px solid ${c.ink}; border-radius:50%; background:${c.ball} }
          `}</style>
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
              appearance: 'none', flex: 1, minWidth: 0, height: 44, margin: 0, cursor: 'pointer',
              background: `linear-gradient(to right,${c.accent} ${percent}%,${c.line} ${percent}%) center/100% 3px no-repeat`,
            }}
            onChange={(e) => {
              const film = video.current!
              film.pause()
              film.currentTime = e.currentTarget.valueAsNumber
              setTime(film.currentTime)
            }}
          />
          <button
            type="button"
            aria-label={`切换速度，当前 ${speed} 倍`}
            style={control}
            onClick={() => { video.current!.playbackRate = speed === 0.5 ? 0.25 : speed === 0.25 ? 1 : 0.5 }}
          >
            {speed}×
          </button>
          {canExpand && (
            <button type="button" aria-label="全屏观看" style={control} onClick={expand}>
              <Maximize size={18} color={c.muted} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
