import { useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import Info from 'lucide-react-native/icons/info'
import type { Training } from '@afterswing/core'
import { BackupLimit, readTrainingBackup, trainingBackup } from '../training/data/backup'
import { Button, Label, styles, useColors } from '../ui'
import { Group, SectionTitle } from '../ui/Sections'

type Props = {
  sessions: Training[]
  guest: boolean
  restore: (items: Training[]) => Promise<number>
}

export function TrainingBackup({ sessions, guest, restore }: Props) {
  const c = useColors()
  const input = useRef<HTMLInputElement>(null)
  const restoreButton = useRef<View>(null)
  const [info, showInfo] = useState(false)
  const [pending, preview] = useState<Training[]>()
  const [busy, setBusy] = useState(false)
  const [notice, tell] = useState('')

  function download() {
    try {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(trainingBackup(sessions))
      link.download = `AfterSwing-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(link)
      try {
        link.click()
        tell('请检查下载列表。备份未加密，请妥善保管。')
      } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      }
    } catch (error) {
      tell(error instanceof BackupLimit ? `${error.message}，未导出。` : '无法导出，请先保留本机记录。')
    }
  }

  async function inspect(file: File) {
    setBusy(true)
    tell('')
    preview(undefined)
    try {
      preview(await readTrainingBackup(file))
    } catch (error) {
      tell(error instanceof BackupLimit ? `${error.message}，未写入笔记。` : '备份格式或内容有误，未写入笔记。')
    } finally {
      setBusy(false)
      requestAnimationFrame(() => restoreButton.current?.focus())
    }
  }

  async function confirm() {
    if (!guest || !pending || busy) return
    setBusy(true)
    tell('')
    try {
      const added = await restore(pending)
      tell(`已恢复 ${added} 条，跳过 ${pending.length - added} 条。`)
      preview(undefined)
    } catch {
      tell('恢复中断，已写入的笔记会保留。请检查本机存储空间后重试。')
    } finally {
      setBusy(false)
      requestAnimationFrame(() => restoreButton.current?.focus())
    }
  }

  return (
    <>
      <SectionTitle actions={
        <Pressable accessibilityRole="button" accessibilityLabel="备份说明" aria-expanded={info}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => showInfo(!info)}>
          <Info size={18} color={c.accent} />
        </Pressable>
      }>训练笔记备份</SectionTitle>
      <Group contentStyle={{ gap: 8, paddingVertical: 12 }}>
        <Label size={15} balance>{info
          ? '只备份当前训练笔记：正文（含写入的视频标记）、原话、练习组和场地。\n不含计划、分项感受、独立记忆、原片、关键帧、骨架、复核、复测结果、档案、聊天和账号凭据。\n文件未加密，请妥善保管。'
          : '备份不含计划、分项感受、记忆摘录和画面。'}</Label>
        {guest && <input hidden ref={input} type="file" accept=".json,application/json" aria-label="选择训练笔记备份"
          disabled={busy} onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void inspect(file)
          }} />}
        {guest && pending && <Label size={15} balance>共 {pending.length} 条，只补充访客笔记。跳过已有或已删除的同编号记录。</Label>}
        <View style={styles.row}>
          {guest && (
            <View style={{ flex: 1 }}>
              <Button ref={restoreButton} title={pending ? '取消' : '从备份恢复'}
                primary={!pending && !sessions.length} disabled={busy} onPress={() => {
                  if (!pending) return input.current?.click()
                  preview(undefined)
                  tell('')
                }} />
            </View>
          )}
          {guest && pending ? (
            <View style={{ flex: 1 }}>
              <Button title="确认恢复" onPress={confirm} disabled={busy} primary />
            </View>
          ) : !!sessions.length && (
            <View style={{ flex: 1 }}>
              <Button title="导出笔记" label="导出训练笔记" onPress={download} primary disabled={busy} />
            </View>
          )}
        </View>
        {!guest && <Label size={15}>退出账号后可恢复到访客笔记。</Label>}
        {(busy || !!notice) && (
          <View accessibilityLiveRegion="polite"><Label size={15}>{busy ? '处理中…' : notice}</Label></View>
        )}
      </Group>
    </>
  )
}
