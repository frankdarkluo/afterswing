import { useId, useState } from 'react'
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native'
import Svg, { Circle, Defs, Image, LinearGradient, Path, Stop } from 'react-native-svg'
import { Replay } from './Replay'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import { coachMedia } from '../today/homeMedia'
import { pictures, type Picture } from './teaching'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { practiceTap } from '../ui/practiceTap'
import { Label, useColors, usePageSize } from '../ui'

// Chest and ball anchors are in the exported 384 × 384 frames.
// Mirror the entire illustration so the cue follows the same hand as the film.
export function PictureFrames({ left, kind }: { left: boolean; kind: Picture }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const { frames } = coachMedia(kind, dark)
  const key = 'beam' + useId().replace(/[^a-zA-Z0-9]/g, '')
  if (kind === 'height')
    return (
      <View style={{ width: '100%', aspectRatio: 2, transform: [{ scaleX: left ? -1 : 1 }] }}>
        <Svg width="100%" height="100%" viewBox="0 0 704 352">
          <Path d="M0 321 H704 M12 321 L94 273 H618 L698 321" stroke={c.line} strokeWidth={3} fill="none" />
          <Path d="M397 273 V146 L447 176 V321 Z" stroke={c.muted} strokeWidth={3} fill={c.soft} />
          <Path d="M395 145 L449 177 M422 161 V297" stroke={c.muted} strokeWidth={4} />
          <Path
            d="M370 37 H474 V107 H370 Z"
            fill={c.fill}
            stroke={c.accent}
            strokeWidth={2}
            strokeDasharray="6 6"
          />
          {/* The side frame's ball is at (278,197). The arc crosses the window at t=½. */}
          <Path
            d="M200 166 Q422 -90 644 302"
            stroke={c.accent}
            strokeWidth={4}
            strokeDasharray="9 9"
            strokeLinecap="round"
            fill="none"
          />
          <Image href={frames[0]} width={384} height={384} x={-78} y={-31} />
          <Circle cx={422} cy={72} r={12} fill={c.ball} stroke={c.ink} strokeWidth={2} />
          <Path d="M547 174 L564 182 L560 164" stroke={c.accent} strokeWidth={4}
            strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Circle cx={644} cy={302} r={5} fill={c.accent} />
        </Svg>
      </View>
    )
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ position: 'absolute', top: 0, width: '100%', aspectRatio: 2 }}>
        <Svg width="100%" height="100%" viewBox="0 0 704 352">
          <Path
            d="M-4 328 L117 220 H587 L708 328 M56 352 L169 220 M648 352 L535 220 M37 292 H667 M352 292 V352"
            stroke={c.line}
            strokeWidth={2.6}
            fill="none"
          />
        </Svg>
      </View>
      {pictures[kind].labels.map((phase, i) => {
        const id = key + i
        const x = i ? 150 : 155
        const y = i ? 118 : 124
        return (
          <View key={phase} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%', aspectRatio: 1, transform: [{ scaleX: left ? -1 : 1 }] }}>
              <Svg
                width="100%"
                height="100%"
                viewBox={kind === 'bhReady' || kind === 'turn' ? '-16 0 352 352' : '0 0 384 384'}
              >
                <Image href={frames[i]} width={384} height={384} />
                {kind === 'toss' && i === 1 && (
                  <>
                    <Path
                      d="M151 147 H195 M237 147 H272 M242 229 V169 L230 183 M242 169 L254 183"
                      stroke={c.accent}
                      strokeWidth={4}
                      fill="none"
                      strokeLinecap="round"
                    />
                    <Circle cx={216} cy={138} r={10} stroke={c.accent} fill="none" strokeWidth={2} />
                  </>
                )}
                {kind === 'bhReady' && (
                  <>
                    <Defs>
                      <LinearGradient
                        id={id}
                        x1={i ? '0%' : '100%'}
                        x2={i ? '86%' : '12%'}
                        y1="0%"
                        y2={i ? '50%' : '87%'}
                      >
                        <Stop offset="0%" stopColor="#f5ff68" stopOpacity={dark ? 0.78 : 0.9} />
                        <Stop offset="100%" stopColor={dark ? c.accent : '#e2fa26'} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Path
                      d={`M${x} ${y} ` + (i ? 'L336 160 L336 268 Z' : 'L-12 288 L78 348 Z')}
                      fill={'url(#' + id + ')'}
                    />
                    <Circle cx={x} cy={y} r={9} fill="#fff" stroke={c.ball} strokeWidth={3} />
                    {i === 1 && (
                      <Path
                        d="M78 160 C20 196 110 221 208 203 M189 193 L208 203 L194 220"
                        stroke={c.accent}
                        strokeWidth={5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    )}
                  </>
                )}
              </Svg>
            </View>
            <Label size={16}>{phase}</Label>
          </View>
        )
      })}
    </View>
  )
}

const literal: Record<Picture, string> = {
  height: '给过网留点高度',
  early: '球落地前转好肩',
  space: '在侧前方迎球',
  toss: '手臂平稳向上送',
  serve: '挥拍不要中断',
  bhReady: '肩和球拍一起转',
  back: '双臂留出空间',
  turn: '转肩带动双手',
}

// Old notebook turns keep these openings in their reply. Keep any personal context verbatim.
const genericIntros = [
  '试试这个感觉',
  '先做一个小实验，只看一件事。',
  '球下网只告诉我们结果。先试一个小变化，看看球路会不会变。',
]

export function CoachVisual({
  chat = false,
  left,
  kind,
  hideDrill = false,
  intro,
  cue,
}: {
  left: boolean
  kind: Picture
  hideDrill?: boolean
  chat?: boolean
  intro?: string
  cue?: string
}) {
  const [playing, play] = useState(false)
  const [plain, rephrase] = useState(!!cue)
  const c = useColors()
  const { compact } = usePageSize()
  const { video } = coachMedia(kind, useColorScheme() === 'dark')
  const picture = pictures[kind]
  const caption = plain ? (cue ? '' : picture.plain) : picture.image
  const showCount = kind === 'bhReady' && !hideDrill
  return (
    <View style={{ gap: chat ? 6 : 10 }}>
      {!!intro && !genericIntros.includes(intro) && <Label muted size={14}>{intro}</Label>}
      <Label pageTitle size={22}>{plain ? cue ?? literal[kind] : picture.title}</Label>
      {!!caption && <Label>{showCount ? `试 ${lessons.backhand.count}：` : ''}{caption}</Label>}
      {playing ? <Replay source={video} left={left} slow /> : (
        <View style={chat && { width: '100%', maxWidth: compact ? 224 : 288, alignSelf: 'center' }}>
          <PictureFrames left={left} kind={kind} />
        </View>
      )}
      <View
        style={[
          s.row,
          { justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.line, paddingBottom: chat ? 0 : 5 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [s.row, s.tap, pressed && s.pressed]}
          onPress={() => {
            practiceTap()
            play(!playing)
          }}
        >
          {playing ? <ArrowLeft size={20} color={c.ink} /> : <CirclePlay size={21} color={c.ink} />}
          <Label size={chat ? 16 : 18}>{playing ? '返回分解' : '看慢动作'}</Label>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [s.tap, pressed && s.pressed]}
          onPress={() => {
            practiceTap()
            rephrase(!plain)
          }}
        >
          <Label muted>{plain ? '看比喻' : '换个说法'}</Label>
        </Pressable>
      </View>
    </View>
  )
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tap: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.62, transform: [{ scale: 0.96 }] },
})
