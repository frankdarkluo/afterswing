import { useCallback, useMemo, useEffect, useRef, useState } from 'react'
import { Modal, Platform, Image, useColorScheme, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import {
  personalModel,
  methodKey,
  summarize,
  weeklyRates,
  strokes,
  type Entry,
  type Profile,
  type Training,
  type Turn,
} from '@afterswing/core'
import { applyFeedback, quiet } from '../../../../journal/coach.mjs'
import { StrategyDetail } from '../Strategy'
import { PersonalCenter, type PersonalPage } from '../PersonalCenter'
import { TrainingProfile } from '../TrainingProfile'
import { CoachSettings, ModelButton, useCoachConnection } from '../coach/Settings'
import { CoachCard, Conversation } from '../coach/Conversation'
import { PracticeFooter, PracticeReply } from '../coach/PracticeReply'
import { lessonFor } from '../coach/library'
import { cardFeedback, coachRecall, notebookAdvice, selectRecall } from '../coach/memory'
import { prompts } from '../coach/starters'
import { Account } from '../Account'
import { guest } from '../data/replica'
import { selectedOwner, watchLinks } from '../data/cloud'
import { useNotebook, StaleEdit } from '../data/useNotebook'
import { Button, Label, styles, useColors } from '../ui'
import { ChooseVideo } from '../VideoInput'
import { concern, noteFields, noteTopics } from '../note'
import { Editor } from '../Editor'

import { Brand, Tabs, Line, type Page } from '../Ledger'
import { coachDesign, previewOnly } from '../design'
import { FocusButton, HomePractice, StudySheet, useHomePractice } from '../HomePractice'
import { CoachVisual } from '../PracticeMedia'
import { pictureFor } from '../teaching'
import { lessons } from '../homeLessons'
import { homeMedia } from '../homeMedia'
import { CalendarReview } from '../CalendarReview'
import { weekOf } from '../review'
import type { Exercise } from '../drills'
import { Technique } from '../Technique'

const pad = (n: number) => String(n).padStart(2, '0')
function day(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
function blank(): Training {
  return { id: randomUUID(), date: day(), text: '', kind: '自练', blocks: [] }
}
function Records({ rows, open }: { rows: Training[]; open: (s: Training) => void }) {
  const c = useColors()
  return (
    <View>
      {!rows.length && <Label muted>还没有记录。</Label>}
      {rows.map((s) => (
        <Pressable
          key={s.id}
          accessibilityRole="button"
          style={[styles.line, { borderColor: c.line }]}
          onPress={() => open(s)}
        >
          <Label muted size={14}>
            {s.date} · {s.kind}
            {s.minutes ? ' · ' + s.minutes + ' 分钟' : ''}
            {s.blocks.length ? ' · ' + s.blocks.length + ' 组 · ' + summarize([s]).balls + ' 球' : ''}
          </Label>
          <Label>{s.text || s.score || s.blocks.map((b) => strokes[b.category].name).join(' · ')}</Label>
        </Pressable>
      ))}
    </View>
  )
}

function Motion({
  size,
  backhand = false,
  left = false,
}: {
  size: number
  backhand?: boolean
  left?: boolean
}) {
  const dark = useColorScheme() === 'dark'
  // The grip lesson uses the forehand sequence ending at contact, before the follow-through.
  const poses = homeMedia(backhand ? 'backhand' : 'grip', dark).frames
  const c = useColors()
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', transform: [{ scaleX: left ? -1 : 1 }] }}>
      {poses.map((src, i) => (
        <Image
          key={i}
          source={src}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            left: (i - 1) * size * 0.115,
            opacity: [0.13, 0.24, 1][i],
            tintColor: i < 2 ? c.ink : undefined,
          }}
        />
      ))}
    </View>
  )
}

function Week({ sessions }: { sessions: Training[] }) {
  const c = useColors()
  const today = day()
  const days = weekOf(today)
  const rows = sessions.filter((s) => days.includes(s.date))
  return (
    <View style={{ gap: 12, marginTop: 6 }}>
      <Label>本周练了 {rows.length} 次</Label>
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            position: 'absolute',
            left: '7%',
            right: '7%',
            height: 1,
            top: 11,
            backgroundColor: c.line,
          }}
        />
        {days.map((date, i) => {
          const count = rows.filter((s) => s.date === date).length
          const current = date === today
          const width = current ? 16 : count ? Math.min(17, 9 + count * 2) : 5
          return (
            <View key={date} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  height: 22,
                  width: 22,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: c.paper,
                }}
              >
                <View
                  style={{
                    width,
                    height: width,
                    borderRadius: 10,
                    backgroundColor: current ? c.ball : count ? c.accent : c.line,
                    borderWidth: current ? 1 : 0,
                    borderColor: c.ink,
                  }}
                />
              </View>
              <Label size={14} muted={!current}>
                {'一二三四五六日'[i]}
              </Label>
            </View>
          )
        })}
      </View>
    </View>
  )
}
function Guide() {
  const [guide, read] = useState(false)
  return (
    <>
      <Line title="第一次用随挥笔记" detail={guide ? '收起' : '使用指南'} onPress={() => read(!guide)} />
      {guide && (
        <View style={styles.stack}>
          <Label size={20}>记下今天，知道下次练什么</Label>
          <Label>
            打完球，点「记今天」，说或写一句就能保存。想补时长和练习组，点「更多信息」。在日历里可以找回原话。
          </Label>
          <Label>
            遇到困惑，点「问教练」。一次试一个练习，练过再说有没有帮助。想看示范，到「教练 → 技术」搜动作。
          </Label>
          <Label>在「我的 → 训练档案」中填写目标和习惯，开启对话记忆。使用本机或在线模型需要单独允许。</Label>
          <Label>底部「＋」可以选择视频。暂停后标记一拍，保存文字和时间点，原片留在相册。</Label>
        </View>
      )}
    </>
  )
}

function Saved({ row, edit, consult }: { row: Training; edit: () => void; consult: () => void }) {
  const c = useColors()
  const [, month, date] = row.date.split('-')
  const topics = noteTopics(row.text).filter((t) => !row.kind.includes(t))
  return (
    <View
      style={{
        gap: 13,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.line,
        padding: 18,
        backgroundColor: c.panel,
      }}
    >
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Label size={23}>已记录</Label>
        <Label muted>
          {Number(month)} 月 {Number(date)} 日
        </Label>
      </View>
      <Label size={20}>
        {row.kind}
        {row.minutes ? ' · ' + row.minutes + ' 分钟' : ''}
        {row.score ? ' · ' + row.score : ''}
      </Label>
      {!!topics.length && (
        <Label muted size={14}>
          {topics.join(' · ')}
        </Label>
      )}
      {!!row.text && <Label>{row.text}</Label>}
      {!!row.blocks.length && (
        <Label>
          {row.blocks.length} 组 · {summarize([row]).balls} 球
        </Label>
      )}
      {concern(row.text) && <Line title="要不要让教练看看？" icon="教练" onPress={consult} />}
      <Button title="修改记录" onPress={edit} />
    </View>
  )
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
  const [card, selectCard] = useState<{ id: string; backhandDrop?: boolean }>()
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
  const sessions = entries
    .filter((e): e is Training => 'blocks' in e)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
  const profile = entries.find((e): e is Profile => 'type' in e && e.type === 'profile')
  const savedTurns = entries.filter((t): t is Turn => 'type' in t && t.type === 'coach')
  const turns: Turn[] = applyFeedback(savedTurns.filter((t) => !t.source))
  // A permission change takes effect on this render, before effects run. Other tabs can
  // update the notebook, but their questions aren't part of the open conversation.
  const ids = chat?.enabled === memory.enabled ? chat.ids
    : new Set(memory.enabled ? turns.slice(-1).map((t) => t.id) : [])
  const current = turns.filter((t) => ids.has(t.id))
  const model = useMemo(() => personalModel(entries), [entries])
  const recall = useMemo(() => coachRecall(model), [model])
  const [selection, inspect] = useState<string>()
  const detail = selection && model.strategies.find((s) => selection === JSON.stringify(s))
  const paused = new Set(model.history.map(methodKey))
  for (const strategy of model.strategies) paused.delete(methodKey(strategy))
  const hidden = new Set(model.responses.filter((r) => paused.has(methodKey(r))).map((r) => r.ref))
  const last = (page === '教练' ? current : turns).at(-1)
  const retired = useMemo(() => memory.enabled && last?.lesson &&
    selectRecall(recall, [], last.text).blocked.has(last.lesson.card), [memory.enabled, recall, last?.lesson?.card, last?.text])
  const activeLesson =
    last?.lesson && !retired && !hidden.has(last.id) && !last.rejected && last.result !== '没帮助'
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
          return submitted === data.text ? '' : draft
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
  function send(text = question, answer?: string) {
    if (!text.trim()) return tell('先写下你想问的问题。')
    const input = answer ? text + ' · ' + answer : text
    if (quiet(input)) {
      clarify(undefined)
      return persist({ ...blank(), text: input, rawText: input, ...noteFields(input) }, '今天')
    }
    const response = notebookAdvice(
      input, current,
      memory.enabled ? { entries, profile, model, recall } : undefined,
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
      !/疼|痛|受伤|扭伤|不适|无球|没场地|在家|没球拍/.test(row.text)
        ? issue
        : row.text
    ask(text)
    // Never auto-send a saved training note to an external provider.
    if (connection.loaded && !connection.fault && !remote) send(text)
  }
  const first = !sessions.length && !profile && !turns.length
  const now = new Date()
  function video(uri: string) {
    setClip(uri)
    go('＋')
  }
  const openCard = useCallback((id?: string, backhandDrop?: boolean) => {
    selectCard(id ? { id, backhandDrop } : undefined)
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
      library: (id: string, backhandDrop?: boolean) => {
        openCard(id, backhandDrop)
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
          <Technique initial={card?.id} backhandDrop={card?.backhandDrop} top={top} leftHanded={learning.left} />
        )}
        {page === '教练' && (
          <Conversation
            model={memory.enabled && (!remote || memory.shared) ? model : undefined}
            recall={memory.enabled ? recall : undefined}
            openProfile={() => personal('profile')}
            remember={async (offer, question, feedback) => {
              if (!memory.enabled || previewOnly) throw Error()
              const trial = cardFeedback(offer, question, feedback, randomUUID(), day())
              if (!trial) throw Error()
              await write(trial.id, trial, undefined)
            }}
            visible={!tech}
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
                    send: (value) => (followUp ? send(followUp.text, value) : send(value)),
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
        )}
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
            guide={<Guide />}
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
