import { useMemo, useState } from 'react'
import { assetRoot } from './design'
import { Animated, Platform, Pressable, Text, useColorScheme, useWindowDimensions, View } from 'react-native'
import Svg, { Circle, Path, Rect, SvgXml } from 'react-native-svg'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import { font, Label, styles, useColors } from './index'
import { useTween } from './Motion'
import { appMarks, wordmarks } from '../today/homeAssets'

export function AppMark({ size }: { size: number }) {
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light'
  return appMarks
    ? <SvgXml xml={appMarks[theme]} width={size} height={size} />
    : <img alt="" width={size} height={size} src={`${assetRoot}icons/app-mark-${theme}.svg`} />
}

// Paths from the tab and action symbols in docs/design/v3/app.html.
type Glyph = '首页' | '日历' | '教练' | '我的' | 'video' | 'next' | 'write' | 'play'
function Icon({ name, active = false }: { name: Glyph; active?: boolean }) {
  const c = useColors()
  if (name === '首页') return <View style={{ opacity: active ? 1 : 0.6 }}><AppMark size={24} /></View>
  const fill = active ? c.fill : 'none'
  const size = name === 'next' ? 18 : name === '日历' ? 23 : 29
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={active ? c.ink : c.muted}
      strokeWidth={active ? 1.9 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === '日历' && (
        <>
          <Rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <Path d="M8 3v4M16 3v4M3.5 9.8h17" />
          <Rect x="12.6" y="13" width="4.2" height="4.2" rx="1" fill={fill} />
        </>
      )}
      {name === '教练' && (
        <>
          <Path
            d="M4.5 4.5h15A1.5 1.5 0 0 1 21 6v9.5a1.5 1.5 0 0 1-1.5 1.5h-8.2L7 20.5V17H4.5A1.5 1.5 0 0 1 3 15.5V6a1.5 1.5 0 0 1 1.5-1.5Z"
            fill={fill}
          />
          <Path d="M7.5 9h9M7.5 12.6h5.5" />
        </>
      )}
      {name === '我的' && (
        <>
          <Circle cx="12" cy="8.2" r="3.9" fill={fill} />
          <Path d="M4.5 20.5c.9-4 3.8-6.2 7.5-6.2s6.6 2.2 7.5 6.2" />
        </>
      )}
      {name === 'video' && (
        <>
          <Rect x="2.75" y="6.25" width="13" height="11.5" rx="2.25" />
          <Path d="m15.75 10.25 5.5-3.25v10l-5.5-3.25" />
        </>
      )}
      {name === 'next' && <Path d="m9 5 7 7-7 7" />}
      {name === 'write' && <Path d="M4 20h4L19 9l-4-4L4 16ZM13.5 6.5l4 4" />}
      {name === 'play' && (
        <>
          <Circle cx="12" cy="12" r="9" />
          <Path d="M10 8l6 4-6 4Z" />
        </>
      )}
    </Svg>
  )
}

export function Brand() {
  const c = useColors()
  const { width } = useWindowDimensions()
  const dark = useColorScheme() === 'dark'
  const en = width < 350 ? 112 : 126
  function mark(lang: 'en' | 'zh', name: string, width: number, height: number) {
    if (!wordmarks) return <img className="wordmark" style={{ width, height }} alt={name} src={`${assetRoot}type/m1-${lang}.svg`} />
    const xml = wordmarks[lang]
    return <SvgXml accessibilityLabel={name} width={width} height={height}
      xml={dark ? xml.replace(/#20372a|#62823c/g, c.ink) : xml} />
  }
  return (
    <View style={{ gap: 1 }}>
      {mark('en', 'AfterSwing', en, en * 41 / 226)}
      <View style={[styles.row, { gap: 6, marginLeft: 2, flexWrap: 'nowrap' }]}>
        <AppMark size={Math.round(en * .18)} />
        {mark('zh', '随挥笔记', en * .74, en * .74 * 62 / 203)}
      </View>
    </View>
  )
}

export function CalendarLink({ now, onPress }: { now: Date; onPress: () => void }) {
  const c = useColors()
  return <Pressable accessibilityRole="button" accessibilityLabel="日历" accessibilityHint="查看训练记录"
    onPress={onPress} style={({pressed}) => [styles.row, { minHeight: 48, flexWrap: 'nowrap', opacity: pressed ? 0.6 : 1, gap: 8 }]}>
    <Text style={{ fontFamily: font(), fontSize: 13, color: c.muted }}>{now.getMonth()+1} 月 {now.getDate()} 日</Text>
    <Icon name="日历" />
  </Pressable>
}

const pages = ['首页', '教练', '我的'] as const
export type Page = (typeof pages)[number] | '随手记' | '日历'
export function Tabs({ page, go }: { page: Page; go: (p: Page) => void }) {
  const c = useColors()
  const tab = page === '随手记' || page === '日历' ? '首页' : page
  const [index] = useTween(pages.indexOf(tab))
  const [step, setStep] = useState(0)
  const translateX = useMemo(() => Animated.multiply(index, step), [index, step])
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
      <View onLayout={e => setStep(e.nativeEvent.layout.width / pages.length)}
        style={{ flexDirection: 'row', maxWidth: 480, width: '100%', alignSelf: 'center', paddingBottom: 4 }}>
        {step > 0 && (
          <Animated.View pointerEvents="none" testID="tab-indicator" style={{
            position: 'absolute', left: (step - 57) / 2, top: (58 - 37) / 2, width: 57, height: 37,
            borderRadius: 20, backgroundColor: c.soft, transform: [{ translateX }],
          }} />
        )}
        {pages.map((p) => (
          <Pressable key={p} accessibilityRole="button" accessibilityLabel={p}
            {...(Platform.OS === 'web' && p === tab && { 'aria-current': 'page' })}
            accessibilityState={{ selected: p === tab }} onPress={() => go(p)}
            style={({ pressed }) => ({ flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Icon name={p} active={p === tab} />
          </Pressable>
        ))}
      </View>
    </View>
  )
}

export function Line({
  icon,
  title,
  onPress,
  detail,
  expanded,
}: {
  icon?: Glyph
  title: string
  onPress: () => void
  detail?: string
  expanded?: boolean
}) {
  const c = useColors()
  const Disclosure = expanded ? ChevronUp : ChevronDown
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        minHeight: 50,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderColor: c.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {icon && <Icon name={icon} />}
      <View style={{ flex: 1 }}>
        <Label size={15}>{title}</Label>
      </View>
      {detail && (
        <Label size={14} muted>
          {detail}
        </Label>
      )}
      {expanded === undefined ? <Icon name="next" /> : <Disclosure size={18} color={c.muted} />}
    </Pressable>
  )
}
