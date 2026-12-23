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
            detail={guest && configured ? '跨设备记笔记？先登录再兑码。' : '只开通对话，不影响记笔记。'}
            onPress={() => connection.show('invite')} />
        )}
        <View style={{ borderTopWidth: canInvite ? 1 : 0, borderColor: c.line }}>
          <NotebookMemory memory={memory} />
        </View>
        {!!memory.error && <View accessibilityRole="alert"><Label muted size={14}>{memory.error}</Label></View>}
      </Group>
      <Label muted size={14}>
        {!canInvite && '内置教练无需邀请码。'}
        {guest
          ? '笔记仅存当前浏览器，请勿用无痕模式。可在「我的 → 存储」备份。'
          : '已进入账号笔记。先存本机，可在「我的 → 账号与同步」查看进度。'}
      </Label>
      <Button title="先看看练习" onPress={dismiss} />
    </View>
  )
}
