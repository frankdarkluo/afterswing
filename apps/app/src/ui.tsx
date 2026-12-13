import {
  Pressable,
  Text,
  TextInput,
  View,
  useColorScheme,
  StyleSheet,
  type TextInputProps,
} from 'react-native'
export function useColors() {
  return useColorScheme() === 'dark'
    ? {
        paper: '#0d1210',
        panel: '#151c19',
        ink: '#edf1e8',
        accent: '#baed77',
        on: '#122819',
        line: '#344137',
        muted: '#b1c1b6',
      }
    : {
        paper: '#f3f2ea',
        panel: '#fbfaf4',
        ink: '#1e3228',
        accent: '#2e5c45',
        on: '#ffffff',
        line: '#d2d8c9',
        muted: '#475a4d',
      }
}
export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  stack: { gap: 12 },
  line: { paddingVertical: 14, borderBottomWidth: 1, gap: 6 },
  wrap: { maxWidth: 560, width: '100%', alignSelf: 'center', padding: 20, gap: 16 },
})
export function Label({
  children,
  size = 16,
  muted = false,
}: {
  children: React.ReactNode
  size?: number
  muted?: boolean
}) {
  const c = useColors()
  return (
    <Text
      style={{
        color: muted ? c.muted : c.ink,
        fontSize: size,
        lineHeight: size * 1.5,
        fontWeight: size > 17 ? '700' : '400',
      }}
    >
      {children}
    </Text>
  )
}
export function Button({
  title,
  onPress,
  active = false,
  primary = false,
}: {
  title: string
  onPress: () => void
  active?: boolean
  primary?: boolean
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 10,
        minHeight: primary ? 52 : 44,
        minWidth: 44,
        justifyContent: 'center',
        borderRadius: 12,
        backgroundColor: primary || active ? c.accent : 'transparent',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text
        style={{
          textAlign: 'center',
          fontSize: 16,
          fontWeight: '600',
          color: primary || active ? c.on : c.accent,
        }}
      >
        {title}
      </Text>
    </Pressable>
  )
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors()
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={c.muted}
      style={{
        backgroundColor: c.panel,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        fontSize: 16,
        color: c.ink,
        minHeight: props.multiline ? 112 : 48,
        textAlignVertical: props.multiline ? 'top' : 'center',
      }}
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
