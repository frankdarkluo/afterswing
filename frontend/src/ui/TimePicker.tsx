import { createRef, memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Modal, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { dateParts, dateSelection, durationParts, durationSelection } from '@afterswing/core/training/time.mjs'
import { Button, font, Label, useColors } from './index'
import { useSheetAnimation } from './Motion'

const step = 44
const web = Platform.OS === 'web'
type Column = { min: number; max: number; value: number; labels?: readonly string[] }
type WheelProps = Column & {
  wheel: React.RefObject<ScrollView | null>
  unit: string; index: number; padding: number; change: (index: number, n: number) => void
}

const Wheel = memo(function Wheel({ wheel, unit, value, min, max, index, padding, change, labels }: WheelProps) {
  const c = useColors()
  const position = useRef(-1)
  const selected = value - min
  const text = labels?.[selected] ?? `${value} ${unit}`
  // Android rounds a snap interval to physical pixels before multiplying by the row.
  const snap = useMemo(() => Platform.OS === 'android'
    ? { snapToOffsets: Array.from({ length: max - min + 1 }, (_, row) => row * step) }
    : { snapToInterval: step }, [min, max])
  function align(row: number) {
    position.current = row
    wheel.current?.scrollTo({ y: row * step, animated: false })
  }
  // Follow a change from another column (e.g. February), never fight a drag.
  useLayoutEffect(() => {
    if (position.current !== selected) align(selected)
  }, [selected, wheel])
  function choose(n: number) {
    const next = Math.max(min, Math.min(max, n))
    align(next - min)
    change(index, next)
  }
  const keyboard = web ? {
    role: 'spinbutton' as const,
    tabIndex: 0 as const,
    onKeyDown(e: React.KeyboardEvent) {
      const next: Record<string, number> = { ArrowUp: value + 1, ArrowDown: value - 1, Home: min, End: max }
      if (!Object.hasOwn(next, e.key)) return
      e.preventDefault()
      choose(next[e.key])
    },
  } : {}
  return (
    <ScrollView
      ref={wheel}
      {...keyboard}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={unit}
      accessibilityValue={{ min, max, now: value, text }}
      aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => choose(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      showsVerticalScrollIndicator={false}
      bounces={false}
      decelerationRate="fast"
      {...snap}
      scrollEventThrottle={web ? 1 : 16}
      onContentSizeChange={() => align(selected)}
      onScroll={({ nativeEvent }) => {
        const row = Math.max(0, Math.min(max - min, Math.round(nativeEvent.contentOffset.y / step)))
        if (!wheel.current || row === position.current) return
        position.current = row
        change(index, min + row)
      }}
      style={{ flex: 1, minWidth: 0, ...(web && {
        scrollSnapType: 'y mandatory', overscrollBehaviorY: 'contain', outlineColor: c.accent, outlineOffset: -2,
        maskImage: 'linear-gradient(transparent, black 33% 67%, transparent)',
      }) }}
      contentContainerStyle={{ paddingVertical: padding }}
    >
      {Array.from({ length: max - min + 1 }, (_, row) => {
        const n = min + row
        const active = value === n
        return (
          <Text key={n} accessible={false} aria-hidden selectable={false} maxFontSizeMultiplier={1.2}
            onPress={() => choose(n)}
            style={[s.number, {
              color: active ? c.accent : c.muted, fontWeight: active ? '700' : '400',
              opacity: web || active ? 1 : Math.abs(n - value) === 1 ? 0.7 : 0.32,
            }]}>
            {labels ? labels[row] : unit === '分钟' ? String(n).padStart(2, '0') : n}
            {!labels && <Text style={{ fontSize: 14, color: active ? c.accent : 'transparent' }}> {unit}</Text>}
          </Text>
        )
      })}
    </ScrollView>
  )
})

type SheetProps = {
  title: string
  units: string[]
  columns: Column[]
  set: Dispatch<SetStateAction<number[]>>
  cancel: () => void
  done?: (values: number[]) => void
  shortcut?: React.ReactNode
}

function Sheet({ title, units, columns, set, cancel, done, shortcut }: SheetProps) {
  const c = useColors()
  const animation = useSheetAnimation('fade')
  const { height } = useWindowDimensions()
  const padding = height < 390 ? step : 2 * step
  const [wheels] = useState(() => columns.map(() => createRef<ScrollView>()))
  const change = useCallback((index: number, n: number) => {
    set(parts => parts.map((v, i) => i === index ? n : v))
  }, [set])
  function confirm() {
    // A web tap can arrive before the last scroll event. Read the centered rows now.
    done?.(columns.map(({ min, value }, i) => {
      const node: HTMLElement | undefined = web ? wheels[i].current?.getScrollableNode() : undefined
      return node ? min + Math.round(node.scrollTop / step) : value
    }))
  }
  return (
    <Modal transparent accessibilityLabel={title} animationType={animation} onRequestClose={cancel}>
      <View style={s.backdrop}>
        <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderRelease={cancel} />
        <SafeAreaView edges={['bottom']} style={[s.sheet, { backgroundColor: c.paper }]}>
          <View style={s.bar}>
            <Button title="取消" onPress={cancel} />
            <Label size={18}>{title}</Label>
            <Button title="完成" disabled={!done} onPress={confirm} />
          </View>
          <View style={{ flexDirection: 'row', height: padding * 2 + step, marginVertical: 8 }}>
            <View pointerEvents="none" style={[s.strip, { top: padding, backgroundColor: c.soft }]} />
            {columns.map((column, i) => (
              <Wheel key={units[i]} {...column} wheel={wheels[i]} unit={units[i]} index={i} padding={padding} change={change} />
            ))}
          </View>
          {shortcut}
        </SafeAreaView>
      </View>
    </Modal>
  )
}

export function ChoicePicker<T extends string>({ title, options, value, cancel, select }: {
  title: string; options: readonly T[]; value: T; cancel: () => void; select: (choice: T) => void
}) {
  const [parts, set] = useState(() => [options.indexOf(value) + 1])
  return (
    <Sheet title={title} units={[title]} columns={[{ min: 1, max: options.length, value: parts[0], labels: options }]}
      set={set} cancel={cancel} done={([n]) => select(options[n - 1] ?? value)} />
  )
}

export function DatePicker({ value, min, max, cancel, select, clear }: {
  value: string; min: string; max: string; cancel: () => void; select: (day: string) => void; clear?: () => void
}) {
  const [parts, set] = useState<number[]>(() => dateParts(value))
  const date = dateSelection(parts, min, max)
  return (
    <Sheet title={clear ? '练习日期' : '训练日期'} units={['年', '月', '日']} columns={date.columns}
      set={set} cancel={cancel} done={values => select(dateSelection(values, min, max).value)}
      shortcut={clear ? <Button title="先不定日期" onPress={clear} />
        : <Button title="今天" onPress={() => set(dateParts(max))} />} />
  )
}

export function DurationPicker({ value, cancel, select }: {
  value?: number; cancel: () => void; select: (minutes?: number) => void
}) {
  const [parts, set] = useState(() => durationParts(value))
  const duration = durationSelection(parts)
  function confirm(values: number[]) {
    const minutes = durationSelection(values).value
    if (minutes) select(minutes)
  }
  return (
    <Sheet title="训练时长" units={['小时', '分钟']} columns={duration.columns}
      set={set} cancel={cancel} done={duration.value ? confirm : undefined}
      shortcut={value ? <Button title="清除时长" onPress={() => select()} /> : null} />
  )
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9,24,17,0.38)' },
  sheet: {
    alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 16,
    paddingTop: 8, paddingBottom: 16, borderTopLeftRadius: 24, borderTopRightRadius: 24,
  },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  strip: { position: 'absolute', left: 0, right: 0, height: step, borderRadius: 13 },
  number: {
    fontFamily: font(), fontVariant: ['tabular-nums'], fontSize: 20, textAlign: 'center',
    height: step, lineHeight: step, ...(web && { scrollSnapAlign: 'center' }),
  },
})
