import { designRoot } from './design'
import { Image, Platform, Pressable, Text, useColorScheme, View } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { font, Label, styles, useColors } from './ui'

// Paths from the tab and action symbols in docs/design/v3/app.html.
type Glyph = '今天' | '日历' | '教练' | '我的' | '＋' | 'video' | 'next' | 'write' | 'play'
function Icon({ name, active = false }: { name: Glyph; active?: boolean }) {
  const c = useColors()
  const fill = active ? c.fill : 'none'
  const size = name === '＋' ? 30 : name === 'next' ? 18 : 24
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={name === '＋' ? c.on : active ? c.accent : c.muted}
      strokeWidth={name === '＋' ? 2.4 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === '今天' && (
        <>
          <Circle cx="12" cy="12" r="8.6" fill={fill} />
          <Path d="M5.7 6.4c2.5 1.5 3.8 3.4 3.8 5.6s-1.3 4.1-3.8 5.6M18.3 6.4c-2.5 1.5-3.8 3.4-3.8 5.6s1.3 4.1 3.8 5.6" />
        </>
      )}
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
      {name === '＋' && <Path d="M12 5v14M5 12h14" />}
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
  const dark = useColorScheme() === 'dark'
  return Platform.OS === 'web' ? (
    <View style={styles.row}>
      <img
        width="36"
        height="36"
        alt=""
        src={designRoot + 'icons/app-mark-' + (dark ? 'dark' : 'light') + '.svg'}
      />
      <View>
        <img className="wordmark" style={{ height: 26 }} alt="随挥笔记" src={designRoot + 'type/m1-zh.svg'} />
        <img
          className="wordmark"
          style={{ height: 13, marginLeft: 5 }}
          alt="AfterSwing"
          src={designRoot + 'type/m1-en.svg'}
        />
      </View>
    </View>
  ) : (
    <Label size={24}>随挥笔记</Label>
  )
}
export const pages = ['今天', '日历', '＋', '教练', '我的'] as const
export type Page = (typeof pages)[number]
export function Tabs({ page, go }: { page: Page; go: (p: Page) => void }) {
  const c = useColors()
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.line, backgroundColor: c.panel }}>
      <View
        style={{ flexDirection: 'row', maxWidth: 560, width: '100%', alignSelf: 'center', paddingBottom: 8 }}
      >
        {pages.map((p) => (
          <Pressable
            key={p}
            accessibilityRole="button"
            accessibilityLabel={p}
            accessibilityState={{ selected: p === page }}
            onPress={() => go(p)}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              paddingTop: 7,
              gap: 3,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            {p === '＋' ? (
              <View
                style={{
                  width: 64,
                  height: 64,
                  marginTop: -30,
                  borderWidth: 5,
                  borderColor: c.panel,
                  borderRadius: 32,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: c.accent,
                  boxShadow: '0 7px 14px -8px rgba(20,36,28,0.6)',
                }}
              >
                <Icon name={p} />
              </View>
            ) : (
              <>
                <Icon name={p} active={p === page} />
                <Text
                  style={{
                    fontFamily: font(),
                    color: page === p ? c.accent : c.muted,
                    fontWeight: page === p ? '700' : '400',
                    fontSize: 14,
                    lineHeight: 21,
                  }}
                >
                  {p}
                </Text>
              </>
            )}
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
}: {
  icon?: Glyph
  title: string
  onPress: () => void
  detail?: string
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        minHeight: 60,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderColor: c.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {icon && <Icon name={icon} />}
      <View style={{ flex: 1 }}>
        <Label>{title}</Label>
      </View>
      {detail && (
        <Label size={14} muted>
          {detail}
        </Label>
      )}
      <Icon name="next" />
    </Pressable>
  )
}
