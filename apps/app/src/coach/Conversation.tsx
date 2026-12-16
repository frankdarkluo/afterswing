import { useEffect, useRef, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import { Button, Field, Label, styles, useColors, font } from '../ui'
import { Dictation } from '../Dictation'
import type { CoachConnection } from './Settings'
import { CoachMark, Working } from './CoachMark'
import { problem, safety, type Message } from './api'

type Bubble = Message & { options?: string[] }

export function Conversation({
  connection,
  text,
  edit,
  bottom,
}: {
  connection: CoachConnection
  text: string
  edit: (text: string) => void
  bottom: () => void
}) {
  const c = useColors()
  const [history, setHistory] = useState<Bubble[]>([])
  const [pending, setPending] = useState('')
  const [failure, setFailure] = useState('')
  const job = useRef<AbortController | null>(null)
  const last = history.at(-1)
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (!pending && !history.length && !failure) return
    const id = requestAnimationFrame(bottom)
    return () => cancelAnimationFrame(id)
  }, [pending, history, failure])

  async function send(value: string) {
    const q = value.trim()
    if (!q || job.current) return
    const ctrl = new AbortController()
    job.current = ctrl
    setPending(q)
    setFailure('')
    try {
      const response = safety(q) ?? (await connection.query(history, q, ctrl.signal))
      if (ctrl.signal.aborted) return
      setHistory([...history, { role: 'user', text: q }, { role: 'assistant', ...response }])
      if (value === text) edit('')
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setFailure(problem(e))
        if (!text) edit(q)
      }
    } finally {
      if (job.current === ctrl) {
        job.current = null
        setPending('')
      }
    }
  }
  const user = (value: string) => (
    <View
      style={{
        alignSelf: 'flex-end',
        padding: 13,
        maxWidth: '92%',
        backgroundColor: c.soft,
        borderRadius: 16,
      }}
    >
      <Label>{value}</Label>
    </View>
  )
  const empty = !history.length && !pending
  const disabled = !!pending || !text.trim()
  return (
    <>
      {empty ? (
        <View
          style={{
            flexGrow: 1,
            justifyContent: 'center',
            alignItems: 'center',
            gap: 13,
            paddingVertical: 28,
          }}
        >
          <CoachMark size={54} />
          <Label size={24}>今天想聊哪一拍？</Label>
          <Label muted size={14}>
            只发送本次对话，不附带训练档案
          </Label>
        </View>
      ) : (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={{ flex: 1 }}>
            <Label muted size={14}>
              本次对话 · 不存入笔记
            </Label>
          </View>
          {!!history.length && (
            <Button
              disabled={!!pending}
              title="新对话"
              onPress={() => {
                setHistory([])
                setFailure('')
                edit('')
              }}
            />
          )}
        </View>
      )}
      {history.map((m, i) => (
        <View key={i}>
          {m.role === 'user' ? (
            user(m.text)
          ) : (
            <View style={{ gap: 8 }}>
              <View style={styles.row}>
                <CoachMark size={24} />
                <Label muted size={14}>
                  随挥教练
                </Label>
              </View>
              <Label>{m.text}</Label>
            </View>
          )}
        </View>
      ))}
      {!pending &&
        last?.options?.map((o, i) => (
          <Pressable
            accessibilityRole="button"
            key={i}
            onPress={() => send(o)}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed ? c.soft : c.panel,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.line,
                padding: 13,
              },
            ]}
          >
            <View
              style={{
                width: 26,
                height: 26,
                alignItems: 'center',
                borderRadius: 13,
                backgroundColor: c.soft,
              }}
            >
              <Label size={15}>{'ABC'[i]}</Label>
            </View>
            <View style={{ flex: 1 }}>
              <Label>{o}</Label>
            </View>
          </Pressable>
        ))}
      {!!pending && (
        <>
          {user(pending)}
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Working text="教练正在思考…" />
            <Button
              title="取消"
              onPress={() => {
                job.current?.abort()
                job.current = null
                setPending('')
                if (!text) edit(pending)
              }}
            />
          </View>
        </>
      )}
      {!!failure && (
        <View accessibilityLiveRegion="polite">
          <Label>{failure}</Label>
          <Button title="检查 API 设置" onPress={() => connection.show('edit')} />
        </View>
      )}
      <View style={{ flexGrow: empty ? 0 : 1, justifyContent: 'flex-end', gap: 12 }}>
        {empty && !text && (
          <Pressable
            accessibilityRole="button"
            onPress={() => edit('遇到深球，双反总是来不及。')}
            style={({ pressed }) => ({
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 18,
              backgroundColor: c.soft,
              alignSelf: 'center',
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <Label size={15}>遇到深球，双反总是来不及。</Label>
          </Pressable>
        )}
        <View
          style={[
            styles.row,
            {
              gap: 0,
              backgroundColor: c.panel,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 26,
              padding: 5,
            },
          ]}
        >
          <Field
            label="问教练或补充…"
            value={pending ? '' : text}
            onChangeText={edit}
            editable={!pending}
            maxLength={2400}
            style={{
              flex: 1,
              minWidth: 85,
              minHeight: 44,
              paddingHorizontal: 13,
              fontFamily: font(),
              fontSize: 16,
              color: c.ink,
            }}
            onSubmitEditing={() => send(text)}
            returnKeyType="send"
          />
          {Platform.OS === 'web' && !pending && (
            <Dictation compact append={(t) => edit((text + t).slice(0, 2400))} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发送"
            disabled={disabled}
            onPress={() => send(text)}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: disabled ? c.soft : c.accent,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <ArrowUp size={23} color={disabled ? c.muted : c.on} />
          </Pressable>
        </View>
      </View>
    </>
  )
}
