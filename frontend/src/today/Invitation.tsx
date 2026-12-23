import type { ReactNode } from 'react'
import { View } from 'react-native'
import Ticket from 'lucide-react-native/icons/ticket'
import type { CoachConnection } from '../coach/Settings'
import { NotebookMemory } from '../profile/TrainingProfile'
import { configured } from '../training/data/cloud'
import { Button, Label, useColors, usePageSize } from '../ui'
import { Group, Row } from '../ui/Sections'

export function Invitation({ connection, guest, account, dismiss }: {
  connection: CoachConnection; guest: boolean; account: ReactNode; dismiss: () => void
}) {
  const c = useColors()
  const { compact } = usePageSize()
  const { memory, canInvite } = connection
  return (
    <View style={{ marginTop: compact ? 12 : 20, gap: compact ? 10 : 14 }}>
      <View style={{ gap: 6 }}>
        <Label pageTitle size={22}>球友内测</Label>
        <Label>下场记一句：试了哪一招，感觉怎么样？开启记忆后，下次就能接着问教练。</Label>
      </View>
      <Group>
        {guest && configured && account}
        {canInvite && (
          <Row title="输入邀请码" value="云端 Qwen"
            icon={<Ticket size={20} color={c.accent} />}
            detail={guest && configured ? '要同步笔记，先登录再兑码。' : '仅开通云端对话。'}
            onPress={() => connection.show('invite')} />
        )}
        <View style={{ borderTopWidth: canInvite ? 1 : 0, borderColor: c.line }}>
          <NotebookMemory memory={memory} />
        </View>
        {!!memory.error && <View accessibilityRole="alert"><Label muted size={14}>{memory.error}</Label></View>}
      </Group>
      {guest && <Label muted size={14}>无痕浏览可能丢失笔记。</Label>}
      <Button title="先看看练习" onPress={dismiss} />
    </View>
  )
}
