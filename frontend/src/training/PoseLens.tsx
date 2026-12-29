import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { minVisibility, wristTrail, type PoseSample } from '@afterswing/core/training/poseFeatures.ts'
import type { DominantHand } from '@afterswing/core/training/visual.ts'
import { useColors } from '../ui'
import { CourtText, useCourtLayout } from '../ui/Courtside'
import { originalPoint, type VideoCrop } from './videoCrop'

const layers = ['画面', '全身', '手腕', '肘角', '膝角'] as const
export type PoseLayer = (typeof layers)[number]

export function PoseLayers({ layer, select }: { layer: PoseLayer; select: (layer: PoseLayer) => void }) {
  const c = useColors()
  const { tint, narrow } = useCourtLayout()
  return <View style={{ flexDirection: 'row', gap: narrow ? 3 : 4 }}>
    {layers.map(l => <Pressable key={l} accessibilityRole="button" accessibilityLabel={l}
      aria-pressed={layer === l} onPress={() => select(l)}
      style={({ pressed }) => ({ flex: 1, minHeight: 44, justifyContent: 'center', opacity: pressed ? .7 : 1 })}>
      <View style={{ minHeight: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
        backgroundColor: layer === l ? c.accent : tint }}>
        <CourtText strong size={14} style={{ color: layer === l ? c.on : c.ink }}>{l}</CourtText>
      </View>
    </Pressable>)}
  </View>
}

export function PoseReading({ layer, sample, hand, samples, playing }: {
  layer: PoseLayer; sample?: PoseSample; hand: DominantHand; samples: PoseSample[]; playing?: boolean
}) {
  if (layer === '画面') return null
  const side = hand === 'right' ? '右' : '左'
  const angle = layer === '膝角' ? sample?.kneeDeg : sample?.elbowDeg
  const tip = !playing && !sample ? '这帧没有量测，请点选关键帧。' :
    layer === '全身' ? null :
    layer === '手腕' ? (!playing && sample && wristTrail(samples, sample, hand).length < 2
      ? `${side}手腕位置 · 暂无连续轨迹` : `${side}手腕轨迹 · 不是拍头轨迹`) :
    playing ? `暂停后点关键帧查看${layer}。` :
    angle === undefined ? `这帧看不清${side}${layer[0]}。` : '二维投影角度，不是评分。'
  return tip && <CourtText size={14} style={{ textAlign: 'center', marginBottom: 6 }}>{tip}</CourtText>
}

const limbs = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
]

function AngleTag({ point, area, text }: { point: number[]; area: VideoCrop; text: string }) {
  const [box, resize] = useState({ width: 0, height: 0 })
  // Match xMidYMid meet including letterboxing and the paused, enlarged crop.
  const scale = Math.min(box.width / (area.right - area.left), box.height / (area.bottom - area.top))
  const x = box.width / 2 + (point[0] - (area.right + area.left) / 2) * scale
  const y = box.height / 2 + (point[1] - (area.bottom + area.top) / 2) * scale
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0, zIndex: 2 }}
    onLayout={e => resize(e.nativeEvent.layout)}>
    {!!scale && <CourtText size={14} strong style={{ position: 'absolute', borderRadius: 7, backgroundColor: '#10291f',
      color: '#fff', paddingHorizontal: 7, paddingVertical: 4, top: Math.max(0, Math.min(box.height - 30, y - 27)),
      ...(x + 94 < box.width ? { left: x + 10 } : { right: Math.min(box.width - 84, box.width - x + 10) }) }}>
      {text}
    </CourtText>}
  </View>
}

export function PoseSkeleton({ sample, samples, hand, layer, width, height, crop, still, playing }: {
  sample: PoseSample; samples: PoseSample[]; hand: DominantHand; layer: PoseLayer
  width: number; height: number; crop?: VideoCrop; still?: string; playing?: boolean
}) {
  if (layer === '画面' || (layer === '膝角' && sample.kneeDeg === undefined)) return null
  const image = { left: 0, top: 0, right: width, bottom: height }
  const area = crop ?? image
  const full = layer === '全身'
  const joint = (layer === '膝角' ? 25 : 13) + Number(hand === 'right')
  const segments = full ? limbs : [[joint - 2, joint], [joint, joint + 2]]
  const points = sample.landmarks.map((p, i) =>
    p && p.visibility >= minVisibility && (full || i === joint || i === joint + 2 || i === joint - 2)
      ? originalPoint(p, area) : null)
  const w = area.right - area.left, h = area.bottom - area.top
  const radius = Math.max(w, h) * (full ? 0.009 : 0.016)
  const trail = layer === '手腕' ? wristTrail(samples, sample, hand).map(p => originalPoint(p, area).join(',')) : []
  const angle = layer === '膝角' ? sample.kneeDeg : layer === '肘角' ? sample.elbowDeg : undefined
  const point = points[joint]
  return <>
    <svg aria-hidden="true" viewBox={still ? `${area.left} ${area.top} ${w} ${h}` : `0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ pointerEvents: 'none', position: 'absolute', inset: 0, width: '100%', height: '100%',
        ...(still && { zIndex: 1, borderRadius: 12, backgroundColor: '#101713' }) }}>
      {still && <image href={still} x={area.left} y={area.top} width={w} height={h} preserveAspectRatio="none" />}
      {segments.map(([a, b]) => {
        const start = points[a], end = points[b]
        if (!start || !end) return null
        return <line key={b + '-' + a} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]}
          vectorEffect="non-scaling-stroke" stroke="#d4ef2f" strokeWidth={full ? 2.5 : 4} />
      })}
      {trail.length > 1 && ['#153929', '#ffdb51'].map((stroke, i) => <polyline key={stroke} points={trail.join(' ')}
        fill="none" strokeLinejoin="round" strokeLinecap="round" stroke={stroke} strokeWidth={i ? 3 : 6}
        vectorEffect="non-scaling-stroke" />)}
      {points.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r={radius}
        fill={!full && i === joint + (layer === '手腕' ? 2 : 0) ? '#d4ef2f' : 'white'}
        stroke="#163424" vectorEffect="non-scaling-stroke" strokeWidth={1.5} />)}
    </svg>
    {!playing && point && angle !== undefined && <AngleTag point={point} area={still ? area : image}
      text={`${hand === 'right' ? '右' : '左'}${layer[0]} ${angle}°`} />}
  </>
}
