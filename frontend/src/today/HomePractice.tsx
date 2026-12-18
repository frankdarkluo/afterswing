import { useEffect, useRef, useState } from 'react'
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native'
import { QuestionIcon } from './QuestionIcon'
import { CoachVisual } from '../technique/PracticeMedia'
import { Replay } from '../technique/Replay'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import Check from 'lucide-react-native/icons/check'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { SafeAreaView } from 'react-native-safe-area-context'
import { strokes } from '@afterswing/core'
import { practiceTap } from '../ui/practiceTap'
import { TechniqueGlyph } from '../technique/TechniqueGlyph'
import { mirrorCue, lessons as content } from '@afterswing/core/coaching/homeLessons.ts'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Pin from 'lucide-react-native/icons/pin'
import Play from 'lucide-react-native/icons/play'
import Shuffle from 'lucide-react-native/icons/shuffle'
import X from 'lucide-react-native/icons/x'
import { storage } from '../training/data/storage'
import { previewOnly } from '../ui/design'
import {
  batchSize,
  changeQuestions,
  openHome,
  sections,
  topics,
  type HomeState,
  type Section,
  type Topic,
} from './home'
import { homeMedia } from './homeMedia'
import { drillRound, exercise, type Exercise } from './drills'
import { PracticeArt } from './PracticeCourt'
import { Button, font, Label, useColors } from '../ui'

const titles = { focus: '下次想练什么？', drill: '上场试一试', motion: '动作拆解' }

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
  useEffect(() => {
    if (!state || previewOnly || temporary) return
    // Serialize fast taps on native, where SecureStore writes are asynchronous.
    pending.current = pending.current
      .then(() => storage.setItem(key, JSON.stringify(state)))
      .catch(() => setTemporary(true))
  }, [state, key, temporary])
  function toggleFocus(topic: Topic, alternate = false) {
    practiceTap()
    set((current) => {
      if (!current) return current
      const clear = current.focus === topic && !!current.alternate === alternate
      return { ...current, focus: clear ? undefined : topic, alternate: !clear && alternate }
    })
  }
  return state && { state, set, lesson, study, toggleFocus, temporary: temporary || previewOnly }
}

type Practice = NonNullable<ReturnType<typeof useHomePractice>> & {
  left: boolean
  library: (id: string) => void
  record: (pick: Exercise) => void
}
export function HomePractice({
  state,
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
  const [all, browse] = useState(false)
  const [sample, preview] = useState<Topic>()
  const initial = focus ?? (state.remaining ?? topics)[0]
  const [deck, deal] = useState<Exercise[]>([])
  const current = deck[0] ?? { topic: initial, alternate: !!state.alternate }
  const topic = section === 'drill' ? current.topic : (sample ?? initial)
  function changeExercise() {
    practiceTap()
    const next = { ...current, alternate: !current.alternate }
    deal([next, ...deck.slice(1).map((p) => (p.topic === current.topic ? current : p))])
  }
  function swap() {
    practiceTap()
    if (section === 'focus') set(changeQuestions(state))
    else if (section === 'drill') {
      deal((deck.length > 1 ? deck : drillRound(current)).slice(1))
    } else {
      const rest = topics.filter((t) => t !== topic)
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
    preview(undefined)
    deal([])
    set({ ...state, section: next })
    showMenu(false)
  }
  return (
    <View style={{ gap: 4 }}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Label size={22}>{menu ? '首页内容' : titles[section]}</Label>
        </View>
        {!menu && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="换一换"
            style={({ pressed }) => [s.action, pressed && { opacity: 0.55, transform: [{ scale: 0.94 }] }]}
            onPress={swap}
          >
            <Shuffle color={c.accent} size={16} />
            <Label muted size={14}>
              换一换
            </Label>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={menu ? '关闭选择' : '选择首页内容'}
          aria-expanded={menu}
          style={s.more}
          onPress={() => showMenu(!menu)}
        >
          {menu ? <X color={c.ink} size={20} /> : <Ellipsis color={c.ink} size={22} />}
        </Pressable>
      </View>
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
          {!temporary && (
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
      ) : (
        <>
          <View style={[s.row, { justifyContent: 'space-between', gap: 6 }]}>
            {focus ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'下次重点 · ' + content[focus].goal}
                style={[s.reminder, { flex: 1 }]}
                onPress={() => {
                  practiceTap()
                  study(focus)
                }}
              >
                <CircleCheck color={c.accent} size={16} />
                <View style={{ flex: 1 }}>
                  <Label muted size={14}>
                    下次重点 · {content[focus].goal}
                  </Label>
                </View>
              </Pressable>
            ) : (
              <Label muted size={14}>
                {section === 'focus' ? '点开一题，看看怎么练。' : content[topic].goal}
              </Label>
            )}
            <Pressable
              accessibilityRole="button"
              style={s.reminder}
              onPress={() => {
                practiceTap()
                browse(true)
              }}
            >
              <Label muted size={14}>
                全部 {topics.length} 题
              </Label>
              <ChevronRight size={15} color={c.muted} />
            </Pressable>
          </View>
          {section === 'focus' ? (
            <Questions items={(state.remaining ?? topics).slice(0, batchSize)} focus={focus} select={study} />
          ) : section === 'drill' ? (
            <Drill
              pick={current}
              change={changeExercise}
              left={left}
              open={() => {
                practiceTap()
                study(topic)
              }}
            />
          ) : (
            <Motion key={topic} topic={topic} left={left} />
          )}
        </>
      )}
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
  const compact = useWindowDimensions().width < 368
  return (
    <View>
      {items.map((key) => {
        const item = content[key]
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={item.question}
            accessibilityHint="查看动作分解和练习"
            onPress={() => {
              practiceTap()
              select(key)
            }}
            style={({ pressed }) => [
              s.option,
              {
                minHeight: 66,
                gap: compact ? 8 : 14,
                paddingHorizontal: compact ? 0 : 6,
                borderColor: c.line,
                backgroundColor: pressed ? c.soft : undefined,
                transform: [{ scale: pressed ? 0.975 : 1 }],
              },
            ]}
          >
            {({ pressed }) => (
              <>
                <View
                  style={{
                    width: compact ? 50 : 60,
                    alignItems: 'center',
                    justifyContent: 'center',
                    transform: [{ scale: pressed ? 0.88 : 1 }],
                  }}
                >
                  <QuestionIcon topic={key} compact={compact} />
                </View>
                <View style={{ flex: 1, paddingVertical: 10 }}>
                  <Text
                    style={{
                      fontFamily: font(),
                      fontSize: compact ? 16 : 18,
                      lineHeight: 24,
                      fontWeight: '700',
                      color: c.ink,
                    }}
                  >
                    {item.question}
                  </Text>
                </View>
                {focus === key ? (
                  <CircleCheck size={20} color={c.on} fill={c.accent} />
                ) : (
                  <ChevronRight color={c.muted} size={19} />
                )}
              </>
            )}
          </Pressable>
        )
      })}
    </View>
  )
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
  const [other, change] = useState(alternate)
  useEffect(() => change(alternate), [topic, alternate])
  const drill = topic && exercise({ topic, alternate: other })
  const c = useColors()
  const item = topic && content[topic]
  const category = item?.card.split('-')[0]
  return (
    <Modal transparent animationType="fade" onRequestClose={back ?? close}>
      <View style={{ flex: 1, backgroundColor: 'rgba(9,24,17,0.38)', justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <SafeAreaView
          edges={['bottom']}
          style={{
            width: '100%',
            maxWidth: 560,
            maxHeight: '94%',
            backgroundColor: c.paper,
            alignSelf: 'center',
            borderColor: c.line,
            borderTopWidth: 1,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingHorizontal: 22,
          }}
        >
          <View style={[s.row, { minHeight: 64, justifyContent: 'space-between' }]}>
            {back ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="返回全部问题"
                onPress={back}
                style={s.action}
              >
                <ArrowLeft size={19} color={c.accent} />
                <Label muted size={15}>
                  全部问题
                </Label>
              </Pressable>
            ) : null}
            {category ? (
              <View style={[s.row, { gap: 6 }]}>
                <TechniqueGlyph category={category} size={42} />
                <Label muted size={15}>
                  {strokes[category].name}
                </Label>
              </View>
            ) : (
              <Label size={22}>下次想练什么？</Label>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭学习页"
              style={s.more}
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
              <Questions items={topics} select={select} focus={focus} />
            </ScrollView>
          )}
          {topic && item && drill && (
            <>
              <ScrollView key={topic} contentContainerStyle={{ gap: 9, paddingBottom: 8 }}>
                <Label size={24}>{item.question}</Label>
                {topic === 'backhand' ? (
                  <CoachVisual kind="bhReady" left={left} hideDrill={other} />
                ) : (
                  <>
                    <Label>{item.cue}</Label>
                    <Motion topic={topic} left={left} />
                  </>
                )}
                {(topic !== 'backhand' || other) && (
                  <View
                    style={{ borderTopWidth: 1, borderColor: c.line, marginTop: 6, paddingTop: 14, gap: 7 }}
                  >
                    <View style={[s.row, { gap: 10, flexWrap: 'wrap' }]}>
                      <Label size={19}>{drill.drill}</Label>
                      <Label size={15} muted>
                        {drill.count}
                      </Label>
                    </View>
                    <Label>{drill.instruction}</Label>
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
                      看相关技术卡
                    </Label>
                    <ChevronRight color={c.accent} size={17} />
                  </Pressable>
                </View>
                {record && (
                  <Button
                    title="记下这次练习"
                    onPress={() => {
                      close()
                      record({ topic, alternate: other })
                    }}
                  />
                )}
              </ScrollView>
              <View style={{ paddingBottom: 18, paddingTop: 8 }}>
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
    <View style={{ gap: 6 }}>
      {temporary && (
        <Label size={14} muted>
          只在本次体验中保留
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
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
      onPress={onPress}
    >
      <Shuffle size={15} color={c.accent} />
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
  change,
}: {
  pick: Exercise
  left: boolean
  open: () => void
  change: () => void
}) {
  const c = useColors()
  const item = exercise(pick)
  return (
    <View style={{ gap: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.drill}
        style={({ pressed }) => [
          s.row,
          {
            gap: 10,
            minHeight: 182,
            opacity: pressed ? 0.72 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          },
        ]}
        onPress={open}
      >
        <View style={{ flex: 1, gap: 8 }}>
          <Label size={23}>{item.drill}</Label>
          <Label size={15} muted>
            {content[pick.topic].name} · {item.count}
          </Label>
          <Label size={15}>{item.instruction}</Label>
        </View>
        <View style={{ width: '34%', maxWidth: 122 }}>
          <PracticeArt pick={pick} left={left} />
        </View>
      </Pressable>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Pressable accessibilityRole="button" style={s.action} onPress={open}>
          <Play color={c.accent} size={16} />
          <Label muted size={15}>
            看动作拆解
          </Label>
        </Pressable>
        <SwitchDrill onPress={change} />
      </View>
    </View>
  )
}

function Motion({ topic, left }: { topic: Topic; left: boolean }) {
  const c = useColors()
  const [phase, select] = useState(1)
  const [playing, play] = useState(false)
  const [slow, slowDown] = useState(false)
  const { frames, video, steps } = homeMedia(topic, useColorScheme() === 'dark')
  const item = content[topic]
  return (
    <>
      {playing ? (
        <Replay source={video} left={left} slow={slow} />
      ) : (
        <View style={[s.row, { paddingBottom: 8, borderBottomWidth: 1, borderColor: c.line }]}>
          {steps.map(([name], i) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={left ? mirrorCue(name) : name}
              aria-selected={i === phase}
              onPress={() => {
                practiceTap()
                select(i)
              }}
              style={{ flex: 1, alignItems: 'center' }}
            >
              <Image
                source={frames[i]}
                resizeMode="contain"
                style={{
                  width: '100%',
                  aspectRatio: 1,
                  opacity: i === phase ? 1 : 0.42,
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
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Label size={18}>
            {item.name} · {playing ? '完整动作' : left ? mirrorCue(steps[phase][0]) : steps[phase][0]}
          </Label>
        </View>
        {playing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={slow ? '恢复原速' : '半速播放'}
            style={[s.action, { marginRight: 14 }]}
            onPress={() => slowDown(!slow)}
          >
            <Label muted size={14}>
              {slow ? '恢复原速' : '半速播放'}
            </Label>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={s.action} onPress={() => play(!playing)}>
          {playing ? <ArrowLeft size={16} color={c.accent} /> : <Play size={16} color={c.accent} />}
          <Label muted size={14}>
            {playing ? '返回分解' : '看完整动作'}
          </Label>
        </Pressable>
      </View>
      {!playing && <Label size={15}>{left ? mirrorCue(steps[phase][1]) : steps[phase][1]}</Label>}
    </>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, alignSelf: 'flex-start' },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -9 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: 1,
  },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
})
