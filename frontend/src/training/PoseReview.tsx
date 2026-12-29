import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { Pressable, View } from 'react-native'
import { useEvent } from 'expo'
import Play from 'lucide-react-native/icons/play'
import Pause from 'lucide-react-native/icons/pause'
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal'
import type { VideoPlayer, VideoView } from 'expo-video'
import {
  poseAt, posePhases, poseTimeline, type PoseDraft, type PoseMark, type PosePhase,
} from '@afterswing/core/training/poseFeatures.ts'
import type { DominantHand } from '@afterswing/core/training/visual.ts'
import { font, styles, useColors } from '../ui'
import { CourtButton as Button, CourtText as Label, useCourtLayout } from '../ui/Courtside'
import { previewOnly } from '../ui/design'
import { analyzePose } from './poseAnalyzer'
import type { FreshShot } from './TrainingReview'
import type { VideoCrop } from './videoCrop'
import { PoseLayers, PoseReading, PoseSkeleton, type PoseLayer } from './PoseLens'
import { ReplayStrip, usePreviews } from './ReplayStrip'
import { decodedFrame, matchesStep, replayTime, stepTime, type FrameStep } from './videoFrames'

const seconds = (ms: number) => (ms / 1000).toFixed(3) + ' 秒'
type VideoRef = RefObject<VideoView | null>
const media = (ref: VideoRef): HTMLVideoElement | undefined => ref.current?.nativeRef.current
const clock = (player: VideoPlayer) => Math.max(0, Math.min(
  Math.round(player.currentTime * 1000), Math.round(player.duration * 1000) - 1,
))

function usePosition(player: VideoPlayer, ref: VideoRef, pending?: RefObject<FrameStep | null>) {
  const [at, show] = useState<{
    ms: number; frame?: ReturnType<typeof decodedFrame>; canStep?: boolean; checked?: boolean
  }>(() => ({ ms: clock(player) }))
  useEffect(() => {
    const video = media(ref)
    let tick = 0, canStep = false, failed = false
    function refresh() {
      if (video?.seeking) return
      const frame = video?.paused ? decodedFrame(video) : undefined
      if (video?.paused) canStep = !!frame?.durationUs
      const step = video?.paused && pending?.current
      if (pending) pending.current = null
      if (step && !matchesStep(step, frame)) failed = true
      show({ ms: frame?.timestampMs ?? clock(player), frame, canStep: canStep && !failed,
        checked: failed ? false : step ? true : undefined })
    }
    // seeked can fire before the decoder has handed off the new picture.
    const seeking = () => show(at => ({ ...at, ms: clock(player), frame: undefined }))
    function landed() {
      cancelAnimationFrame(tick)
      tick = requestAnimationFrame(refresh)
    }
    refresh()
    const timer = setInterval(() => { if (!video?.paused) refresh() }, 50)
    video?.addEventListener('play', refresh)
    video?.addEventListener('pause', landed)
    video?.addEventListener('seeking', seeking)
    video?.addEventListener('seeked', landed)
    return () => {
      clearInterval(timer)
      cancelAnimationFrame(tick)
      video?.removeEventListener('play', refresh)
      video?.removeEventListener('pause', landed)
      video?.removeEventListener('seeking', seeking)
      video?.removeEventListener('seeked', landed)
    }
  }, [player, ref, pending])
  return [at, show] as const
}

export function PoseOverlay({ player, videoRef, draft, crop, layer }: {
  player: VideoPlayer; videoRef: VideoRef; draft: PoseDraft; crop?: VideoCrop; layer: PoseLayer
}) {
  const [{ ms }] = usePosition(player, videoRef)
  const video = media(videoRef)
  const sample = !video?.seeking && poseAt(draft.samples, ms, video?.paused === false)
  if (!sample) return null
  // Keep the original video and its clock. On a measured keyframe show the
  // actual analysis crop, without native playback controls covering the feet.
  const still = video?.paused && (layer !== '膝角' || sample.kneeDeg !== undefined)
    ? draft.frames.find(f => f.timestampMs === sample.timestampMs)?.imageDataUrl : undefined
  return <PoseSkeleton sample={sample} samples={draft.samples} hand={draft.dominantHand} layer={layer} still={still}
    playing={!video?.paused} crop={crop} width={video?.videoWidth || draft.frameWidth} height={video?.videoHeight || draft.frameHeight} />
}

function Toggle({ title, checked, change, compact, disabled }: {
  title: string; checked: boolean; change: (v: boolean) => void; compact?: boolean; disabled?: boolean
}) {
  const c = useColors()
  return <Pressable accessibilityRole="switch" accessibilityLabel={title} aria-checked={checked}
    accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => change(!checked)}
    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: 10 }}>
    <Label size={compact ? 14 : 15} strong>{title}</Label>
    <View style={{ width: 38, height: 23, borderRadius: 14, borderWidth: 1, padding: 2, justifyContent: 'center',
      alignItems: checked ? 'flex-end' : 'flex-start', borderColor: checked ? c.accent : c.muted,
      backgroundColor: checked ? c.accent : 'transparent' }}>
      <View style={{ height: 16, width: 16, borderRadius: 8, backgroundColor: checked ? c.on : c.muted }} />
    </View>
  </Pressable>
}

function Playback({ player, videoRef, marks, draft, layer, open, toggle, crop, previews, seek, children }: {
  player: VideoPlayer; videoRef: VideoRef; marks: PoseMark[]; draft?: PoseDraft; layer: PoseLayer
  open: boolean; toggle: () => void; crop?: VideoCrop; previews?: PoseDraft['frames']; seek: (ms: number) => void
  children: ReactNode
}) {
  const c = useColors()
  const { narrow, dark } = useCourtLayout()
  const pending = useRef<FrameStep | null>(null)
  const [{ ms: t, frame, canStep, checked }, show] = usePosition(player, videoRef, pending)
  const [fps, setFps] = useState('30')
  const phase = marks.find(m => Math.abs(m.timestampMs - t) <= (frame ? 0 : 500 / Number(fps)))?.phase
  const { playbackRate } = useEvent(player, 'playbackRateChange', { playbackRate: player.playbackRate })
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing })
  const duration = Math.max(1, Math.round(player.duration * 1000) - 1)
  const elapsed = open ? seconds(t) : (t / 1000).toFixed(2) + ' 秒'
  const percent = Math.min(100, t * 100 / duration)
  const Icon = isPlaying ? Pause : Play
  const color = dark ? c.ink : c.accent
  function step(direction: -1 | 1) {
    player.pause()
    const video = media(videoRef)
    if (video?.seeking || pending.current) return
    const from = canStep && decodedFrame(video)
    if (from) {
      const target = stepTime({ from, direction })
      if (target !== undefined) {
        if (target < 0 || target >= player.duration) return
        pending.current = { from, direction }
        player.currentTime = target
        return
      }
    }
    player.currentTime = Math.max(0, Math.min(player.duration, player.currentTime + direction / Number(fps)))
  }
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: narrow ? 48 : 52 }}>
        <Button title="" label={isPlaying ? '暂停' : '播放'} icon={<Icon size={20} strokeWidth={1.4} fill={color} color={color} />}
          style={{ marginLeft: -12 }} onPress={() => isPlaying ? player.pause() : player.play()} />
        <style>{`
          .replay-seek::-webkit-slider-thumb { appearance:none; width:14px; height:14px; border-radius:50%; background:${c.accent} }
          .replay-seek::-moz-range-thumb { width:14px; height:14px; border:none; border-radius:50%; background:${c.accent} }
        `}</style>
        <input className="replay-seek" type="range" min={0} max={duration} step={1} value={t}
          aria-label="定位这一拍" aria-valuetext={elapsed}
          style={{ flex: 1, minWidth: 48, height: 44, padding: 0, margin: 0, appearance: 'none', cursor: 'ew-resize',
            background: `linear-gradient(to right,${c.accent} ${percent}%,${c.line} ${percent}%) center/100% 4px no-repeat` }}
          onChange={e => {
            player.pause()
            pending.current = null
            const ms = e.currentTarget.valueAsNumber
            show({ ms })
            player.currentTime = ms / 1000
          }} />
        {!open && <Label size={14} strong style={{ minWidth: 56, marginLeft: 6, textAlign: 'right' }}>{elapsed}</Label>}
        <Button title="" label="慢放速度和逐帧" expanded={open} style={{ marginRight: -9, marginLeft: 6 }}
          icon={<SlidersHorizontal size={18} color={color} strokeWidth={1.8} />} onPress={toggle} />
      </View>
      <ReplayStrip frames={draft?.frames ?? previews} current={t} pick={f => seek(f.timestampMs)}
        unavailable={draft ? undefined : '预览不可用，请拖动进度条。'}
        title={draft ? `${crop ? '框内' : '原始'}关键帧 · ${draft.frames.length} 张` : '录像定位'} prefix="回看" />
      {open && <View style={{ gap: 4, marginTop: 10 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 2 }]}>
          <Button title={canStep ? '前一帧' : '前约一帧'} onPress={() => step(-1)} />
          <Label>{elapsed}</Label>
          <Button title={canStep ? '后一帧' : '后约一帧'} onPress={() => step(1)} />
        </View>
        <View style={[styles.row, { gap: 2 }]}>
          {[0.25, 0.5, 1].map(rate => <Button key={rate} title={rate + '×'} active={playbackRate === rate}
            onPress={() => { player.playbackRate = rate }} />)}
          {phase && <Label>手标 · {posePhases[phase]}</Label>}
        </View>
        {canStep ? checked && <Label>已核对画面时间戳与帧间隔。</Label> : <View style={[styles.row, { gap: 2 }]}>
          <select value={fps} aria-label="调整原片帧率" onFocus={() => player.pause()} onChange={e => setFps(e.target.value)}
            style={{ background: c.panel, color: c.ink, fontFamily: font(), fontSize: 13, minHeight: 44, border: 0, borderRadius: 8 }}>
            {['24', '25', '30', '50', '59', '60', '120'].map(rate => <option key={rate} value={rate}>{rate} 帧/秒</option>)}
          </select>
          <View style={{ flex: 1 }}>
            <Label>{checked === false ? '帧间隔不符，' : ''}约 {(1000 / Number(fps)).toFixed(1)} 毫秒/步，非精确逐帧。</Label>
          </View>
        </View>}
      </View>}
      {children}
      {draft && layer !== '画面' && <PoseReading layer={layer} samples={draft.samples} hand={draft.dominantHand}
        playing={media(videoRef)?.paused === false} sample={media(videoRef)?.seeking ? undefined : poseAt(draft.samples, t)} />}
    </View>
  )
}

export function PoseReview({
  player, videoRef, file, uri, active, left, fresh, updateFresh, onPose, nextShot, layer, selectLayer, reveal, crop, editCrop, fullFrame,
}: {
  player: VideoPlayer
  videoRef: VideoRef
  file: File
  uri: string
  active: boolean
  left: boolean
  fresh?: FreshShot
  updateFresh: (next: FreshShot) => void
  onPose: (draft: PoseDraft | null) => void
  nextShot?: Ref<() => void>
  layer: PoseLayer
  selectLayer: (layer: PoseLayer) => void
  reveal: () => void
  crop?: VideoCrop
  editCrop: () => void
  fullFrame: () => void
}) {
  const c = useColors()
  const { narrow } = useCourtLayout()
  const draft = fresh?.draft
  const [allowed, allow] = useState(true)
  const enabled = fresh ? fresh.details?.enabled !== false : allowed
  const previews = usePreviews(active && !draft ? uri : undefined)
  const [open, expand] = useState(false)
  const [hand, select] = useState<DominantHand>(left ? 'left' : 'right')
  const [mirrored, mirror] = useState(false)
  const [more, phases] = useState(false)
  const [marks, mark] = useState<PoseMark[]>([])
  const [confined, confine] = useState(false)
  const [adjusting, adjust] = useState(false)
  const bounds = marks.filter(m => m.phase === 'start' || m.phase === 'end').length
  const [progress, update] = useState('')
  const [notice, notify] = useState('')
  const job = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!active) update('')
    return () => {
      job.current?.abort()
      job.current = null
    }
  }, [active, file])

  function clear() {
    notify('')
    if (draft) {
      selectLayer('画面')
      onPose(null)
    }
  }
  useImperativeHandle(nextShot, () => () => {
    player.pause()
    clear()
    mark([])
    allow(true)
    adjust(false)
    confine(false)
    expand(true)
    notify('这拍已加入，保存球记时一起留存。移到下一拍后再分析。')
    reveal()
  })
  function seek(ms: number) {
    player.pause()
    player.currentTime = replayTime(ms, !!decodedFrame(media(videoRef)))
    reveal()
  }
  function pausedTime() {
    player.pause()
    const video = media(videoRef)
    if (video?.seeking) {
      notify('画面还在定位，请稍后再试。')
      return
    }
    return decodedFrame(video)?.timestampMs ?? clock(player)
  }
  function add(phase: PosePhase) {
    const timestampMs = pausedTime()
    if (timestampMs === undefined) return
    const next = [...marks.filter(m => m.phase !== phase), { phase, timestampMs }]
    try {
      poseTimeline(Math.round(player.duration * 1000), timestampMs, next)
      clear()
      mark(next.sort((a, b) => a.timestampMs - b.timestampMs))
    } catch (error) {
      if (error instanceof Error) notify(error.message)
    }
  }
  async function analyze() {
    if (job.current || !enabled) return
    const anchor = pausedTime()
    if (anchor === undefined) return
    clear()
    const run = job.current = new AbortController()
    update('正在读取录像…')
    try {
      const next = await analyzePose(file, anchor, marks, hand, mirrored, run.signal, update, { crop, confined })
      if (run.signal.aborted) return
      adjust(false)
      expand(false)
      onPose(next)
      selectLayer('画面')
      const nearest = next.frames.reduce((a, b) =>
        Math.abs(a.timestampMs - anchor) <= Math.abs(b.timestampMs - anchor) ? a : b)
      seek(nearest.timestampMs)
    } catch (error) {
      if (!run.signal.aborted) notify(error instanceof Error && !(error instanceof DOMException)
        ? error.message : '无法分析这一拍。请换一段录像，或继续手动标记。')
    } finally {
      if (job.current === run) {
        job.current = null
        update('')
      }
    }
  }
  if (!active) return null
  const delta = draft?.features.preparationToBounceMs
  const setup = !draft || (adjusting && !fresh?.keep)
  return (
    <Playback {...{ player, videoRef, marks, draft, open, crop, previews, seek }}
      layer={enabled ? layer : '画面'} toggle={() => { player.pause(); expand(!open) }}>
      <View style={[styles.row, { marginTop: narrow ? 11 : 17, justifyContent: 'space-between' }]}>
        <Label size={16} strong>{open ? '回放工具' : '看哪里'}</Label>
        <Toggle compact title="本机分析" checked={enabled} disabled={!!progress} change={value => {
          if (!value) selectLayer('画面')
          if (fresh) updateFresh({ ...fresh, details: { ...fresh.details, enabled: value } })
          else allow(value)
        }} />
      </View>
      {enabled && draft && <PoseLayers layer={layer} select={selectLayer} />}
      {!enabled && <Label>仅回看，不复查、不归纳、不分享。</Label>}
      {open && enabled && draft && !fresh?.keep && <Button title={adjusting ? '收起范围与标记' : '调整范围与标记'} onPress={() => {
        if (!adjusting) selectLayer('画面')
        adjust(!adjusting)
      }} />}
      {open && enabled && setup && <>
        <View style={[styles.row, { gap: 12 }]}>
          <Button title={crop ? '重选球员' : '框选球员'} disabled={!!progress} onPress={() => {
            player.pause()
            clear()
            editCrop()
            reveal()
          }} />
          {crop ? <Button title="恢复全幅" disabled={!!progress} onPress={() => { clear(); fullFrame() }} /> :
            <Label>多人请先框选自己。</Label>}
        </View>
        <View style={{ borderTopWidth: 1, borderColor: c.line, marginTop: 6, paddingTop: 10 }}>
          <Label>暂停选一拍，剪辑片请标起止。</Label>
          <View style={[styles.row, { gap: 8 }]}>
            {(Object.keys(posePhases) as PosePhase[]).filter(phase => phase !== 'unmarked' &&
              (more || phase === 'start' || phase === 'end')).map(phase => (
              <Button key={phase} title={posePhases[phase]} label={'标记' + posePhases[phase]}
                active={marks.some(m => m.phase === phase)} disabled={!!progress} onPress={() => add(phase)} />
            ))}
            <Button title={more ? '收起阶段' : '标记动作阶段'} onPress={() => phases(!more)} />
          </View>
          {marks.map(m => (
            <View key={m.phase} style={[styles.row, { justifyContent: 'space-between', gap: 0 }]}>
              <Button title={`${posePhases[m.phase]} · ${seconds(m.timestampMs)}`} onPress={() => seek(m.timestampMs)} />
              <Button title="移除" label={'移除标记' + posePhases[m.phase]} disabled={!!progress}
                onPress={() => { clear(); if (marks.length === 2) confine(false); mark(marks.filter(f => f !== m)) }} />
            </View>
          ))}
          {marks.length >= 2 && !bounds && (
            <label style={{ display: 'flex', alignItems: 'center', minHeight: 44, gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" disabled={!!progress} checked={confined} aria-label="只分析标记之间"
                onChange={e => { clear(); confine(e.target.checked) }}
                style={{ width: 20, height: 20, margin: 0, accentColor: c.accent }} />
              <Label>只分析标记之间</Label>
            </label>
          )}
        </View>
        <View style={[styles.row, { borderTopWidth: 1, borderColor: c.line, gap: 12, paddingTop: 6 }]}>
          {(['right', 'left'] as const).map(value => (
            <Button key={value} title={value === 'left' ? '左手持拍' : '右手持拍'} disabled={!!progress}
              active={hand === value} onPress={() => { if (hand !== value) { clear(); select(value) } }} />
          ))}
          <Button title={mirrored ? '录像已镜像' : '录像未镜像'} active={mirrored} disabled={!!progress}
            onPress={() => { clear(); mirror(!mirrored) }} />
        </View>
      </>}
      {enabled && (!draft || (open && setup)) && <View style={{ gap: 6 }}>
        <Label size={14}>
          {bounds === 1 ? '请补齐起点和终点。' : confined || bounds === 2 ? '只取标记之间的 0.4–3 秒。' : '只看暂停处前后各约 1 秒。'}
          {crop ? '只取框内画面。' : !open && '多人请先框选。'}
        </Label>
        {!open && !crop && <Button title="框选球员" disabled={!!progress}
          onPress={() => { player.pause(); expand(true); editCrop(); reveal() }} />}
        {progress ? (
          <View accessibilityLiveRegion="polite">
            <Label>{progress}</Label>
            <Button title="取消分析" onPress={() => { job.current?.abort(); notify('已取消，未保留分析结果。') }} />
          </View>
        ) : <Button title={draft ? '重新分析这一拍' : '开始本机分析'} disabled={bounds === 1} onPress={analyze}
          style={{ borderWidth: 1, borderColor: c.line }} />}
      </View>}
      {!!notice && <View accessibilityRole="alert"><Label>{notice}</Label></View>}
      {fresh && !previewOnly && <View style={{ borderTopWidth: 1, borderTopColor: c.line, marginTop: narrow ? 9 : 16 }}>
        <Toggle title="关键帧" checked={!!fresh.keep} change={keep => updateFresh({ ...fresh, keep })} />
        {fresh.keep && (open || !fresh.stroke) && <Label>{open ? '关闭后可重新分析。' : '回到球记选择动作。'}</Label>}
      </View>}
      {draft && open && enabled && (
        <View style={{ gap: 4, paddingTop: 8 }}>
          <Label strong>{crop ? '框内关键帧' : '原始关键帧'} · {draft.frames.length} 张</Label>
          {draft.quality.occlusion && <Label>部分关节被遮挡，请以原片为准。</Label>}
          {delta !== undefined && <Label>
            手标 · 准备{!delta ? '与来球落地同时' :
              `比来球落地${delta > 0 ? '早' : '晚'} ${seconds(Math.abs(delta))}`}。
          </Label>}
          <Label>本机用时 {(draft.elapsedMs / 1000).toFixed(1)} 秒{draft.inferenceMs !== undefined &&
            ` · ${draft.samples.length} 帧姿态推理共 ${draft.inferenceMs} 毫秒`}</Label>
          {!fresh?.keep && <Button title="清除本次分析" onPress={clear} />}
        </View>
      )}
    </Playback>
  )
}
