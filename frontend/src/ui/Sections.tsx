import { useId, type ReactNode } from 'react'
import { Animated, Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { font, Label, styles, useColors, usePageSize } from './index'
import { useTween } from './Motion'
import { practiceTap } from './practiceTap'

export function PageHeader({ children }: { children: ReactNode }) {
  const { phone } = usePageSize()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
      gap: 10, minHeight: phone ? 52 : 62, marginBottom: 12 }}>
      {children}
    </View>
  )
}

export function SubpageTitle({ title, back, backText = '返回', label = backText, size = 30 }: {
  title: string; back: () => void; backText?: string; label?: string; size?: number
}) {
  const c = useColors()
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={back}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 44, opacity: pressed ? 0.6 : 1 })}
      >
        <ChevronLeft color={c.accent} size={16} />
        <Text style={{ color: c.accent, fontFamily: font(), fontSize: 15 }}>{backText}</Text>
      </Pressable>
      <View style={{ flex: 1 }}>
        <Label pageTitle size={size} balance>{title}</Label>
      </View>
    </>
  )
}

export function Lead({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors()
  return (
    <View style={[{ backgroundColor: c.soft, padding: 18, paddingVertical: 24, borderRadius: 18, gap: 10 }, style]}>
      {children}
    </View>
  )
}

export function LeadTitle({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) {
  const c = useColors()
  return (
    <Text numberOfLines={numberOfLines} style={{ fontFamily: font(true), fontSize: 21, fontWeight: '700', lineHeight: 30, color: c.ink }}>
      {children}
    </Text>
  )
}

export function SectionTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  const c = useColors()
  const { compact } = usePageSize()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2,
      marginTop: compact ? 12 : 19, marginBottom: compact ? 4 : 9,
      ...(actions && { marginTop: compact ? 6 : 14, marginBottom: 0 }) }}>
      <Text accessibilityRole="header" style={{ flex: 1, fontFamily: font(), color: c.ink, fontSize: 15,
        fontWeight: '700', lineHeight: 24, letterSpacing: 0.56 }}>
        {children}
      </Text>
      {actions}
    </View>
  )
}

export function Group({ title, children, contentStyle, plain }: {
  title?: string; children: ReactNode; plain?: boolean; contentStyle?: StyleProp<ViewStyle>
}) {
  const c = useColors()
  const { width } = usePageSize()
  return (
    <>
      {title && <SectionTitle>{title}</SectionTitle>}
      <View style={[plain ? { paddingHorizontal: 2 } : {
        backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: 12,
        paddingHorizontal: width <= 375 ? 12 : 15,
      }, contentStyle]}>
        {children}
      </View>
    </>
  )
}

function Disclosure({ expanded }: { expanded: boolean }) {
  const c = useColors()
  const [turn] = useTween(expanded ? 1 : 0)
  return (
    <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
      <ChevronDown size={18} color={expanded ? c.accent : c.muted} />
    </Animated.View>
  )
}

export function Row({
  title, label = title, nativeID, ref, detail, hint = detail, value, icon, illustration, prompt = !!illustration,
  accessory, divider, onPress, expanded, selected, reading,
}: {
  title: string
  label?: string
  nativeID?: string
  ref?: React.Ref<View>
  detail?: string
  hint?: string
  value?: string
  icon?: ReactNode
  illustration?: ReactNode
  prompt?: boolean
  reading?: boolean
  accessory?: ReactNode
  divider?: boolean
  expanded?: boolean
  selected?: boolean
  onPress?: () => void
}) {
  const c = useColors()
  const { width, height, phone, compact } = usePageSize()
  const small = width <= 375
  const phonePrompt = prompt && phone
  const minHeight = detail ? (!onPress ? 56 : height >= 840 ? 72 : 66) : 50
  const valueId = useId()
  const valueLabel = value && (
    <View nativeID={valueId} style={{ maxWidth: '100%' }}><Label size={15}>{value}</Label></View>
  )
  const body = (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: small ? 8 : 12,
        minHeight, paddingVertical: 8,
        ...(phonePrompt && { minHeight: compact ? 48 : 52, paddingVertical: compact ? 6 : 8 }),
        borderTopWidth: divider && !phonePrompt ? 1 : 0, borderTopColor: c.line,
      }}
    >
      {icon && (
        <View style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
          {icon}
        </View>
      )}
      {illustration}
      <View style={[{ flex: 1, minWidth: 0, gap: 3,
        ...(reading && Platform.OS === 'web' && { textSpacingTrim: 'space-all' }) },
        !!value && !detail && { ...styles.row, justifyContent: 'space-between', rowGap: 3 }]}>
        <Text style={{
          fontFamily: font(), color: reading && onPress ? c.accent : c.ink, fontWeight: prompt ? '500' : '700',
          fontSize: prompt ? 15 : 14, lineHeight: 22,
          ...(prompt && !illustration && Platform.OS === 'web' && { textWrap: 'balance' }),
        }}>
          {title}
        </Text>
        {detail ? <Label size={15} balance={reading}>{detail}</Label> : valueLabel}
      </View>
      {!!detail && !!valueLabel && <View style={{ maxWidth: '45%' }}>{valueLabel}</View>}
      {accessory ?? (onPress && (expanded === undefined
        ? <ChevronRight size={18} strokeWidth={1.8} color={reading ? c.accent : c.muted} />
        : <Disclosure expanded={expanded} />))}
    </View>
  )
  if (!onPress) return body
  return (
    <Pressable
      nativeID={nativeID}
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityValue={value ? { text: value } : undefined}
      aria-describedby={Platform.OS === 'web' && value ? valueId : undefined}
      aria-expanded={expanded}
      aria-selected={selected}
      onPress={() => { practiceTap(); onPress() }}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  )
}
