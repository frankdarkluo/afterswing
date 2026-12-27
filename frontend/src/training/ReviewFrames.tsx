import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { posePhases, type PoseFrame } from '@afterswing/core/training/poseFeatures.ts'
import type { VisualAsset } from '@afterswing/core/memory/visualMemory.ts'
import type { VisualReview } from '@afterswing/core/coaching/visualReview.ts'
import { Button, Label, styles, useColors } from '../ui'
import { PoseSkeleton } from './PoseReview'

const time = (frame: PoseFrame) => `${(frame.timestampMs / 1000).toFixed(3)} 秒`
const isStage = (frame: PoseFrame) => !['start', 'end', 'unmarked'].includes(frame.phase)

function Frame({ asset, frame, skeleton }: { asset: VisualAsset; frame: PoseFrame; skeleton: boolean }) {
  const { clip, samples } = asset
  const sample = skeleton && samples?.find(s => s.timestampMs === frame.timestampMs)
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Label muted size={13}>{clip.date}</Label>
      <View style={{ height: 180, backgroundColor: '#101713', borderRadius: 10 }}>
        <img src={frame.imageDataUrl} alt={`${clip.date} · ${posePhases[frame.phase]} · ${time(frame)}`}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        {sample && <PoseSkeleton sample={sample} width={clip.frameWidth} height={clip.frameHeight} />}
      </View>
      <Label size={14}>{posePhases[frame.phase]} · {time(frame)}</Label>
    </View>
  )
}

export function ReviewFrames({ current, past, review }: { current: VisualAsset; past?: VisualAsset; review?: VisualReview }) {
  const c = useColors()
  const [picked, select] = useState<PoseFrame>()
  const [skeleton, toggle] = useState(false)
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
  function strip(asset: VisualAsset) {
    return (
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {asset.clip.frames.map(f => {
          const cited = review?.observation.evidenceFrames.some(r => r.episodeId === asset.clip.id && r.frameId === f.id)
          const selected = f === frame || f === match
          return (
            <Pressable key={f.id} accessibilityRole="button" accessibilityState={{ selected }}
              accessibilityLabel={`${asset.clip.date} · ${posePhases[f.phase]} ${time(f)}${cited ? ' · 引用' : ''}`}
              style={{ flex: 1, gap: 2, alignItems: 'center', minHeight: 44 }}
              onPress={() => select(f)}>
              <img alt="" src={f.imageDataUrl} style={{ width: '100%', height: 50, objectFit: 'contain',
                borderRadius: 6, boxSizing: 'border-box', border: `2px solid ${selected ? c.accent : c.line}` }} />
              <Label size={12} muted={!selected}>{cited ? '引用' : (f.timestampMs / 1000).toFixed(2)}</Label>
            </Pressable>
          )
        })}
      </View>
    )
  }
  const a = past?.clip.features.preparationToBounceMs
  const b = current.clip.features.preparationToBounceMs
  const relative = (ms: number) => `比来球落地${ms < 0 ? '晚' : '早'} ${Math.abs(ms)} 毫秒`
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.row, { alignItems: 'flex-start', flexWrap: 'nowrap' }]}>
        {past && match && <Frame asset={past} frame={match} skeleton={skeleton} />}
        {frame && <Frame asset={current} frame={frame} skeleton={skeleton} />}
      </View>
      {past && <><Label size={13} muted>对照 · {past.clip.date}　{common.length ? '只并排同一手标阶段' : '无共同阶段，点帧单看'}</Label>{strip(past)}</>}
      <Label size={13} muted>这一拍 · {current.clip.date}　点帧放大</Label>
      {strip(current)}
      {(current.samples || past?.samples) && (
        <Button title={skeleton ? '隐藏留存骨架' : '查看留存骨架'} active={skeleton} onPress={() => toggle(!skeleton)} />
      )}
      {a !== undefined && b !== undefined && (
        <Label size={14}>按手标时刻，上次完成准备{relative(a)}，这次{relative(b)}。这只是时序对照，不是动作评分。</Label>
      )}
    </View>
  )
}
