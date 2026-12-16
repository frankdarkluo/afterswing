import { useEffect, useMemo, useRef, useState } from 'react'
import { Image, Platform, Pressable, View, useColorScheme } from 'react-native'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import { Button, Field, Label, styles, useColors, font } from '../ui'
import { Dictation } from '../Dictation'
import type { CoachConnection } from './Settings'
import { CoachMark, Working } from './CoachMark'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right'
import { QuestionIcon } from '../QuestionIcon'
import { starters } from './starters'
import { strokes, type PersonalModel } from '@afterswing/core'
import { cards } from '../Technique'
import { TechniqueGlyph } from '../TechniqueGlyph'
import { practiceTap } from '../practiceTap'
import { lessons } from '../homeLessons'
import { homeMedia } from '../homeMedia'
import type { Topic } from '../home'
import { lessonFor } from './library'
import { problem, type Answer, type Message } from './api'

type Bubble = Message & Partial<Answer>
type Learning = {
  library: (id: string) => void
  study: (topic: Topic) => void
  left: boolean
  focus?: Topic
}
function Suggestion({ message, learning }: { message: Bubble; learning: Learning }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const card = cards.find((item) => item.id === message.cardId)
  if (!card) return null
  const group = card.id.split('-')[0]
  const topic = message.hasPractice ? lessonFor(card.id) : undefined
  const lesson = topic && lessons[topic]
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.panel,
        overflow: 'hidden',
        marginTop: 4,
      }}
    >
      {topic && lesson && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'动作拆解 · ' + lesson.goal}
          style={({ pressed }) => ({ backgroundColor: pressed ? c.soft : c.panel, padding: 14, gap: 8 })}
          onPress={() => {
            practiceTap()
            learning.study(topic)
          }}
        >
          <View style={[styles.row, { flexWrap: 'nowrap' }]}>
            <View style={{ flex: 1 }}>
              <Label size={18}>
                {lesson.drill} · {lesson.count}
              </Label>
            </View>
            <Label size={14} muted>
              {learning.focus === topic ? '已设为重点' : '动作拆解'}
            </Label>
            <ChevronRight size={16} color={c.accent} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-evenly' }}>
            {homeMedia(topic, dark).frames.map((source, i) => (
              <Image
                key={i}
                source={source}
                resizeMode="contain"
                style={{
                  width: '31%',
                  maxWidth: 106,
                  aspectRatio: 1,
                  transform: [{ scaleX: learning.left ? -1 : 1 }],
                }}
              />
            ))}
          </View>
          <Label size={15}>{lesson.instruction}</Label>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'看技术卡 · ' + card.name}
        onPress={() => {
          practiceTap()
          learning.library(card.id)
        }}
        style={({ pressed }) => [
          styles.row,
          {
            borderTopWidth: lesson ? 1 : 0,
            borderColor: c.line,
            paddingHorizontal: 14,
            minHeight: 50,
            flexWrap: 'nowrap',
            backgroundColor: pressed ? c.soft : c.panel,
          },
        ]}
      >
        <TechniqueGlyph category={group} size={34} />
        <View style={{ flex: 1 }}>
          <Label size={15}>
            {strokes[group].name} · {card.name}
          </Label>
        </View>
        <Label size={14} muted>
          技术卡
        </Label>
        <ChevronRight size={16} color={c.accent} />
      </Pressable>
    </View>
  )
}

export function Conversation({
  connection,
  text,
  edit,
  bottom,
  visible,
  learning,
  model,
}: {
  model: PersonalModel
  visible: boolean
  learning: Learning
  connection: CoachConnection
  text: string
  edit: (text: string) => void
  bottom: () => void
}) {
  const c = useColors()
  const suggestions = useMemo(() => starters(model, learning.focus), [model, learning.focus])
  const [notice, notify] = useState('')
  function compose(value: string) {
    notify('')
    edit(value)
  }
  const [history, setHistory] = useState<Bubble[]>([])
  const [partial, display] = useState('')
  const [pending, setPending] = useState('')
  const [failure, setFailure] = useState('')
  const job = useRef<AbortController | null>(null)
  const last = history.at(-1)
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (!visible || (!pending && !history.length && !failure)) return
    const id = requestAnimationFrame(bottom)
    return () => cancelAnimationFrame(id)
  }, [pending, history, failure, visible, partial])
  if (!visible) return null

  async function send(value: string) {
    const q = value.trim()
    if (!q || job.current) return
    const ctrl = new AbortController()
    job.current = ctrl
    display('')
    notify('')
    setPending(q)
    setFailure('')
    try {
      const response = await connection.query(history, q, ctrl.signal, (part) => {
        if (!ctrl.signal.aborted) display(part)
      })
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
            gap: 10,
            paddingVertical: 14,
          }}
        >
          <CoachMark size={46} />
          <Label size={24}>今天想聊哪一拍？</Label>
          <Label muted size={14}>
            选一句改改，或直接说说你的问题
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
                notify('')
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
              {!!m.cardId && <Suggestion learning={learning} message={m} />}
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
            <Working text={partial ? '随挥教练' : '教练正在思考…'} />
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
          {!!partial && <Label>{partial}</Label>}
        </>
      )}
      {!!failure && (
        <View accessibilityLiveRegion="polite">
          <Label>{failure}</Label>
          <Button title="检查 API 设置" onPress={() => connection.show('edit')} />
        </View>
      )}
      <View
        style={{
          flexGrow: empty ? 0 : 1,
          justifyContent: 'flex-end',
          gap: 14,
          alignSelf: 'center',
          width: '100%',
          maxWidth: 374,
        }}
      >
        {empty && !text && (
          <View>
            {suggestions.map(({ topic, question }, i) => (
              <Pressable
                key={topic}
                accessibilityRole="button"
                accessibilityLabel={question}
                accessibilityHint="填入输入框，可修改后发送"
                onPress={() => {
                  practiceTap()
                  compose(question)
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    minHeight: 54,
                    flexWrap: 'nowrap',
                    paddingHorizontal: 4,
                    paddingVertical: 6,
                    borderTopWidth: i ? 1 : 0,
                    borderColor: c.line,
                    backgroundColor: pressed ? c.soft : undefined,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <QuestionIcon topic={topic} compact />
                <View style={{ flex: 1 }}>
                  <Label size={15}>{question}</Label>
                </View>
                <ArrowUpRight size={16} color={c.muted} />
              </Pressable>
            ))}
          </View>
        )}
        {!!notice && (
          <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 10 }}>
            <Label muted size={14}>
              {notice}
            </Label>
          </View>
        )}
        <View
          style={[
            styles.row,
            {
              gap: 0,
              flexWrap: 'nowrap',
              backgroundColor: c.panel,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 25,
              padding: 2,
            },
          ]}
        >
          <Field
            label="问教练或补充…"
            value={pending ? '' : text}
            onChangeText={compose}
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
            <Dictation compact onNotice={notify} append={(t) => compose((text + t).slice(0, 2400))} />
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
