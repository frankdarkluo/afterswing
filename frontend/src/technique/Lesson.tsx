import { useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import { font, Label, styles, useColors } from '../ui'
import { CourtButton } from '../ui/Courtside'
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

export function VideoLesson({ clip, left, open, expand, ref }: {
  clip?: string; left: boolean; open: boolean; expand: (open: boolean) => void
  ref: React.Ref<HTMLVideoElement>
}) {
  const [failed, fail] = useState(false)
  const lesson = clip && installed[clip]
  if (!lesson) return null
  if (failed) return <View style={{ minHeight: 50, justifyContent: 'center' }}>
    <Label muted size={14}>视频讲解录制中</Label>
  </View>
  const focus = left ? '保留原片方向' : open ? lesson.focus : ''
  return (
    <Group plain>
      <Row title="视频讲解" value={['盖奥', focus, `${lesson.seconds} 秒`].filter(Boolean).join(' · ')} hint={left ? focus : lesson.focus}
        label={open ? '收起视频讲解' : '播放视频讲解'} expanded={open} onPress={() => expand(!open)} />
      {open && <video ref={ref} aria-label={`盖奥讲解：${lesson.focus}`} controls playsInline autoPlay
        src={`./__lessons/${clip}.mp4`} onError={() => { fail(true); expand(false) }}
        style={{ width: '100%', height: 'min(48dvh, 360px)', alignSelf: 'center',
          objectFit: 'contain', borderRadius: 12, marginBottom: 12, background: '#101713' }} />}
    </Group>
  )
}

export function LessonFooter({ clip, hasDraft, ask }: { clip?: string; hasDraft: boolean; ask?: () => void }) {
  const label = hasDraft ? '回到提问草稿' : '就这条问教练'
  return (
    <View style={[styles.row, { marginTop: 6 }]}>
      {(!clip || !installed[clip]) && <Label muted size={14}>视频讲解录制中</Label>}
      {ask && <CourtButton title={label} onPress={ask} style={{ marginLeft: 'auto' }} />}
    </View>
  )
}

export function ActionPoints({ watch, trial, practice }: { watch?: string; trial?: string; practice: () => void }) {
  return (
    <Group plain>
      {watch && <Row reading title="动作要点" detail={watch} />}
      <Row reading title="练这一项" detail={trial} divider={!!watch} onPress={practice} />
    </Group>
  )
}

export function GuideList({ items, show }: { items: Guide[]; show: (guide: Guide) => void }) {
  const c = useColors()
  return (
    <Group plain title="动作">
      <View style={[styles.row, { gap: 0 }]}>
        {items.map((g, i) => (
          <Pressable key={g.id} nativeID={`tech-${g.id}`} accessibilityRole="button" accessibilityLabel={g.label}
            onPress={() => { practiceTap(); show(g) }}
            style={({ pressed }) => ({ width: '50%', minHeight: 46, justifyContent: 'center', paddingRight: 6,
              borderTopWidth: i > 1 ? 1 : 0, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: c.accent, fontWeight: '600', fontFamily: font(), fontSize: 15 }}>{g.label}</Text>
          </Pressable>
        ))}
      </View>
    </Group>
  )
}
