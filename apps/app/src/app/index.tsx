import { useCallback, useMemo, useEffect, useRef, useState } from 'react'
import { Modal, Platform, Image, useColorScheme, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import {
  personalModel,
  practiceContext,
  methodKey,
  type StrategyMemory,
  summarize,
  weeklyRates,
  strokes,
  type Training,
} from '@afterswing/core'
import { advise, applyFeedback, quiet } from '../../../../journal/coach.mjs'
import { StrategyCard, StrategyDetail } from '../Strategy'
import { CoachSettings, ModelButton, useCoachConnection } from '../coach/Settings'
import { CoachCard, Conversation } from '../coach/Conversation'
import { PracticeReply } from '../coach/PracticeReply'
import { lessonFor, publicCards as cards, shortlist } from '../coach/library'
import { prompts } from '../coach/starters'
import { Account } from '../Account'
import { guest } from '../data/replica'
import { selectedOwner, watchLinks } from '../data/cloud'
import { useNotebook, StaleEdit } from '../data/useNotebook'
import type { Entry, Turn, Profile } from '../data/types'
import { Button, Choices, Field, Label, styles, useColors } from '../ui'
import { ChooseVideo } from '../VideoInput'
import { concern, noteFields, noteTopics } from '../note'
import { Editor } from '../Editor'

import { Brand, Tabs, Line, type Page } from '../Ledger'
import { coachDesign, designRoot, previewOnly } from '../design'
import { FocusButton, HomePractice, StudySheet, useHomePractice } from '../HomePractice'
import { CoachVisual } from '../PracticeMedia'
import { pictureFor } from '../teaching'
import { lessons } from '../homeLessons'
import { homeMedia } from '../homeMedia'
import { CalendarReview } from '../CalendarReview'
import type { Exercise } from '../drills'
import { mirrorCue, Technique } from '../Technique'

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
  size = 214,
  backhand = false,
  left = false,
}: {
  size?: number
  backhand?: boolean
  left?: boolean
}) {
  const dark = useColorScheme() === 'dark'
  const poses = backhand
    ? homeMedia('backhand', dark).frames
    : Platform.OS === 'web'
      ? ['backswing', 'forward', 'contact'].map((phase) => ({
          uri: designRoot + 'flat/fh.topspin-' + phase + (dark ? '-dark' : '-light') + '.png',
        }))
      : dark
        ? [
            require('../../../../docs/design/v3/flat/fh.topspin-backswing-dark.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-forward-dark.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-contact-dark.png'),
          ]
        : [
            require('../../../../docs/design/v3/flat/fh.topspin-backswing-light.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-forward-light.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-contact-light.png'),
          ]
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
  const now = new Date()
  const today = (now.getDay() + 6) % 7
  const days = Array.from({ length: 7 }, (_, i) =>
    day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - today)),
  )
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
          const width = i === today ? 16 : count ? Math.min(17, 9 + count * 2) : 5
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
                    backgroundColor: i === today ? c.ball : count ? c.accent : c.line,
                    borderWidth: i === today ? 1 : 0,
                    borderColor: c.ink,
                  }}
                />
              </View>
              <Label size={14} muted={i !== today}>
                {'一二三四五六日'[i]}
              </Label>
            </View>
          )
        })}
      </View>
    </View>
  )
}
function Preferences({
  profile,
  turns,
  effective,
  open,
  save,
}: {
  profile?: Profile
  turns: Turn[]
  effective?: StrategyMemory
  open: () => void
  save: (p: Profile) => void
}) {
  const c = useColors()
  const [editing, setEditing] = useState(false)
  const [goal, setGoal] = useState(profile?.goal ?? '')
  const [ntrp, setNtrp] = useState(profile?.ntrp ?? '')
  const [years, setYears] = useState(profile?.years ?? '')
  const [hand, setHand] = useState(profile?.hand)
  const [backhand, setBackhand] = useState(profile?.backhand)
  const [hasCoach, setHasCoach] = useState(profile?.hasCoach ?? false)
  const [coachNote, setCoachNote] = useState(profile?.coachNote ?? '')

  const [guide, read] = useState(false)
  const metadata =
    [
      profile?.ntrp && `NTRP ${profile.ntrp}`,
      profile?.years && `球龄 ${profile.years} 年`,
      profile?.hand,
      profile?.backhand,
    ]
      .filter(Boolean)
      .join(' · ') || '基础资料待补充'
  // Only surface model state that has a concrete interaction behind it.
  const practicing = [...turns]
    .reverse()
    .find((turn) => turn.lesson && !turn.rejected && (!turn.result || turn.result === '还不确定'))
  return (
    <>
      <View style={{ borderTopWidth: 1, borderColor: c.line, gap: 8, paddingTop: 12 }}>
        <Label muted size={14}>
          {metadata}
        </Label>
        <View style={[styles.line, { borderColor: c.line }]}>
          <Label muted size={14}>
            当前目标
          </Label>
          <Label size={profile?.goal ? 21 : 16}>{profile?.goal || '还没有设置目标'}</Label>
        </View>
        {practicing?.lesson && (
          <View style={[styles.line, { borderColor: c.line }]}>
            <Label muted size={14}>
              最近在练
            </Label>
            <Label>{practicing.lesson.cue}</Label>
          </View>
        )}
        {effective && !editing && <StrategyCard strategy={effective} open={open} />}
        {profile?.hasCoach && profile.coachNote ? (
          <View style={[styles.line, { borderColor: c.line }]}>
            <Label muted size={14}>
              固定教练
            </Label>
            <Label>{profile.coachNote}</Label>
          </View>
        ) : null}
        <Button title={editing ? '收起编辑' : '编辑资料'} onPress={() => setEditing(!editing)} />
      </View>
      {editing && (
        <>
          <Field label="NTRP" value={ntrp} onChangeText={setNtrp} />
          <Field label="球龄（年）" value={years} onChangeText={setYears} />
          <Label>持拍手</Label>
          <Choices options={['左手', '右手'] as const} value={hand} onChange={setHand} />
          <Label>反拍技术</Label>
          <Choices options={['单反', '双反'] as const} value={backhand} onChange={setBackhand} />
          <Field label="当前目标" value={goal} onChangeText={setGoal} />
          <Label>是否有固定教练</Label>
          <Choices
            options={['有', '没有'] as const}
            value={hasCoach ? '有' : '没有'}
            onChange={(value) => setHasCoach(value === '有')}
          />
          {hasCoach && <Field label="教练当前要求（可选）" value={coachNote} onChangeText={setCoachNote} />}
          <Button
            primary
            title="保存资料"
            onPress={() => {
              save({
                id: 'profile',
                type: 'profile',
                condition: profile?.condition,
                goal,
                ntrp: ntrp || undefined,
                years: years || undefined,
                hand,
                backhand,
                hasCoach,
                coachNote: hasCoach && coachNote ? coachNote : undefined,
              })
              setEditing(false)
            }}
          />
        </>
      )}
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

function Reflection({ turn, save }: { turn: Turn; save: (value: Turn) => void }) {
  const [note, setNote] = useState(turn.reflection ?? '')
  return (
    <View style={styles.stack}>
      <Label muted>试过之后，感觉怎么样？</Label>
      <View style={styles.row}>
        {(['有帮助', '没帮助', '还不确定', '没做'] as const).map((result) => (
          <Button
            key={result}
            title={result}
            active={turn.result === result}
            onPress={() => save({ ...turn, result, respondedOn: day(), reflection: note })}
          />
        ))}
      </View>
      {turn.result && (
        <>
          <Field label="补一句感受（选填）" value={note} onChangeText={setNote} />
          {note !== (turn.reflection ?? '') && (
            <Button title="保存感受" onPress={() => save({ ...turn, reflection: note })} />
          )}
        </>
      )}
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
    if (remote) clarify(undefined)
  }, [remote])
  const [message, tell] = useState('')
  const [confirm, setConfirm] = useState(false)
  const saving = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const sessions = entries
    .filter((e): e is Training => 'blocks' in e)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
  const profile = entries.find((e): e is Profile => 'type' in e && e.type === 'profile')
  const turns: Turn[] = applyFeedback(entries.filter((t) => 'type' in t && t.type === 'coach'))
  const model = useMemo(() => personalModel(entries), [entries])
  const [selection, inspect] = useState<string>()
  const effective = model.strategies[0]
  const detail = effective && selection === JSON.stringify(effective) ? effective : undefined
  const paused = new Set(model.history.map(methodKey))
  for (const strategy of model.strategies) paused.delete(methodKey(strategy))
  const hidden = new Set(model.responses.filter((r) => paused.has(methodKey(r))).map((r) => r.ref))
  const last = turns.at(-1)
  const activeLesson =
    last?.lesson && !hidden.has(last.id) && !last.rejected && last.result !== '没帮助'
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
    if (saving.current) return
    saving.current = true
    try {
      const id = data?.id ?? draft!.id
      await write(id, data, page === '＋' ? original.current : entries.find((e) => e.id === id))

      if (page === '＋') {
        setDraft(undefined)
        setClip(undefined)
      }
      const coachTurn = page === '教练' && data && 'type' in data && data.type === 'coach'
      if (coachTurn && data.id !== last?.id) {
        // Choosing another drill or a quick answer must not discard an unrelated draft.
        ask((draft) => {
          const submitted = followUp ? `${followUp.text} · ${draft.trim()}` : draft.trim()
          return submitted === data.text ? '' : draft
        })
      }
      if (coachDesign && coachTurn && data.id === last?.id) tell('')
      else go(dest)
      if (data && 'blocks' in data) {
        showSaved(data)
        if (page === '教练') ask('')
      }
      if (!coachDesign || dest !== '教练')
        tell(notice ?? (data ? (previewOnly ? '体验记录，刷新后清空' : '已保存在本机') : '已删除'))
    } catch (error) {
      tell(
        error instanceof StaleEdit
          ? '记录有其他更新，未覆盖。请保留当前文字，查看最新记录或“我的”中的冲突。'
          : '保存失败。请检查本机存储后重试。',
      )
      top()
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
    const response = advise(input, entries, profile, undefined, {
      model,
      practiceContext,
      lookup: (q: string) => shortlist(cards, [], q)[0],
    }) as Turn
    if (response.reference && profile?.hand === '左手') response.reply = mirrorCue(response.reply)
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
        ]}
      >
        {detail || page === '日历' ? null : page === '教练' ? (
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
        {previewOnly && !message && !(calendarSample && page === '日历') && !(coachDesign && page === '教练') && (
          <Label size={14} muted>
            临时体验 · 刷新后清空
          </Label>
        )}
        {message && (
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
              <Button primary title={draft ? '继续记录' : '记今天'} onPress={() => go('＋')} />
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
                    <Motion size={100} backhand={!!cue && showTurn} left={profile?.hand === '左手'} />
                  </View>
                )}
                <Label size={19}>最近记录</Label>
                <Records rows={sessions.slice(0, 4)} open={open} />
                {!!sessions.length && <Week sessions={sessions} />}
                {videoRow}
              </>
            )}
            {practice && (
              <HomePractice {...practice} record={record} library={library} left={profile?.hand === '左手'} />
            )}
          </>
        )}
        {draft && (
          <View style={{ display: page === '＋' ? 'flex' : 'none', gap: 12 }}>
            <Editor
              left={profile?.hand === '左手'}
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
            left={profile?.hand === '左手'}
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
              left={profile?.hand === '左手'}
              sampleOnOpen={calendarSample}
              emptyAction={<Button primary title={draft ? '继续记录' : '记今天'} onPress={() => go('＋')} />}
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
            model={model}
            visible={!tech}
            learning={learning}
            key={remote ? connection.session : 'local'}
            connection={connection}
            text={question}
            edit={ask}
            bottom={bottom}
            local={
              remote
                ? undefined
                : {
                    turns,
                    followUp,
                    showAt: (y) => scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: false }),
                    reset: () => {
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
                              left={profile?.hand === '左手'}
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
                          <Label muted>已记下，先放下这个练习。</Label>
                        ) : (
                          <Label>{last.reply}</Label>
                        )}
                        {last.lesson && activeLesson && (
                          <>
                            {!showTurn && (
                              <View style={{ gap: 7 }}>
                                <Label>{last.lesson.cue}</Label>
                                <Label>{last.lesson.how}</Label>
                                <Label muted>{last.lesson.check}</Label>
                              </View>
                            )}
                            <View>
                              <Label muted>待验证 · {last.lesson.guess}</Label>
                              <CoachCard learning={learning} cardId={last.lesson.card} />
                            </View>
                          </>
                        )}
                        {last.lesson && !last.rejected && (
                          <Reflection key={last.id} turn={last} save={(value) => persist(value, '教练')} />
                        )}
                        {last.lesson && (
                          <Button
                            title={last.rejected ? '撤销否定' : '这个猜想不对'}
                            onPress={() =>
                              persist({ ...last, rejected: !last.rejected, correctedOn: day() }, '教练')
                            }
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
            back={() => go('我的')}
            save={(choice) => {
              const anchor = entries.find(
                (e): e is Turn => 'type' in e && e.type === 'coach' && e.id === detail.refs.at(-1),
              )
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
          <>
            <Preferences
              key={JSON.stringify(profile)}
              profile={profile}
              turns={turns.filter((t) => !hidden.has(t.id))}
              effective={effective}
              open={() => {
                tell('')
                inspect(JSON.stringify(effective))
                top()
              }}
              save={(data) => persist(data, '我的')}
            />

            <Label muted>
              {previewOnly
                ? '体验记录会在刷新时清空。'
                : owner === guest
                  ? '当前仅保存在此设备，尚未同步。'
                  : '已打开账号笔记，保存优先写入本机。'}
            </Label>
            {!previewOnly && connection.loaded && (
              <View>
                <Label size={20}>设置</Label>
                <Line
                  title="教练 API 设置"
                  detail={remote ? '已连接' : connection.config ? '已停用' : '本地教练'}
                  onPress={() => connection.show('edit')}
                />
              </View>
            )}
            <Account notebook={notebook} owner={owner} switchTo={switchTo} editing={!!draft} />
          </>
        )}
      </ScrollView>
      {connection.mode && (
        <CoachSettings
          connection={connection}
          onChat={() => {
            setTech(false)
            go('教练')
          }}
        />
      )}
      <Tabs page={page} go={(p) => (p === '＋' ? setMenu(true) : go(p))} />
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
