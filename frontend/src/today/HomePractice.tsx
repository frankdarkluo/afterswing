import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Animated,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native'
import { QuestionIcon } from './QuestionIcon'
import { CoachVisual, usePracticePlayback } from '../technique/PracticeMedia'
import { Replay } from '../technique/Replay'
import { TechniqueFilm } from '../technique/TechniqueFilm'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import Check from 'lucide-react-native/icons/check'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { SafeAreaView } from 'react-native-safe-area-context'
import { practiceTap } from '../ui/practiceTap'
import { useSheetAnimation, useTween } from '../ui/Motion'
import { mirrorCue, lessons as content } from '@afterswing/core/coaching/homeLessons.ts'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Pin from 'lucide-react-native/icons/pin'
import Play from 'lucide-react-native/icons/play'
import Shuffle from 'lucide-react-native/icons/shuffle'
import X from 'lucide-react-native/icons/x'
import { storage } from '../training/data/storage'
import { previewOnly } from '../ui/design'
import {
  changeQuestions,
  changeVisit,
  consumeRevisit,
  type homeRotation,
  openHome,
  sections,
  toggleHomeFocus,
  topics,
  type HomeState,
  type Section,
  type Topic,
  type Visit,
} from './home'
import { homeMedia } from './homeMedia'
import { drillRound, exercise, type Exercise } from './drills'
import { PracticeArt } from './PracticeCourt'
import { Button, Label, styles, useColors } from '../ui'
import { CourtText } from '../ui/Courtside'
import { Group, Row, SectionTitle } from '../ui/Sections'

const titles = { focus: '常见难点', drill: '场上练习', motion: '动作拆解' }

export function useHomePractice(owner: string) {
  const key = 'afterswing-home-' + owner
  const [state, set] = useState<HomeState>()
  // Only open a known lesson. A shared link never submits a coach question or changes the focus.
  const [lesson, study] = useState<Topic | undefined>(() => {
    if (typeof location === 'undefined') return
    const requested = new URLSearchParams(location.search).get('practice')
    return topics.find((topic) => topic === requested)
  })
  const [temporary, setTemporary] = useState(false)
  const pending = useRef(Promise.resolve())
  const mirrored = useRef<HomeState | undefined>(undefined)
  useEffect(() => {
    let live = true
    const read = previewOnly ? Promise.resolve(null) : storage.getItem(key)
    read
      .catch(() => {
        if (live) setTemporary(true)
        return null
      })
      .then((raw) => {
        if (!live) return
        const next = openHome(raw)
        if (previewOnly && new URLSearchParams(location.search).get('section') === 'drill')
          next.section = 'drill'
        set(next)
      })
    return () => {
      live = false
    }
  }, [key])
  // A second coach tab should see the receipt without overwriting this tab's home preferences.
  useEffect(() => {
    if (!state || previewOnly || temporary || Platform.OS !== 'web') return
    const sync = (e: StorageEvent) => {
      if (e.key !== key && e.key !== null) return
      const askedMethods = openHome(e.newValue).askedMethods
      if (state.askedMethods?.join() === askedMethods?.join()) return
      mirrored.current = { ...state, askedMethods }
      set(mirrored.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [state, key, temporary])
  useEffect(() => {
    if (!state || previewOnly || temporary || state === mirrored.current) return
    // Serialize fast taps on native, where SecureStore writes are asynchronous.
    pending.current = pending.current
      .then(() => storage.setItem(key, JSON.stringify(state)))
      .catch(() => setTemporary(true))
  }, [state, key, temporary])
  function toggleFocus(topic: Topic, alternate = false, sourceTurn?: string) {
    practiceTap()
    set((current) => current && toggleHomeFocus(current, topic, alternate, sourceTurn))
  }
  function updateVisit(pick: Exercise, visit: Visit) {
    practiceTap()
    set((current) => current && changeVisit(current, pick, visit))
  }
  return state && {
    state, set, lesson, study, toggleFocus, updateVisit, temporary: temporary || previewOnly,
    consumeRevisit: () => set(current => current && consumeRevisit(current, state)),
  }
}

type Practice = NonNullable<ReturnType<typeof useHomePractice>> & {
  rotation: ReturnType<typeof homeRotation>
  follow?: { topic: string; open: () => void; dismiss: () => void }
  left: boolean
  library: (id: string) => void
  record: (pick: Exercise) => void
}
export function HomePractice({
  state,
  rotation,
  follow,
  set,
  lesson,
  study,
  toggleFocus,
  temporary,
  left,
  library,
  record,
}: Practice) {
  const { section, pinned, focus } = state
  const [menu, showMenu] = useState(false)
  const menuButton = useRef<View>(null)
  const [all, browse] = useState(false)
  const [sample, preview] = useState<Topic>()
  const { first, questions, skip } = rotation
  const [deck, deal] = useState<Exercise[]>([])
  const [arrival, replay] = useTween(1)
  const current = deck[0] ?? first
  const topic = section === 'drill' ? current.topic : (sample ?? first.topic)
  function changeExercise() {
    practiceTap()
    replay(0)
    const next = { ...current, alternate: !current.alternate }
    deal([next, ...deck.slice(1).map((p) => (p.topic === current.topic ? current : p))])
  }
  function swap() {
    practiceTap()
    replay(0)
    if (follow) return follow.dismiss()
    if (section === 'focus') set(changeQuestions(state))
    else if (section === 'drill') {
      deal((deck.length > 1 ? deck : drillRound(current).filter((p) => p.topic !== skip)).slice(1))
    } else {
      const rest = topics.filter((t) => t !== topic && t !== skip)
      preview(rest[Math.floor(Math.random() * rest.length)])
    }
  }
  function saveFocus(key: Topic, alternate = false) {
    toggleFocus(key, alternate)
    preview(undefined)
    deal([])
    study(undefined)
    browse(false)
  }
  const c = useColors()
  function choose(next: Section) {
    practiceTap()
    follow?.dismiss()
    replay(0)
    preview(undefined)
    deal([])
    set({ ...state, section: next })
    showMenu(false)
  }
  return (
    <View>
      <SectionTitle actions={
        <View style={s.row}>
          {!menu && !follow && section === 'drill' && <SwitchDrill onPress={changeExercise} />}
          {!menu && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="换一换"
              style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.55, transform: [{ scale: 0.94 }] }]}
              onPress={swap}
            >
              <Shuffle color={c.muted} size={18} strokeWidth={1.8} />
            </Pressable>
          )}
          <Pressable
            ref={menuButton}
            accessibilityRole="button"
            accessibilityLabel={menu ? '关闭选择' : '选择首页内容'}
            aria-expanded={menu}
            style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.55 }]}
            onPress={() => {
              // The menu unmounts the exercise, possibly midway through a swap.
              arrival.setValue(1)
              showMenu(!menu)
            }}
          >
            {menu ? <X color={c.muted} size={20} /> : <Ellipsis color={c.muted} size={22} />}
          </Pressable>
        </View>
      }>
        {menu ? '首页内容' : follow ? '接着上次' : titles[section]}
      </SectionTitle>
      <Group contentStyle={!menu && !follow && section !== 'focus' ? { paddingVertical: 10 } : undefined}>
        {menu ? (
          <>
            {sections.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                aria-selected={section === item}
                onPress={() => choose(item)}
                style={[s.option, { borderColor: c.line }]}
              >
                <Label>{titles[item]}</Label>
                {pinned === item && <Pin color={c.muted} size={15} />}
                <View style={{ flex: 1 }} />
                {section === item && <Check color={c.accent} size={20} />}
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [s.option, { borderColor: c.line, justifyContent: 'space-between', opacity: pressed ? 0.6 : 1 }]}
              onPress={() => {
                practiceTap()
                // The directory row unmounts, so give the modal a stable focus target to restore.
                menuButton.current?.focus()
                showMenu(false)
                browse(true)
              }}
            >
              <Label>练习目录</Label>
              <ChevronRight size={18} color={c.muted} />
            </Pressable>
            {!temporary && !follow && (
              <Pressable
                accessibilityRole="button"
                style={s.action}
                onPress={() => {
                  set({ ...state, pinned: pinned === section ? undefined : section })
                  showMenu(false)
                }}
              >
                {pinned === section ? (
                  <Shuffle color={c.accent} size={17} />
                ) : (
                  <Pin color={c.accent} size={17} />
                )}
                <Label muted size={15}>
                  {pinned === section ? '恢复随机展示' : '固定当前栏目'}
                </Label>
              </Pressable>
            )}
          </>
        ) : follow ? (
          <Row title={`今天怎么练${follow.topic}？`} hint="填入教练对话，发送前可修改"
            icon={<MessageCircle color={c.accent} size={20} />} onPress={follow.open} />
        ) : (
          <Animated.View testID="home-practice" style={{
            opacity: arrival.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
            transform: [{ translateY: arrival.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
          }}>
            {section === 'focus' ? (
              <Questions items={questions} focus={focus} select={study} />
            ) : section === 'drill' ? (
              <Drill
                pick={current}
                left={left}
                open={() => {
                  practiceTap()
                  study(topic)
                }}
              />
            ) : (
              <Motion key={topic} topic={topic} left={left} standalone />
            )}
          </Animated.View>
        )}
      </Group>
      {(all || lesson) && (
        <StudySheet
          alternate={
            section === 'drill' && lesson === current.topic
              ? current.alternate
              : lesson === focus && !!state.alternate
          }
          focusedAlternate={state.alternate}
          topic={lesson}
          left={left}
          focus={focus}
          temporary={temporary}
          select={study}
          save={saveFocus}
          record={record}
          close={() => {
            study(undefined)
            browse(false)
          }}
          back={all && lesson ? () => study(undefined) : undefined}
          library={(id) => {
            study(undefined)
            browse(false)
            library(id)
          }}
        />
      )}
    </View>
  )
}

type QuestionsProps = { items: Topic[]; focus?: Topic; select: (t: Topic) => void }
function Questions({ items, focus, select }: QuestionsProps) {
  const c = useColors()
  return items.map((key, i) => (
    <Row
      key={key}
      title={content[key].question}
      hint="查看动作分解和练习"
      divider={i > 0}
      illustration={<QuestionIcon topic={key} />}
      accessory={focus === key ? <CircleCheck size={20} color={c.on} fill={c.accent} /> : undefined}
      onPress={() => select(key)}
    />
  ))
}

type SheetProps = Omit<QuestionsProps, 'items'> & {
  topic?: Topic
  alternate?: boolean
  record?: (pick: Exercise) => void
  left: boolean
  temporary: boolean
  save: (topic: Topic, alternate?: boolean) => void
  focusedAlternate?: boolean
  library: (id: string) => void
  close: () => void
  back?: () => void
}
export function StudySheet({
  topic,
  focusedAlternate = false,
  alternate = false,
  record,
  left,
  focus,
  temporary,
  select,
  save,
  library,
  close,
  back,
}: SheetProps) {
  const animation = useSheetAnimation('fade')
  const [other, change] = useState(alternate)
  useEffect(() => change(alternate), [topic, alternate])
  const drill = topic && exercise({ topic, alternate: other })
  const c = useColors()
  const item = topic && content[topic]
  const title = item?.question ?? '练习目录'
  const opener = useRef<HTMLElement | null>(null)
  const backButton = useRef<View>(null)
  // Both views share one sheet. The browser cannot restore focus to a hidden row.
  useLayoutEffect(() => {
    if (!opener.current) return
    if (topic) backButton.current?.focus()
    else {
      opener.current.focus({ preventScroll: true })
      opener.current = null
    }
  }, [topic])
  return (
    <Modal transparent animationType={animation} accessibilityLabel={title} onRequestClose={back ?? close}>
      <View style={{ flex: 1, backgroundColor: 'rgba(9,24,17,0.38)', justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <SafeAreaView
          edges={['bottom']}
          style={[styles.sheetTop, {
            width: '100%',
            maxWidth: 560,
            maxHeight: '94%',
            backgroundColor: c.paper,
            alignSelf: 'center',
            borderColor: c.line,
            borderTopWidth: 1,
            paddingHorizontal: 16,
          }]}
        >
          <View style={[s.row, { minHeight: 56, paddingVertical: 5 }]}>
            {back && (
              <Pressable
                ref={backButton}
                accessibilityRole="button"
                accessibilityLabel="返回练习目录"
                onPress={back}
                style={[styles.iconButton, { alignItems: 'flex-start' }]}
              >
                <ArrowLeft size={19} color={c.accent} />
              </Pressable>
            )}
            <View style={{ flex: 1 }}>
              <Label pageTitle size={21} balance>{title}</Label>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭学习页"
              style={styles.iconButton}
              onPress={close}
            >
              <X color={c.muted} size={22} />
            </Pressable>
          </View>
          {(back || !topic) && (
            <ScrollView
              style={{ display: topic ? 'none' : 'flex' }}
              contentContainerStyle={{ paddingBottom: 18 }}
            >
              <Group plain><Questions items={topics} focus={focus} select={key => {
                if (Platform.OS === 'web' && document.activeElement instanceof HTMLElement) opener.current = document.activeElement
                select(key)
              }} /></Group>
            </ScrollView>
          )}
          {topic && item && drill && (
            <>
              <ScrollView key={topic} contentContainerStyle={{ gap: 6, paddingBottom: 4 }}>
                {topic === 'backhand' ? (
                  <CoachVisual kind="bhReady" left={left} hideDrill={other} />
                ) : (
                  <>
                    <Label size={15} balance>{item.question.includes(item.name) ? '' : `${item.name} · `}{item.cue}</Label>
                    <Motion topic={topic} left={left} />
                  </>
                )}
                {(topic !== 'backhand' || other) && (
                  <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 10, gap: 4 }}>
                    <View style={styles.row}>
                      <CourtText strong size={17}>{drill.drill}</CourtText>
                      <Label size={15} muted>{drill.count}</Label>
                    </View>
                    <Label size={15} balance>{drill.instruction}</Label>
                  </View>
                )}
                <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                  <SwitchDrill
                    onPress={() => {
                      practiceTap()
                      change(!other)
                    }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="看相关技术卡"
                    style={s.action}
                    onPress={() => library(item.card)}
                  >
                    <Label muted size={15}>
                      看技术卡
                    </Label>
                    <ChevronRight color={c.accent} size={17} />
                  </Pressable>
                </View>
              </ScrollView>
              <View style={[s.row, { flexWrap: 'wrap', gap: 8, justifyContent: 'space-evenly', borderTopWidth: 1, borderColor: c.line,
                paddingBottom: 12, paddingTop: 8 }]}>
                {record && (
                  <Button
                    title="记录练习"
                    label="记下这次练习"
                    onPress={() => {
                      close()
                      record({ topic, alternate: other })
                    }}
                  />
                )}
                <FocusButton
                  topic={topic}
                  focus={focus}
                  different={focusedAlternate !== other}
                  temporary={temporary}
                  save={(t) => save(t, other)}
                />
              </View>
            </>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  )
}

export function FocusButton({
  topic,
  different = false,
  focus,
  temporary,
  save,
}: Pick<SheetProps, 'focus' | 'temporary' | 'save'> & { topic: Topic; different?: boolean }) {
  return (
    <View style={{ gap: 6, minWidth: 138, alignSelf: 'center' }}>
      {temporary && (
        <Label size={14} muted>
          仅本次保留
        </Label>
      )}
      <Button
        title={focus === topic && !different ? '取消下次重点' : focus ? '改为下次重点' : '记作下次重点'}
        primary
        onPress={() => save(topic)}
      />
    </View>
  )
}

function SwitchDrill({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
      onPress={onPress}
    >
      <Label muted size={15}>
        换个练法
      </Label>
    </Pressable>
  )
}

function Drill({
  pick,
  left,
  open,
}: {
  pick: Exercise
  left: boolean
  open: () => void
}) {
  const c = useColors()
  const item = exercise(pick)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.drill}
      accessibilityHint={`${content[pick.topic].name}，${item.count}。${item.instruction} 查看动作拆解`}
      style={({ pressed }) => [
        s.row,
        {
          gap: 10,
          minHeight: 118,
          opacity: pressed ? 0.72 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
      onPress={open}
    >
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[s.row, { gap: 4 }]}>
          <View style={{ flexShrink: 1 }}><Label size={19}>{item.drill}</Label></View>
          <ChevronRight color={c.accent} size={17} />
        </View>
        <Label size={14} muted>
          {content[pick.topic].name} · {item.count}
        </Label>
        <Label size={15}>{item.instruction}</Label>
      </View>
      <View style={{ width: '28%', maxWidth: 92 }}>
        <PracticeArt pick={pick} left={left} />
      </View>
    </Pressable>
  )
}

function Motion({ topic, left, standalone }: { topic: Topic; left: boolean; standalone?: boolean }) {
  const c = useColors()
  const [phase, select] = useState(1)
  const { playing, slow, setSlow, trigger, toggle } = usePracticePlayback()
  const { frames, video, steps } = homeMedia(topic, useColorScheme() === 'dark')
  const item = content[topic]
  if (playing && Platform.OS === 'web' && typeof video === 'string') return (
    <>
      {standalone && <CourtText strong size={17}>{item.name}</CourtText>}
      <TechniqueFilm source={video} left={left} replay={{ slow, setSlow, back: toggle }} />
    </>
  )
  return (
    <>
      {playing ? (
        <Replay source={video} left={left} slow={slow} />
      ) : (
        <View style={[s.row, { alignItems: 'stretch' }]}>
          {steps.map(([name], i) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={left ? mirrorCue(name) : name}
              aria-pressed={Platform.OS === 'web' ? i === phase : undefined}
              accessibilityState={Platform.OS === 'web' ? undefined : { selected: i === phase }}
              onPress={() => {
                practiceTap()
                select(i)
              }}
              style={{ flex: 1, alignItems: 'center', paddingBottom: 5, borderBottomWidth: 2,
                borderColor: i === phase ? c.accent : 'transparent' }}
            >
              <Image
                source={frames[i]}
                resizeMode="contain"
                style={{
                  width: '100%',
                  aspectRatio: 1,
                  opacity: i === phase ? 1 : 0.58,
                  transform: [{ scaleX: left ? -1 : 1 }],
                }}
              />
              <Label muted={i !== phase} size={14}>
                {left ? mirrorCue(name) : name}
              </Label>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {standalone && <CourtText strong size={17}>{item.name}</CourtText>}
          {!playing && <Label size={15} balance>{left ? mirrorCue(steps[phase][1]) : steps[phase][1]}</Label>}
        </View>
        {playing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={slow ? '恢复原速' : '半速播放'}
            style={s.action}
            onPress={() => setSlow(!slow)}
          >
            <Label muted size={14}>
              {slow ? '恢复原速' : '半速播放'}
            </Label>
          </Pressable>
        )}
        <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={playing ? '返回分解' : '看完整动作'}
          style={s.action} onPress={toggle}>
          {playing ? <ArrowLeft size={16} color={c.accent} /> : <Play size={16} color={c.accent} />}
          <Label muted size={14}>
            {playing ? '返回分解' : '播放'}
          </Label>
        </Pressable>
      </View>
    </>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 44, minHeight: 44, alignSelf: 'flex-start' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 52,
    borderBottomWidth: 1,
  },
})
