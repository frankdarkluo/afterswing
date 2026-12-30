import { useCallback, useMemo, useEffect, useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import {
  personalModel,
  methodKey,
  throughDay,
  type Entry,
  type Profile,
  type Training,
  type Turn,
} from '@afterswing/core'
import { applyFeedback, quiet } from '@afterswing/core/coaching/notebook.mjs'
import { StrategyDetail } from '../src/profile/Strategy'
import { PersonalCenter, type PersonalPage } from '../src/profile/PersonalCenter'
import { TrainingProfile } from '../src/profile/TrainingProfile'
import { useLanguage } from '../src/profile/Language'
import { CoachSettings, useCoachConnection } from '../src/coach/Settings'
import { CoachCard, Conversation } from '../src/coach/Conversation'
import { PlanHandoff, type PlanStart } from '../src/coach/PlanHandoff'
import { nextCheckIn, readMethod, returnQuestion } from '../src/coach/checkIn'
import { PracticeFooter, PracticeReply, type FeedbackEdit } from '../src/coach/PracticeReply'
import { dismissedCards, groups, lessonFor, type Dismissal } from '@afterswing/core/coaching/library.ts'
import { cardFeedback, coachRecall, notebookAdvice, personalReply, selectRecall } from '@afterswing/core/memory/recall.ts'
import { diaryReply } from '@afterswing/core/memory/diary.ts'
import { returnedPlanReply } from '@afterswing/core/memory/planHistory.ts'
import { memoryReply } from '@afterswing/core/memory/planNotes.ts'
import { visualMemory, visualReply, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { recordShots } from '@afterswing/core/memory/shotArchive.ts'
import { startTrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { isPlanTransfer } from '@afterswing/core/coaching/planExchange.ts'
import { contextLabels } from '@afterswing/core/training/visual.ts'
import { createRallyIndex, decidePractice } from '@afterswing/core/memory/practiceDecision.ts'
import { experienceReply } from '@afterswing/core/memory/experience.ts'
import { methodHistory, methodHolds, type MethodMessage } from '@afterswing/core/memory/methodHistory.ts'
import { heldReferences } from '@afterswing/core/memory/skillDecision.ts'
import { activityClarification, activityReply, isServeLookup } from '@afterswing/core/training/activity.ts'
import type { Message } from '@afterswing/core/coaching/api.ts'
import { restrictedReply } from '@afterswing/core/coaching/grounding.ts'
import { beforeDrill, coachEmpathy, decline, noRetention, noRetentionReply } from '@afterswing/core/feedback/intent.mjs'
import { languageControl } from '@afterswing/core/feedback/wording.ts'
import { localDay as day, recentOn } from '@afterswing/core/feedback/context.mjs'
import { prompts } from '@afterswing/core/coaching/questions.ts'
import { Account } from '../src/profile/Account'
import { guest } from '../src/training/data/replica'
import { configured, exchange, selectedOwner, watchLinks } from '../src/training/data/cloud'
import { useNotebook, StaleEdit } from '../src/training/data/useNotebook'
import { useExchange } from '../src/training/data/useExchange'
import { Button, Label, styles, useColors, useVisibleField } from '../src/ui'
import { concern, noteFields } from '../src/training/note'
import { Editor } from '../src/training/Editor'
import { NextPlan, ResultSummary, VisualHistory, blockedPlan, relatedTask } from '../src/training/PlanReview'
import { VisualEditError, type VisualEdit } from '../src/training/data/visualJournal'
import { SaveCheck, Saved } from '../src/training/Saved'

import { Brand, Tabs, CalendarLink, type Page } from '../src/ui/Ledger'
import { MotionProvider } from '../src/ui/Motion'
import { PageHeader, Row } from '../src/ui/Sections'
import { coachDesign, previewOnly } from '../src/ui/design'
import { FocusButton, HomePractice, StudySheet, useHomePractice } from '../src/today/HomePractice'
import { homeRotation, trackMethods } from '../src/today/home'
import { CoachVisual } from '../src/technique/PracticeMedia'
import { pictureFor } from '../src/technique/teaching'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { TodayLead, Records } from '../src/today/Overview'
import { Invitation } from '../src/today/Invitation'
import { CalendarReview } from '../src/calendar/CalendarReview'
import type { Exercise } from '../src/today/drills'
import { Technique } from '../src/technique/Technique'
import type { CardEntry } from '../src/technique/demo'

function lessonDay(turn: Turn) {
  return turn.result === '有帮助' ? turn.respondedOn ?? turn.date : turn.date
}
function blank(): Training {
  return { id: randomUUID(), date: day(), text: '', kind: '自练', blocks: [] }
}

const savedText = previewOnly ? '体验记录，刷新后清空' : '已保存'
const videoHint = '点「添加视频」选择一拍。教练里的草稿不会自动发送。'
const shotHint = `${savedText}。点「添加视频」选一拍。`

export default function Home() {
  const [owner, select] = useState<string>()
  const [linkError, failed] = useState(false)
  const [editing, edit] = useState<{ owner: string; row: Training }>()
  const callback = useRef<Promise<string | undefined>>(undefined)
  const switchTo = useCallback((id: string) => {
    failed(false)
    select(id)
  }, [])
  useEffect(() => {
    let active = true
    async function open() {
      // Finish a one-use email callback before offering a guest invitation.
      let id
      if (Platform.OS === 'web') {
        callback.current ??= exchange(location.href)
        try {
          id = await callback.current
        } catch {
          if (active) failed(true)
        }
      }
      id ??= await selectedOwner().catch(() => guest)
      if (active) select(id)
    }
    void open()
    return () => {
      active = false
    }
  }, [])
  const loaded = owner !== undefined
  useEffect(() => {
    if (loaded) return watchLinks(switchTo, () => failed(true))
  }, [loaded, switchTo])
  if (!owner) return null
  // Another tab can log in mid-note. Never discard the editor or move it to another notebook.
  const active = editing?.owner ?? owner
  return (
    <MotionProvider>
      <Notebook key={active} owner={active} switchTo={switchTo} linkError={linkError}
        switching={owner !== active} draft={editing?.row} setDraft={row => edit(row && { owner: active, row })} />
    </MotionProvider>
  )
}
function Notebook({
  owner,
  switchTo,
  linkError,
  switching,
  draft,
  setDraft,
}: {
  owner: string
  switchTo: (s: string) => void
  linkError: boolean
  switching: boolean
  draft?: Training
  setDraft: (row?: Training) => void
}) {
  const c = useColors()
  const notebook = useNotebook(owner)
  const ledger = useExchange(owner)
  const [handoff, openHandoff] = useState<PlanStart>()
  const connection = useCoachConnection(owner)
  const remote = connection.config?.enabled || coachDesign === 'offline'
  const { memory } = connection
  const [chat, setChat] = useState<{ enabled: boolean; ids: Set<string> }>()
  const params = Platform.OS === 'web' ? new URLSearchParams(location.search) : null
  const initialCoach = coachDesign || (!previewOnly && params?.get('coach') === '1')
  const initialSettings = !previewOnly && params?.get('settings') === 'coach'
  const practice = useHomePractice(owner)
  const { ready, entries, write, failed } = notebook
  const startInLibrary = typeof location !== 'undefined' && location.hash === '#tech'
  const [invitation, setInvitation] = useState(() => !previewOnly && !initialCoach && !initialSettings &&
    !startInLibrary && !connection.launched && params?.get('invite') === '1')
  const [tech, setTech] = useState(startInLibrary)
  const [card, selectCard] = useState<CardEntry>()
  const calendarSample = previewOnly && new URLSearchParams(location.search).get('section') === 'calendar'
  const [tab, setPage] = useState<Page>(
    initialSettings ? '我的' : startInLibrary || initialCoach ? '教练' : calendarSample ? '日历' : '首页',
  )
  const page = switching ? '随手记' : tab
  const [personalPage, setPersonalPage] = useState<PersonalPage>('home')
  const profileLink = useRef<View>(null)
  const [review, reviewDrill] = useState<Exercise>()
  const original = useRef<Training | undefined>(undefined)
  const [editorReturn, returnTo] = useState<'首页' | '日历'>('首页')
  const [clip, setClip] = useState<string>()
  const [run, runPlan] = useState<string>()
  const [starting, startingPlan] = useState(false)
  useEffect(() => {
    if (!switching) return
    selectCard(undefined)
    openHandoff(undefined)
    setClip(undefined)
    runPlan(undefined)
  }, [switching])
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
  // Keep calendar references out of the draft text, saved turns and provider requests.
  const [comparison, bind] = useState<{ text: string; ids: string[] }>()
  const editQuestion = useCallback((text: string) => {
    bind(undefined)
    ask(text)
  }, [])
  useEffect(() => {
    setChat(undefined)
    clarify(undefined)
  }, [remote, memory.enabled])
  const [message, tell] = useState('')
  const [confirm, setConfirm] = useState(false)
  const saving = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const techOffset = useRef(0)
  const chatScroll = useRef<ScrollView>(null)
  const sessions = useMemo(() => entries
    .filter((e): e is Training => 'blocks' in e)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date)), [entries])
  const profile = entries.find((e): e is Profile => 'type' in e && e.type === 'profile')
  const savedTurns = useMemo(() => entries.filter((t): t is Turn => 'type' in t && t.type === 'coach'), [entries])
  const today = day()
  const records = useMemo(() => {
    const byId = new Map(notebook.visuals.map(r => [r.trainingId, r]))
    return sessions.flatMap(s => {
      const r = byId.get(s.id)
      return r && r.ownerScope === owner && r.date === s.date && r.date <= today ? [r] : []
    })
  }, [notebook.visuals, sessions, owner, today])
  const visual = useMemo(() => memory.enabled && !switching ? visualMemory(records, sessions, owner, today) : undefined,
    [memory.enabled, switching, records, sessions, owner, today])
  const planSource = useMemo(() => memory.enabled && !switching ? { entries, visuals: notebook.visuals, owner } : undefined,
    [memory.enabled, switching, entries, notebook.visuals, owner])
  const recalledPlans = planSource && ledger.ready ? ledger.state.plans : undefined
  const recalledNotes = planSource && ledger.ready ? ledger.state.memories ?? [] : undefined
  const language = useLanguage(owner, entries, today, memory.enabled)
  const turns: Turn[] = useMemo(() => applyFeedback(throughDay(savedTurns, today).filter((t) => !t.source)), [savedTurns, today])
  const model = useMemo(() => personalModel(entries, today), [entries, today])
  const recall = useMemo(() => coachRecall(model), [model])
  // This projection is never a provider input. Dropping access drops the per-owner cache too.
  const indexRallies = useMemo(() => memory.enabled ? createRallyIndex(today) : undefined, [memory.enabled, today])
  const methods = useMemo(() => ready && memory.enabled ? methodHistory(sessions, today) : undefined,
    [ready, memory.enabled, sessions, today])
  const setHome = practice?.set
  useEffect(() => {
    if (methods) setHome?.(state => state?.askedMethods ? trackMethods(state, methods.attempts, today) : state)
  }, [setHome, methods, today])
  const court = useMemo(() => {
    if (!indexRallies || !methods) return
    const local = model.responses.some(r => r.lessonId.includes('-watch-')) ? coachRecall(model, true) : recall
    const notes = indexRallies(sessions)
    return {
      notes, methods, recall: local, holds: [...heldReferences(local), ...(visual?.holds ?? [])],
      instruction: model.facts?.hasCoach ? model.facts.coachNote?.trim() : undefined,
      condition: profile?.condition,
    }
  }, [indexRallies, methods, sessions, model, recall, profile?.condition, visual])
  // Inside a conversation a newer explicit change of mind can supersede a diary veto for that chat.
  const writtenHolds = useMemo(() => court ? [...heldReferences(court.recall), ...methodHolds(court.methods)] : [], [court])
  const holds = useMemo(() => [...writtenHolds, ...(visual?.holds ?? [])], [writtenHolds, visual])
  // A permission change takes effect on this render, before effects run. Other tabs can
  // update the notebook, but their questions aren't part of the open conversation.
  const ids = useMemo(() => {
    if (chat?.enabled === memory.enabled) return chat.ids
    const last = memory.enabled && turns.at(-1)
    // Leave the editable result on an archived lesson accessible; only its recommendation is retired.
    const card = last && last.reference?.id
    if (!last || !recentOn(lessonDay(last), today) || (card &&
        (selectRecall(recall, [], last.text).blocked.has(card) || dismissedCards(holds, last.text).has(card))))
      return new Set<string>()
    return new Set([last.id])
  }, [memory.enabled, chat, turns, recall, today, holds])
  const current = useMemo(() => turns.filter((t) => ids.has(t.id)), [turns, ids])
  const readLocal = useCallback((previous: Message[], text: string, expectedIds?: string[]) =>
    (!expectedIds ? returnedPlanReply(recalledPlans, text, day(), sessions) : undefined) ??
    (!expectedIds ? memoryReply(text, planSource, recalledNotes, day(), recalledPlans) : undefined) ??
    (!expectedIds ? visualReply(visual, text, day(), writtenHolds, court?.recall) : undefined) ??
    (!isServeLookup(previous, text) ? diaryReply(memory.enabled ? sessions : undefined, day(), text, previous, expectedIds) : undefined) ??
    activityReply(memory.enabled ? sessions : undefined, day(), previous, text, expectedIds) ??
    activityClarification(text) ??
    personalReply(court?.recall, previous, text, memory.enabled ? model.facts?.coachNote : undefined, court?.condition),
  [memory.enabled, sessions, court, model.facts?.coachNote, visual, writtenHolds, recalledPlans, recalledNotes, planSource])
  const [selection, inspect] = useState<string>()
  const detail = selection && model.strategies.find((s) => selection === JSON.stringify(s))
  const showingProfile = page === '我的' && !detail && personalPage === 'profile'
  useVisibleField(scroll, ready && ((page === '我的' && !showingProfile) || (page === '首页' && invitation && connection.loaded)))
  const paused = new Set(model.history.map(methodKey))
  for (const strategy of model.strategies) paused.delete(methodKey(strategy))
  const hidden = new Set(model.responses.filter((r) => paused.has(methodKey(r))).map((r) => r.ref))
  const last = (page === '教练' ? current : turns).at(-1)
  const retired = useMemo(() => memory.enabled && last?.lesson &&
    (selectRecall(recall, [], last.text).blocked.has(last.lesson.card) ||
      dismissedCards(holds, last.text).has(last.lesson.card)), [memory.enabled, recall, holds, last?.lesson?.card, last?.text])
  const activeLesson =
    last?.lesson && (page === '教练' || recentOn(lessonDay(last), today)) &&
    !retired && !hidden.has(last.id) && !last.rejected && last.result !== '没帮助'
      ? last.lesson
      : undefined
  const picture = pictureFor(activeLesson?.id)
  const showTurn = picture === 'bhReady'
  const lessonTopic = coachDesign && last?.lesson ? lessonFor(last.lesson.card) : undefined
  const pinned = practice?.state.focus
  const rotation = practice && homeRotation(practice.state, turns, hidden)
  const pausedFocus = rotation?.skip
  const focus = pausedFocus ? undefined : pinned
  const pick = pinned && { topic: pinned, alternate: !!practice?.state.alternate }
  function checkIn(text: string, dismissed: Dismissal[], recent: MethodMessage[]) {
    if (!court || !practice || day() !== today) return
    const next = nextCheckIn({
      plan: practice.state, question: text, today, sessions, court, dismissed, recent,
      turns: [...turns, ...savedTurns.filter(t => t.source && t.date <= today)],
      suspended: rotation?.suspended, temporary: practice.temporary,
    })
    if (next?.key) practice.set(state => state && trackMethods(state, court.methods.attempts, today, next.key))
    else if (next) practice.consumeRevisit()
    return next
  }
  const cue =
    last?.result === '没做' || (pinned && lessons[pinned].card === activeLesson?.card)
      ? undefined
      : activeLesson?.cue
  const [skipped, skip] = useState<string>()
  const plan = practice?.state
  const offer = useMemo(() => {
    if (page !== '首页' || !plan || saved || draft || cue || question.trim() || followUp ||
        sessions[0]?.id === skipped || notebook.conflicts.length || previewOnly) return
    return returnQuestion({ court, today, dismissed: holds, sessions, plan })
  }, [page, plan, saved, draft, cue, question, followUp, sessions, skipped, notebook.conflicts.length, court, today, holds])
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
    chatScroll.current?.scrollTo({ y: 0, animated: false })
  }, [])
  const bottom = useCallback(() => {
    chatScroll.current?.scrollToEnd({ animated: false })
  }, [])
  function finishInvitation() {
    if (!invitation) return
    setInvitation(false)
    const url = new URL(location.href)
    url.searchParams.delete('invite')
    window.history.replaceState(window.history.state, '', url.href)
  }
  function go(p: Page, entry?: Training) {
    finishInvitation()
    inspect(undefined)
    if (p !== '我的' || page !== '我的') setPersonalPage('home')
    showSaved(undefined)
    if (p !== '教练') {
      setTech(false)
      selectCard(undefined)
    }
    tell('')
    setConfirm(false)
    setPage(p)
    top()
    if (p === '随手记' && !draft) {
      returnTo(page === '日历' ? '日历' : '首页')
      original.current = undefined
      setDraft(entry ?? blank())
    }
  }
  function personal(p: PersonalPage) {
    go('我的')
    setPersonalPage(p)
  }
  function record(pick: Exercise) {
    if (draft) return tell('先保存或取消「随手记」里的草稿，再记这次练习。')
    go('随手记', { ...blank(), practice: pick })
  }
  function open(s: Training) {
    if (draft && draft.id !== s.id) {
      tell('请先保存或取消正在编辑的记录')
      return
    }
    showSaved(undefined)
    if (!draft) {
      returnTo(page === '日历' ? '日历' : '首页')
      original.current = s
      setDraft(s)
    }
    setConfirm(false)
    setPage('随手记')
    top()
  }
  async function persist(data: Entry | null, dest: Page, notice?: string, localEdit?: VisualEdit) {
    if (saving.current) return false
    saving.current = true
    try {
      const id = data?.id ?? draft!.id
      await write(id, data, page === '随手记' ? original.current : entries.find((e) => e.id === id), localEdit)
      // “问教练” can submit from Home before the tab change renders.
      const coachTurn = dest === '教练' && data && 'type' in data && data.type === 'coach'
      if (coachTurn)
        setChat({ enabled: memory.enabled, ids: new Set(ids).add(id) })

      if (page === '随手记') {
        setDraft(undefined)
        setClip(undefined)
        runPlan(undefined)
      }
      const submittedQuestion = coachTurn && data.id !== last?.id
      if (submittedQuestion) {
        // Choosing another drill or a quick answer must not discard an unrelated draft.
        ask((draft) => {
          const submitted = followUp ? `${followUp.text} · ${draft.trim()}` : draft.trim()
          return submitted === data.text || draft.trim() === data.text ? '' : draft
        })
      }
      if (coachTurn && data.id === last?.id) {
        // The edited result or correction replaces its action in place.
        tell('')
        return true
      }
      go(dest)
      if (data && 'blocks' in data) {
        showSaved(data)
        if (page === '教练') ask('')
        if (dest === '首页') return true // The training receipt handles its own feedback.
      }
      // The composer already explains that local questions are saved.
      if ((!coachDesign || dest !== '教练') && (!submittedQuestion || previewOnly))
        tell(notice ?? (data ? savedText : '已删除'))
      return true
    } catch (error) {
      tell(
        error instanceof VisualEditError ? error.message : error instanceof StaleEdit
          ? '记录有其他更新，未覆盖。请保留当前文字，查看最新记录或“我的”中的冲突。'
          : '保存失败。请检查本机存储后重试。',
      )
      top()
      return false
    } finally {
      saving.current = false
    }
  }
  // The displayed turn includes inferred feedback. Write only the fields the player just edited.
  async function editTurn(change: FeedbackEdit) {
    const source = savedTurns.find((t) => t.id === last?.id)
    return source ? persist({ ...source, ...change }, '教练') : false
  }
  function send(text = question, answer?: string, dismissed?: Dismissal[]) {
    if (!text.trim()) return tell('先写下你想问的问题。')
    const input = answer ? text + ' · ' + answer : text
    if (isPlanTransfer(input)) return tell('请到「安排训练」核对训练包。没有发送或保存。')
    if (noRetention(input)) {
      ask('')
      return tell(restrictedReply([], input)?.text ?? noRetentionReply)
    }
    if (quiet(input)) {
      clarify(undefined)
      return persist({ ...blank(), text: input, rawText: input, ...noteFields(input) }, '首页')
    }
    const response = notebookAdvice(
      input, current,
      memory.enabled ? { entries, profile, model, recall } : undefined,
      dismissed ?? holds,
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
    // Keep a privacy boundary or definition attached to the original wording.
    const issue = decline.test(row.text) || languageControl(row.text) ? undefined : concern(row.text)
    const text =
      issue &&
      /正手|反手|双反|双手反拍|发球|二发|一发/.test(issue) &&
      !beforeDrill(row.text) && !coachEmpathy(row.text) && !/无球|没场地|在家|没球拍/.test(row.text)
        ? issue
        : row.text
    if (question.trim() || followUp) return tell('先处理当前提问，再从训练记录继续。')
    ask(text)
    // In an existing conversation let the normal composer apply its pending
    // corrections. Only an empty, built-in chat can auto-submit a local note.
    if (!current.length && connection.loaded && !connection.fault && !remote && !quiet(text) &&
        !readMethod({ court, today, recent: [], question: text, dismissed: holds }) &&
        !experienceReply(court, day(), [], text, holds, language.habits) &&
        !readLocal([], text) && !decidePractice(court, day(), [], text, holds)) send(text)
  }
  const now = new Date()
  const openCard = useCallback((entry?: CardEntry) => {
    selectCard(entry)
    setTech(true)
  }, [])
  function library(id?: string, replay?: CardEntry['replay']) {
    openCard(id ? { id, replay } : undefined)
    go('教练')
  }
  const replay = card?.replay
  const resumeReplay = !switching && replay?.ownerScope === owner && draft?.id === replay.trainingId &&
    (replay.sourceRevision === undefined || records.some(r => r.trainingId === replay.trainingId &&
      r.sourceRevision === replay.sourceRevision && recordShots(r).some(s => s.episode.id === replay.id))) ? () => {
    // The keyed shot stays mounted under the lesson. Its anchor is also the identity check for unsaved clips.
    const button = document.getElementById(replay.anchor)?.querySelector<HTMLElement>('[role="button"]')
    go('随手记')
    if (!button) return tell('这一拍已变化，请重新选择。')
    requestAnimationFrame(() => {
      button.focus({ preventScroll: true })
      button.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
  } : undefined
  const reviewScope = {
    owner, today, records, connection, memory: visual, recall: memory.enabled ? recall : undefined,
    holds: writtenHolds,
    readVisual: notebook.readVisual, library, settings: () => personal('profile'),
  }
  function openTraining(id: string) {
    const entry = sessions.find(s => s.id === id)
    if (entry) open(entry)
  }
  async function startPlan(source: VisualRecord, skip: boolean) {
    if (draft) return tell('请先保存或取消「随手记」里的草稿。')
    if (starting || saving.current || !source.plan || switching) return
    const plan = source.plan
    const entry = sessions.find(s => s.id === source.trainingId)
    if (!entry || (!skip && (source.needsReview || blockedPlan(reviewScope, plan)))) return
    startingPlan(true)
    try {
      if (skip || plan.status === 'accepted') await write(entry.id, entry, entry, {
        expected: source.sourceRevision, plan: skip ? { ...plan, status: 'skipped' } : startTrainingPlan(plan),
      })
      if (skip) return tell('已放下这组。没做不算一次训练，也不算失败。')
      runPlan(plan.id)
      go('随手记', { ...blank(), text: `正手复测 · ${contextLabels[plan.context]}`,
        kind: plan.context === 'rally' ? '对拉' : plan.context === 'match' ? '比赛' : '自练' })
    } catch {
      tell('计划或记录已变化，未开始这组。请重新查看。')
    } finally {
      startingPlan(false)
    }
  }
  const justFinished = saved && relatedTask(records, records.find(r => r.trainingId === saved.id))
  // Keep previous replies stable while typing. Inside the coach tab a
  // technique link only switches the subview, preserving the conversation.
  const learning = useMemo(
    () => ({
      left: profile?.hand === '左手',
      focus,
      pausedFocus,
      alternate: practice?.state.alternate,
      library: (entry: CardEntry) => {
        openCard(entry)
        top()
      },
      study: (topic: Exercise['topic']) => reviewDrill({ topic, alternate: false }),
    }),
    [profile?.hand, focus, pausedFocus, practice?.state.alternate, openCard, top],
  )
  if (!ready || ((invitation || (page === '教练' && !tech)) && !connection.loaded))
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
  const chatting = page === '教练' && !tech
  const account = <Account notebook={notebook} owner={owner} switchTo={switchTo} editing={!!draft} divider={page === '我的'} />
  const inviting = invitation && !(connection.config?.provider === 'beta' && !connection.needsInvite)
  const joining = inviting && !sessions.length
  const tabs = (
    <View style={[styles.row, { gap: 18, flexWrap: 'nowrap' }]}>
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
          style={({ pressed }) => ({
            minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1,
            borderBottomWidth: 2, borderBottomColor: tech === !!i ? c.accent : 'transparent',
          })}
        >
          <Label pageTitle size={24} muted={tech !== !!i}>{title}</Label>
        </Pressable>
      ))}
    </View>
  )
  const temporary = previewOnly && page !== '我的' && !(saved && page === '首页') &&
    !(calendarSample && page === '日历') && !(coachDesign && page === '教练')
  const receipt = page === '首页' && saved ? (owner === guest ? savedText : notebook.receipt(saved)) : undefined
  const success = receipt === '已保存' || receipt === '已同步' ? receipt : undefined
  const notice = (message || temporary) ? (
    <View accessibilityLiveRegion="polite" style={{ marginHorizontal: 4, marginBottom: 12 }}>
      <Label muted size={message && chatting ? 16 : 14}>{message || '临时体验 · 刷新后清空'}</Label>
    </View>
  ) : null
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        ref={scroll}
        onScroll={page === '教练' && tech ? e => { techOffset.current = e.nativeEvent.contentOffset.y } : undefined}
        scrollEventThrottle={16}
        style={chatting || showingProfile || page === '随手记' ? { display: 'none' } : undefined}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.wrap}
      >
        {page === '首页' && (
          <PageHeader>
            <Brand />
            <CalendarLink now={now} onPress={() => go('日历')} />
          </PageHeader>
        )}
        {(page === '首页' || (page === '我的' && detail)) && notice}
        {page === '首页' && saved && (
          <>
            <Saved row={saved} status={success ? undefined : receipt}
              result={justFinished && <ResultSummary task={justFinished} scope={reviewScope} />}
              edit={() => open(saved)} consult={() => consult(saved)} />
            <View style={{ marginTop: 18, alignSelf: 'center', minWidth: 112 }}>
              <Button primary title="完成" onPress={() => go('首页')} />
            </View>
          </>
        )}
        {page === '首页' && !saved && (
          <>
            <NextPlan scope={reviewScope} open={openTraining} run={startPlan} busy={starting || memory.busy} />
            {!!ledger.state.plans.length && (
              <Row title="我的计划" label="查看计划与反馈" value={`${ledger.state.plans.length} 份`}
                onPress={() => openHandoff('history')} />
            )}
            {!ledger.state.plans.length && !!ledger.state.memories?.length && (
              <Row title="我的记忆" onPress={() => openHandoff('shelf')} />
            )}
            <TodayLead
              cue={cue}
              goal={profile?.goal?.trim()}
              focus={focus}
              picture={cue ? picture : undefined}
              left={learning.left}
              resume={!!draft}
              record={() => go('随手记')}
              study={(topic) => practice?.study(topic)}
            />
            {joining && (
              <Invitation connection={connection} guest={owner === guest} account={account} dismiss={finishInvitation} />
            )}
            {!!sessions.length && <Records rows={sessions.slice(0, 2)} open={open} />}
            {inviting && !!sessions.length && connection.canInvite && (
              <Button title={connection.needsInvite ? '更换邀请码' : '输入邀请码'} onPress={() => connection.show('invite')} />
            )}
            {!joining && practice && rotation && (
              <HomePractice {...practice} rotation={rotation} record={record} library={library} left={learning.left}
                follow={offer && {
                  topic: offer.topic,
                  dismiss: () => skip(sessions[0].id),
                  open: () => {
                    skip(sessions[0].id)
                    go('教练')
                    editQuestion(offer.question)
                    requestAnimationFrame(bottom)
                  },
                }}
              />
            )}
          </>
        )}
        {(page === '日历' || (page === '随手记' && editorReturn === '日历')) && (
          <CalendarReview
            back={() => go('首页')}
            top={top}
            visible={page === '日历'}
            resume={!!draft}
            saved={saved}
            plan={pick && practice && rotation ? {
              pick, visit: practice.state.visit, temporary: practice.temporary, suspended: rotation.suspended,
              update: visit => practice.updateVisit(pick, visit),
              clear: () => practice.toggleFocus(pick.topic, pick.alternate),
            } : undefined}
            sessions={sessions}
            visualHistory={<VisualHistory records={records} open={openTraining} />}
            today={today}
            open={open}
            record={record}
            left={learning.left}
            notice={notice}
            sampleOnOpen={calendarSample}
            add={date => go('随手记', draft ?? { ...blank(), date })}
            ask={(value, ids) => {
              if (question.trim() || followUp) {
                tell('教练里已有提问草稿，请先处理。')
                top()
                return
              }
              bind({ text: value, ids })
              go('教练')
              ask(value)
              requestAnimationFrame(bottom)
            }}
            save={(s) => persist(s, '日历', '已更新练习反馈')}
            study={reviewDrill}
          />
        )}
        {page === '教练' && tech && (
          <Technique
            tabs={tabs}
            practice={focus => openHandoff({ focus })}
            chat={() => { setTech(false); selectCard(undefined); top() }}
            notice={notice}
            initial={card}
            top={top}
            rememberList={id => {
              const y = Platform.OS === 'web' ? scroll.current?.getScrollableNode()?.scrollTop : techOffset.current
              return () => {
                scroll.current?.scrollTo({ y, animated: false })
                if (Platform.OS === 'web') document.getElementById(`tech-${id}`)?.focus({ preventScroll: true })
              }
            }}
            leftHanded={resumeReplay ? replay?.dominantHand === 'left' : learning.left}
            resumeReplay={resumeReplay}
            hasDraft={!!question.trim() || !!followUp}
            discuss={(suggestion) => {
              if (!followUp) ask((draft) => draft.trim() ? draft : suggestion)
              setTech(false)
              selectCard(undefined)
              requestAnimationFrame(bottom)
            }}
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
        {page === '我的' && !detail && personalPage !== 'profile' && (
          <PersonalCenter
            page={personalPage}
            profileLink={profileLink}
            navigate={personal}
            owner={owner}
            sessions={sessions}
            restoreTrainings={notebook.restoreTrainings}
            externalCount={entries.filter((e) => 'type' in e && e.type === 'external-training').length}
            connection={connection}
            notice={message}
            account={account}
          />
        )}
      </ScrollView>
      <TrainingProfile
        visible={showingProfile}
        language={language}
        profile={profile}
        turns={savedTurns}
        model={model}
        recall={recall}
        connection={connection}
        notice={notice}
        back={() => {
          personal('home')
          requestAnimationFrame(() => profileLink.current?.focus())
        }}
        clearNotice={() => tell('')}
        open={(strategy) => {
          tell('')
          inspect(JSON.stringify(strategy))
          top()
        }}
        save={(data) => persist(data, '我的')}
        chat={() => go('教练')}
      />
      {draft && (
        <Editor
          key={draft.id}
          initial={draft}
          editing={!!original.current}
          left={learning.left}
          switching={switching}
          clip={switching ? undefined : clip}
          setClip={uri => {
            if (uri && (message === videoHint || message === shotHint)) tell('')
            setClip(uri)
          }}
          review={Platform.OS === 'web' && !switching ? reviewScope : undefined}
          run={run}
          detach={() => runPlan(undefined)}
          visible={page === '随手记'}
          notice={page === '随手记' && (
            <>
              {switching && (
                <View accessibilityRole="alert" style={{ marginBottom: 12 }}>
                  <Label>登录状态已变。已关闭视频，未存的复盘、计划和复测结果不会保留。保存只写入原来的本机笔记，保存或取消后再切换。</Label>
                </View>
              )}
              {notice}
            </>
          )}
          cancel={() => {
            setClip(undefined)
            setDraft(undefined)
            runPlan(undefined)
            go(editorReturn)
          }}
          onSave={(s, localEdit) => persist(s, editorReturn, undefined, localEdit)}
        >
          {!switching && sessions.some((s) => s.id === draft.id) && (
            <View style={{ marginTop: 20, borderTopWidth: 1, borderColor: c.line, paddingTop: 8 }}>
              {confirm ? <>
                {reviewScope.records.some(r => r.trainingId === draft.id) &&
                  <Label size={15}>这篇球记的画面和复盘也会删除。</Label>}
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <Button title="保留球记" onPress={() => setConfirm(false)} />
                  <Button title="确认删除球记" destructive onPress={() => persist(null, editorReturn)} />
                </View>
              </> : <Button title="删除整篇球记" destructive onPress={() => setConfirm(true)} />}
            </View>
          )}
        </Editor>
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
      {/* Keep the thread mounted across tabs. Consent and provider changes still start a new session. */}
      <Conversation
        scroll={chatScroll}
        tabs={tabs}
        pageNotice={notice}
        model={memory.enabled && (!remote || memory.shared) ? model : undefined}
        recall={memory.enabled ? recall : undefined}
        court={court}
        habits={language.habits}
        checkIn={checkIn}
        readLocal={readLocal}
        openHandoff={() => openHandoff('draft')}
        reviewVideo={() => {
          go('随手记')
          if (!clip) tell(videoHint)
        }}
        writeNote={(text) => {
          if (draft) {
            tell('先保存或取消「随手记」里的草稿。没有发送给模型。')
            top()
            return false
          }
          go('随手记', { ...blank(), text, rawText: text, ...noteFields(text) })
          return true
        }}
        openProfile={() => personal('profile')}
        remember={async (offer, question, feedback) => {
          if (!memory.enabled || previewOnly) throw Error()
          const trial = cardFeedback(offer, question, feedback, randomUUID(), day())
          if (!trial) throw Error()
          await write(trial.id, trial, undefined)
        }}
        visible={chatting}
        learning={learning}
        key={`${remote ? connection.session : 'local'}-${memory.enabled}-${memory.shared}`}
        connection={connection}
        text={question}
        calendarIds={comparison?.text === question ? comparison.ids : undefined}
        edit={editQuestion}
        bottom={bottom}
        local={
          remote
            ? undefined
            : {
                turns: current,
                older: turns.filter((t) => !ids.has(t.id)),
                followUp,
                showAt: (y) => chatScroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: false }),
                reset: (fresh) => {
                  if (fresh) setChat({ enabled: memory.enabled, ids: new Set() })
                  clarify(undefined)
                  tell('')
                  top()
                },
                send: (value, dismissed) => {
                  // A new technique question isn't an answer to the previous clarification.
                  const next = groups(value)
                  const sameShot = !next.length || next.some((s) => groups(followUp?.text ?? '').includes(s))
                  if (followUp && (quiet(value) || (!beforeDrill(value) && sameShot && !languageControl(value))))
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
                    save={editTurn}
                    next={() => send(last.text)}
                    reveal={bottom}
                    pinned={last.lesson.id === 'bhReady' && focus === 'backhand' && !practice?.state.alternate}
                    pin={last.lesson.id === 'bhReady' && practice ? () => practice.toggleFocus('backhand', false, last.id) : undefined}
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
                          cue={showTurn ? undefined : activeLesson?.cue}
                        />
                        {showTurn && practice && (
                          <FocusButton
                            topic="backhand"
                            different={practice.state.alternate}
                            focus={practice.state.focus}
                            temporary={practice.temporary}
                            save={topic => practice.toggleFocus(topic, false, last.id)}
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
                        {!picture && <Label size={18}>{activeLesson.cue}</Label>}
                        <Label>{activeLesson.how}</Label>
                        <Label muted>{activeLesson.check}</Label>
                      </View>
                    )}
                    {last.lesson && (
                      <PracticeFooter
                        key={last.id}
                        turn={last}
                        day={day}
                        save={editTurn}
                        reveal={bottom}
                        reference={activeLesson && <CoachCard learning={learning} cardId={activeLesson.card} />}
                      />
                    )}
                  </>
                ),
              }
        }
      />
      {handoff && !switching && connection.loaded && (
        <PlanHandoff start={handoff} close={() => openHandoff(undefined)} memory={memory}
          sessions={sessions} write={notebook.write} readShot={notebook.readShot}
          left={learning.left} addShot={Platform.OS === 'web' && !draft ? row => {
            openHandoff(undefined)
            open(row)
            tell(shotHint)
          } : undefined}
          exchange={ledger} source={planSource} readSource={notebook.readPlanSource} />
      )}
      {!switching && connection.mode && (
        <CoachSettings
          connection={connection}
          guestWithSync={configured && owner === guest}
          onProfile={() => personal('profile')}
          onNote={() => go('随手记')}
          onChat={() => {
            setTech(false)
            go('教练')
          }}
        />
      )}
      {!switching && <Tabs page={page} go={(p) => p === '我的' ? personal('home') : go(p)} />}
      {success && <SaveCheck key={saved?.id} text={success} />}
    </SafeAreaView>
  )
}
