import { createContext, useContext, useId, useRef, type ReactNode, type RefObject } from 'react'
import { Platform, Pressable, Text, useColorScheme, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Check from 'lucide-react-native/icons/check'
import { font, readingSize, styles, useColors, usePageSize } from './index'
import { practiceTap } from './practiceTap'

export function useCourtLayout() {
  const { width } = usePageSize()
  const narrow = width < 360
  const dark = useColorScheme() === 'dark'
  return { narrow, dark, pad: narrow ? 16 : 22, tint: dark ? '#1b2921' : '#eaeee4' }
}

export function courtDate(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  return `${year === new Date().getFullYear() ? '' : `${year} 年 `}${month} 月 ${date} 日`
}

export function CourtActions({ secondary, children }: { secondary: ReactNode; children: ReactNode }) {
  if (!secondary) return <>{children}</>
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
    <View style={{ width: '33%', alignItems: 'flex-start' }}>{secondary}</View>
    <View style={{ flex: 1 }}>{children}</View>
  </View>
}

export function CourtText({ children, size = 15, strong, accent, style, lines }: {
  children: ReactNode; size?: number; strong?: boolean; accent?: boolean; style?: StyleProp<TextStyle>; lines?: number
}) {
  const c = useColors()
  const fontSize = readingSize(size)
  return <Text numberOfLines={lines} style={[{
    color: accent ? c.accent : c.ink, fontFamily: font(), fontSize,
    fontWeight: strong ? '600' : '400', lineHeight: Math.round(fontSize * 1.52),
  }, style]}>{children}</Text>
}

// Web Pressable handles Space for buttons but not switches or checkboxes.
export function spaceToggle(change: () => void, disabled?: boolean) {
  return Platform.OS === 'web' ? {
    onKeyDown(event: React.KeyboardEvent) {
      if (event.key !== ' ' || disabled) return
      event.preventDefault()
      if (!event.repeat) change()
    },
  } : {}
}

export function CheckOption({ label, topic, value, change, disabled, divider }: {
  label: string; topic?: string; value: boolean; change: (checked: boolean) => void; disabled?: boolean; divider?: boolean
}) {
  const c = useColors()
  const topicId = useId()
  const toggle = () => change(!value)
  return <Pressable {...spaceToggle(toggle, disabled)} accessibilityRole="checkbox" accessibilityLabel={label}
    accessibilityHint={topic} aria-describedby={topic ? topicId : undefined}
    accessibilityState={{ checked: value, disabled }} aria-checked={value} disabled={disabled}
    onPress={() => { practiceTap(); toggle() }}
    style={({ pressed }) => [styles.row, {
      flexWrap: 'nowrap', gap: 12, minHeight: divider || topic ? 48 : 44, paddingVertical: 6,
      borderBottomColor: c.line, borderBottomWidth: divider ? 1 : 0, opacity: disabled ? 0.52 : pressed ? 0.68 : 1,
    }]}>
    <View style={{ width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1.5, borderColor: value ? c.accent : c.ink, backgroundColor: value ? c.accent : 'transparent' }}>
      {value && <Check color={c.on} size={16} strokeWidth={2.4} />}
    </View>
    <CourtText style={{ flex: 1, fontWeight: '500' }}>
      {topic && <Text nativeID={topicId} style={{ fontWeight: '600' }}>{topic}</Text>}{topic && ' · '}{label}
    </CourtText>
  </Pressable>
}

// The sheet changes between taps. A second tap can land on a *different*
// button occupying the old position. Never debounce a keyboard activation.
type Tap = { x: number; y: number; time: number }
const PreviousTap = createContext<RefObject<Tap | null> | null>(null)

export function CourtFlow({ children }: { children: ReactNode }) {
  const last = useRef<Tap | null>(null)
  return <PreviousTap.Provider value={last}>{children}</PreviousTap.Provider>
}

// Secondary actions have no painted box, but keep the full touch target.
export function CourtButton({ title, label, icon, onPress, primary, disabled, expanded, active, commit, destructive, style }: {
  title: string; label?: string; icon?: ReactNode; onPress: () => void; primary?: boolean; disabled?: boolean
  expanded?: boolean; active?: boolean; commit?: boolean; destructive?: boolean; style?: StyleProp<ViewStyle>
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const last = useContext(PreviousTap)
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? title}
    aria-expanded={expanded} aria-pressed={Platform.OS === 'web' ? active : undefined}
    accessibilityState={{ disabled, selected: Platform.OS !== 'web' ? active : undefined }}
    disabled={disabled} onPress={({ nativeEvent }) => {
      const { pageX: x, pageY: y, detail } = nativeEvent as typeof nativeEvent & { detail?: number }
      if (typeof detail === 'number') {
        if (commit && detail > 1) return
      } else if (last && Number.isFinite(x) && Number.isFinite(y)) {
        const prev = last.current
        const time = performance.now()
        last.current = { x, y, time }
        if (commit && prev && time - prev.time < 300 && Math.hypot(x - prev.x, y - prev.y) <= 12) return
      }
      practiceTap()
      onPress()
    }}
    style={({ pressed }) => [{
      minHeight: primary ? 46 : 44, minWidth: 44, flexDirection: 'row', gap: 6, alignItems: 'center',
      justifyContent: 'center', borderRadius: primary ? 10 : 8, opacity: disabled ? 0.52 : pressed ? 0.68 : 1,
      ...(primary && { backgroundColor: c.accent, paddingHorizontal: 10, paddingVertical: 8 }),
      ...(active && !primary && { borderWidth: 1, borderColor: c.accent, backgroundColor: c.soft }),
    }, style]}>
    {icon}
    {!!title && <CourtText strong size={primary ? 15 : 14} style={{
      flexShrink: 1, textAlign: 'center', color: primary ? c.on : destructive ? c.danger : dark ? c.ink : c.accent,
      ...(primary && { fontWeight: '700', letterSpacing: 0.3 }),
    }}>{title}</CourtText>}
  </Pressable>
}
