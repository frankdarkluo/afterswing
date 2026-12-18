import { useCallback, useMemo, useEffect, useRef, useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import {
  personalModel,
  methodKey,
  weeklyRates,
  strokes,
  type Entry,
  type Profile,
  type Training,
  type Turn,
} from '@afterswing/core'
import { applyFeedback, quiet } from '@afterswing/core/coaching/notebook.mjs'
import { StrategyDetail } from '../src/profile/Strategy'
import { PersonalCenter, type PersonalPage } from '../src/profile/PersonalCenter'
import { TrainingProfile } from '../src/profile/TrainingProfile'
import { CoachSettings, ModelButton, useCoachConnection } from '../src/coach/Settings'
import { CoachCard, Conversation } from '../src/coach/Conversation'
import { PracticeFooter, PracticeReply } from '../src/coach/PracticeReply'
import { groups, lessonFor, type Dismissal } from '@afterswing/core/coaching/library.ts'
import { cardFeedback, coachRecall, notebookAdvice, personalReply, selectRecall } from '@afterswing/core/memory/recall.ts'
import { activityClarification, activityReply } from '@afterswing/core/training/activity.ts'
import { safety, type Message } from '@afterswing/core/coaching/api.ts'
import { localDay as day, recentOn } from '@afterswing/core/feedback/context.mjs'
import { prompts } from '@afterswing/core/coaching/questions.ts'
import { Account } from '../src/profile/Account'
import { guest } from '../src/training/data/replica'
import { selectedOwner, watchLinks } from '../src/training/data/cloud'
import { useNotebook, StaleEdit } from '../src/training/data/useNotebook'
import { Button, Label, styles, useColors } from '../src/ui'
import { ChooseVideo } from '../src/training/VideoInput'
import { concern, noteFields } from '../src/training/note'
import { Editor } from '../src/training/Editor'
import { Saved } from '../src/training/Saved'

import { Brand, Tabs, Line, type Page } from '../src/ui/Ledger'
import { coachDesign, previewOnly } from '../src/ui/design'
import { FocusButton, HomePractice, StudySheet, useHomePractice } from '../src/today/HomePractice'
import { CoachVisual } from '../src/technique/PracticeMedia'
import { pictureFor } from '../src/technique/teaching'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { Motion, Records, Week } from '../src/today/Overview'
import { CalendarReview } from '../src/calendar/CalendarReview'
import type { Exercise } from '../src/today/drills'
import { Technique } from '../src/technique/Technique'

function lessonDay(turn: Turn) {
  return turn.result === '有帮助' ? turn.respondedOn ?? turn.date : turn.date
}
function blank(): Training {
  return { id: randomUUID(), date: day(), text: '', kind: '自练', blocks: [] }
}

export default function Home() {
  const [owner, select] = useState<string>()
  const [linkError, failed] = useState(false)
  useEffect(() => {
    let active = true
    selectedOwner()
      .catch(() => guest)
      .then((id) => {
        if (active) select(id)
      })
    return () => {
      active = false
    }
  }, [])
  const loaded = owner !== undefined
  useEffect(() => {
    if (loaded) return watchLinks(select, () => failed(true))
  }, [loaded])
  if (!owner) return null
  return <Notebook key={owner} owner={owner} switchTo={select} linkError={linkError} />
}
function Notebook({
  owner,
  switchTo,
  linkError,
}: {
  owner: string
  switchTo: (s: string) => void
  linkError: boolean
}) {
  const c = useColors()
  const notebook = useNotebook(owner)
  const connection = useCoachConnection(owner)
  const remote = connection.config?.enabled || coachDesign === 'offline'
  const { memory } = connection
  const [chat, setChat] = useState<{ enabled: boolean; ids: Set<string> }>()
  const params = Platform.OS === 'web' ? new URLSearchParams(location.search) : null
  const initialCoach = coachDesign || (!previewOnly && params?.get('coach') === '1')
  const initialSettings = !previewOnly && params?.get('settings') === 'coach'
  const practice = useHomePractice(owner)
  const { ready, entries, write, failed } = notebook
  const [menu, setMenu] = useState(false)
  const startInLibrary = typeof location !== 'undefined' && location.hash === '#tech'
  const [tech, setTech] = useState(startInLibrary)
  const [card, selectCard] = useState<{ id: string; backhandDemo?: boolean }>()
  const calendarSample = previewOnly && new URLSearchParams(location.search).get('section') === 'calendar'
  const [page, setPage] = useState<Page>(
    initialSettings ? '我的' : startInLibrary || initialCoach ? '教练' : calendarSample ? '日历' : '今天',
  )
  const [personalPage, setPersonalPage] = useState<PersonalPage>('home')
  const [review, reviewDrill] = useState<Exercise>()
  const original = useRef<Training | undefined>(undefined)
  const [draft, setDraft] = useState<Training>()
  const [clip, setClip] = useState<string>()
  useEffect(
    () => () => {
      if (clip?.startsWith('blob:')) URL.revokeObjectURL(clip)
    },
    [clip],
  )
  const [saved, showSaved] = useState<Training>()
  const [followUp, clarify] = useState<{ text: string; prompt: string }>()
  const [question, ask] = useState(() => {
    if (!coachDesign) return ''
    const sample = params?.get('sample')
    return sample === 'blank' ? '' : sample === 'serve' ? prompts.serve : prompts.backhand
  })
  useEffect(() => {
    setChat(undefined)
    clarify(undefined)
  }, [remote, memory.enabled])
  const [message, tell] = useState('')
  const [confirm, setConfirm] = useState(false)
  const saving = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const sessions = useMemo(() => entries
    .filter((e): e is Training => 'blocks' in e)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date)), [entries])
  const profile = entries.find((e): e is Profile => 'type' in e && e.type === 'profile')
  const savedTurns = useMemo(() => entries.filter((t): t is Turn => 'type' in t && t.type === 'coach'), [entries])
  const turns: Turn[] = useMemo(() => applyFeedback(savedTurns.filter((t) => !t.source)), [savedTurns])
  const model = useMemo(() => personalModel(entries), [entries])
  const recall = useMemo(() => coachRecall(model), [model])
  // A permission change takes effect on this render, before effects run. Other tabs can
  // update the notebook, but their questions aren't part of the open conversation.
  const today = day()
  const ids = useMemo(() => {
    if (chat?.enabled === memory.enabled) return chat.ids
    const last = memory.enabled && turns.at(-1)
    // Leave the editable result on an archived lesson accessible; only its recommendation is retired.
    const card = last && last.reference?.id
    if (!last || !recentOn(lessonDay(last), today) || (card && selectRecall(recall, [], last.text).blocked.has(card)))
      return new Set<string>()
    return new Set([last.id])
  }, [memory.enabled, chat, turns, recall, today])
  const current = useMemo(() => turns.filter((t) => ids.has(t.id)), [turns, ids])
  const readLocal = useCallback((previous: Message[], text: string) =>
    activityReply(memory.enabled ? sessions : undefined, day(), previous, text) ??
    activityClarification(text) ??
    personalReply(memory.enabled ? recall : undefined, previous, text, memory.enabled ? model.facts?.coachNote : undefined),
  [memory.enabled, sessions, recall, model.facts?.coachNote])
  const [selection, inspect] = useState<string>()
  const detail = selection && model.strategies.find((s) => selection === JSON.stringify(s))
  const paused = new Set(model.history.map(methodKey))
  for (const strategy of model.strategies) paused.delete(methodKey(strategy))
  const hidden = new Set(model.responses.filter((r) => paused.has(methodKey(r))).map((r) => r.ref))
  const last = (page === '教练' ? current : turns).at(-1)
  const retired = useMemo(() => memory.enabled && last?.lesson &&
    selectRecall(recall, [], last.text).blocked.has(last.lesson.card), [memory.enabled, recall, last?.lesson?.card, last?.text])
  const activeLesson =
    last?.lesson && (page === '教练' || recentOn(lessonDay(last), today)) &&
    !retired && !hidden.has(last.id) && !last.rejected && last.result !== '没帮助'
      ? last.lesson
      : undefined
  const picture = pictureFor(activeLesson?.id)
  const showTurn = picture === 'bhReady'
  const lessonTopic = coachDesign && last?.lesson ? lessonFor(last.lesson.card) : undefined
  const focus = practice?.state.focus
  const cue =
    last?.result === '没做' || (focus && lessons[focus].goal === activeLesson?.cue)
      ? undefined
      : activeLesson?.cue
  const rates = weeklyRates(sessions)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (Platform.OS !== 'web' || ready) return
    const timer = setTimeout(() => setWaiting(true), 5000)
    return () => clearTimeout(timer)
  }, [ready])
  useEffect(() => {
    if (failed) tell('无法读取记录，请检查本机存储。')
  }, [failed])
  useEffect(() => {
    if (linkError) tell('登录链接无效或已过期，请在“我的”里重新登录。')
  }, [linkError])

  const top = useCallback(() => {
    scroll.current?.scrollTo({ y: 0, animated: false })
  }, [])
  const bottom = useCallback(() => {
    scroll.current?.scrollToEnd({ animated: false })
  }, [])
  function go(p: Page) {
    inspect(undefined)
    if (p !== '我的' || page !== '我的') setPersonalPage('home')
    showSaved(undefined)
    setMenu(false)
    if (p !== '教练') {
      setTech(false)
      selectCard(undefined)
    }
    tell('')
    setConfirm(false)
    setPage(p)
    top()
    if (p === '＋' && !draft) {
      original.current = undefined
      setDraft(blank())
    }
  }
  function personal(p: PersonalPage) {
    go('我的')
    setPersonalPage(p)
  }
  function record(pick: Exercise) {
    if (draft) return tell('先保存或取消「记今天」里的草稿，再记这次练习。')
    go('＋')
    setDraft({ ...blank(), practice: pick })
  }
  function open(s: Training) {
    if (draft && draft.id !== s.id) {
      tell('请先保存或取消正在编辑的记录')
      return
    }
    showSaved(undefined)
    original.current = s
    setDraft(s)
    setConfirm(false)
    setPage('＋')
    top()
  }
  async function persist(data: Entry | null, dest: Page, notice?: string) {
    if (saving.current) return false
    saving.current = true
    try {
      const id = data?.id ?? draft!.id
      await write(id, data, page === '＋' ? original.current : entries.find((e) => e.id === id))
      if (data && 'type' in data && data.type === 'coach' && dest === '教练')
        setChat({ enabled: memory.enabled, ids: new Set(ids).add(id) })

      if (page === '＋') {
        setDraft(undefined)
        setClip(undefined)
      }
      const coachTurn = page === '教练' && data && 'type' in data && data.type === 'coach'
      const submittedQuestion = coachTurn && data.id !== last?.id
      if (submittedQuestion) {
        // Choosing another drill or a quick answer must not discard an unrelated draft.
        ask((draft) => {
          const submitted = followUp ? `${followUp.text} · ${draft.trim()}` : draft.trim()
          return submitted === data.text || draft.trim() === data.text ? '' : draft
        })
      }
      if (coachTurn && data.id === last?.id) tell('')
      else go(dest)
      if (data && 'blocks' in data) {
        showSaved(data)
        if (page === '教练') ask('')
      }
      // The composer already explains that local questions are saved. Confirm edits separately.
      if ((!coachDesign || dest !== '教练') && (!submittedQuestion || previewOnly))
        tell(notice ?? (data ? (previewOnly ? '体验记录，刷新后清空' : '已保存在本机') : '已删除'))
      return true
    } catch (error) {
      tell(
        error instanceof StaleEdit
          ? '记录有其他更新，未覆盖。请保留当前文字，查看最新记录或“我的”中的冲突。'
          : '保存失败。请检查本机存储后重试。',
      )
      top()
      return false
    } finally {
      saving.current = false
    }
  }
  function send(text = question, answer?: string, dismissed?: Dismissal[]) {
    if (!text.trim()) return tell('先写下你想问的问题。')
    const input = answer ? text + ' · ' + answer : text
    if (quiet(input)) {
      clarify(undefined)
      return persist({ ...blank(), text: input, rawText: input, ...noteFields(input) }, '今天')
    }
    const response = notebookAdvice(
      input, current,
      memory.enabled ? { entries, profile, model, recall } : undefined,
      dismissed,
    )
    if (response.question && !answer) {
      ask('')
      clarify({ text, prompt: response.question })
      tell('')
      top()
      return
    }
    clarify(undefined)
    return persist(
      { ...response, question: answer ? followUp?.prompt : undefined, date: day(), id: randomUUID() },
      '教练',
    )
  }
  function consult(row: Training) {
    go('教练')
    const issue = concern(row.text)
    // Keep safety and training constraints even when the issue spans several clauses.
    const text =
      issue &&
      /正手|反手|双反|双手反拍|发球|二发|一发/.test(issue) &&
      !safety(row.text) && !/无球|没场地|在家|没球拍/.test(row.text)
        ? issue
        : row.text
    if (question.trim() || followUp) return tell('先处理当前提问，再从训练记录继续。')
    ask(text)
    // In an existing conversation let the normal composer apply its pending
    // corrections. Only an empty, built-in chat can auto-submit a local note.
    if (!current.length && connection.loaded && !connection.fault && !remote && !quiet(text) && !readLocal([], text)) send(text)
  }
  const first = !sessions.length && !profile && !turns.length
  const now = new Date()
  function video(uri: string) {
    setClip(uri)
    go('＋')
  }
  const openCard = useCallback((id?: string, backhandDemo?: boolean) => {
    selectCard(id ? { id, backhandDemo } : undefined)
    setTech(true)
  }, [])
  function library(id?: string) {
    openCard(id)
    go('教练')
  }
  // Keep previous replies stable while typing. Inside the coach tab a
  // technique link only switches the subview, preserving the conversation.
  const learning = useMemo(
    () => ({
      left: profile?.hand === '左手',
      focus,
      alternate: practice?.state.alternate,
      library: (id: string, backhandDemo?: boolean) => {
        openCard(id, backhandDemo)
        top()
      },
      study: (topic: Exercise['topic']) => reviewDrill({ topic, alternate: false }),
    }),
    [profile?.hand, focus, practice?.state.alternate, openCard, top],
  )
  const recordButton = <Button primary title={draft ? '继续记录' : '记今天'} onPress={() => go('＋')} />
  const videoRow = clip ? (
    <Line icon="video" title="继续视频回看" onPress={() => go('＋')} />
  ) : (
    <ChooseVideo row select={video} />
  )
  if (!ready || (page === '教练' && !tech && !connection.loaded))
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center' }}
      >
        {message ? (
          <>
            <Label>{message}</Label>
            {Platform.OS === 'web' && (
              <Button title="临时体验（刷新后清空）" onPress={() => (location.search = '?welcome=1')} />
            )}
          </>
        ) : waiting ? (
          <Label>
            正在读取本机记录。如果其他标签页还开着旧版随挥笔记，请关闭那些页面后重试。请勿清除网站数据。
          </Label>
        ) : (
          <Brand />
        )}
      </SafeAreaView>
    )
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.wrap,
          page === '教练' && !tech ? { flexGrow: 1, paddingBottom: 34, maxWidth: 490, gap: 14 } : null,
          page === '我的' && !detail ? { paddingHorizontal: 13, paddingTop: 28, gap: 0 } : null,
        ]}
      >
        {page === '我的' || page === '日历' ? null : page === '教练' ? (
          <View
            style={[
              styles.row,
              { gap: 12, borderBottomWidth: 1, borderColor: c.line, alignItems: 'flex-end' },
            ]}
          >
            {['问教练', '技术'].map((title, i) => (
              <Pressable
                key={title}
                accessibilityRole="button"
                accessibilityState={{ selected: tech === !!i }}
                onPress={() => {
                  setTech(!!i)
                  selectCard(undefined)
                  top()
                }}
                style={{
                  minHeight: 48,
                  justifyContent: 'flex-end',
                  borderBottomWidth: 2,
                  borderColor: tech === !!i ? c.accent : 'transparent',
                  paddingBottom: 8,
                }}
              >
                <Label pageTitle size={tech === !!i ? 30 : 22} muted={tech !== !!i}>
                  {title}
                </Label>
              </Pressable>
            ))}
            {!tech && !previewOnly && (
              <View style={{ marginLeft: 'auto' }}>
                <ModelButton connection={connection} />
              </View>
            )}
            {!tech && coachDesign && (
              <View
                style={{
                  marginLeft: 'auto',
                  marginBottom: 5,
                  borderRadius: 20,
                  backgroundColor: c.soft,
                  paddingHorizontal: 12,
                  paddingVertical: 5,
                }}
              >
                <Label size={14}>{remote ? '模拟断线' : '本地体验'}</Label>
              </View>
            )}
          </View>
        ) : (
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {page === '今天' && first ? (
              <Brand />
            ) : (
              <Label pageTitle size={30}>
                {page === '＋' ? '记今天' : page}
              </Label>
            )}
            <Label muted size={15}>
              {now.getMonth() + 1} 月 {now.getDate()} 日　周{'日一二三四五六'[now.getDay()]}
            </Label>
          </View>
        )}
        {previewOnly && !message && page !== '我的' && !(calendarSample && page === '日历') && !(coachDesign && page === '教练') && (
          <Label size={14} muted>
            临时体验 · 刷新后清空
          </Label>
        )}
        {message && (page !== '我的' || detail) && (
          <Label muted size={page === '教练' ? 16 : 14}>
            {message}
          </Label>
        )}
        {page === '今天' && saved && (
          <>
            <Saved row={saved} edit={() => open(saved)} consult={() => consult(saved)} />
            <Button title="完成" onPress={() => go('今天')} />
          </>
        )}
        {page === '今天' && !saved && (
          <>
            {first && (
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Motion size={112} />
                <Label size={30}>今天打得怎么样？</Label>
                <Label muted>一句话记下今天的网球训练。</Label>
              </View>
            )}
            <View style={{ gap: 12 }}>
              {recordButton}
              <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.accent, paddingVertical: 3 }}>
                <Button title="问教练" onPress={() => go('教练')} />
              </View>
            </View>
            {!first && (
              <>
                {(cue || profile?.goal) && (
                  <View style={[styles.row, { marginTop: 6 }]}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Label muted size={14}>
                        {cue ? '下次试试' : '我的目标'}
                      </Label>
                      <Label size={22}>{cue || profile?.goal}</Label>
                    </View>
                    <Motion size={100} backhand={!!cue && showTurn} left={learning.left} />
                  </View>
                )}
                <Label size={19}>最近记录</Label>
                <Records rows={sessions.slice(0, 4)} open={open} />
                {!!sessions.length && <Week sessions={sessions} />}
                {videoRow}
              </>
            )}
            {practice && (
              <HomePractice {...practice} record={record} library={library} left={learning.left} />
            )}
          </>
        )}
        {draft && (
          <View style={{ display: page === '＋' ? 'flex' : 'none', gap: 12 }}>
            <Editor
              left={learning.left}
              clip={clip}
              setClip={setClip}
              visible={page === '＋'}
              key={draft.id}
              initial={draft}
              onSave={(s) => persist(s, '今天')}
            />
            {sessions.some((s) => s.id === draft.id) && (
              <Button
                title={confirm ? '确认删除此记录' : '删除记录'}
                onPress={() => (confirm ? persist(null, '今天') : setConfirm(true))}
              />
            )}
            <Button
              title="取消编辑"
              onPress={() => {
                setClip(undefined)
                setDraft(undefined)
                go('今天')
              }}
            />
          </View>
        )}
        {(page === '日历' || page === '教练') && review && practice && (
          <StudySheet
            {...review}
            record={page === '教练' ? record : undefined}
            focus={practice.state.focus}
            left={learning.left}
            temporary={practice.temporary}
            select={(topic) => reviewDrill({ topic, alternate: false })}
            focusedAlternate={practice.state.alternate}
            save={(topic, alternate) => {
              practice.toggleFocus(topic, alternate)
              reviewDrill(undefined)
            }}
            library={(id) => {
              reviewDrill(undefined)
              library(id)
            }}
            close={() => reviewDrill(undefined)}
          />
        )}
        {page === '日历' && (
          <>
            <CalendarReview
              sessions={sessions}
              today={day()}
              open={open}
              record={record}
              left={learning.left}
              sampleOnOpen={calendarSample}
              emptyAction={recordButton}
              save={(s) => persist(s, '日历', '已更新练习反馈')}
              study={reviewDrill}
            />
            {rates.length > 0 && (
              <>
                <Label size={19}>每周练习</Label>
                <Label muted>相同技术和练习方式下，有进球记录的样本达到 20 球后显示。</Label>
              </>
            )}
            {rates.map((t) => (
              <View
                key={[t.week, t.category, t.method, t.tag].join('/')}
                style={[styles.line, { borderColor: c.line }]}
              >
                <Label>
                  {t.week} 起 · {strokes[t.category].name}
                  {t.tag ? strokes[t.category].tags[t.tag] : ''} · {t.method}
                </Label>
                <Label size={22}>
                  {t.hits} / {t.balls}　{t.rate}%
                </Label>
              </View>
            ))}
          </>
        )}
        {page === '教练' && tech && (
          <Technique
            initial={card?.id}
            backhandDemo={card?.backhandDemo}
            top={top}
            leftHanded={learning.left}
            hasDraft={!!question.trim() || !!followUp}
            discuss={(suggestion) => {
              if (!followUp) ask((draft) => draft.trim() ? draft : suggestion)
              setTech(false)
              selectCard(undefined)
              requestAnimationFrame(bottom)
            }}
          />
        )}
        {/* Keep the thread mounted across tabs. Consent and provider changes still start a new session. */}
        <Conversation
          model={memory.enabled && (!remote || memory.shared) ? model : undefined}
          recall={memory.enabled ? recall : undefined}
          readLocal={readLocal}
          writeNote={(text) => {
            if (draft) {
              tell('先保存或取消「记今天」里的草稿。没有发送给模型。')
              top()
              return false
            }
            go('＋')
            setDraft({ ...blank(), text, rawText: text, ...noteFields(text) })
            return true
          }}
          openProfile={() => personal('profile')}
          remember={async (offer, question, feedback) => {
            if (!memory.enabled || previewOnly) throw Error()
            const trial = cardFeedback(offer, question, feedback, randomUUID(), day())
            if (!trial) throw Error()
            await write(trial.id, trial, undefined)
          }}
          visible={page === '教练' && !tech}
          learning={learning}
          key={`${remote ? connection.session : 'local'}-${memory.enabled}-${memory.shared}`}
          connection={connection}
          text={question}
          edit={ask}
          bottom={bottom}
          local={
            remote
              ? undefined
              : {
                  turns: current,
                  older: turns.filter((t) => !ids.has(t.id)),
                  followUp,
                  showAt: (y) => scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: false }),
                  reset: (fresh) => {
                    if (fresh) setChat({ enabled: memory.enabled, ids: new Set() })
                    clarify(undefined)
                    tell('')
                    top()
                  },
                  send: (value, dismissed) => {
                    // A new technique question isn't an answer to the previous clarification.
                    const next = groups(value)
                    if (followUp && (quiet(value) || !next.length || next.some((s) => groups(followUp.text).includes(s))))
                      send(followUp.text, value, dismissed)
                    else send(value, undefined, dismissed)
                  },
                  answer: last && (coachDesign === 'court' || coachDesign === 'note') && last.lesson ? (
                    <PracticeReply
                      key={last.id}
                      variant={coachDesign}
                      turn={last}
                      active={!!activeLesson}
                      left={learning.left}
                      day={day}
                      save={(value) => persist(value, '教练')}
                      next={() => send(last.text)}
                      reveal={bottom}
                      pinned={last.lesson.id === 'bhReady' && focus === 'backhand' && !practice?.state.alternate}
                      pin={last.lesson.id === 'bhReady' && practice ? () => practice.toggleFocus('backhand') : undefined}
                      chooseFocus={
                        lessonTopic && last.lesson.id !== 'bhReady' && !last.limited
                          ? () => learning.study(lessonTopic)
                          : undefined
                      }
                      reference={<CoachCard learning={learning} cardId={last.lesson.card} />}
                    />
                  ) : last && (
                    <>
                      {picture ? (
                        <>
                          <CoachVisual
                            chat
                            kind={picture}
                            key={last.id}
                            left={learning.left}
                            intro={last.reply}
                          />
                          {showTurn && practice && (
                            <FocusButton
                              topic="backhand"
                              different={practice.state.alternate}
                              focus={practice.state.focus}
                              temporary={practice.temporary}
                              save={practice.toggleFocus}
                            />
                          )}
                        </>
                      ) : last.lesson && !activeLesson ? (
                        <Label muted>
                          {last.rejected
                            ? '明白了，先不按这个原因判断。'
                            : `先放下「${last.lesson.cue}」这个练习。`}
                        </Label>
                      ) : (
                        <Label>{last.reply}</Label>
                      )}
                      {activeLesson && !showTurn && (
                        <View style={{ gap: 7 }}>
                          <Label>{activeLesson.cue}</Label>
                          <Label>{activeLesson.how}</Label>
                          <Label muted>{activeLesson.check}</Label>
                        </View>
                      )}
                      {last.lesson && (
                        <PracticeFooter
                          key={last.id}
                          turn={last}
                          day={day}
                          save={(value) => persist(value, '教练')}
                          reveal={bottom}
                          reference={activeLesson && <CoachCard learning={learning} cardId={activeLesson.card} />}
                        />
                      )}
                    </>
                  ),
                }
          }
        />
        {page === '我的' && detail && (
          <StrategyDetail
            key={selection}
            strategy={detail}
            model={model}
            top={top}
            back={() => personal('profile')}
            save={(choice) => {
              const anchor = savedTurns.find((turn) => turn.id === detail.refs.at(-1))
              if (!anchor) return
              const revision = { ...choice, id: randomUUID(), at: day(), refs: detail.refs }
              void persist(
                { ...anchor, revisions: [...(anchor.revisions ?? []), revision] },
                '我的',
                '已更新你的训练理解',
              )
            }}
          />
        )}
        {page === '我的' && !detail && (
          <PersonalCenter
            page={personalPage}
            navigate={personal}
            owner={owner}
            today={day()}
            sessions={sessions}
            externalCount={entries.filter((e) => 'type' in e && e.type === 'external-training').length}
            focus={focus}
            profile={profile}
            connection={connection}
            notice={message}
            account={<Account notebook={notebook} owner={owner} switchTo={switchTo} editing={!!draft} />}
            preferences={
              <TrainingProfile
                profile={profile}
                turns={savedTurns}
                model={model}
                recall={recall}
                connection={connection}
                open={(strategy) => {
                  tell('')
                  inspect(JSON.stringify(strategy))
                  top()
                }}
                save={(data) => persist(data, '我的')}
                chat={() => go('教练')}
              />
            }
          />
        )}
      </ScrollView>
      {connection.mode && (
        <CoachSettings
          connection={connection}
          onProfile={() => personal('profile')}
          onChat={() => {
            setTech(false)
            go('教练')
          }}
        />
      )}
      <Tabs page={page} go={(p) => (p === '＋' ? setMenu(true) : p === '我的' ? personal('home') : go(p))} />
      <Modal transparent visible={menu} animationType="slide" onRequestClose={() => setMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityLabel="收起"
            onPress={() => setMenu(false)}
            style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(24,38,31,.46)' }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: 560,
              alignSelf: 'center',
              backgroundColor: c.panel,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 22,
            }}
          >
            <Line icon="write" title={draft ? '继续记录' : '随手记'} onPress={() => go('＋')} />
            {menu && videoRow}
            <Button title="取消" onPress={() => setMenu(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}
