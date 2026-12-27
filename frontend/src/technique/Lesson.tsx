import { useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import Clapperboard from 'lucide-react-native/icons/clapperboard'
import Target from 'lucide-react-native/icons/target'
import { font, Label, styles, useColors } from '../ui'
import { Group, Row } from '../ui/Sections'
import { practiceTap } from '../ui/practiceTap'
import type { Guide } from './guides'

// Only the opt-in loopback preview supplies an inventory. The exported app
// never probes for missing files, fetches a private index or guesses a URL.
function installedLessons(): Record<string, { focus: string; seconds: number }> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' ||
      !['127.0.0.1', 'localhost'].includes(location.hostname)) return {}
  const data = document.getElementById('afterswing-lessons')?.textContent
  if (!data) return {}
  try { return JSON.parse(data) ?? {} } catch { return {} }
}
const installed = installedLessons()

export function VideoLesson({ clip, left, open, expand }: {
  clip?: string; left: boolean; open: boolean; expand: (open: boolean) => void
}) {
  const c = useColors()
  const [failed, fail] = useState(false)
  const lesson = clip && installed[clip]
  if (!lesson || failed) return (
    <View style={[styles.row, { gap: 7, marginBottom: 14, paddingHorizontal: 5 }]}>
      <Clapperboard size={16} color={c.muted} strokeWidth={1.8} />
      <Label size={14} muted>视频讲解录制中</Label>
    </View>
  )
  return (
    <Group contentStyle={{ marginBottom: 14 }}>
      <Row title="视频讲解" detail={`盖奥 · ${left ? '保留原片方向' : lesson.focus}`} value={`约 ${lesson.seconds} 秒`}
        label={open ? '收起视频讲解' : '播放视频讲解'} icon={<Clapperboard size={19} color={c.accent} strokeWidth={1.8} />}
        expanded={open} onPress={() => expand(!open)} />
      {open && <video aria-label={`盖奥讲解：${lesson.focus}`} controls playsInline autoPlay
        src={`./__lessons/${clip}.mp4`} onError={() => { fail(true); expand(false) }}
        style={{ width: '100%', maxHeight: 'min(58dvh, 480px)', alignSelf: 'center',
          objectFit: 'contain', borderRadius: 12, marginBottom: 12, background: '#101713' }} />}
    </Group>
  )
}

export function ActionPoints({ watch, trial, guide }: { watch: string; trial: string; guide?: boolean }) {
  const c = useColors()
  return (
    <Group contentStyle={{ paddingBottom: 6, marginBottom: 14 }}>
      <Row title="动作要点" icon={<Target size={19} color={c.accent} strokeWidth={1.8} />} />
      {[watch, trial].map((line, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10, borderColor: c.line, borderTopWidth: 1, paddingVertical: 11 }}>
          <View style={{ alignItems: 'center', justifyContent: 'center', width: 22, height: 22, marginTop: 2,
            backgroundColor: c.soft, borderRadius: 11 }}>
            <Text style={{ fontFamily: font(), color: c.accent, fontWeight: '700', fontSize: 13 }}>
              {guide ? (i ? '练' : '看') : i + 1}
            </Text>
          </View>
          <View style={{ flex: 1 }}><Label size={15}>{line}</Label></View>
        </View>
      ))}
    </Group>
  )
}

export function GuideList({ items, show }: { items: Guide[]; show: (guide: Guide) => void }) {
  const c = useColors()
  return (
    <Group plain title="按动作看">
      <View style={[styles.row, { gap: 6 }]}>
        {items.map(g => (
          <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={g.label}
            onPress={() => { practiceTap(); show(g) }}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 13,
              backgroundColor: c.soft, borderRadius: 12, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: c.accent, fontWeight: '600', fontFamily: font(), fontSize: 15 }}>{g.label}</Text>
          </Pressable>
        ))}
      </View>
    </Group>
  )
}
