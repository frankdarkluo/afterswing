import { useEffect, useId, useState } from 'react'
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native'
import Svg, { Circle, Defs, Image, LinearGradient, Path, Stop } from 'react-native-svg'
import { useVideoPlayer, VideoView } from 'expo-video'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import { coachMedia } from './homeMedia'
import { pictures, type Picture } from './teaching'
import { lessons } from './homeLessons'
import { practiceTap } from './practiceTap'
import { Label, useColors } from './ui'

export function Replay({ source, left, slow }: { source: string | number; left: boolean; slow: boolean }) {
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
  })
  useEffect(() => {
    player.playbackRate = slow ? 0.5 : 1
  }, [player, slow])
  // Expo Web attaches its video element after creating the player.
  useEffect(() => {
    player.play()
  }, [player])
  return (
    <VideoView
      player={player}
      playsInline
      nativeControls
      contentFit="contain"
      style={{ width: '100%', height: 230, transform: [{ scaleX: left ? -1 : 1 }] }}
    />
  )
}

// Chest anchors in the original 384 × 384 ready and unit_turn frames.
// Mirror the entire illustration so the cue follows the same hand as the film.
function PictureFrames({ left, kind }: { left: boolean; kind: Picture }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const { frames } = coachMedia(kind, dark)
  const key = 'beam' + useId().replace(/[^a-zA-Z0-9]/g, '')
  if (kind === 'height')
    return (
      <View style={{ width: '100%', aspectRatio: 2, transform: [{ scaleX: left ? -1 : 1 }] }}>
        <Svg width="100%" height="100%" viewBox="0 0 704 352">
          <Path d="M0 321 H704 M70 321 L165 265 H605 L697 321" stroke={c.line} strokeWidth={3} fill="none" />
          <Image href={frames[0]} width={352} height={352} x={350} />
          <Path d="M238 321 V164 H288 V282" stroke={c.muted} strokeWidth={3} fill={c.soft} />
          <Path d="M236 165 H290 M264 165 V296" stroke={c.muted} strokeWidth={4} />
          <Path
            d="M208 42 H313 V113 H208 Z"
            fill={c.fill}
            stroke={c.accent}
            strokeWidth={2}
            strokeDasharray="6 6"
          />
          <Path
            d="M512 182 Q205 -65 42 311"
            stroke={c.accent}
            strokeWidth={4}
            strokeDasharray="9 9"
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx={263} cy={77} r={12} fill={c.ball} stroke={c.ink} strokeWidth={2} />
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
                      d="M150 156 H272 M242 229 V169 L230 183 M242 169 L254 183"
                      stroke={c.accent}
                      strokeWidth={4}
                      fill="none"
                      strokeLinecap="round"
                    />
                    <Circle cx={201} cy={137} r={16} stroke={c.accent} fill="none" strokeWidth={2} />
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

export function CoachVisual({
  chat = false,
  left,
  kind,
  hideDrill = false,
  intro = '试试这个感觉',
}: {
  left: boolean
  kind: Picture
  hideDrill?: boolean
  chat?: boolean
  intro?: string
}) {
  const [playing, play] = useState(false)
  const [plain, rephrase] = useState(false)
  const c = useColors()
  const { video } = coachMedia(kind, useColorScheme() === 'dark')
  const picture = pictures[kind]
  return (
    <View style={{ gap: 10 }}>
      {chat ? (
        <Label>{intro}</Label>
      ) : (
        <View style={s.row}>
          <View style={{ backgroundColor: c.ball, width: 11, height: 11, borderRadius: 6 }} />
          <View style={{ flex: 1 }}>
            <Label muted>{intro}</Label>
          </View>
        </View>
      )}
      <Label size={chat ? 16 : 24}>{plain ? literal[kind] : picture.title}</Label>
      {playing ? <Replay source={video} left={left} slow /> : <PictureFrames left={left} kind={kind} />}
      <Label>{plain ? picture.plain : picture.image}</Label>
      <View
        style={[
          s.row,
          { justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.line, paddingBottom: 5 },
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
      {kind === 'bhReady' && !hideDrill && (
        <>
          <Label size={chat ? 16 : 21}>下次试 {lessons.backhand.count}</Label>
          <Label>只看一件事，球落地前转好肩了吗？</Label>
        </>
      )}
    </View>
  )
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tap: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.62, transform: [{ scale: 0.96 }] },
})
