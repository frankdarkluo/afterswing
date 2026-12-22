import { Image, Pressable, Text, useColorScheme, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import NotebookPen from 'lucide-react-native/icons/notebook-pen'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import type { Training } from '@afterswing/core'
import { lessons, type Topic } from '@afterswing/core/coaching/homeLessons.ts'
import { note, short } from '../calendar/review'
import { font, Label, styles, useColors, usePageSize } from '../ui'
import { Group } from '../ui/Sections'
import { practiceTap } from '../ui/practiceTap'
import type { Picture } from '../technique/teaching'
import { coachMedia, homeMedia } from './homeMedia'

export function TodayLead({ cue, goal, focus, picture, left, resume, record, study }: {
  cue?: string; goal?: string; focus?: Topic; picture?: Picture; left: boolean; resume: boolean
  record: () => void; study: (topic: Topic) => void
}) {
  const c = useColors()
  const { width, phone, compact } = usePageSize()
  const next = focus && lessons[focus].goal
  const size = compact ? 116 : Math.min(phone ? 150 : 186, width * .38)
  const title = next || cue || goal || '今天打得怎么样？'
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 2,
      borderBottomWidth: 1, paddingBottom: compact ? 10 : 16, paddingTop: compact ? 0 : 6, borderColor: c.line }}>
      <View style={{ flex: 1, alignItems: 'flex-start', gap: 15, zIndex: 1 }}>
        <View style={{ gap: 5 }}>
          {focus ? (
            <Pressable accessibilityRole="button" accessibilityLabel={'下次重点 · ' + next}
              onPress={() => { practiceTap(); study(focus) }}
              style={({ pressed }) => [styles.row, { minHeight: 44, flexWrap: 'nowrap', gap: 2, opacity: pressed ? .65 : 1 }]}>
              <Label size={14} muted>下次重点</Label><ChevronRight size={16} color={c.muted} />
            </Pressable>
          ) : cue || goal ? (
            <Label size={14} muted>{cue ? '下次试试' : '我的目标'}</Label>
          ) : null}
          <Text numberOfLines={2} style={{ color: c.ink, fontFamily: font(true), lineHeight: 35, fontSize: width < 350 ? 23 : 27 }}>{title}</Text>
          {!phone && !focus && !cue && !goal && <Label size={14} muted>记下印象最深的一拍。</Label>}
        </View>
        <Pressable accessibilityRole="button" onPress={record}
          style={({pressed}) => [styles.row, { minHeight: 46, flexWrap: 'nowrap', borderRadius: 23, paddingHorizontal: 19,
            backgroundColor: c.accent, opacity: pressed ? 0.72 : 1 }]}>
          <NotebookPen size={18} strokeWidth={1.8} color={c.on} />
          <Text style={{ fontFamily: font(), fontSize: 16, fontWeight: '600', color: c.on }}>{resume ? '继续记录' : '随手记'}</Text>
        </Pressable>
      </View>
      <View pointerEvents="none" style={{ width: size, height: size * 1.02, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: size, height: size, right:0 }}>
          <Svg viewBox="0 0 160 160" width="100%" height="100%" fill="none">
            <Path d="M4 127L40 67H111L157 133L26 147Z" fill={c.soft} />
            <Path d="M2 129L40 67H111L157 133L26 147 M27 145L52 66M132 143L102 66M33 115L119 109M76 70V112M14 98L142 94" stroke={c.paper} strokeWidth={2.5} />
            <Path d="M86 67Q113 31 149 37" stroke={c.accent} strokeWidth="1.4" strokeDasharray="3 4" strokeLinecap="round" />
            <Circle cx={143} cy={36.5} r={5.9} stroke={c.ink} strokeWidth={1.1} fill={c.ball} />
            <Path d="M145 31Q140 36 145 42" stroke={c.ink} strokeWidth={.85} />
          </Svg>
        </View>
        <Motion size={size} topic={focus} picture={picture} left={left} />
      </View>
    </View>
  )
}

export function Records({ rows, open }: { rows: Training[]; open: (s: Training) => void }) {
  const c = useColors()
  const { phone } = usePageSize()
  return (
    <Group plain title="最近记录">
      {rows.map((s, i) => (
        <Pressable key={s.id} accessibilityRole="button" accessibilityHint="查看和编辑这次训练"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: phone ? 6 : 9,
            borderTopWidth: i ? 1 : 0, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}
          onPress={() => open(s)}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Label muted size={13}>{short(s.date)}  ·  {s.kind}{s.minutes ? `  ·  ${s.minutes} 分钟` : ''}</Label>
            <Text numberOfLines={phone ? 1 : 2} style={{ color:c.ink, fontFamily:font(), fontSize:15, lineHeight:24 }}>
              {note(s).trimStart()}
            </Text>
          </View>
          <ChevronRight size={18} color={c.muted} />
        </Pressable>
      ))}
    </Group>
  )
}

function Motion({ size, topic, picture, left }: { size: number; topic?: Topic; picture?: Picture; left: boolean }) {
  const dark = useColorScheme() === 'dark'
  const poses = picture && !topic ? coachMedia(picture, dark).frames : homeMedia(topic ?? 'backhand', dark).frames
  return (
    <View style={{ width: size, height: size, alignSelf: 'center', transform: [{ scaleX: left ? -1 : 1 }] }}>
      <Image source={poses[1] ?? poses[0]} style={{ width: size, height: size }} />
    </View>
  )
}
