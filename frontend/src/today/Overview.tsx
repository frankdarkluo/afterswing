import { Image, Pressable, useColorScheme, View } from 'react-native'
import { strokes, summarize, weekOf, type Training } from '@afterswing/core'
import { localDay as day } from '@afterswing/core/feedback/context.mjs'
import { Label, styles, useColors } from '../ui'
import { homeMedia } from './homeMedia'

export function Records({ rows, open }: { rows: Training[]; open: (s: Training) => void }) {
  const c = useColors()
  return (
    <View>
      {!rows.length && <Label muted>还没有记录。</Label>}
      {rows.map((s) => (
        <Pressable
          key={s.id}
          accessibilityRole="button"
          style={[styles.line, { borderColor: c.line }]}
          onPress={() => open(s)}
        >
          <Label muted size={14}>
            {s.date} · {s.kind}
            {s.minutes ? ' · ' + s.minutes + ' 分钟' : ''}
            {s.blocks.length ? ' · ' + s.blocks.length + ' 组 · ' + summarize([s]).balls + ' 球' : ''}
          </Label>
          <Label>{s.text || s.score || s.blocks.map((b) => strokes[b.category].name).join(' · ')}</Label>
        </Pressable>
      ))}
    </View>
  )
}

export function Motion({
  size,
  backhand = false,
  left = false,
}: {
  size: number
  backhand?: boolean
  left?: boolean
}) {
  const dark = useColorScheme() === 'dark'
  // The grip lesson uses the forehand sequence ending at contact, before the follow-through.
  const poses = homeMedia(backhand ? 'backhand' : 'grip', dark).frames
  const c = useColors()
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', transform: [{ scaleX: left ? -1 : 1 }] }}>
      {poses.map((src, i) => (
        <Image
          key={i}
          source={src}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            left: (i - 1) * size * 0.115,
            opacity: [0.13, 0.24, 1][i],
            tintColor: i < 2 ? c.ink : undefined,
          }}
        />
      ))}
    </View>
  )
}

export function Week({ sessions }: { sessions: Training[] }) {
  const c = useColors()
  const today = day()
  const days = weekOf(today)
  const rows = sessions.filter((s) => days.includes(s.date))
  return (
    <View style={{ gap: 12, marginTop: 6 }}>
      <Label>本周练了 {rows.length} 次</Label>
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            position: 'absolute',
            left: '7%',
            right: '7%',
            height: 1,
            top: 11,
            backgroundColor: c.line,
          }}
        />
        {days.map((date, i) => {
          const count = rows.filter((s) => s.date === date).length
          const current = date === today
          const width = current ? 16 : count ? Math.min(17, 9 + count * 2) : 5
          return (
            <View key={date} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  height: 22,
                  width: 22,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: c.paper,
                }}
              >
                <View
                  style={{
                    width,
                    height: width,
                    borderRadius: 10,
                    backgroundColor: current ? c.ball : count ? c.accent : c.line,
                    borderWidth: current ? 1 : 0,
                    borderColor: c.ink,
                  }}
                />
              </View>
              <Label size={14} muted={!current}>
                {'一二三四五六日'[i]}
              </Label>
            </View>
          )
        })}
      </View>
    </View>
  )
}
