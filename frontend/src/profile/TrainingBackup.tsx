import { useRef, useState } from 'react'
import { View } from 'react-native'
import type { Training } from '@afterswing/core'
import { BackupLimit, readTrainingBackup, trainingBackup } from '../training/data/backup'
import { Button, Label, styles } from '../ui'
import { Group } from '../ui/Sections'

type Props = {
  sessions: Training[]
  guest: boolean
  restore: (items: Training[]) => Promise<number>
}

export function TrainingBackup({ sessions, guest, restore }: Props) {
  const input = useRef<HTMLInputElement>(null)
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
        tell('请在浏览器的下载列表中确认文件已保存。')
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
    }
  }

  return (
    <Group title="训练笔记备份" contentStyle={{ gap: 8, paddingVertical: 12 }}>
      <Label muted size={14}>
        本机生成的明文 JSON 只含当前可见的训练笔记，包括原话、练习组、视频标记和场地等个人信息。请妥善保管。
        不含原片、档案、聊天、账号信息或连接凭据。
      </Label>
      <Button title="导出训练笔记" onPress={download} primary disabled={!sessions.length || busy || !!pending} />
      {guest ? (
        <>
          <input hidden ref={input} type="file" accept=".json,application/json" aria-label="选择训练笔记备份"
            disabled={busy} onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void inspect(file)
            }} />
          {pending ? (
            <>
              <Label>备份中有 {pending.length} 条训练笔记。仅补到本机未登录记录，已有或已删除的同编号笔记会跳过。</Label>
              <View style={styles.row}>
                <Button title="确认恢复" onPress={confirm} disabled={busy} active />
                <Button title="取消" onPress={() => { preview(undefined); tell('') }} disabled={busy} />
              </View>
            </>
          ) : <Button title="从备份恢复" onPress={() => input.current?.click()} disabled={busy} />}
        </>
      ) : <Label muted size={14}>仅可在退出账号后恢复到本机未登录记录。</Label>}
      {(busy || !!notice) && (
        <View accessibilityLiveRegion="polite"><Label size={14}>{busy ? '处理中…' : notice}</Label></View>
      )}
    </Group>
  )
}
