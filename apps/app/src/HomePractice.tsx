import { useEffect, useRef, useState } from 'react'
import { Animated, Image, Pressable, StyleSheet, useColorScheme, View } from 'react-native'
import { useVideoPlayer, VideoView } from 'expo-video'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import Check from 'lucide-react-native/icons/check'
import Circle from 'lucide-react-native/icons/circle'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Pin from 'lucide-react-native/icons/pin'
import Play from 'lucide-react-native/icons/play'
import RefreshCw from 'lucide-react-native/icons/refresh-cw'
import Shuffle from 'lucide-react-native/icons/shuffle'
import X from 'lucide-react-native/icons/x'
import { storage } from './data/storage'
import { previewOnly } from './design'
import { nextSection, openHome, sections, topics, type HomeState, type Section, type Topic } from './home'
import { homeMedia, illustrations } from './homeMedia'
import { Label, useColors } from './ui'

const titles = { focus: '下次想练什么？', drill: '上场试一试', motion: '动作拆解' }
const content = {
  rally: {
    goal: '正手对拉更稳',
    name: '正手',
    drill: '把球打深一点',
    count: '10 球',
    instruction: '和球友慢速对拉，数一数有几球落在对面发球线和底线之间。',
    steps: [
      ['引拍', '先转肩，让球拍随身体一起向后。'],
      ['触球', '在身体前方迎球，给挥拍留出空间。'],
      ['随挥', '让球拍顺势挥过肩，保持身体平衡。'],
    ],
  },
  serve: {
    goal: '二发少一点双误',
    name: '二发',
    drill: '瞄准发球区中间',
    count: '10 球',
    instruction: '每球都当作二发，给边线留点余量。数一数这组能发进几个。',
    steps: [
      ['蓄力', '抛球后，抛球手向上伸，眼睛看球。'],
      ['触球', '向上挥拍，让拍头从球的下方向上刷过。'],
      ['落地', '顺势向场内落地，站稳后准备下一拍。'],
    ],
  },
  recover: {
    goal: '打完一拍及时回位',
    name: '回位',
    drill: '打完就动起来',
    count: '8 次',
    instruction: '从底线中点往旁边移两步。空挥一次，再用小碎步回到起点。',
    steps: [
      ['收拍', '挥拍结束，视线跟着球，准备蹬地。'],
      ['回移', '小步往回移，把球拍带回身前。'],
      ['准备', '对手触球时做分腿垫步，双脚轻轻落地。'],
    ],
  },
}

export function useHomePractice(owner: string) {
  const key = 'afterswing-home-' + owner
  const [state, set] = useState<HomeState>()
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
        if (live) set(openHome(raw))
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
  return state && { state, set, temporary: temporary || previewOnly }
}

type Practice = NonNullable<ReturnType<typeof useHomePractice>> & { left: boolean }
export function HomePractice({ state, set, temporary, left }: Practice) {
  const { section, pinned, focus } = state
  const [menu, showMenu] = useState(false)
  const c = useColors()
  function choose(next: Section) {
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
            style={s.action}
            onPress={() => choose(nextSection(section))}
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
          {section === 'focus' ? (
            <Focus
              focus={focus}
              temporary={temporary}
              select={(topic) => set({ ...state, focus: topic === focus ? undefined : topic })}
            />
          ) : (
            <>
              {focus && (
                <Pressable accessibilityRole="button" onPress={() => choose('focus')} style={s.reminder}>
                  <CircleCheck color={c.accent} size={16} />
                  <Label muted size={14}>
                    下次重点 · {content[focus].goal}
                  </Label>
                </Pressable>
              )}
              {section === 'drill' ? (
                <Drill initial={focus ?? 'rally'} left={left} />
              ) : (
                <Motion topic={focus ?? 'rally'} left={left} />
              )}
            </>
          )}
        </>
      )}
    </View>
  )
}

function Focus({
  focus,
  select,
  temporary,
}: {
  focus?: Topic
  select: (t: Topic) => void
  temporary: boolean
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  return (
    <View>
      <Label muted size={14}>
        {temporary
          ? '仅在本次体验中保留。'
          : focus
            ? '已选好，下次打开时提醒你。'
            : '选一个重点，下次打开时提醒你。'}
      </Label>
      {topics.map((key) => {
        const checked = focus === key
        return (
          <Pressable
            key={key}
            accessibilityRole="checkbox"
            aria-checked={checked}
            accessibilityLabel={content[key].goal}
            onPress={() => select(key)}
            style={({ pressed }) => [
              s.option,
              { minHeight: 66, borderColor: c.line, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Image
              source={illustrations[key]}
              resizeMode="contain"
              style={{ width: 68, height: 40, tintColor: dark ? c.accent : undefined }}
            />
            <View style={{ flex: 1 }}>
              <Label size={18}>{content[key].goal}</Label>
            </View>
            {checked ? (
              <CircleCheck size={21} color={c.on} fill={c.accent} />
            ) : (
              <Circle size={20} strokeWidth={1.4} color={c.muted} />
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

function Drill({ initial, left }: { initial: Topic; left: boolean }) {
  const c = useColors()
  const [topic, change] = useState(initial)
  const item = content[topic]
  const dark = useColorScheme() === 'dark'
  return (
    <View style={[s.row, { gap: 12, minHeight: 220 }]}>
      <View style={{ flex: 1, gap: 10 }}>
        <Label size={23}>{item.drill}</Label>
        <Label size={15} muted>
          {item.name} · {item.count}
        </Label>
        <Label size={15}>{item.instruction}</Label>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="换个练习"
          style={s.action}
          onPress={() => change(topics[(topics.indexOf(topic) + 1) % topics.length])}
        >
          <RefreshCw color={c.accent} size={16} />
          <Label muted size={15}>
            换个练习
          </Label>
        </Pressable>
      </View>
      <Image
        source={topic === 'rally' ? illustrations.court : homeMedia(topic, dark).frames[0]}
        resizeMode="contain"
        style={{ width: '35%', maxWidth: 142, height: 222, transform: [{ scaleX: left ? -1 : 1 }] }}
      />
    </View>
  )
}

function Motion({ topic, left }: { topic: Topic; left: boolean }) {
  const c = useColors()
  const [phase, select] = useState(1)
  const [playing, play] = useState(false)
  const { frames, video } = homeMedia(topic, useColorScheme() === 'dark')
  const item = content[topic]
  return (
    <>
      {playing ? (
        <Replay source={video} left={left} />
      ) : (
        <View style={[s.row, { paddingBottom: 8, borderBottomWidth: 1, borderColor: c.line }]}>
          {item.steps.map(([name], i) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={name}
              aria-selected={i === phase}
              onPress={() => select(i)}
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
                {name}
              </Label>
            </Pressable>
          ))}
        </View>
      )}
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Label size={18}>
            {item.name} · {playing ? '完整动作' : item.steps[phase][0]}
          </Label>
        </View>
        <Pressable accessibilityRole="button" style={s.action} onPress={() => play(!playing)}>
          {playing ? <ArrowLeft size={16} color={c.accent} /> : <Play size={16} color={c.accent} />}
          <Label muted size={14}>
            {playing ? '返回分解' : '看完整动作'}
          </Label>
        </Pressable>
      </View>
      {!playing && <Label size={15}>{item.steps[phase][1]}</Label>}
    </>
  )
}

function Replay({ source, left }: { source: string | number; left: boolean }) {
  const opacity = useRef(new Animated.Value(1)).current
  const player = useVideoPlayer(source, (p) => {
    p.muted = true
  })
  // Like the 3D viewer, reset only while hidden. Don't stretch or reverse the stroke.
  useEffect(() => {
    const fade = (toValue: number) => Animated.timing(opacity, { toValue, duration: 250, useNativeDriver: false })
    let transition: Animated.CompositeAnimation | undefined
    const end = player.addListener('playToEnd', () => {
      transition?.stop()
      transition = Animated.sequence([Animated.delay(500), fade(0)])
      transition.start(({ finished }) => {
        if (!finished) return
        if (player.playing || player.currentTime < player.duration - 0.1) {
          opacity.setValue(1)
          return
        }
        player.currentTime = 0
        transition = Animated.sequence([fade(1), Animated.delay(300)])
        transition.start(({ finished }) => {
          if (finished && !player.playing && player.currentTime < 0.1) player.play()
        })
      })
    })
    opacity.setValue(1)
    player.play()
    return () => {
      end.remove()
      transition?.stop()
    }
  }, [player, opacity])
  return (
    <Animated.View style={{ opacity }}>
      <VideoView
        player={player}
        playsInline
        nativeControls
        surfaceType="textureView"
        contentFit="contain"
        style={{ width: '100%', height: 230, transform: [{ scaleX: left ? -1 : 1 }] }}
      />
    </Animated.View>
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
