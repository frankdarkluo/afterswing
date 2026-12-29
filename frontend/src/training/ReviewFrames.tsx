import { useState } from 'react'
import { View } from 'react-native'
import { poseAt, posePhases, type PoseFrame, type PoseSample } from '@afterswing/core/training/poseFeatures.ts'
import type { VisualAsset } from '@afterswing/core/memory/visualMemory.ts'
import type { VisualReview } from '@afterswing/core/coaching/visualReview.ts'
import { styles } from '../ui'
import { CourtButton, CourtText } from '../ui/Courtside'
import { PoseLayers, PoseReading, PoseSkeleton, type PoseLayer } from './PoseLens'
import { ReplayStrip } from './ReplayStrip'

const time = (frame: PoseFrame) => `${(frame.timestampMs / 1000).toFixed(3)} 秒`
const isStage = (frame: PoseFrame) => !['start', 'end', 'unmarked'].includes(frame.phase)

function Frame({ asset, frame, layer, sample }: { asset: VisualAsset; frame: PoseFrame; layer?: PoseLayer; sample?: PoseSample }) {
  const { clip, samples } = asset
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <CourtText size={14}>{clip.date}</CourtText>
      <View style={{ aspectRatio: 5 / 4, minHeight: 130, overflow: 'hidden', backgroundColor: '#101713', borderRadius: 10 }}>
        <img src={frame.imageDataUrl} alt={`${clip.date} · ${posePhases[frame.phase]} · ${time(frame)}`}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        {layer && sample && samples && <PoseSkeleton sample={sample} samples={samples} hand={clip.dominantHand}
          layer={layer} width={clip.frameWidth} height={clip.frameHeight} />}
      </View>
      <CourtText size={14}>{posePhases[frame.phase]} · {time(frame)}</CourtText>
    </View>
  )
}

export function ReviewFrames({ current, past, review, inspect = true }: {
  current: VisualAsset; past?: VisualAsset; review?: VisualReview; inspect?: boolean
}) {
  const [picked, select] = useState<PoseFrame>()
  const [layer, switchLayer] = useState<PoseLayer>('画面')
  const shown = layer === '画面' ? undefined : inspect ? layer : '全身'
  const frames = current.clip.frames
  const fromPast = picked && past?.clip.frames.includes(picked)
  // Window boundaries are editing choices, not equivalent moments of two strokes.
  const stages = frames.filter(isStage)
  const common = past ? stages.filter(f => past.clip.frames.some(p => p.phase === f.phase)) : stages
  const selectedFrame = picked && (fromPast || frames.includes(picked)) ? picked :
    common.find(f => f.phase === 'ball_bounce' || f.phase === 'contact') ?? common[0] ?? stages[0] ?? frames[0]
  const aligned = (items?: PoseFrame[]) =>
    isStage(selectedFrame) ? items?.find(f => f.phase === selectedFrame.phase) : undefined
  const frame = fromPast ? aligned(frames) : selectedFrame
  const match = fromPast ? selectedFrame : aligned(past?.clip.frames)
  const visible = [
    ...(past && match ? [{ asset: past, frame: match }] : []),
    ...(frame ? [{ asset: current, frame }] : []),
  ].map(({ asset, frame }) => ({ asset, frame,
    sample: shown && asset.samples ? poseAt(asset.samples, frame.timestampMs) : undefined }))
  function strip(asset: VisualAsset) {
    return <ReplayStrip frames={asset.clip.frames} current={(asset === current ? frame : match)?.timestampMs}
      title={`${asset.clip.date} · 关键帧`} prefix={`${asset.clip.date} · `} pick={select}
      cited={f => !!review?.observation.evidenceFrames.some(r => r.episodeId === asset.clip.id && r.frameId === f.id)} />
  }
  const a = past?.clip.features.preparationToBounceMs
  const b = current.clip.features.preparationToBounceMs
  const relative = (ms: number) => `比来球落地${ms < 0 ? '晚' : '早'} ${Math.abs(ms)} 毫秒`
  const caption = <CourtText size={14}>{past ? `这一拍 · ${current.clip.date}` : '已留关键帧'}　点帧放大</CourtText>
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.row, { alignItems: 'flex-start', flexWrap: 'nowrap' }]}>
        {visible.map(v => <Frame key={v.asset.clip.id} {...v} layer={shown} />)}
      </View>
      {past && <><CourtText size={14}>对照 · {past.clip.date}　{common.length ? '只并排同一手标阶段' : '无共同阶段，点帧单看'}</CourtText>{strip(past)}</>}
      {(past || !current.samples) && caption}
      {strip(current)}
      {(current.samples || past?.samples) && (inspect ? <PoseLayers layer={layer} select={switchLayer} /> :
        <CourtButton title={shown ? '隐藏留存骨架' : '查看留存骨架'} active={!!shown}
          onPress={() => switchLayer(shown ? '画面' : '全身')} />)}
      {/* Reuse the strip caption's line so changing tools never moves a consent row below the pictures. */}
      {(current.samples || past?.samples) && <View style={[styles.row, { alignItems: 'flex-start', flexWrap: 'nowrap',
        minHeight: visible.length === 1 ? 27 : 48 }]}>
        {visible.map(({ asset: { clip, samples }, sample }) => <View key={clip.id} style={{ flex: 1 }}>
          {!past && (!shown || (shown === '全身' && sample)) ? caption :
            shown && samples && <PoseReading layer={shown} sample={sample} samples={samples} hand={clip.dominantHand} />}
        </View>)}
      </View>}
      {inspect && a !== undefined && b !== undefined && (
        <CourtText>按手标时刻，上次完成准备{relative(a)}，这次{relative(b)}。这只是时序对照，不是动作评分。</CourtText>
      )}
    </View>
  )
}
