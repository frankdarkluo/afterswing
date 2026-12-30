import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, type TextInput, View, useColorScheme } from 'react-native'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import Video from 'lucide-react-native/icons/video'
import { Button, Field, Label, styles, useColors, usePageSize } from '../ui'
import { Group, PageHeader, Row } from '../ui/Sections'
import { AppMark } from '../ui/Ledger'
import { Dictation } from '../ui/Dictation'
import { pinVeto, readMethod, type CheckIn } from './checkIn'
import { ModelButton, type CoachConnection } from './Settings'
import { CoachMark, Working } from './CoachMark'
import { Action, CoachSheet, FeedbackButton, PracticeNote, reason } from './PracticeReply'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import ArrowDownLeft from 'lucide-react-native/icons/arrow-down-left'
import ClipboardList from 'lucide-react-native/icons/clipboard-list'
import BookOpen from 'lucide-react-native/icons/book-open'
import Check from 'lucide-react-native/icons/check'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import History from 'lucide-react-native/icons/history'
import MessageSquarePlus from 'lucide-react-native/icons/message-square-plus'
import { cardEntry, checkEntry, takeFor, tacticBoard, type CardEntry } from '../technique/demo'
import { techniqueFilm } from '../technique/techniqueFilms'
import { starters } from '@afterswing/core/coaching/starters.ts'
import { isPlanTransfer } from '@afterswing/core/coaching/planExchange.ts'
import { cueFollowUp } from '@afterswing/core/coaching/questions.ts'
import type { Turn, PersonalModel } from '@afterswing/core'
import { coachDesign, previewOnly } from '../ui/design'
import { practiceTap } from '../ui/practiceTap'
import { lessons, mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { homeMedia } from '../today/homeMedia'
import type { Topic } from '../today/home'
import {
  anotherLook, backhandDemoFor, courtTrial, declinedOffers, dismissedCards, feedbackTags, lessonFor, originalQuestion, practiceFeedback,
  publicCards as cards, readExercise, type Dismissal,
} from '@afterswing/core/coaching/library.ts'
import { localDay, practiceTags } from '@afterswing/core/feedback/context.mjs'
import { chatPause, declinesPractice, feedbackReason, noRetention, noRetentionReply, practiceObjection, recalledServe, speechAct, turnCheckIn } from '@afterswing/core/feedback/intent.mjs'
import { declinesRevisit, methodCheckIn, revisitReply } from '@afterswing/core/coaching/revisit.ts'
import { savedCheck } from '@afterswing/core/coaching/rallyCheck.ts'
import { decline } from '@afterswing/core/memory/diary.ts'
import { isPlanLookup } from '@afterswing/core/memory/planHistory.ts'
import { isMemoryLookup } from '@afterswing/core/memory/planNotes.ts'
import { isServeLookup } from '@afterswing/core/training/activity.ts'
import { feedbackFor, quiet } from '@afterswing/core/coaching/notebook.mjs'
import { coachInput, guardedAdvice, selectRecall, type Recall } from '@afterswing/core/memory/recall.ts'
import {
  adjacentOffer, asksWhy, changedNotes, changePractice, decidePractice, practiceReason, practiceReply, rulesOut,
  type CourtMemory, type PracticeDecision,
} from '@afterswing/core/memory/practiceDecision.ts'
import { localAdvice } from '@afterswing/core/coaching/localAdvice.ts'
import { privateLookup, restrictedReply } from '@afterswing/core/coaching/grounding.ts'
import { experienceReply, languageTurn, stillVisible, type Insight } from '@afterswing/core/memory/experience.ts'
import { methodHolds, vetoCards, type MethodMessage } from '@afterswing/core/memory/methodHistory.ts'
import type { LanguageHabit } from '@afterswing/core/memory/language.ts'
import { CoachInputError, feedbackTip, problem, safety, type Answer, type Message } from '@afterswing/core/coaching/api.ts'

type Bubble = MethodMessage & Partial<Answer> & {
  insight?: Insight
  localLesson?: boolean
  privateRead?: true; calendarIds?: string[]; exerciseQuestion?: string; offerContext?: string
  onDevice?: true; decision?: PracticeDecision; checkId?: string; reference?: string
}
type Aside = {
  after: number; question: string; calendarIds?: string[]; receipt?: Bubble; method?: boolean
  decision?: PracticeDecision; veto?: Dismissal & { turnId?: string }
}
type LocalChat = {
  turns: Turn[]
  older: Turn[]
  followUp?: { text: string; prompt: string }
  send: (value: string, dismissed: Dismissal[]) => void
  reset: (fresh?: boolean) => void
  answer: ReactNode
  showAt: (y: number) => void
}
type Remember = (offer: Bubble, question: string, feedback: string) => Promise<void>

// A private veto can change the on-device decision, never the provider's history or shortlist.
function chatHolds(court: CourtMemory | undefined, history: Bubble[], q: string, asides: Aside[], turns?: Turn[]) {
  const dismissed = declinedOffers(history, q)
  if (!decline.test(q)) dismissed.push(...methodHolds(court?.methods, [...history, { role: 'user', text: q }]))
  for (const { veto, receipt } of asides) {
    if (receipt?.insight?.veto) dismissed.push(...vetoCards(receipt.insight.veto))
    if (veto && (!veto.turnId || turns?.some(t => t.id === veto.turnId && t.lesson?.card === veto.card && t.rejected !== false)))
      dismissed.push({ card: veto.card, tags: veto.tags, ineffective: veto.ineffective })
  }
  return dismissed
}

// Reconstruct the exchange from the same persisted turns used for feedback.
// A new chat only changes which turns are shown, never the stored evidence.
function localMessages(turns: Turn[], followUp?: LocalChat['followUp']) {
  const rows: Bubble[] = []
  for (const [i, turn] of turns.entries()) {
    const prior = turns[i - 1]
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
      localLesson: !!turn.lesson,
      cardId: turn.reference?.id,
      hasPractice: turn.reference?.practice,
      offerContext: turn.reference?.offerContext,
      backhandDemo: turn.reference?.backhandDemo ||
        (turn.reference && backhandDemoFor(turn.reference.id, turn.text) ? true : undefined),
      text: turn.lesson
        ? [turn.lesson.cue, turn.rejected ? '和我的情况不符' : turn.result].filter(Boolean).join(' · ')
        : turn.reply,
    })
  }
  if (followUp) {
    rows.push(
      { role: 'user', text: followUp.text },
      {
        role: 'assistant',
        text: followUp.prompt,
        options: ['主要在快速对拉时', '慢球喂球时也会', '还不确定'],
      },
    )
  }
  return rows
}

type Learning = {
  library: (entry: CardEntry) => void
  study: (topic: Topic) => void
  left: boolean
  focus?: Topic
  pausedFocus?: Topic
  alternate?: boolean
}
export function CoachCard({
  cardId,
  hasPractice,
  backhandDemo,
  checkId,
  tags,
  answerText,
  learning,
  draft,
  reveal,
}: {
  cardId: string
  hasPractice?: boolean
  backhandDemo?: boolean
  checkId?: string
  tags?: string[]
  answerText?: string
  learning: Learning
  draft?: (value: string) => void
  reveal?: () => void
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const [seen, setSeen] = useState(false)
  const card = cards.find((item) => item.id === cardId)
  if (!card) return null
  if (checkId) {
    const entry = checkEntry(card, { id: checkId, tags, backhandDemo }, Platform.OS === 'web',
      film => techniqueFilm(film, dark ? 'dark' : 'light') !== undefined)
    const view = entry.check?.view
    const Icon = view === 'film' ? CirclePlay : BookOpen
    return <Action
      title={view === 'film' ? '看示范' : view === 'board' ? '看图解' : '技术卡'}
      label={'看技术卡 · ' + card.name}
      icon={<Icon size={17} color={c.accent} />}
      onPress={() => learning.library(entry)}
    />
  }
  const entry = cardEntry(card, tags, backhandDemo)
  const topic = hasPractice ? lessonFor(card.id) : undefined
  const lesson = topic && lessons[topic]
  // The home drill for a standard volley uses a forehand film. Don't send a
  // backhand question there; keep its exercise here and link the correct take.
  const trial = (entry.backhandDemo || entry.missingSide) && lesson
    ? { how: `${lesson.drill} · ${lesson.count}`, check: lesson.instruction }
    : hasPractice && courtTrial(card.id)
  const explained = trial && answerText?.includes(learning.left ? mirrorCue(trial.how) : trial.how)
  return (
    <View>
      {topic && lesson && !trial && (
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
      <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
        <Action
          title="技术卡"
          label={'看技术卡 · ' + card.name}
          icon={<BookOpen size={17} color={c.accent} />}
          onPress={() => learning.library(entry)}
        />
        {trial && !explained && (
          <Action
            title={seen ? '收起练法' : '试一组'}
            expanded={seen}
            onPress={() => {
              setSeen(!seen)
              if (!seen && reveal) requestAnimationFrame(reveal)
            }}
          />
        )}
        {draft && (seen || explained) && (lesson || trial) && (
          <FeedbackButton title={lesson ? lesson.drill : card.cue} choose={(result) => {
            draft(result === '没做' ? '刚才这个练习我还没做。' : `刚才这个练习，${result}。`)
          }} />
        )}
      </View>
      {trial && !explained && seen && (
        <View style={{ gap: 6, marginVertical: 6 }}>
          <Label>{learning.left ? mirrorCue(trial.how) : trial.how}</Label>
          {!answerText?.includes(trial.check) && (
            <Label muted>{learning.left ? mirrorCue(trial.check) : trial.check}</Label>
          )}
        </View>
      )}
    </View>
  )
}

function UserMessage({ value }: { value: string }) {
  const c = useColors()
  return (
    <View
      style={{
        alignSelf: 'flex-end',
        paddingHorizontal: 12,
        paddingVertical: 9,
        maxWidth: '94%',
        backgroundColor: c.soft,
        borderRadius: 16,
      }}
    >
      <Label balance={value.length <= 60}>{value}</Label>
    </View>
  )
}

// Only diary-backed drills put the action in the last paragraph. Leave free chat intact.
function DiaryPractice({ text }: { text: string }) {
  const parts = text.split('\n\n')
  const action = parts.pop()
  return (
    <>
      {parts.map((part, i) => <Label key={i} muted balance>{part}</Label>)}
      <Label balance><Text style={{ fontWeight: '600' }}>{action}</Text></Label>
    </>
  )
}

// A streaming delta should only update the in-flight reply. Keep previous
// messages and their diagrams mounted while the next message is arriving.
const MessageRow = memo(function MessageRow({
  message,
  learning,
  source,
  draft,
  continued,
  explanation,
  toggleWhy,
  reveal,
  children,
}: {
  message: Bubble
  learning: Learning
  source: string
  draft?: (value: string) => void
  continued: boolean
  explanation?: { question: string; reason: string }
  toggleWhy?: () => void
  reveal?: () => void
  children?: ReactNode
}) {
  const c = useColors()
  if (message.role === 'user') return <UserMessage value={message.text} />
  const author = message.privateRead ? '查阅结果' : message.safety ? '本地提醒' : message.acknowledged ? '本地回应'
    : message.fallback || message.onDevice ? '本地建议' : source
  return (
    <Group plain contentStyle={{ gap: 8, paddingVertical: 6 }}>
      {(!message.localLesson || message.cardId) && <View style={styles.row}>
        {message.privateRead ? <BookOpen size={18} color={c.accent} /> : <CoachMark size={20} />}
        <Label>{author}</Label>
        {draft && (message.cardId || message.checkId) && (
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
            <Label>纠正</Label>
          </Pressable>
        )}
      </View>}
      {children ?? (message.checkId
        ? <DiaryPractice text={message.text} />
        : !(message.decision && explanation) && <Label>{message.text}</Label>)}
      {toggleWhy && message.insight?.reason &&
        <Action title="为什么" label="为什么这样练" expanded={!!explanation} onPress={toggleWhy} />}
      {message.checkId && (
        <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
          {message.reference && <CoachCard
            learning={learning}
            cardId={message.reference}
            checkId={message.checkId}
            tags={message.decision?.tags}
            backhandDemo={message.backhandDemo}
          />}
          {toggleWhy && <Action title="为什么" label="为什么这样练" expanded={!!explanation} onPress={toggleWhy} />}
          {draft && <FeedbackButton title={savedCheck(message.checkId)!.cue} choose={result =>
            draft(result === '没做' ? '刚才这个练习我还没做。' : `刚才这个练习，${result}。`)} />}
        </View>
      )}
      {!!message.cardId && !continued && (
        <CoachCard
          learning={learning}
          cardId={message.cardId}
          hasPractice={message.hasPractice}
          backhandDemo={message.backhandDemo}
          tags={practiceTags(message.offerContext ?? message.exerciseQuestion ?? '')}
          answerText={message.text}
          draft={draft}
          reveal={reveal}
        />
      )}
      {explanation && (
        <>
          {!!explanation.question && <UserMessage value={explanation.question} />}
          <PracticeNote text={explanation.reason} />
        </>
      )}
    </Group>
  )
})

const emptyModel: PersonalModel = { observations: [], hypotheses: [], strategies: [], responses: [], history: [] }

function cardDetail(message: Bubble, question: string, left: boolean) {
  if (!message.cardId) return
  const answer = readExercise(message.cardId, question, !!message.backhandDemo, left)
  if (!answer || !/示范|慢放|视频里/.test(question)) return answer
  const card = cards.find(c => c.id === message.cardId)
  const tags = practiceTags(message.offerContext ?? message.exerciseQuestion ?? '')
  return card && cardEntry(card, tags, message.backhandDemo).missingSide
    ? '还没有这一侧的示范。先看这组练习的文字要领。' : answer
}

// Stay on the offered trial. The reference card may prescribe a different number of balls.
function checkDetail(message: Bubble, question: string, left: boolean) {
  const trial = message.checkId && savedCheck(message.checkId)
  if (!trial) return
  if (cueFollowUp(question)) return trial.cue + '。'
  const q = question.replace(/\s/g, '').replace(/^那[，,]?/, '').replace(/[？?。]+$/, '')
  if (/^(这组|刚才那组|这个练习)?(具体怎么[做练]|怎么做|练几球|练几组|练多少球)$/.test(q))
    return trial.how + trial.check
  if (/^(这组|练完)?(怎么看效果|怎么知道[做练打]对了|观察什么|看什么变化)$/.test(q)) return trial.check
  const card = cards.find(c => c.id === message.reference)
  if (/^(我|我自己|自己)?(怎么拍|从哪[里儿]拍|从哪个角度拍)(视频|自己)?$/.test(q)) {
    const cue = card?.sections.视频里看哪
    return cue ? left ? mirrorCue(cue) : cue : trial.check
  }
  if (!/^(慢放|慢动作|示范|动画|视频|图解|战术图)(里|时)?(要|应该|重点)?看(哪[里儿]?|哪一帧|什么)$/.test(q)) return
  const take = card && takeFor(card, message.backhandDemo)
  if (take?.demo && message.decision?.tags.some(t => (t === '正手' || t === '反手') && t !== take.demo))
    return '还没有这一侧的示范。' + trial.check
  const board = card && tacticBoard(card.id, true)
  if (board) return board.map(step => step.cue).join('')
  return take?.caption ? left ? mirrorCue(take.caption) : take.caption : trial.check
}

export function Conversation({
  scroll,
  tabs,
  pageNotice,
  local,
  connection,
  text,
  calendarIds,
  edit,
  bottom,
  visible,
  learning,
  model,
  recall,
  court,
  habits,
  checkIn,
  readLocal,
  openHandoff,
  writeNote,
  reviewVideo,
  openProfile,
  remember,
}: {
  scroll: React.RefObject<ScrollView | null>
  tabs: ReactNode
  pageNotice: ReactNode
  local?: LocalChat
  model?: PersonalModel
  recall?: Recall
  court?: CourtMemory
  habits: readonly LanguageHabit[]
  checkIn: (text: string, dismissed: Dismissal[], recent: MethodMessage[]) => CheckIn | undefined
  readLocal: (previous: Message[], question: string, calendarIds?: string[]) => string | undefined
  openHandoff: () => void
  writeNote: (text: string) => boolean
  reviewVideo: () => void
  openProfile: () => void
  remember: Remember
  visible: boolean
  learning: Learning
  connection: CoachConnection
  text: string
  calendarIds?: string[]
  edit: (text: string) => void
  bottom: () => void
}) {
  const c = useColors()
  const { width, height, compact } = usePageSize()
  const narrow = width < 340
  // A pinned public exercise is an explicit shortcut, independent of profile recall.
  const today = localDay()
  const suggestions = useMemo(() => starters(model ?? emptyModel, learning.focus, today)
    .filter(s => s.topic !== learning.pausedFocus), [model, learning.focus, learning.pausedFocus, today])
  const [notice, notify] = useState('')
  const [writing, setWriting] = useState(false)
  const [starter, setStarter] = useState<string>()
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
  function compose(value: string, suggested = false) {
    notify('')
    setFailure(undefined)
    setStarter(suggested ? value : undefined)
    edit(value)
  }
  const positioned = useRef<string | undefined>(undefined)
  const [online, setHistory] = useState<Bubble[]>([])
  const [receipt, record] = useState<{ message: Bubble; status: 'saving' | 'saved' | 'failed' }>()
  const saving = useRef(false)
  const [expanded, expand] = useState(false)
  const older = local?.older
  // A private lookup is not a notebook turn or model history. Resolve it again if evidence changes.
  const [asides, setAsides] = useState<Aside[]>([])
  const [why, explain] = useState<{ anchor: PracticeDecision | Bubble | string; question: string; asOf: string }>()
  const localTurns = local?.turns, followUp = local?.followUp
  const thread = useMemo(() => localTurns ? localMessages(localTurns, followUp) : online, [localTurns, followUp, online])
  const history = useMemo(() => {
    if (!asides.length) return thread
    const messages = [...thread]
    for (const [i, entry] of asides.entries()) {
      const pos = entry.after + 2 * i
      const { decision } = entry
      const reply = decision && practiceReply(decision, court, entry.question)
      const key = entry.receipt?.checkIn?.key
      const stale = key && methodCheckIn({
        history: court?.methods, question: entry.question, today, recent: messages.slice(0, pos),
      })?.key !== key
      const receipt: Bubble | undefined = stale || (entry.receipt?.insight && !stillVisible(entry.receipt.insight, court, habits))
        ? { role: 'assistant', text: changedNotes, acknowledged: true } : entry.receipt
      const lookup = () => {
        const recent = messages.slice(0, pos)
        if (!entry.method) return readLocal(recent, entry.question, entry.calendarIds)
        const dismissed = chatHolds(court, recent, entry.question, asides.slice(0, i), localTurns)
        return readMethod({ court, today, question: entry.question, recent, dismissed })
      }
      messages.splice(pos, 0, { role: 'user', text: entry.question }, receipt ?? (decision ? {
        role: 'assistant', onDevice: true, decision, text: reply?.text ?? changedNotes,
        checkId: reply?.check?.id, reference: reply?.check?.reference, hasPractice: !!reply?.check,
        backhandDemo: reply?.check?.reference && backhandDemoFor(reply.check.reference, decision.tags.join(' ')) ? true : undefined,
      } : {
        role: 'assistant', privateRead: true, calendarIds: entry.calendarIds,
        text: lookup() ?? '记录已更改，请重新提问。',
      }))
    }
    return messages
  }, [thread, asides, readLocal, court, habits, today, localTurns])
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
  const empty = !history.length && !pending && !failure
  // Mobile Web keyboards can resize the visual viewport without changing the layout viewport.
  const pane = useRef<View>(null)
  const [inset, setInset] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !window.visualViewport) return
    const viewport = window.visualViewport
    function adjust() {
      const root = pane.current as unknown as HTMLElement | null
      const bottom = root?.getBoundingClientRect().bottom ?? 0
      setInset(Math.max(0, Math.round(bottom - viewport.height - viewport.offsetTop)))
    }
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
    }
  }, [visible])
  const last = history.at(-1)
  const latest = local?.turns.at(-1)
  const current = !followUp && last === thread.at(-1) ? latest : undefined
  const lesson = !current?.rejected ? current?.lesson : undefined
  const source = local ? '随挥教练' : connection.source
  const beta = connection.config?.provider === 'beta'
  const fallbackQuestion = last?.fallback ? history.at(-2)?.text : undefined
  const priorReply = history.at(-3)
  const rating = last?.acknowledged && practiceFeedback(history.at(-2)?.text ?? '', priorReply?.hasPractice)
  const ratedOffer = !!rating && (priorReply?.cardId || priorReply?.checkId)
  const spoken = last?.acknowledged && priorReply?.decision && adjacentOffer(history)?.result
  const ratedCheck = spoken ? priorReply : undefined
  const offer = ratedOffer || spoken ? priorReply : last
  const localTrial = current?.lesson || current?.feedback?.paused
  const anchor = last?.decision ?? (localTrial ? current?.id : last?.cardId || last?.onDevice || ratedOffer || ratedCheck ? last : undefined)
  function explainLast(question: string) {
    if (!anchor) return
    explain(question || why?.anchor !== anchor ? { anchor, question, asOf: localDay() } : undefined)
    requestAnimationFrame(bottom)
  }
  function explanation(message: Bubble) {
    if (!why || why.anchor !== (message.decision ?? (message === last ? anchor : undefined))) return
    const { question, asOf } = why
    if (message.insight?.reason) return { question, reason: message.insight.reason }
    // Explain the response in place: don't replace the receipt or its explicit save button.
    if (message === last && ratedCheck?.decision && spoken && court) {
      if (!ratedCheck.checkId) return { question, reason: changedNotes }
      if (cueFollowUp(question) && (spoken === '纠正' || spoken === '没帮助' || spoken === '暂时停用'))
        return { question, reason: feedbackReason(spoken) }
      const detail = checkDetail(ratedCheck, question, learning.left)
      return { question, reason: detail ?? (/上个?月/.test(question)
        ? practiceReason(ratedCheck.decision, court, question, asOf)
        : feedbackReason(spoken)) }
    }
    if (message.decision) return { question, reason: message.checkId && court
      ? checkDetail(message, question, learning.left) ?? practiceReason(message.decision, court, question, asOf)
      : message.text }
    const result = current?.rejected ? '纠正' : current?.feedback?.paused ? '暂时停用' : rating || current?.result
    if (result === '纠正' || result === '没帮助' || result === '暂时停用') return { question, reason: feedbackReason(result) }
    if (cueFollowUp(question)) {
      // Read the visible lesson, not its reference card's potentially different cue.
      const id = lesson?.card ?? offer?.cardId
      const source = current?.text ?? offer?.exerciseQuestion ?? history.at(ratedOffer ? -4 : -2)?.text ?? ''
      if (id && court && (selectRecall(court.recall, [], source).blocked.has(id) ||
          dismissedCards([...court.holds ?? [], ...methodHolds(court.methods, history)], source).has(id)))
        return { question, reason: '这组已经放下了，先不重复之前的口令。' }
      const cue = lesson?.cue ?? cards.find(c => c.id === id)?.cue
      if (cue) return { question, reason: (learning.left ? mirrorCue(cue) : cue) + '。' }
    }
    if (ratedOffer && rating) return { question, reason: feedbackReason(rating) }
    const detail = lesson ? reason(lesson) : cards.find(c => c.id === message.cardId)?.sections.为什么
    if (!detail && message.onDevice) return { question, reason: '刚才那组先放下。我想看看，不刻意改动作的时候，哪一球打起来最顺。' }
    if (!detail) return
    const context = /上个?月/.test(question) ? '刚才这组没有和上个月的练法做过对照。' : ''
    return { question, reason: context + detail }
  }
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (!visible) { positioned.current = undefined; setWriting(false); return }
    if (local && !local.followUp && !last?.privateRead && !last?.acknowledged && !last?.onDevice) return
    if (!pending && !history.length && !failure) return
    const id = requestAnimationFrame(bottom)
    return () => cancelAnimationFrame(id)
  }, [pending, online, asides, local?.followUp, failure, visible, partial, bottom])
  if (!visible) return null

  async function send(value: string) {
    const q = value.trim()
    if (!q || job.current) return
    if (isPlanTransfer(q)) return notify('没有发送或保存。请点「安排训练」，在「粘回 AI 计划」里粘贴回复。')
    if (noRetention(q)) {
      if (value === text) edit('')
      setFailure(undefined)
      return notify(restrictedReply(history, q)?.text ?? noRetentionReply)
    }
    // Resolve a plan lookup as a private aside even in an active online drill.
    // The aside is rebuilt from the current ledger, never added to model history.
    if (!calendarIds && (isPlanLookup(q) || isMemoryLookup(q) || isServeLookup(history, q))) {
      if (followUp) local?.reset()
      setAsides([...asides, { after: thread.length - (followUp ? 2 : 0), question: q }])
      setFailure(undefined)
      expand(false)
      notify('')
      if (value === text) edit('')
      return
    }
    if (quiet(q)) {
      if (local) local.send(q, [])
      else if (writeNote(q) && value === text) edit('')
      return
    }
    const clock = Platform.OS === 'web' ? globalThis.performance : undefined
    const started = clock?.now()
    const reaction = practiceFeedback(q, last?.hasPractice)
    const tip = last?.checkId && reaction === '有帮助'
      ? '下次遇到相似的情况，再看看这招是不是也管用。'
      : (last?.cardId || last?.checkId) && (last.hasPractice || reaction === '纠正' || reaction === '暂时停用')
        ? feedbackTip(q, last.hasPractice) : undefined
    // A lookup interrupts the previous drill. A detail read on the same card does not.
    const detached = !last?.cardId && !last?.checkId && (last?.privateRead || last?.acknowledged || last?.onDevice) &&
      !safety(q) && (practiceFeedback(q, true) || (local && feedbackFor(q, latest)))
    const study = last && cardDetail(last, q, learning.left)
    const change = /^(?:我?不想再?[练做]这组了[，,。]?)?(?:那|能不能)?换一?个(?:练法|方法|办法|练习)(?:吧|吗)?[？?。]*$/.test(q)
    const alternative = change && offer?.cardId && offer.hasPractice ? anotherLook(offer.cardId) : undefined
    const pause = chatPause(history, q)
    // Built-in turns keep their local correction target. Remote chats never replay this aside.
    const picked = value === text ? calendarIds : undefined
    if (anchor && !pause && !picked && !study && !decline.test(q) &&
        (asksWhy(q) || (offer?.checkId && checkDetail(offer, q, learning.left)) ||
          ((localTrial || offer?.cardId) && cueFollowUp(q)))) {
      explainLast(q)
      setFailure(undefined)
      if (value === text) edit('')
      return
    }
    const dismissed = chatHolds(court, history, q, asides, localTurns)
    const method = !picked && !study && !change && !tip && (!pause || (last?.checkIn?.key && speechAct(q) === 'progress'))
      ? readMethod({ court, today, question: q, recent: history, dismissed }) : undefined
    const objection = practiceObjection(q)
    const refusedPin = method ? undefined : pinVeto(last?.checkIn, q)
    // A correction can contain both a veto and a new observation. Apply the veto before ranking.
    const checkVeto = change && offer?.checkId && offer.decision ? { card: offer.checkId, tags: offer.decision.tags } :
      !method && last?.checkIn?.offer && (refusedPin || objection) ? last.checkIn.offer :
      last?.checkId && last.decision && !pause && (objection || rulesOut(last.decision, q))
        ? { card: 'family' in last.decision && last.reference && objection !== '没帮助'
            ? last.reference : last.checkId,
          tags: feedbackTags(last.decision.tags.join(' · '), q), ineffective: objection === '没帮助' } : undefined
    if (checkVeto) dismissed.push(checkVeto)
    // A pending exercise clarification can defer training advice, never a private vocabulary change.
    const insight: Insight | undefined = method ? undefined : !change && !study && !tip && !picked && !followUp && !(lesson && latest?.limited)
      ? experienceReply(court, today, history, q, dismissed, habits)
      : !picked && !pause && !decline.test(q) && !privateLookup(q) ? languageTurn(habits, history, q).control : undefined
    if (started !== undefined && clock?.measure) {
      try { clock.measure('afterswing.coach.understand', { start: started, end: clock.now() }) } catch { /* Older browsers. */ }
    }
    if (local && court && insight?.teaching?.persistent) {
      local.send(q, dismissed)
      return
    }
    const decision = method || insight ? undefined : change && offer?.decision && offer.checkId && court
      ? changePractice(offer.decision, court, dismissed, localDay())
      : !pause && !picked && !study && !tip
        ? decidePractice(court, localDay(), history, q, dismissed, !!lesson && !!latest?.limited) : undefined
    // Spoken visits live in this chat only. A reopened notebook turn can't authorize a check-in.
    const aside = method || insight || (pause ? !local || last?.onDevice || last?.checkIn || recalledServe(q) || turnCheckIn(last?.acknowledged ? history : [], q)
      : !decision && readLocal(history, q, picked))
    // A calendar comparison must never fall through to a saved turn or provider.
    if (picked && !aside) return notify('暂时无法对照，请回日历重新选两篇。')
    const visit = !picked && !followUp && !study && !tip &&
      ((!pause && !decision && (!aside || declinesRevisit(q))) || (pause && speechAct(q) === 'progress'))
      ? checkIn(q, dismissed, history) : undefined
    if (!decision && court?.holds && !decline.test(q)) dismissed.push(...court.holds)
    const answer = refusedPin ? '好，这组先放下。' :
      last?.checkIn || (visit && declinesRevisit(q)) ? revisitReply(q, !!last?.checkIn?.key) : undefined
    const localFeedback = !decision && !aside && !tip && !pause && last?.onDevice &&
      (checkVeto || declinesPractice(q) || (local && feedbackFor(q, latest)))
    const note = answer ?? alternative ?? (detached ? '指的是哪一组练习？我先不把它算作练习结果。'
      : !pause && last?.acknowledged && priorReply?.decision && asksWhy(q) ? '先听你说说当时的感觉，不急着再安排练习。'
      : localFeedback ? '明白了，刚才这组先放下。'
      : change && offer?.decision && !decision ? '那就先放下这组。下一拍你最想改哪里？'
      : (local || last?.fallback || last?.onDevice) ? tip : undefined)
    // A private turn ends the last question/option pair. Reading the same card does not.
    // Keep older bubbles and their vetoes, but don't splice the conversation across that gap.
    const start = asides.findLast(entry => !entry.receipt?.cardId)?.after ?? 0
    const before = q === fallbackQuestion ? online.slice(0, -2) : online
    const recent = start ? before.slice(start) : before
    const guarded = !local && !aside && !decision && !visit?.ask && !note && !study && !tip
      ? guardedAdvice(connection.memory.shared ? undefined : recall, recent, q, dismissed) : undefined
    if (decision || aside || study || visit?.ask || guarded || note) {
      const receipt: Bubble | undefined = insight ? { role: 'assistant', text: insight.text, insight,
        onDevice: insight.reason ? true : undefined, acknowledged: insight.reason ? undefined : true }
        : pause && !method ? { role: 'assistant', ...pause }
        : typeof aside === 'string' ? undefined
        : guarded ? { role: 'assistant', onDevice: true, ...guarded }
        : visit?.ask ? { role: 'assistant', text: visit.ask, acknowledged: true, checkIn: { key: visit.key, offer: visit.offer } }
        : study ? {
        role: 'assistant', privateRead: true, onDevice: last.onDevice || last.fallback, text: study, cardId: last.cardId,
        hasPractice: last.hasPractice, backhandDemo: last.backhandDemo,
        exerciseQuestion: originalQuestion(history, history.length - 1),
      } : note ? { role: 'assistant', text: note, acknowledged: true } : undefined
      // A private read may also reject the immediately preceding built-in drill. Keep that veto in this chat only.
      const prior = !receipt && !followUp && last === thread.at(-1) ? local?.turns.at(-1) : undefined
      const feedback = prior?.lesson && feedbackFor(q, prior)
      const veto = decision?.declined ? { card: decision.declined, tags: decision.tags, ineffective: true } :
        checkVeto ?? (prior?.lesson && (feedback?.rejected || feedback?.paused || feedback?.result === '没帮助')
        ? { turnId: prior.id, card: prior.lesson.card, tags: feedbackTags(prior.text, q) } : undefined)
      // Don't turn the next question into an answer to a now-hidden clarification.
      if (followUp) local?.reset()
      setAsides([...asides, { after: thread.length - (followUp ? 2 : 0), question: q, calendarIds: picked,
        method: !!method, receipt, decision, veto }])
      setFailure(undefined)
      expand(false)
      notify('')
      if (value === text) edit('')
      return
    }
    if (local) {
      notify('')
      expand(false)
      local.send(q, dismissed)
      return
    }
    if (last?.fallback && last.options?.includes(q)) {
      const reply = localAdvice(coachInput(recall, recent, q, dismissed).cards, q, recent)
      setHistory([...online, { role: 'user', text: q }, { role: 'assistant', ...reply }])
      if (value === text) edit('')
      return
    }
    // An exact reaction to a validated offer needs no inference. Saving it is a separate choice.
    if (tip) {
      setHistory([...online, { role: 'user', text: q }, { role: 'assistant', text: tip, acknowledged: true }])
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
      const response = await connection.query(recent, q, ctrl.signal, (part) => {
        if (!ctrl.signal.aborted) display(part)
      }, recall, declinedOffers(before, q))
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
  const disabled = !!pending || !text.trim()
  const canRespond = !pending && !failure && !text
  const short = height - inset < 500
  // Allow switching a suggested draft, never replacing a player's edits or a calendar comparison.
  const showStarters = !text || (!calendarIds && starter === text)
  const status = receipt && receipt.message === last ? receipt.status : undefined
  const composing = empty || !!text || !!pending
  const replyNotice = local && ratedOffer && recall ? ''
    : last?.privateRead ? '不存入笔记'
    : last?.onDevice || last?.checkIn ? '不存对话'
    : !local ? '本次对话 · 不存入笔记'
    : last?.acknowledged ? '回复仅本次可见' : ''
  const transfer = isPlanTransfer(text)
  const retention = previewOnly || transfer ? ''
    : calendarIds || isPlanLookup(text) || isMemoryLookup(text) || isServeLookup(history, text) ? (local ? '' : '不发送给模型')
    : !composing ? replyNotice
    : !local && empty && !text && (beta || connection.config?.provider === 'local') ? '不存入笔记'
    : !local ? `${source} · 不存入笔记`
    : (writing || text.trim()) && !noRetention(text) && !privateLookup(text) && !quiet(text) ? '自动保留提问' : ''
  const showHandoff = !pending && (!text || transfer)
  const stackNotice = showHandoff && width < 390
  const reference = !recall ? '记忆未开启' : local ? '记忆已开启' : connection.memory.shared ? '记忆已授权' : '记忆未共享'
  const memoryLink = (
    <Pressable
      accessibilityRole="button" accessibilityLabel="训练记忆设置" accessibilityValue={{ text: reference }}
      onPress={openProfile}
      style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 5, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}
    >
      {width >= 420 && <BookOpen size={17} color={c.accent} />}
      <Label>{reference}</Label>
    </Pressable>
  )
  function newChat() {
    local?.reset(true)
    setHistory([])
    setAsides([])
    explain(undefined)
    record(undefined)
    compose('')
  }
  async function saveFeedback() {
    if (saving.current || status === 'saved' || !last || !priorReply || !rating || !ratedOffer) return
    saving.current = true
    record({ message: last, status: 'saving' })
    try {
      const question = priorReply.decision?.tags.join(' · ') ?? originalQuestion(history, history.length - 3)
      await remember(priorReply, question, history.at(-2)!.text)
      record({ message: last, status: 'saved' })
    } catch {
      record({ message: last, status: 'failed' })
    } finally {
      saving.current = false
    }
  }
  const composerBar = (
    <View style={[styles.wrap, { paddingTop: 0, paddingBottom: compact ? 8 : 12 }]}>
      {!!notice && (
        <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 10 }}>
          <Label>{notice}</Label>
        </View>
      )}
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 4, columnGap: 4, rowGap: 0 }]}>
        {memoryLink}
        {!!retention && (
          <View style={{ alignItems: 'center' }}>
            {(stackNotice ? retention.split(' · ') : [retention]).map(line => (
              <Label key={line}>{line}</Label>
            ))}
          </View>
        )}
        {showHandoff && (
          <Pressable accessibilityRole="button" accessibilityLabel="安排训练" accessibilityHint="先看本机初稿，再选择是否带到自己的对话"
            onPress={openHandoff}
            style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 5, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}>
            {width >= 420 && <ClipboardList size={17} color={c.accent} />}
            <Label>安排训练</Label>
          </Pressable>
        )}
      </View>
      <View
        style={[
          styles.row,
          {
            gap: 0,
            flexWrap: 'nowrap',
            backgroundColor: c.panel,
            borderWidth: 1,
            borderColor: writing ? c.accent : c.line,
            borderRadius: 25,
            padding: 2,
          },
        ]}
      >
        {Platform.OS === 'web' && !pending && (
          <Pressable accessibilityRole="button" accessibilityLabel="添加视频复查" accessibilityHint="在随手记里选择画面，不会自动发送"
            onPress={reviewVideo} style={styles.iconButton}>
            <Video size={20} color={c.accent} />
          </Pressable>
        )}
        <Field
          ref={composer}
          label="问教练或补充…"
          placeholder={empty ? '想问什么？' : '继续问…'}
          value={pending ? '' : text}
          multiline
          blurOnSubmit
          numberOfLines={pending || text.length < 13 ? 1 : short || text.length < 26 ? 2 : 3}
          onChangeText={compose}
          onFocus={() => setWriting(true)}
          onBlur={() => setWriting(false)}
          editable={!pending}
          maxLength={2400}
          style={{
            flex: 1,
            minWidth: 85,
            minHeight: 44,
            maxHeight: short ? 68 : 116,
            ...(Platform.OS === 'web' && { fieldSizing: 'content', outlineStyle: 'solid', outlineWidth: 0 }),
            lineHeight: 24,
            paddingVertical: 10,
            borderWidth: 0,
            backgroundColor: 'transparent',
            paddingLeft: narrow ? 10 : 13,
            paddingRight: narrow ? 4 : 13,
          }}
          onSubmitEditing={() => send(text)}
          returnKeyType="send"
        />
        {!pending && (
          <Dictation compact focusKeyboard={() => composer.current?.focus()} onNotice={notify} append={(t) => compose((text + t).slice(0, 2400))} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="发送"
          disabled={disabled}
          onPress={() => send(text)}
          style={({ pressed }) => [styles.iconButton, {
            borderRadius: 22,
            backgroundColor: disabled ? c.soft : c.accent,
            opacity: pressed ? 0.65 : 1,
          }]}
        >
          <ArrowUp size={23} color={disabled ? c.muted : c.on} />
        </Pressable>
      </View>
    </View>
  )
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View ref={pane} style={{ flex: 1, paddingBottom: inset }}>
      <View style={[styles.wrap, { paddingBottom: 0 }, (compact || short) && { marginBottom: -12 }, short && { paddingTop: 6 }]}>
        <PageHeader>
          {tabs}
          <View style={[styles.row, { gap: 0 }]}>
            {!!older?.length && (
              <Pressable accessibilityRole="button" accessibilityLabel="提问历史" aria-expanded={expanded}
                onPress={() => expand(true)}
                style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.6 }]}>
                <History color={c.muted} size={20} strokeWidth={1.8} />
              </Pressable>
            )}
            {!!history.length && (
              <Pressable accessibilityRole="button" accessibilityLabel="新对话" disabled={!!pending}
                onPress={newChat}
                style={({ pressed }) => [styles.iconButton, { opacity: pending ? 0.48 : pressed ? 0.6 : 1 }]}>
                <MessageSquarePlus color={c.accent} size={20} strokeWidth={1.8} />
              </Pressable>
            )}
            {!previewOnly && <ModelButton connection={connection} />}
            {coachDesign && <Label>{local ? '本地体验' : '模拟断线'}</Label>}
          </View>
        </PageHeader>
        {pageNotice}
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.wrap, { paddingTop: 0, paddingBottom: compact ? 4 : 12, gap: empty ? 0 : compact ? 10 : 14 }, empty && { flexGrow: 1 }]}
      >
        {empty && (
          <>
            {connection.launched && !connection.config && (
              <Label>本机模型未连接，已用内置练习。请从启动器重开。</Label>
            )}
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
              {!short && <AppMark size={compact ? 44 : 52} />}
            </View>
            {showStarters && suggestions.length > 0 && (
              <Group>
                {suggestions.map(({ topic, question }, i) => (
                  <Row
                    key={topic}
                    title={question}
                    hint="填入输入框，可修改后发送"
                    prompt
                    divider={i > 0}
                    selected={text === question}
                    accessory={text === question
                      ? <Check size={18} color={c.accent} />
                      : <ArrowDownLeft size={18} color={c.muted} />}
                    onPress={() => {
                      compose(question, true)
                      composer.current?.focus()
                    }}
                  />
                ))}
              </Group>
            )}
          </>
        )}
        {(pending && pending === fallbackQuestion ? history.slice(0, -2) : history).map((message, i) => {
          const row = (
            <MessageRow
              key={i}
              message={message}
              learning={learning}
              source={source}
              continued={!!history[i + 2]?.exerciseQuestion}
              draft={canRespond && message === last ? draftFeedback : undefined}
              toggleWhy={message === last && (message.checkId || message.insight?.reason) ? () => explainLast('') : undefined}
              reveal={!pending && message === last ? bottom : undefined}
              explanation={explanation(message)}
            >
              {local && !followUp && message === thread.at(-1) && message === last ? local.answer : undefined}
            </MessageRow>
          )
          if (!local || followUp || !latest || message !== thread.at(-2)) return row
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
        {!!recall && !previewOnly && !!ratedOffer && !pending && (
          <View accessibilityLiveRegion="polite">
            {status === 'saved' ? <Label>已记入训练档案</Label> : (
              <View style={[styles.row, { paddingTop: 8, borderTopWidth: 1, borderColor: c.line }]}>
                <View style={{ flex: 1 }}>
                  <Label>{status === 'failed' ? '保存失败，请重试。' : `只记练法和「${rating}」\n不存对话`}</Label>
                </View>
                <Button title="记入训练档案" disabled={status === 'saving'} onPress={saveFeedback} />
              </View>
            )}
          </View>
        )}
        {!pending && !failure && fallbackQuestion && (
          <View style={[styles.row, { gap: 4 }]} accessibilityLiveRegion="polite">
            <View style={{ flex: 1 }}>
              <Label>
                {coachDesign ? '模拟断线，未调用模型。' : last?.fallbackReason ?? '模型未能回复，先参考本地内容。'}
              </Label>
            </View>
            {last?.fallbackAction === 'invite' && (
              <Button title="更换邀请码" onPress={() => connection.show('invite')} />
            )}
            {!coachDesign && !last?.fallbackAction && !(priorReply?.fallback && priorReply.options?.includes(fallbackQuestion)) && (
              <Button title="重新发送" onPress={() => send(fallbackQuestion)} />
            )}
          </View>
        )}
        {!pending && !!last?.options?.length && (
          <Group>
            {last.options.map((o, i) => (
              <Pressable
                accessibilityRole="button"
                key={i}
                accessibilityLabel={o}
                onPress={() => send(o)}
                style={({ pressed }) => [
                  styles.row,
                  {
                    flexWrap: 'nowrap', minHeight: 52, paddingVertical: 10,
                    borderTopWidth: i ? 1 : 0, borderColor: c.line, opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <View style={{ width: 24, alignItems: 'center' }}>
                  <Label muted>{'ABC'[i]}</Label>
                </View>
                <View style={{ flex: 1 }}>
                  <Label>{o}</Label>
                </View>
                <ChevronRight size={17} color={c.muted} />
              </Pressable>
            ))}
          </Group>
        )}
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
              <Button title={beta ? '检查内测连接' : '检查 API 设置'} onPress={() => connection.show(beta ? 'menu' : 'edit')} />
            )}
          </View>
        )}
      </ScrollView>
      {composerBar}
      {expanded && !!older?.length && (
        <CoachSheet title="提问历史" closeLabel="收起提问历史" close={() => expand(false)}>
          {[...older].reverse().map((t) => (
            <View key={t.id} style={[styles.line, { borderColor: c.line }]}>
              <Label>{t.date} · {t.text}</Label>
              <Label>{t.lesson?.cue ?? t.reply} {t.rejected ? '已否定' : t.result}</Label>
              {t.reflection && <Label muted>{t.reflection}</Label>}
            </View>
          ))}
        </CoachSheet>
      )}
      </View>
    </KeyboardAvoidingView>
  )
}
