import { View } from 'react-native'
import { summarize, type Training } from '@afterswing/core'
import { Button, Label, styles, useColors } from '../ui'
import { Line } from '../ui/Ledger'
import { concern, noteTopics } from './note'

export function Saved({ row, edit, consult }: { row: Training; edit: () => void; consult: () => void }) {
  const c = useColors()
  const [, month, date] = row.date.split('-')
  const topics = noteTopics(row.text).filter((t) => !row.kind.includes(t))
  return (
    <View
      style={{
        gap: 13,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.line,
        padding: 18,
        backgroundColor: c.panel,
      }}
    >
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Label size={23}>已记录</Label>
        <Label muted>
          {Number(month)} 月 {Number(date)} 日
        </Label>
      </View>
      <Label size={20}>
        {row.kind}
        {row.minutes ? ' · ' + row.minutes + ' 分钟' : ''}
        {row.score ? ' · ' + row.score : ''}
      </Label>
      {!!topics.length && (
        <Label muted size={14}>
          {topics.join(' · ')}
        </Label>
      )}
      {!!row.text && <Label>{row.text}</Label>}
      {!!row.blocks.length && (
        <Label>
          {row.blocks.length} 组 · {summarize([row]).balls} 球
        </Label>
      )}
      {concern(row.text) && <Line title="要不要让教练看看？" icon="教练" onPress={consult} />}
      <Button title="修改记录" onPress={edit} />
    </View>
  )
}
