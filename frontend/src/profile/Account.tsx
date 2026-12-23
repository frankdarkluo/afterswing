import { strokes, type Entry } from '@afterswing/core'
import { useState } from 'react'
import { Platform, View } from 'react-native'
import { Button, Field, Label, styles } from '../ui'
import { Line } from '../ui/Ledger'
import { guest } from '../training/data/replica'
import { configured, signInOnly, requestEmail, verify, logout } from '../training/data/cloud'
import type { useNotebook } from '../training/data/useNotebook'

function describe(data: Entry | null) {
  if (!data) return '已删除'
  if ('blocks' in data)
    return [
      data.date,
      data.kind,
      data.text,
      data.rawText && data.rawText !== data.text && '原话：' + data.rawText,
      data.minutes && data.minutes + ' 分钟',
      data.score,
      data.rival,
      data.place,
      data.partner,
      ...data.blocks.map((b) =>
        [
          strokes[b.category]?.name ?? b.category,
          b.tag && (strokes[b.category]?.tags[b.tag] ?? b.tag),
          b.method,
          b.balls + ' 球',
          b.hits !== undefined && '进 ' + b.hits + ' 球',
          b.note,
        ]
          .filter(Boolean)
          .join(' '),
      ),
    ]
      .filter(Boolean)
      .join(' · ')
  if (data.type === 'profile')
    return [
      data.ntrp,
      data.years,
      data.goal,
      data.hand,
      data.backhand,
      data.hasCoach ? '有固定教练' : '无固定教练',
      data.coachNote,
    ]
      .filter(Boolean)
      .join(' · ')
  if (data.type === 'external-training')
    return [
      data.activityType,
      data.startedAt,
      data.durationSeconds !== undefined && `${data.durationSeconds} 秒`,
      data.source,
    ]
      .filter(Boolean)
      .join(' · ')
  return [data.text, data.reply, data.lesson?.cue, data.result, data.reflection, data.rejected && '已否定']
    .filter(Boolean)
    .join(' · ')
}
export function Account({
  owner,
  switchTo,
  notebook,
  editing,
}: {
  owner: string
  switchTo: (id: string) => void
  notebook: ReturnType<typeof useNotebook>
  editing: boolean
}) {
  const [open, expand] = useState(false)
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [sent, setSent] = useState(false)
  const [notice, tell] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState('')
  if (!configured) return null
  const signed = owner !== guest
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    tell('')
    try {
      await work()
    } catch {
      tell('未能完成，请检查网络、验证码或最新记录后重试。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={styles.stack}>
      <Line
        title="账号与同步"
        detail={!signed ? '可选' : notebook.conflicts.length ? '有冲突' : notebook.pending + ' 条待同步'}
        onPress={() => expand(!open)}
      />
      {open && (
        <>
          {signed && (
            <>
              <Label muted>账号笔记先保存在本机。退出后重新登录同一账号可以继续同步。</Label>
              <Label muted>{notebook.status}</Label>
              <Button title="检查更新" onPress={() => void notebook.sync()} />
              {notebook.conflicts.map((row) => (
                <View key={row.id} style={styles.stack}>
                  <Label size={18}>同一条记录有不同版本</Label>
                  <Label>本机 · {describe(row.data)}</Label>
                  <Label>云端 · {describe(row.conflict!.payload)}</Label>
                  {(!row.conflict!.deleted ? [true, false] : [false]).map((local) => {
                    const key = row.id + row.conflict!.revision + String(local)
                    return (
                      <Button
                        key={key}
                        title={confirm === key ? '确认舍弃另一版本' : local ? '采用本机版本' : '采用云端版本'}
                        onPress={() =>
                          confirm !== key
                            ? setConfirm(key)
                            : void run(async () => {
                                await notebook.decide(row, local)
                                setConfirm('')
                              })
                        }
                      />
                    )
                  })}
                </View>
              ))}
              <Label muted>
                未登录时的记录单独保存。可把本机未登录的笔记、档案、内置教练记录和外部运动数据复制到当前账号。同编号记录跳过，不复制模型连接和记忆授权。
              </Label>
              <Button
                title={confirm === 'copy' ? '确认复制并同步到云端' : '复制本机未登录记录'}
                onPress={() =>
                  confirm !== 'copy'
                    ? setConfirm('copy')
                    : void run(async () => {
                        await notebook.importGuest()
                        setConfirm('')
                        tell('已检查并复制未导入的记录。')
                      })
                }
              />
            </>
          )}
          {editing ? (
            <Label muted>请先保存或取消正在编辑的记录，再切换账号。</Label>
          ) : signed ? (
            <Button
              title="退出账号"
              onPress={() =>
                void run(async () => {
                  await logout()
                  switchTo(guest)
                })
              }
            />
          ) : (
            <>
              <Label muted>
                {signInOnly ? '请使用受邀邮箱登录。' : ''}登录后新记录会同步到云端，未登录记录不会自动上传。
              </Label>
              <Field
                label="邮箱"
                value={email}
                autoCapitalize="none"
                keyboardType="email-address"
                onChangeText={(s) => {
                  setEmail(s)
                  setSent(false)
                }}
              />
              <Button
                title={sent ? '重新发送邮件' : '发送登录邮件'}
                onPress={() =>
                  void run(async () => {
                    await requestEmail(email.trim())
                    setSent(true)
                  })
                }
              />
              {sent && (
                <>
                  <Label muted>请用{Platform.OS === 'web' ? '发起登录的同一浏览器' : '此设备'}打开邮件链接，或在这里输入邮件中的验证码。</Label>
                  <Field label="邮箱验证码" value={token} onChangeText={setToken} keyboardType="number-pad" />
                  <Button
                    title="验证并登录"
                    onPress={() => void run(async () => switchTo(await verify(email.trim(), token.trim())))}
                  />
                </>
              )}
            </>
          )}
          {busy && <Label muted>处理中…</Label>}
          {!!notice && <Label>{notice}</Label>}
        </>
      )}
    </View>
  )
}
