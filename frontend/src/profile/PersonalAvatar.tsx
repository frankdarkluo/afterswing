import { useEffect, useRef, useState } from 'react'
import { Image, Modal, Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Pencil from 'lucide-react-native/icons/pencil'
import User from 'lucide-react-native/icons/user-round'
import { avatarStorage, choosePhoto } from './avatarPhoto'
import { previewOnly } from '../ui/design'
import { Button, Label, styles, useColors } from '../ui'

const trial = previewOnly ? new Map<string, string>() : null

function Portrait({ photo, size }: { photo?: string | null; size: number }) {
  const c = useColors()
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, overflow: 'hidden',
      backgroundColor: c.soft, justifyContent: 'center', alignItems: 'center',
    }}>
      {photo
        ? <Image source={{ uri: photo }} style={{ width: size, height: size }} resizeMode="cover" />
        : <User size={size * 0.52} color={c.muted} strokeWidth={1.55} />}
    </View>
  )
}

function AvatarEditor({ saved, close, save }: {
  saved: string | null
  close: () => void
  save: (next: string | null) => Promise<void>
}) {
  const c = useColors()
  const input = useRef<HTMLInputElement>(null)
  const cancelButton = useRef<View>(null)
  // A staged removal (null) needs the same explicit confirmation as a new photo.
  const [draft, stage] = useState<string | null>()
  const [error, report] = useState('')
  const [busy, wait] = useState<'read' | 'save'>()
  const removing = draft === null
  const title = removing ? '移除头像？' : draft ? '预览' : '头像'
  const cancel = () => { if (busy !== 'save') close() }
  async function pick(file?: File) {
    if (busy) return
    if (Platform.OS === 'web' && !file) return input.current?.click()
    wait('read')
    report('')
    try {
      const photo = await choosePhoto(file)
      if (photo) stage(photo)
    } catch (error) {
      report(error instanceof RangeError ? '照片太大，请换一张较小的照片。' : '无法打开照片，请换一张试试。')
    } finally {
      wait(undefined)
      requestAnimationFrame(() => cancelButton.current?.focus())
    }
  }
  async function confirm() {
    if (busy) return
    if (draft === undefined) return pick()
    wait('save')
    report('')
    try {
      await save(draft)
      close()
    } catch {
      report('未能更新头像，请检查本机存储后重试。')
      wait(undefined)
    }
  }
  return (
    <Modal transparent accessibilityLabel={title} onRequestClose={cancel} onShow={() => cancelButton.current?.focus()}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.5)' }}>
        <Pressable accessible={false} focusable={false} onPress={cancel} style={{ position: 'absolute', inset: 0 }} />
        <SafeAreaView
          edges={['bottom']}
          style={[styles.sheetTop, {
            maxHeight: '95%', maxWidth: 490, width: '100%', alignSelf: 'center',
            backgroundColor: c.panel,
          }]}
        >
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            <View style={[styles.row, { minHeight: 44, justifyContent: 'space-between' }]}>
              <Label size={19}>{title}</Label>
              {draft && <Button title="重新选择" disabled={!!busy} onPress={() => pick()} />}
              {saved && draft === undefined && (
                <Button title="移除" label="移除头像" destructive disabled={!!busy} onPress={() => {
                  cancelButton.current?.focus()
                  report('')
                  stage(null)
                }} />
              )}
            </View>
            <View style={{ alignItems: 'center', gap: 10 }}>
              <Portrait photo={draft === undefined ? saved : draft} size={96} />
              {Platform.OS === 'web' && (
                <input
                  hidden
                  type="file"
                  ref={input}
                  aria-label="选择头像照片"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void pick(file)
                  }}
                />
              )}
              <Label muted size={14}>
                {removing ? '恢复默认头像，保留原照片。'
                  : previewOnly ? '照片不会上传，刷新后清空。' : '头像不会上传。'}
              </Label>
            </View>
            {!!error && <View accessibilityRole="alert"><Label size={14}>{error}</Label></View>}
            <View style={[styles.row, { gap: 12 }]}>
              <View style={{ flex: 1 }}>
                <Button ref={cancelButton} title="取消" disabled={busy === 'save'} onPress={cancel} />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  primary
                  title={removing ? '确认移除' : draft ? '使用照片' : saved ? '更换照片' : '选择照片'}
                  disabled={!!busy}
                  onPress={confirm}
                />
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

export function PersonalAvatar({ owner }: { owner: string }) {
  const c = useColors()
  const key = 'afterswing-avatar-' + owner
  const [photo, setPhoto] = useState<string | null>()
  const [open, show] = useState(false)
  useEffect(() => {
    let live = true
    async function load() {
      const uri = trial ? trial.get(key) : await avatarStorage.getItem(key)
      if (live) setPhoto(uri && /^data:image\/(webp|jpeg|png);base64,/.test(uri) ? uri : null)
    }
    load().catch(() => { if (live) setPhoto(null) })
    return () => { live = false }
  }, [key])
  async function save(next: string | null) {
    if (trial) {
      if (next) trial.set(key, next)
      else trial.delete(key)
    } else if (next) await avatarStorage.setItem(key, next)
    else await avatarStorage.removeItem(key)
    setPhoto(next)
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={photo ? '更换头像' : '添加头像'}
        disabled={photo === undefined}
        onPress={() => show(true)}
        style={({ pressed }) => ({ marginHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
      >
        <Portrait photo={photo} size={52} />
        <View style={{
          position: 'absolute', right: 0, bottom: 0, width: 22, height: 22,
          borderRadius: 11, backgroundColor: c.accent, borderWidth: 2, borderColor: c.paper,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <Pencil size={13} color={c.on} />
        </View>
      </Pressable>
      {open && photo !== undefined && <AvatarEditor saved={photo} close={() => show(false)} save={save} />}
    </>
  )
}
