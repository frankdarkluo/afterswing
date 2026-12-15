import { useEffect, useId, useState } from 'react'
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native'
import Svg, { Circle, Defs, Image, LinearGradient, Path, Stop } from 'react-native-svg'
import { useVideoPlayer, VideoView } from 'expo-video'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import { homeMedia } from './homeMedia'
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
function TurnFrames({ left }: { left: boolean }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const { frames } = homeMedia('backhand', dark)
  const key = 'beam' + useId().replace(/[^a-zA-Z0-9]/g, '')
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
      {['准备', '转肩'].map((phase, i) => {
        const id = key + i
        const x = i ? 150 : 155
        const y = i ? 118 : 124
        return (
          <View key={phase} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%', aspectRatio: 1, transform: [{ scaleX: left ? -1 : 1 }] }}>
              <Svg width="100%" height="100%" viewBox="-16 0 352 352">
                <Image href={frames[i]} width={384} height={384} />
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
              </Svg>
            </View>
            <Label size={16}>{phase}</Label>
          </View>
        )
      })}
    </View>
  )
}

export function ShoulderTurn({ left, intro = '试试这个感觉' }: { left: boolean; intro?: string }) {
  const [playing, play] = useState(false)
  const [plain, rephrase] = useState(false)
  const c = useColors()
  const { video } = homeMedia('backhand', useColorScheme() === 'dark')
  return (
    <View style={{ gap: 10 }}>
      <View style={s.row}>
        <View style={{ backgroundColor: c.ball, width: 11, height: 11, borderRadius: 6 }} />
        <View style={{ flex: 1 }}>
          <Label muted>{intro}</Label>
        </View>
      </View>
      <Label size={24}>{plain ? '肩和球拍一起转' : '想象胸前有盏手电筒'}</Label>
      {playing ? <Replay source={video} left={left} slow /> : <TurnFrames left={left} />}
      <Label>
        {plain ? '一看出来球到反手，两手握住拍，让肩带着拍一起转。' : '球落地前，让胸前的光先照向侧网。'}
      </Label>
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
          <Label size={18}>{playing ? '返回分解' : '看慢动作'}</Label>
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
      <Label size={21}>下次试 {lessons.backhand.count}</Label>
      <Label>只看一件事，球落地前转好肩了吗？</Label>
    </View>
  )
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tap: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.62, transform: [{ scale: 0.96 }] },
})
