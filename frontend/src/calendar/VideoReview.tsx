import { useRef, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import BookOpen from 'lucide-react-native/icons/book-open'
import Film from 'lucide-react-native/icons/film'
import Play from 'lucide-react-native/icons/play'
import X from 'lucide-react-native/icons/x'
import type { Training } from '@afterswing/core'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { Replay } from '../technique/Replay'
import { TechniqueFilm } from '../technique/TechniqueFilm'
import { motions } from '../today/homeAssets'
import { homeMedia } from '../today/homeMedia'
import type { Exercise } from '../today/drills'
import { comparisons, type Shot } from '../training/comparison'
import { font, Label, useColors } from '../ui'
import { practiceTap } from '../ui/practiceTap'
import { SectionTitle } from '../ui/Sections'
import { teachingIndex, type VideoMark } from './markers'

const teaching = teachingIndex((shot, i) => motions[shot].steps[i][0])
type Props = {
  marks: VideoMark[]
  open: (row: Training) => void
  study: (pick: Exercise) => void
  left: boolean
  visible: boolean
}

function Demonstration({ mark, left, open, study }: Pick<Props, 'left' | 'open' | 'study'> & { mark: VideoMark & { shot: Shot } }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const { frames, steps, video } = homeMedia(mark.shot, dark)
  const [title] = comparisons[mark.shot]
  const trigger = useRef<View>(null)
  const [phase, select] = useState<number>()
  const [playing, play] = useState(false)
  const [slow, speed] = useState(true)
  const caption = (text: string) => left ? mirrorCue(text) : text
  const web = Platform.OS === 'web' && typeof video === 'string'
  function back() {
    play(false)
    requestAnimationFrame(() => trigger.current?.focus())
  }
  return (
    <>
      <View style={[s.row, { minHeight: 50, gap: 6, flexWrap: 'wrap', alignContent: 'center' }]}>
        <View style={{ flexGrow: 1 }}><Label pageTitle size={21}>{title}</Label></View>
        {playing && !web ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="关闭示范" style={s.icon} onPress={back}>
            <X color={c.accent} size={19} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="切换播放速度"
            accessibilityValue={{ text: slow ? '半速' : '原速' }} style={s.icon} onPress={() => speed(!slow)}>
            <Text style={[s.link, { color: c.accent }]}>{slow ? '0.5×' : '1.0×'}</Text>
          </Pressable>
        </> : <Label muted size={14}>手动对齐 · {mark.time} 秒</Label>}
      </View>
      {playing ? (web
        ? <TechniqueFilm source={video} left={left} replay={{ slow, setSlow: speed, back }} />
        : <Replay source={video} left={left} slow={slow} />) : (
        <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel="播放教学示范" onPress={() => play(true)}
          accessibilityHint={phase === undefined ? steps.map(([name]) => caption(name)).join('，') : caption(steps[phase][0])}
          style={({ pressed }) => [s.court, { backgroundColor: c.soft, opacity: pressed ? 0.75 : 1 }]}>
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} viewBox="0 0 360 200" preserveAspectRatio="none">
            <Path d="M21 200L109 69H251L339 200M70 200L127 69M290 200L233 69M180 67V144M45 165H315M59 144H301M30 77H330"
              stroke={dark ? c.muted : c.paper} opacity={dark ? 0.4 : 1} strokeWidth={1.5} fill="none" />
          </Svg>
          <View style={[s.row, { justifyContent: 'center', paddingBottom: 12, height: '100%' }]}>
            {frames.map((frame, i) => (phase === undefined || phase === i) && (
              <Image key={i} source={frame} resizeMode="contain"
                style={{ width: phase === undefined ? '37%' : '54%', height: '93%', marginHorizontal: '-3%',
                  transform: [{ scaleX: left ? -1 : 1 }] }} />
            ))}
          </View>
          <View style={[s.play, { backgroundColor: c.accent }]}>
            <Play size={18} color={c.on} fill={c.on} />
          </View>
        </Pressable>
      )}
      <View style={[s.row, { borderBottomWidth: 1, borderColor: c.line }]}>
        {steps.map(([name], i) => {
          const selected = !playing && phase === i
          return (
            <Pressable key={i} accessibilityRole="button" aria-selected={selected}
              onPress={() => { practiceTap(); play(false); select(selected ? undefined : i) }}
              style={[s.icon, { flex: 1, borderBottomWidth: 2, borderColor: selected ? c.accent : 'transparent' }]}>
              <Text style={[s.link, { color: selected ? c.accent : c.muted }]}>{caption(name)}</Text>
            </Pressable>
          )
        })}
      </View>
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
        <Pressable accessibilityRole="button" onPress={() => { play(false); study({ topic: mark.shot, alternate: false }) }}
          style={({ pressed }) => [s.row, { gap: 7, minHeight: 48, opacity: pressed ? .6 : 1 }]}>
          <BookOpen size={17} color={c.accent} />
          <Text style={[s.link, { color: c.accent }]}>看相关练习</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`看原文 ${mark.row.date}，${mark.time} 秒`}
          onPress={() => open(mark.row)} style={({ pressed }) => [s.row, { gap: 5, minHeight: 48, opacity: pressed ? .6 : 1 }]}>
          <Text style={[s.link, { color: c.accent }]}>查看原文</Text>
          <ArrowUpRight size={17} color={c.accent} />
        </Pressable>
      </View>
    </>
  )
}

export function VideoReview({ marks, open, left, visible, study }: Props) {
  const c = useColors()
  const [all, showAll] = useState(false)
  const [chosen, choose] = useState<string>()
  if (!visible) return null
  const demos = marks.flatMap((mark) => {
    const film = teaching.get(mark.description)
    return film ? [{ ...mark, ...film }] : []
  })
  const current = !all && (demos.find((mark) => mark.id === chosen) ?? demos[0])
  if (!marks.length) return <Label muted>在「随手记」添加视频，暂停后标记。</Label>
  return (
    <>
      {!!demos.length && (
        <View style={[s.row, { gap: 22, borderBottomWidth: 1, borderColor: c.line }]}>
          {['对照示范', '视频标记'].map((name, i) => {
            const selected = all === (i === 1)
            return (
              <Pressable key={name} accessibilityRole="button" aria-selected={selected}
                onPress={() => { practiceTap(); showAll(i === 1) }}
                style={[s.icon, { borderBottomWidth: 2, borderColor: selected ? c.accent : 'transparent' }]}>
                <Text style={[s.link, { fontSize: 15, color: selected ? c.accent : c.muted }]}>
                  {name} <Text style={{ fontSize: 12 }}>{i ? marks.length : demos.length}</Text>
                </Text>
              </Pressable>
            )
          })}
        </View>
      )}
      {current && (
        <Demonstration key={current.id + current.shot} mark={current} left={current.left ?? left} {...{ open, study }} />
      )}
      {!demos.length && <SectionTitle>视频标记</SectionTitle>}
      {(current ? demos : marks).map((mark) => {
        const selected = current && current.id === mark.id
        const aligned = teaching.has(mark.description)
        const Icon = !current ? ArrowUpRight : selected ? Film : CirclePlay
        const label = current ? '看对照示范' : '看原文'
        return (
          <Pressable key={mark.id} accessibilityRole="button" aria-selected={current ? selected : undefined}
            accessibilityLabel={`${label} ${mark.row.date}，${mark.time} 秒，${mark.description || mark.row.kind}`}
            onPress={() => { practiceTap(); current ? choose(mark.id) : open(mark.row) }}
            style={({ pressed }) => [s.row, s.item, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={{ fontFamily: font(true), color: selected ? c.accent : c.muted, fontSize: 18 }}>
              {mark.row.date.slice(5).replace('-', '.')}
            </Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.link, { fontSize: 14, color: selected ? c.accent : c.ink }]} numberOfLines={2}>
                {aligned ? mark.description.replace('（手动对齐）', '') : mark.description || `${mark.time} 秒`}
              </Text>
              <Label muted size={13}>{!current && aligned ? '手动对齐' : mark.row.kind}{mark.description && ` · ${mark.time} 秒`}</Label>
            </View>
            <Icon color={selected ? c.accent : c.muted} size={18} />
          </Pressable>
        )
      })}
    </>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  link: { fontFamily: font(), fontSize: 13, fontWeight: '600', lineHeight: 22 },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  court: { width: '100%', aspectRatio: 1.8, minHeight: 176, maxHeight: 236, borderRadius: 14, overflow: 'hidden' },
  play: { position: 'absolute', right: 8, bottom: 7, width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center', paddingLeft: 3 },
  item: { minHeight: 58, borderTopWidth: 1, paddingVertical: 7, gap: 14 },
})
