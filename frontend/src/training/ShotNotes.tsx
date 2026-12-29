import { useState } from 'react'
import { View } from 'react-native'
import { focusChoices, type ShotDetails } from '@afterswing/core/memory/shotArchive.ts'
import type { VideoStroke, VisualClip } from '@afterswing/core/training/visual.ts'
import { Button, Field, Label, styles } from '../ui'
import { Row } from '../ui/Sections'

export function PoseSummary({ clip }: { clip: VisualClip }) {
  const [open, expand] = useState(false)
  const { features: f, quality } = clip
  const delta = f.preparationToBounceMs
  const angles = (min: number, max: number) => `${Math.round(min)}°–${Math.round(max)}°`
  const spans = [['肩宽变化', f.shoulderSpanChange], ['髋宽变化', f.hipSpanChange], ['手腕移动', f.wristTravel]] as const
  return <>
    <Row title="姿态摘要" value={quality.occlusion ? '部分遮挡' : '二维投影'} divider
      expanded={open} onPress={() => expand(!open)} />
    {open && <>
      {delta !== undefined && <Label>手标 · 完成准备{!delta ? '与来球落地同时' :
        `比来球落地${delta < 0 ? '晚' : '早'} ${Math.abs(delta)} 毫秒`}</Label>}
      {f.elbowMinDeg !== undefined && f.elbowMaxDeg !== undefined &&
        <Label>持拍侧肘角 · {angles(f.elbowMinDeg, f.elbowMaxDeg)}</Label>}
      {f.kneeMinDeg !== undefined && f.kneeMaxDeg !== undefined &&
        <Label>持拍侧膝角 · {angles(f.kneeMinDeg, f.kneeMaxDeg)}</Label>}
      {spans.map(([name, n]) => n !== undefined &&
        <Label key={name}>{name} · {n.toFixed(2)} 倍躯干长</Label>)}
      <Label>只测这一机位的画面，不能当作真实转角、球旋或动作评分。</Label>
    </>}
  </>
}

export function ShotNotes({ stroke, details, change }: {
  stroke: VideoStroke; details: ShotDetails; change: (details: ShotDetails) => void
}) {
  const [open, expand] = useState(false)
  const { focus, feeling, coachNote } = details
  return (
    <>
      <Row divider title="技术与感受" value={focus ?? (feeling || coachNote ? '已记' : '选填')}
        expanded={open} onPress={() => expand(!open)} />
      {!open && !!feeling && <Label>我：{feeling}</Label>}
      {!open && !!coachNote && <Label>教练（转述）：{coachNote}</Label>}
      {open && <>
        <View style={styles.row}>
          {focusChoices[stroke].map(name => (
            <Button key={name} title={name} label={`标为${name}`} active={name === focus}
              onPress={() => change({ ...details, focus: name === focus ? undefined : name })} />
          ))}
        </View>
        <Label>我的感受</Label>
        <Field label="这拍我的感受" placeholder="例如：脚下有点赶" value={feeling ?? ''} maxLength={240}
          multiline style={{ minHeight: 66 }} onChangeText={text => change({ ...details, feeling: text })} />
        <Label>教练的说法（转述）</Label>
        <Field label="这拍教练的说法" placeholder="例如：先把拍架好" value={coachNote ?? ''} maxLength={240}
          multiline style={{ minHeight: 66 }} onChangeText={text => change({ ...details, coachNote: text })} />
        <Label>不写入日记正文。</Label>
      </>}
    </>
  )
}
