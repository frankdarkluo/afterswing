import { View } from 'react-native'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import PencilLine from 'lucide-react-native/icons/pencil-line'
import { summarize, type Training } from '@afterswing/core'
import { Label, styles, useColors } from '../ui'
import { Group, Row } from '../ui/Sections'
import { concern, noteTopics } from './note'

export function Saved({ row, edit, consult }: { row: Training; edit: () => void; consult: () => void }) {
  const c = useColors()
  const icon = { size: 19, strokeWidth: 1.8, color: c.accent }
  const [year, month, date] = row.date.split('-')
  const details = noteTopics(row.text).filter((t) => !row.kind.includes(t))
  if (row.blocks.length) details.push(`${row.blocks.length} 组 · ${summarize([row]).balls} 球`)
  return (
    <Group plain>
      <View style={{ paddingVertical: 16, gap: 9 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={[styles.row, { gap: 6 }]}>
            <CircleCheck {...icon} />
            <Label size={14} muted>已记录</Label>
          </View>
          <Label size={13} muted>
            {Number(year) !== new Date().getFullYear() ? year + ' 年 ' : ''}
            {Number(month)} 月 {Number(date)} 日
          </Label>
        </View>
        <Label size={20}>
          {row.kind}
          {row.minutes ? ' · ' + row.minutes + ' 分钟' : ''}
          {row.score ? ' · ' + row.score : ''}
        </Label>
        {!!row.text && <Label>{row.text}</Label>}
        {!!details.length && <Label muted size={14}>{details.join(' · ')}</Label>}
      </View>
      {concern(row.text) && (
        <Row title="要不要让教练看看？" icon={<MessageCircle {...icon} />} divider onPress={consult} />
      )}
      <Row title="修改记录" icon={<PencilLine {...icon} />} divider onPress={edit} />
    </Group>
  )
}
