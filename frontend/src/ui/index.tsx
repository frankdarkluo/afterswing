import { useEffect } from 'react'
import {
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
  StyleSheet,
  type ScrollView,
  type TextInputProps,
} from 'react-native'

export function usePageSize() {
  const { width, height } = useWindowDimensions()
  const phone = width <= 480
  return { width, height, phone, compact: phone && height < 720 }
}

export function useColors() {
  return useColorScheme() === 'dark'
    ? {
        paper: '#0d1210',
        ball: '#e4ff66',
        fill: '#394422',
        soft: '#1c2521',
        panel: '#151c19',
        ink: '#f2f5ef',
        accent: '#c8f03c',
        on: '#0d1210',
        line: '#2a352f',
        muted: '#a9b3ab',
        danger: '#f3aaa0',
      }
    : {
        paper: '#f3f2ea',
        ball: '#d4ef2f',
        fill: '#d4e89a',
        soft: '#dce7d5',
        panel: '#fbfaf4',
        ink: '#1e3228',
        accent: '#2e5c45',
        on: '#ffffff',
        line: '#d8dbcd',
        muted: '#475a4d',
        danger: '#973e30',
      }
}
export const font = (title = false) =>
  Platform.OS === 'web' ? (title ? 'var(--headline)' : 'var(--reading)') : undefined
// Apply the compact scale once, before native text scaling. Keep tiny captions legible.
export const readingSize = (size: number) => Math.max(12, size - 1)
// Smaller input text makes mobile Safari zoom the whole sheet on focus.
const fieldSize = Platform.OS === 'web' && typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none') ? 16 : 15
export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  sheetTop: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stack: { gap: 12 },
  line: { paddingVertical: 14, borderBottomWidth: 1, gap: 6 },
  wrap: { maxWidth: 560, width: '100%', alignSelf: 'center', paddingHorizontal: 18, paddingTop: 22, paddingBottom: 52 },
})
export function Label({
  children,
  size = 16,
  muted = false,
  pageTitle = false,
  balance = false,
}: {
  children: React.ReactNode
  size?: number
  muted?: boolean
  pageTitle?: boolean
  balance?: boolean
}) {
  const c = useColors()
  const fontSize = readingSize(size)
  return (
    <Text
      style={{
        color: muted ? c.muted : c.ink,
        fontSize,
        fontFamily: font(pageTitle),
        letterSpacing: pageTitle ? 0.8 : 0,
        lineHeight: fontSize * (size > 17 ? 1.36 : 1.65),
        fontWeight: size > 17 && !(pageTitle && Platform.OS === 'web') ? '700' : '400',
        ...(balance && Platform.OS === 'web' && { textWrap: 'balance' }),
      }}
    >
      {children}
    </Text>
  )
}

// Keep the full touch target, but don't stretch a short action across a whole sheet.
export function PrimaryLabel({ title, icon, disabled }: { title: string; icon?: React.ReactNode; disabled?: boolean }) {
  const c = useColors()
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexGrow: 1, flexShrink: 1,
      minHeight: 36, minWidth: 64, maxWidth: 256, paddingHorizontal: 16, paddingVertical: 6,
      backgroundColor: disabled ? c.line : c.accent, borderRadius: 9,
    }}>
      {icon}
      <Text style={{ flexShrink: 1, textAlign: 'center', color: disabled ? c.muted : c.on, fontFamily: font(),
        fontWeight: '600', fontSize: 14, lineHeight: 21 }}>{title}</Text>
    </View>
  )
}

export function Button({
  ref,
  title,
  label,
  onPress,
  active,
  primary = false,
  destructive = false,
  disabled = false,
}: {
  ref?: React.Ref<View>
  title: string
  label?: string
  onPress: () => void
  active?: boolean
  primary?: boolean
  destructive?: boolean
  disabled?: boolean
}) {
  const c = useColors()
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={Platform.OS === 'web' ? active : undefined}
      accessibilityState={Platform.OS !== 'web' && active !== undefined ? { selected: active } : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: primary ? 0 : active ? 8.5 : 10,
        borderWidth: active && !primary ? 1.5 : 0,
        borderColor: c.accent,
        minHeight: 44,
        minWidth: 44,
        justifyContent: 'center',
        ...(primary && { flexDirection: 'row', alignItems: 'center' }),
        borderRadius: 10,
        backgroundColor: active && !primary ? c.soft : 'transparent',
        opacity: disabled && !primary ? 0.48 : pressed ? 0.6 : 1,
      })}
    >
      {primary ? <PrimaryLabel title={title} disabled={disabled} /> : (
        <Text style={{ textAlign: 'center', fontSize: 14, fontFamily: font(), fontWeight: '600',
          color: destructive ? c.danger : c.accent }}>{title}</Text>
      )}
    </Pressable>
  )
}
// A mobile browser can shrink the visible viewport after it has already focused the field.
export function useVisibleField(scroll: React.RefObject<ScrollView | null>, visible: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return
    const pane: HTMLElement | undefined = scroll.current?.getScrollableNode()
    if (!pane) return
    const viewport = window.visualViewport
    const target = viewport ?? window
    let frame = 0
    function reveal() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const field = document.activeElement
        if (!field?.matches('input, textarea') || !pane?.contains(field)) return
        const box = field.getBoundingClientRect()
        const bounds = pane.getBoundingClientRect()
        const top = viewport?.offsetTop ?? 0
        const bottom = top + (viewport?.height ?? window.innerHeight)
        if (box.top < Math.max(bounds.top, top) + 4 || box.bottom > Math.min(bounds.bottom, bottom) - 4)
          field.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
    }
    // A pinned notice can also shrink the pane without resizing the viewport.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reveal) : undefined
    observer?.observe(pane)
    pane.addEventListener('focusin', reveal)
    target.addEventListener('resize', reveal)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      pane.removeEventListener('focusin', reveal)
      target.removeEventListener('resize', reveal)
    }
  }, [scroll, visible])
}

export function Field({ label, style, ...props }: TextInputProps & { label: string; ref?: React.Ref<TextInput> }) {
  const c = useColors()
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={c.muted}
      style={[{
        backgroundColor: c.panel,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        fontSize: fieldSize,
        fontFamily: font(),
        color: c.ink,
        minHeight: props.multiline ? 112 : 48,
        textAlignVertical: props.multiline ? 'top' : 'center',
      }, style]}
      {...props}
    />
  )
}
export function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[]
  value?: T
  onChange: (v: T) => void
}) {
  return (
    <View style={styles.row}>
      {options.map((o) => (
        <Button key={o} title={o} active={o === value} onPress={() => onChange(o)} />
      ))}
    </View>
  )
}
