import { useEffect, useRef, useState, type RefObject } from 'react'
import { Pressable, View } from 'react-native'
import { useEvent } from 'expo'
import type { VideoPlayer, VideoView } from 'expo-video'
import {
  clearPose, minVisibility, posePhases, poseTimeline, type PoseDraft, type PoseMark, type PosePhase, type PoseSample,
} from '@afterswing/core/training/poseFeatures.ts'
import type { DominantHand } from '@afterswing/core/training/visual.ts'
import { Button, Label, styles, useColors } from '../ui'
import { ChoicePicker } from '../ui/TimePicker'
import { analyzePose } from './poseAnalyzer'
import { originalPoint, type VideoCrop } from './videoCrop'
import { decodedFrame, matchesStep, replayTime, stepTime, type FrameStep } from './videoFrames'

const limbs = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
]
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
    function landed() {
      cancelAnimationFrame(tick)
      tick = requestAnimationFrame(refresh)
    }
    refresh()
    const timer = setInterval(() => { if (!video?.paused) refresh() }, 50)
    video?.addEventListener('pause', landed)
    video?.addEventListener('seeked', landed)
    return () => {
      clearInterval(timer)
      cancelAnimationFrame(tick)
      video?.removeEventListener('pause', landed)
      video?.removeEventListener('seeked', landed)
    }
  }, [player, ref, pending])
  return at
}

export function PoseSkeleton({ sample, width, height, crop }: {
  sample: PoseSample; width: number; height: number; crop?: VideoCrop
}) {
  if (!clearPose(sample)) return null
  const area = crop ?? { left: 0, top: 0, right: width, bottom: height }
  const points = sample.landmarks.map(p => p && p.visibility >= minVisibility ? originalPoint(p, area) : null)
  const radius = Math.max(area.right - area.left, area.bottom - area.top) * 0.009
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet"
      style={{ pointerEvents: 'none', position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {limbs.map(([a, b]) => {
        const start = points[a], end = points[b]
        if (!start || !end) return null
        return <line key={b + '-' + a} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]}
          vectorEffect="non-scaling-stroke" stroke="#d4ef2f" strokeWidth={2.5} />
      })}
      {points.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r={radius}
        fill="white" stroke="#163424" vectorEffect="non-scaling-stroke" strokeWidth={1.5} />)}
    </svg>
  )
}

export function PoseOverlay({ player, videoRef, draft, crop }: {
  player: VideoPlayer; videoRef: VideoRef; draft: PoseDraft; crop?: VideoCrop
}) {
  const { ms: t } = usePosition(player, videoRef)
  if (t < draft.samples[0].timestampMs || t > draft.samples.at(-1)!.timestampMs) return null
  const delta = (s: PoseSample) => Math.abs(s.timestampMs - t)
  const sample = draft.samples.reduce((a, b) => delta(a) <= delta(b) ? a : b)
  const video = media(videoRef)
  // A racket swing can move several frames between samples. Never stamp the
  // previous pose onto a different paused picture or interpolate through a gap.
  if (delta(sample) > (video?.paused ? 0 : 65)) return null
  return <PoseSkeleton sample={sample} crop={crop} width={video?.videoWidth || draft.frameWidth}
    height={video?.videoHeight || draft.frameHeight} />
}

function Playback({ player, videoRef, marks }: { player: VideoPlayer; videoRef: VideoRef; marks: PoseMark[] }) {
  const pending = useRef<FrameStep | null>(null)
  const { ms: t, frame, canStep, checked } = usePosition(player, videoRef, pending)
  const [fps, setFps] = useState('30')
  const [picker, pick] = useState(false)
  const phase = marks.find(m => Math.abs(m.timestampMs - t) <= (frame ? 0 : 500 / Number(fps)))?.phase
  const { playbackRate } = useEvent(player, 'playbackRateChange', { playbackRate: player.playbackRate })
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
    <>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 2 }]}>
        <Button title={canStep ? '前一帧' : '前约一帧'} onPress={() => step(-1)} />
        <Label size={14}>{seconds(t)}</Label>
        <Button title={canStep ? '后一帧' : '后约一帧'} onPress={() => step(1)} />
      </View>
      <View style={[styles.row, { gap: 2 }]}>
        {[0.25, 0.5, 1].map(rate => <Button key={rate} title={rate + '×'} active={playbackRate === rate}
          onPress={() => { player.playbackRate = rate }} />)}
        <Label size={14}>{phase ? '手标 · ' + posePhases[phase] : '未标阶段'}</Label>
      </View>
      {canStep ? <Label size={13} muted>
        {checked ? '已核对画面时间戳与帧间隔。' : '按原片帧时长跳转，逐帧核对时间戳。'}
      </Label> : <View style={[styles.row, { gap: 2 }]}>
        <Button title={`${fps} 帧/秒 ▾`} label="调整原片帧率" onPress={() => { player.pause(); pick(true) }} />
        <View style={{ flex: 1 }}>
          <Label size={13} muted>{checked === false ? '帧间隔不符，' : ''}约 {(1000 / Number(fps)).toFixed(1)} 毫秒/步，非精确逐帧。</Label>
        </View>
      </View>}
      {picker && <ChoicePicker title="原片帧率" value={fps} options={['24', '25', '30', '50', '59', '60', '120']}
        cancel={() => pick(false)} select={value => { setFps(value); pick(false) }} />}
    </>
  )
}

export function PoseReview({
  player, videoRef, file, active, left, draft, onPose, skeleton, showSkeleton, reveal, crop, editCrop, fullFrame,
}: {
  player: VideoPlayer
  videoRef: VideoRef
  file: File
  active: boolean
  left: boolean
  draft: PoseDraft | null
  onPose: (draft: PoseDraft | null) => void
  skeleton: boolean
  showSkeleton: (show: boolean) => void
  reveal: () => void
  crop?: VideoCrop
  editCrop: () => void
  fullFrame: () => void
}) {
  const c = useColors()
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
    if (draft) onPose(null)
  }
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
    if (job.current) return
    const anchor = pausedTime()
    if (anchor === undefined) return
    clear()
    const run = job.current = new AbortController()
    update('正在读取录像…')
    try {
      const next = await analyzePose(file, anchor, marks, hand, mirrored, run.signal, update, { crop, confined })
      if (run.signal.aborted) return
      adjust(false)
      onPose(next)
      showSkeleton(true)
      seek(next.frames.find(f => f.phase !== 'unmarked')?.timestampMs ?? next.frames[0].timestampMs)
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
  if (!open) return <Button title="慢放与姿态分析" onPress={() => { player.pause(); expand(true) }} />
  const delta = draft?.features.preparationToBounceMs
  return (
    <View style={{ backgroundColor: c.panel, borderWidth: 1, borderColor: c.line, borderRadius: 17, padding: 12, gap: 5 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Label size={18}>{draft ? '分析完成' : '单拍回放'}</Label>
        {draft && <Button title={skeleton ? '隐藏骨架' : '显示骨架'} active={skeleton} onPress={() => showSkeleton(!skeleton)} />}
        <Button title="收起" label="收起回放工具" disabled={!!progress} onPress={() => expand(false)} />
      </View>
      <Playback player={player} videoRef={videoRef} marks={marks} />
      {draft && <Button title={adjusting ? '收起范围与标记' : '调整范围与标记'} onPress={() => adjust(!adjusting)} />}
      {(!draft || adjusting) && <>
        <View style={[styles.row, { gap: 2 }]}>
          <Button title={crop ? '重选球员' : '框选球员'} disabled={!!progress} onPress={() => {
            player.pause()
            clear()
            editCrop()
            reveal()
          }} />
          {crop ? <Button title="恢复全幅" disabled={!!progress} onPress={() => { clear(); fullFrame() }} /> :
            <Label size={13} muted>多人录像可只选自己</Label>}
        </View>
        <View style={{ borderTopWidth: 1, borderColor: c.line, marginTop: 6, paddingTop: 10 }}>
          <Label size={15}>暂停选一拍。剪辑视频请标出起点和终点。</Label>
          <View style={[styles.row, { gap: 0 }]}>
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
              <Label size={15}>只分析标记之间</Label>
            </label>
          )}
        </View>
        <View style={[styles.row, { borderTopWidth: 1, borderColor: c.line, gap: 2, paddingTop: 6 }]}>
          {(['right', 'left'] as const).map(value => (
            <Button key={value} title={value === 'left' ? '左手持拍' : '右手持拍'} disabled={!!progress}
              active={hand === value} onPress={() => { if (hand !== value) { clear(); select(value) } }} />
          ))}
          <Button title={mirrored ? '录像已镜像' : '录像未镜像'} active={mirrored} disabled={!!progress}
            onPress={() => { clear(); mirror(!mirrored) }} />
        </View>
        <Label size={13} muted>
          {bounds === 1 ? '请补齐起点和终点。' : confined || bounds === 2 ? '只取标记之间的 0.4–3 秒。' : '未标记时分析暂停处前后约 1 秒。'}
          {crop ? '只取框内画面。' : '画面中请只留一人。'}模型约 23 MB，原片不保存、不上传。
        </Label>
        {progress ? (
          <View accessibilityLiveRegion="polite">
            <Label size={14}>{progress}</Label>
            <Button title="取消分析" onPress={() => { job.current?.abort(); notify('已取消，未保留分析结果。') }} />
          </View>
        ) : <Button primary title={draft ? '重新分析这一拍' : '开始本机分析'} disabled={bounds === 1} onPress={analyze} />}
      </>}
      {!!notice && <View accessibilityRole="alert"><Label size={14}>{notice}</Label></View>}
      {draft && (
        <>
          <Label size={17}>{crop ? '框内关键帧' : '原始关键帧'} · {draft.frames.length} 张</Label>
          <Label size={13} muted>
            点图回看。暂停时只在采样帧显示骨架，不测触球或旋转。
            {draft.quality.occlusion && '部分关节看不清，请以原片为准。'}
          </Label>
          {delta !== undefined && <Label size={15}>
            按手动标记，完成准备比来球落地{delta > 0 ? '早' : '晚'} {seconds(Math.abs(delta))}。
          </Label>}
          <View style={[styles.row, { justifyContent: 'space-between', gap: 6 }]}>
            {draft.frames.map(f => (
              <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`回看${posePhases[f.phase]} ${seconds(f.timestampMs)}`}
                onPress={() => seek(f.timestampMs)} style={{ width: '31%', alignItems: 'center' }}>
                <img alt="" src={f.imageDataUrl}
                  style={{ objectFit: 'contain', backgroundColor: '#101713', borderRadius: 8, width: '100%', height: 80 }} />
                <Label size={13}>{posePhases[f.phase]}</Label>
                <Label size={12} muted>{seconds(f.timestampMs)}</Label>
              </Pressable>
            ))}
          </View>
          <Label size={13} muted>本机用时 {(draft.elapsedMs / 1000).toFixed(1)} 秒，含加载和解码。
            {draft.inferenceMs !== undefined && `其中 ${draft.samples.length} 帧姿态推理共 ${draft.inferenceMs} 毫秒。`}
            不自动保存或发送画面。</Label>
          <Button title="清除本次分析" onPress={clear} />
        </>
      )}
    </View>
  )
}
