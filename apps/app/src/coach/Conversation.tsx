import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Image, Platform, Pressable, Text, type TextInput, View, useColorScheme } from 'react-native'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import { Button, Field, Label, styles, useColors, font } from '../ui'
import { Dictation } from '../Dictation'
import type { CoachConnection } from './Settings'
import { CoachMark, Working } from './CoachMark'
import { FeedbackButton } from './PracticeReply'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right'
import BookOpen from 'lucide-react-native/icons/book-open'
import { QuestionIcon } from '../QuestionIcon'
import { starters } from './starters'
import type { Turn, PersonalModel } from '@afterswing/core'
import { coachDesign, previewOnly } from '../design'
import { practiceTap } from '../practiceTap'
import { lessons } from '../homeLessons'
import { homeMedia } from '../homeMedia'
import type { Topic } from '../home'
import { backhandDropFor, lessonFor, practiceFeedback, publicCards as cards } from './library'
import { coachInput, type Recall } from './memory'
import { localAdvice } from './localAdvice'
import { CoachInputError, feedbackTip, problem, type Answer, type Message } from './api'

type Bubble = Message & Partial<Answer>
type LocalChat = {
  turns: Turn[]
  older: Turn[]
  followUp?: { text: string; prompt: string }
  send: (value: string) => void
  reset: (fresh?: boolean) => void
  answer: ReactNode
  showAt: (y: number) => void
}
type Remember = (offer: Partial<Answer>, question: string, feedback: string) => Promise<void>

// Reconstruct the exchange from the same persisted turns used for feedback.
// A new chat only changes which turns are shown, never the stored evidence.
function localMessages(local: LocalChat) {
  const rows: Bubble[] = []
  for (const [i, turn] of local.turns.entries()) {
    const prior = local.turns[i - 1]
    // A new drill keeps the original training context, not a second copy of the question in chat.
    const retry =
      coachDesign && prior && turn.previous === prior.id &&
      turn.text === prior.text && (prior.rejected || prior.result === '没帮助')
    const split = turn.question ? turn.text.indexOf(' · ') : -1
    if (retry) rows.push({ role: 'user', text: '换个练法' })
    else if (turn.question && split >= 0) {
      rows.push(
        { role: 'user', text: turn.text.slice(0, split) },
        { role: 'assistant', text: turn.question },
        { role: 'user', text: turn.text.slice(split + 3) },
      )
    } else rows.push({ role: 'user', text: turn.text })
    rows.push({
      role: 'assistant',
      cardId: turn.reference?.id,
      hasPractice: turn.reference?.practice,
      backhandDrop: turn.reference && backhandDropFor(turn.reference.id, turn.text) ? true : undefined,
      text: turn.lesson
        ? [turn.lesson.cue, turn.rejected ? '和我的情况不符' : turn.result].filter(Boolean).join(' · ')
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
  library: (id: string, backhandDrop?: boolean) => void
  study: (topic: Topic) => void
  left: boolean
  focus?: Topic
  alternate?: boolean
}
export function CoachCard({
  cardId,
  hasPractice,
  backhandDrop,
  learning,
  draft,
}: {
  cardId: string
  hasPractice?: boolean
  backhandDrop?: boolean
  learning: Learning
  draft?: (value: string) => void
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const [seen, setSeen] = useState(false)
  const card = cards.find((item) => item.id === cardId)
  if (!card) return null
  const topic = hasPractice ? lessonFor(card.id) : undefined
  const lesson = topic && lessons[topic]
  return (
    <View>
      {topic && lesson && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'动作拆解 · ' + lesson.goal}
          style={({ pressed }) => [
            styles.row,
            { flexWrap: 'nowrap', paddingVertical: 6, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 },
          ]}
          onPress={() => {
            practiceTap()
            if (draft) setSeen(true)
            learning.study(topic)
          }}
        >
          <Image
            source={homeMedia(topic, dark).frames[1]}
            resizeMode="contain"
            style={{ width: 64, height: 64, transform: [{ scaleX: learning.left ? -1 : 1 }] }}
          />
          <View style={{ flex: 1 }}>
            <Label>{lesson.drill} · {lesson.count}</Label>
            <Label muted>{learning.focus === topic && !learning.alternate ? '已设为重点' : '动作拆解'}</Label>
          </View>
          <ChevronRight size={18} color={c.accent} />
        </Pressable>
      )}
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'看技术卡 · ' + card.name}
          onPress={() => {
            practiceTap()
            learning.library(card.id, backhandDrop)
          }}
          style={({ pressed }) => [
            styles.row,
            { minHeight: 44, flexWrap: 'nowrap', opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <BookOpen size={17} color={c.muted} />
          <Label muted>技术卡</Label>
          <ArrowUpRight size={15} color={c.muted} />
        </Pressable>
        {draft && seen && lesson && (
          <FeedbackButton title={lesson.drill} choose={(result) => {
            draft(result === '没做' ? '刚才这个练习我还没做。' : `刚才这个练习，${result}。`)
          }} />
        )}
      </View>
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
  source,
  draft,
  children,
}: {
  message: Bubble
  learning: Learning
  source: string
  draft?: (value: string) => void
  children?: ReactNode
}) {
  if (message.role === 'user') return <UserMessage value={message.text} />
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.row}>
        <CoachMark size={24} />
        <Label muted>
          {message.safety ? '本地提醒' : message.acknowledged ? '本地回应' : message.fallback ? '本地建议' : source}
        </Label>
        {draft && message.cardId && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="纠正这条建议"
            accessibilityHint="填入输入框，可补充实际情况后发送"
            onPress={() => draft('和我的情况不符。')}
            style={({ pressed }) => ({
              marginLeft: 'auto', minWidth: 44, minHeight: 44,
              justifyContent: 'center', alignItems: 'flex-end', opacity: pressed ? 0.6 : 1,
            })}
          >
            <Label muted size={14}>纠正</Label>
          </Pressable>
        )}
      </View>
      {children ?? <Label>{message.text}</Label>}
      {!!message.cardId && (
        <CoachCard
          learning={learning}
          cardId={message.cardId}
          hasPractice={message.hasPractice}
          backhandDrop={message.backhandDrop}
          draft={draft}
        />
      )}
    </View>
  )
})

const emptyModel: PersonalModel = { observations: [], hypotheses: [], strategies: [], responses: [], history: [] }
export function Conversation({
  local,
  connection,
  text,
  edit,
  bottom,
  visible,
  learning,
  model,
  recall,
  openProfile,
  remember,
}: {
  local?: LocalChat
  model?: PersonalModel
  recall?: Recall
  openProfile: () => void
  remember: Remember
  visible: boolean
  learning: Learning
  connection: CoachConnection
  text: string
  edit: (text: string) => void
  bottom: () => void
}) {
  const c = useColors()
  // A pinned public exercise is an explicit shortcut, independent of profile recall.
  const suggestions = useMemo(() => starters(model ?? emptyModel, learning.focus), [model, learning.focus])
  const [notice, notify] = useState('')
  const composer = useRef<TextInput>(null)
  const draftFeedback = useCallback(
    (value: string) => {
      edit(value)
      // Let the feedback sheet release its focus trap before focusing the draft.
      requestAnimationFrame(() => {
        composer.current?.focus()
        bottom()
      })
    },
    [edit, bottom],
  )
  function compose(value: string) {
    notify('')
    setFailure(undefined)
    edit(value)
  }
  const positioned = useRef<string | undefined>(undefined)
  const [online, setHistory] = useState<Bubble[]>([])
  const [receipt, record] = useState<{ message: Bubble; status: 'saving' | 'saved' | 'failed' }>()
  const saving = useRef(false)
  const [expanded, expand] = useState(false)
  const older = local?.older
  const history = local ? localMessages(local) : online
  const [partial, display] = useState('')
  const [pending, setPending] = useState('')
  const [failure, setFailure] = useState<{ message: string; retry: boolean; question: string }>()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(timer)
  }, [pending])
  const job = useRef<AbortController | null>(null)
  const last = history.at(-1)
  const source = local ? '随挥教练' : connection.config?.provider === 'local' ? '本机模型' : '在线模型'
  const fallbackQuestion = last?.fallback ? history.at(-2)?.text : undefined
  const priorReply = history.at(-3)
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (local && !local.followUp) return
    if (!visible || (!pending && !history.length && !failure)) return
    const id = requestAnimationFrame(bottom)
    return () => cancelAnimationFrame(id)
  }, [pending, online, local?.followUp, failure, visible, partial, bottom])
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
    if (last?.fallback && last.options?.includes(q)) {
      const reply = localAdvice(coachInput(recall, history, q).cards, q, history)
      setHistory([...history, { role: 'user', text: q }, { role: 'assistant', ...reply }])
      if (value === text) edit('')
      return
    }
    // An exact reaction to a validated offer needs no inference. Saving it is a separate choice.
    const tip = feedbackTip(q)
    if (recall && tip && last?.role === 'assistant' && last.cardId && !last.fallback &&
        (last.hasPractice || practiceFeedback(q) === '纠正')) {
      setHistory([...history, { role: 'user', text: q }, { role: 'assistant', text: tip, acknowledged: true }])
      if (value === text) edit('')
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
      const before = q === fallbackQuestion ? history.slice(0, -2) : history
      const response = await connection.query(before, q, ctrl.signal, (part) => {
        if (!ctrl.signal.aborted) display(part)
      }, recall)
      if (ctrl.signal.aborted) return
      setHistory([...before, { role: 'user', text: q }, { role: 'assistant', ...response }])
      if (value === text) edit('')
    } catch (e) {
      if (!ctrl.signal.aborted) {
        setFailure({ message: problem(e), retry: !(e instanceof CoachInputError), question: q })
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
  const canRespond =
    !local && (connection.config?.provider === 'local' || !!recall) && !last?.fallback && !pending && !failure && !text
  const rating = last?.acknowledged && practiceFeedback(history.at(-2)?.text ?? '')
  const status = receipt && receipt.message === last ? receipt.status : undefined
  const reference = !recall ? '记忆未开启' : local ? '记忆已开启' : connection.memory.shared ? '记忆已授权' : '记忆未共享'
  const memoryLink = !previewOnly && (
    <Pressable
      accessibilityRole="button" accessibilityLabel="训练记忆设置" accessibilityValue={{ text: reference }}
      onPress={openProfile}
      style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 5, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}
    >
      <BookOpen size={15} color={c.muted} />
      <Label muted size={13}>{reference}</Label>
      <ChevronRight size={14} color={c.muted} />
    </Pressable>
  )
  async function saveFeedback() {
    if (saving.current || status === 'saved' || !last || !priorReply || !rating) return
    saving.current = true
    record({ message: last, status: 'saving' })
    try {
      await remember(priorReply, history.at(-4)!.text, history.at(-2)!.text)
      record({ message: last, status: 'saved' })
    } catch {
      record({ message: last, status: 'failed' })
    } finally {
      saving.current = false
    }
  }
  return (
    <>
      {(!previewOnly || !!older?.length || !empty) && (
        <View style={[styles.row, { justifyContent: 'space-between', gap: 0 }]}>
          {memoryLink}
          {!!older?.length && <Button title={expanded ? '收起提问历史' : '提问历史'} onPress={() => expand(!expanded)} />}
          {!empty && previewOnly && !older?.length && (
            <View style={{ flex: 1, minWidth: 164 }}>
              <Label muted size={coachDesign ? 14 : 16}>
                {coachDesign ? '刷新后清空' : local ? '提问存入笔记' : '本次对话 · 不存入笔记'}
              </Label>
            </View>
          )}
          {!!history.length && (
            <Button
              disabled={!!pending}
              title="新对话"
              onPress={() => {
                if (local) {
                  expand(false)
                  local.reset(true)
                }
                setHistory([])
                record(undefined)
                notify('')
                setFailure(undefined)
                edit('')
              }}
            />
          )}
        </View>
      )}
      {!previewOnly && !empty && (
        <View style={{ marginTop: -12 }}>
          <Label muted size={local ? 13 : 16}>{local ? '提问存入笔记' : '本次对话 · 不存入笔记'}</Label>
        </View>
      )}
      {expanded && older && [...older].reverse().map((t) => (
        <View key={t.id} style={[styles.line, { borderColor: c.line }]}>
          <Label muted>{t.date} · {t.text}</Label>
          <Label>{t.lesson?.cue ?? t.reply} {t.rejected ? '已否定' : t.result}</Label>
          {t.reflection && <Label muted>{t.reflection}</Label>}
        </View>
      ))}
      {empty && (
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
          {model?.facts?.goal ? (
            <Text numberOfLines={2} style={{ textAlign: 'center', color: c.muted, fontFamily: font(), fontSize: 15, lineHeight: 24 }}>
              当前目标 · {model.facts.goal}
            </Text>
          ) : <Label muted>选一句改改，或直接说说你的问题</Label>}
          {connection.launched && !connection.config && (
            <Label size={14} muted>本机模型未连接，当前使用内置练习。请从启动器重新打开。</Label>
          )}
          {!previewOnly && <Label size={13} muted>{local ? '提问存入笔记' : `${source} · 不存入笔记`}</Label>}
        </View>
      )}
      {(pending && pending === fallbackQuestion ? history.slice(0, -2) : history).map((message, i) => {
        const row = (
          <MessageRow
            key={i}
            message={message}
            learning={learning}
            source={source}
            draft={canRespond && message === last ? draftFeedback : undefined}
          >
            {local && !local.followUp && i === history.length - 1 ? local.answer : undefined}
          </MessageRow>
        )
        if (!local || local.followUp || !latest || i !== history.length - 2) return row
        if (i === 0 && (coachDesign || !latest.lesson)) return row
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
      {!!recall && !previewOnly && !!rating && priorReply?.cardId && !pending && (
        <View accessibilityLiveRegion="polite">
          {status === 'saved' ? <Label muted size={14}>已记入训练档案</Label> : (
            <>
              <Label muted size={14}>{status === 'failed' ? '保存失败，请重试。' : `只记练法和「${rating}」，不存对话。`}</Label>
              <View style={{ alignSelf: 'flex-start' }}>
                <Button title="记入训练档案" disabled={status === 'saving'} onPress={saveFeedback} />
              </View>
            </>
          )}
        </View>
      )}
      {!pending && !failure && fallbackQuestion && (
        <View style={[styles.row, { gap: 4 }]} accessibilityLiveRegion="polite">
          <View style={{ flex: 1 }}>
            <Label muted size={14}>
              {coachDesign ? '模拟断线，未调用模型。' : '模型未能回复，先参考本地内容。'}
            </Label>
          </View>
          {!coachDesign && !(priorReply?.fallback && priorReply.options?.includes(fallbackQuestion)) && (
            <Button title="重新发送" onPress={() => send(fallbackQuestion)} />
          )}
        </View>
      )}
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
            <Working text={partial ? source : slow ? '还在等模型回复…' : '教练正在思考…'} />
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
            <Button title="重新发送" onPress={() => send(failure.question)} />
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
            ref={composer}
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
