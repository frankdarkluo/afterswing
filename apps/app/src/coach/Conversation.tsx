import { type ReactNode, memo, useEffect, useMemo, useRef, useState } from 'react'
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
import { strokes, type Turn, type PersonalModel } from '@afterswing/core'
import { cards } from '../Technique'
import { TechniqueGlyph } from '../TechniqueGlyph'
import { practiceTap } from '../practiceTap'
import { lessons } from '../homeLessons'
import { homeMedia } from '../homeMedia'
import type { Topic } from '../home'
import { lessonFor } from './library'
import { CoachTimeout, problem, type Answer, type Message } from './api'

type Bubble = Message & Partial<Answer>
type LocalChat = {
  turns: Turn[]
  followUp?: { text: string; prompt: string }
  send: (value: string) => void
  reset: () => void
  answer: ReactNode
  showAt: (y: number) => void
}

// Reconstruct the exchange from the same persisted turns used for feedback.
// A new chat only changes which turns are shown, never the stored evidence.
function localMessages(local: LocalChat, archived: Set<string>) {
  const rows: Bubble[] = []
  for (const turn of local.turns) {
    if (archived.has(turn.id)) continue
    const split = turn.question ? turn.text.indexOf(' · ') : -1
    if (turn.question && split >= 0) {
      rows.push(
        { role: 'user', text: turn.text.slice(0, split) },
        { role: 'assistant', text: turn.question },
        { role: 'user', text: turn.text.slice(split + 3) },
      )
    } else rows.push({ role: 'user', text: turn.text })
    rows.push({
      role: 'assistant',
      text: turn.lesson
        ? [turn.lesson.cue, turn.rejected ? '已否定' : turn.result].filter(Boolean).join(' · ')
        : turn.reply,
    })
  }
  if (local.followUp) {
    rows.push(
      { role: 'user', text: local.followUp.text },
      {
        role: 'assistant',
        text: local.followUp.prompt,
        options: ['主要在快速对拉时', '慢球喂球时也会', '还不确定'],
      },
    )
  }
  return rows
}

type Learning = {
  library: (id: string) => void
  study: (topic: Topic) => void
  left: boolean
  focus?: Topic
}
export function CoachCard({
  cardId,
  hasPractice,
  learning,
}: {
  cardId: string
  hasPractice?: boolean
  learning: Learning
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const card = cards.find((item) => item.id === cardId)
  if (!card) return null
  const group = card.id.split('-')[0]
  const topic = hasPractice ? lessonFor(card.id) : undefined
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
              <Label>
                {lesson.drill} · {lesson.count}
              </Label>
            </View>
            <Label muted>{learning.focus === topic ? '已设为重点' : '动作拆解'}</Label>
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
          <Label>{lesson.instruction}</Label>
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
          <Label>
            {strokes[group].name} · {card.name}
          </Label>
        </View>
        <Label muted>技术卡</Label>
        <ChevronRight size={16} color={c.accent} />
      </Pressable>
    </View>
  )
}

function UserMessage({ value }: { value: string }) {
  const c = useColors()
  return (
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
}

// A streaming delta should only update the in-flight reply. Keep previous
// messages and their diagrams mounted while the next message is arriving.
const MessageRow = memo(function MessageRow({
  message,
  learning,
  children,
}: {
  message: Bubble
  learning: Learning
  children?: ReactNode
}) {
  if (message.role === 'user') return <UserMessage value={message.text} />
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.row}>
        <CoachMark size={24} />
        <Label muted>随挥教练</Label>
      </View>
      {children ?? <Label>{message.text}</Label>}
      {!!message.cardId && (
        <CoachCard learning={learning} cardId={message.cardId} hasPractice={message.hasPractice} />
      )}
    </View>
  )
})

export function Conversation({
  local,
  connection,
  text,
  edit,
  bottom,
  visible,
  learning,
  model,
}: {
  local?: LocalChat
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
    setFailure(undefined)
    edit(value)
  }
  const positioned = useRef<string | undefined>(undefined)
  const [online, setHistory] = useState<Bubble[]>([])
  const [archived, archive] = useState(() => new Set(local?.turns.slice(0, -1).map((t) => t.id)))
  const [expanded, expand] = useState(false)
  const older = local?.turns.filter((turn) => archived.has(turn.id))
  const history = local ? localMessages(local, archived) : online
  const [partial, display] = useState('')
  const [pending, setPending] = useState('')
  const [failure, setFailure] = useState<{ message: string; retry: boolean }>()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(timer)
  }, [pending])
  const job = useRef<AbortController | null>(null)
  const last = history.at(-1)
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (local && !local.followUp) return
    if (!visible || (!pending && !history.length && !failure)) return
    const id = requestAnimationFrame(bottom)
    return () => cancelAnimationFrame(id)
  }, [pending, online, local?.followUp, failure, visible, partial])
  if (!visible) return null

  async function send(value: string) {
    const q = value.trim()
    if (!q || job.current) return
    if (local) {
      notify('')
      expand(false)
      local.send(q)
      return
    }
    const ctrl = new AbortController()
    job.current = ctrl
    display('')
    notify('')
    setSlow(false)
    setPending(q)
    setFailure(undefined)
    try {
      const response = await connection.query(history, q, ctrl.signal, (part) => {
        if (!ctrl.signal.aborted) display(part)
      })
      if (ctrl.signal.aborted) return
      setHistory([...history, { role: 'user', text: q }, { role: 'assistant', ...response }])
      if (value === text) edit('')
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setFailure({ message: problem(e), retry: e instanceof CoachTimeout })
        if (!text) edit(q)
      }
    } finally {
      if (job.current === ctrl) {
        job.current = null
        setPending('')
      }
    }
  }
  const empty = !history.length && !pending && !failure
  const latest = local?.turns.at(-1)
  const disabled = !!pending || !text.trim()
  return (
    <>
      {!!older?.length && (
        <View>
          <Button title={expanded ? '收起提问历史' : '提问历史'} onPress={() => expand(!expanded)} />
          {expanded &&
            [...older].reverse().map((t) => (
              <View key={t.id} style={[styles.line, { borderColor: c.line }]}>
                <Label muted>
                  {t.date} · {t.text}
                </Label>
                <Label>
                  {t.lesson?.cue ?? t.reply} {t.rejected ? '已否定' : t.result}
                </Label>
                {t.reflection && <Label muted>{t.reflection}</Label>}
              </View>
            ))}
        </View>
      )}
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
          <Label muted>选一句改改，或直接说说你的问题</Label>
        </View>
      ) : (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={{ flex: 1 }}>
            <Label muted>{local ? '提问保存在本机' : '本次对话 · 不存入笔记'}</Label>
          </View>
          {!!history.length && (
            <Button
              disabled={!!pending}
              title="新对话"
              onPress={() => {
                if (local) {
                  archive(new Set(local.turns.map((t) => t.id)))
                  expand(false)
                  local.reset()
                }
                setHistory([])
                notify('')
                setFailure(undefined)
                edit('')
              }}
            />
          )}
        </View>
      )}
      {history.map((message, i) => {
        const row = (
          <MessageRow key={i} message={message} learning={learning}>
            {local && !local.followUp && i === history.length - 1 ? local.answer : undefined}
          </MessageRow>
        )
        if (!local || local.followUp || !latest || i !== history.length - 2 || i === 0) return row
        return (
          <View
            key={latest.id}
            onLayout={(event) => {
              if (positioned.current === latest.id) return
              positioned.current = latest.id
              local.showAt(event.nativeEvent.layout.y)
            }}
          >
            {row}
          </View>
        )
      })}
      {!pending &&
        last?.options?.map((o, i) => (
          <Pressable
            accessibilityRole="button"
            key={i}
            accessibilityLabel={o}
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
                minWidth: 28,
                minHeight: 28,
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: 14,
                backgroundColor: c.soft,
              }}
            >
              <Label>{'ABC'[i]}</Label>
            </View>
            <View style={{ flex: 1 }}>
              <Label>{o}</Label>
            </View>
          </Pressable>
        ))}
      {local?.followUp && (
        <Button
          title="修改问题"
          onPress={() => {
            edit(local.followUp!.text)
            local.reset()
          }}
        />
      )}
      {!!pending && (
        <>
          <UserMessage value={pending} />
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Working text={partial ? '随挥教练' : slow ? '还在等模型回复…' : '教练正在思考…'} />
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
          <Label>{failure.message}</Label>
          {failure.retry ? (
            <Button title="重新发送" onPress={() => send(text)} />
          ) : (
            <Button title="检查 API 设置" onPress={() => connection.show('edit')} />
          )}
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
                  <Label>{question}</Label>
                </View>
                <ArrowUpRight size={16} color={c.muted} />
              </Pressable>
            ))}
          </View>
        )}
        {!!notice && (
          <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 10 }}>
            <Label muted>{notice}</Label>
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
