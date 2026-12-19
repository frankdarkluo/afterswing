import type { ReactNode } from 'react'
import { Pressable, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { font, Label, useColors } from './index'
import { practiceTap } from './practiceTap'

export function PageHeader({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
      gap: 10, minHeight: 62, marginBottom: 12 }}>
      {children}
    </View>
  )
}

export function SubpageTitle({ title, back, label = '返回' }: {
  title: string; back: () => void; label?: string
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
        <Text style={{ color: c.accent, fontFamily: font(), fontSize: 16 }}>返回</Text>
      </Pressable>
      <View style={{ flex: 1 }}>
        <Label pageTitle size={30}>{title}</Label>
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
    <Text numberOfLines={numberOfLines} style={{ fontFamily: font(true), fontSize: 22, fontWeight: '700', lineHeight: 30, color: c.ink }}>
      {children}
    </Text>
  )
}

export function SectionTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2,
      marginTop: actions ? 14 : 19, marginBottom: actions ? 0 : 9 }}>
      <Text accessibilityRole="header" style={{ flex: 1, fontFamily: font(), color: c.ink, fontSize: 15,
        fontWeight: '700', lineHeight: 22, letterSpacing: 0.56 }}>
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
  const { width } = useWindowDimensions()
  return (
    <>
      {title && <SectionTitle>{title}</SectionTitle>}
      <View style={[plain ? { paddingHorizontal: 2 } : {
        backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: 17,
        paddingHorizontal: width <= 375 ? 12 : 15,
      }, contentStyle]}>
        {children}
      </View>
    </>
  )
}

export function Row({
  title, label = title, detail, hint = detail, value, icon, illustration, accessory, divider, onPress, expanded,
}: {
  title: string
  label?: string
  detail?: string
  hint?: string
  value?: string
  icon?: ReactNode
  illustration?: ReactNode
  accessory?: ReactNode
  divider?: boolean
  expanded?: boolean
  onPress?: () => void
}) {
  const c = useColors()
  const { width, height } = useWindowDimensions()
  const small = width <= 375
  const size = small ? 33 : 37
  const minHeight = detail ? (!onPress ? 62 : height >= 840 ? 81 : 75) : expanded !== undefined ? 54 : 57
  const body = (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: small ? 8 : 12,
        minHeight, paddingVertical: detail && !onPress ? 8 : 10,
        borderTopWidth: divider ? 1 : 0, borderTopColor: c.line,
      }}
    >
      {icon && (
        <View style={{
          width: size, height: size, backgroundColor: c.soft, borderRadius: 11,
          alignItems: 'center', justifyContent: 'center',
        }}>
          {icon}
        </View>
      )}
      {illustration}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ fontFamily: font(), color: c.ink, fontWeight: '700', fontSize: illustration && width < 350 ? 14 : small ? 15 : 16, lineHeight: 23 }}>
          {title}
        </Text>
        {detail && <Label size={13} muted>{detail}</Label>}
      </View>
      {value && <Label size={13} muted>{value}</Label>}
      {accessory ?? (onPress && (expanded === undefined
        ? <ChevronRight size={18} strokeWidth={1.8} color={c.muted} />
        : <ChevronDown size={18} color={expanded ? c.accent : c.muted} style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }} />))}
    </View>
  )
  if (!onPress) return body
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityValue={value ? { text: value } : undefined}
      aria-expanded={expanded}
      onPress={() => { practiceTap(); onPress() }}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  )
}
