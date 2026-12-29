import { useMemo, useState } from 'react'
import { Keyboard, View } from 'react-native'
import type { Training } from '@afterswing/core'
import { trainingCandidate } from '@afterswing/core/training/noteCapture.ts'
import { Button, Label } from '../ui'
import { Group, Row } from '../ui/Sections'

export function NoteCapture({ row, apply }: { row: Training; apply: (change: Partial<Training>) => void }) {
  const candidate = useMemo(() => {
    if (row.blocks.length || row.practiced?.length || row.kind === '比赛' || row.score) return
    return trainingCandidate(row.text)
  }, [row])
  const [review, select] = useState<typeof candidate>()
  if (!candidate) return null
  const expanded = review === candidate
  const { lines, blocks, practiced } = candidate
  return (
    <Group contentStyle={{ marginTop: 10 }}>
      <Row title={`${lines.length} 项练习`} label={`识别到 ${lines.length} 项练习`} value={expanded ? undefined : '核对'} expanded={expanded}
        onPress={() => { Keyboard.dismiss(); select(expanded ? undefined : candidate) }} />
      {expanded && <View style={{ gap: 8, paddingBottom: 12 }}>
        {lines.map((line, i) => <Label key={i} size={15}>{line}</Label>)}
        <Button title="填入练习" onPress={() => {
          select(undefined)
          apply({ blocks, ...(practiced.length && { practiced }) })
        }} />
      </View>}
    </Group>
  )
}
