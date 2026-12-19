import { useEffect, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import CalendarClock from 'lucide-react-native/icons/calendar-clock'
import Check from 'lucide-react-native/icons/check'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import { offsetDay, weekOf } from '@afterswing/core'
import { lessons, mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { exercise, type Exercise } from '../today/drills'
import { visitResults, type Visit } from '../today/home'
import { PracticeArt } from '../today/PracticeCourt'
import { Button, font, Label, useColors } from '../ui'
import { SectionTitle } from '../ui/Sections'
import { short } from './review'

export type Plan = {
  pick: Exercise
  visit?: Visit
  suspended: boolean
  update: (visit: Visit) => void
  clear: () => void
  temporary: boolean
}

type Props = {
  plan: Plan
  today: string
  left: boolean
  study: (pick: Exercise) => void
  record: (pick: Exercise) => void
}

export function PracticeVisit({ plan, today, left, study, record }: Props) {
  const c = useColors()
  const { pick, visit, update, suspended } = plan
  const { day, result } = visit ?? {}
  const drill = exercise(pick)
  const paused = suspended || result === '没帮助'
  const [panel, show] = useState<'date' | 'result'>()
  const choices = useRef<View>(null)
  useEffect(() => {
    if (panel !== 'result' || Platform.OS !== 'web') return
    const node = choices.current as unknown as HTMLElement | null
    node?.scrollIntoView({ block: 'nearest' })
  }, [panel])
  const date = day
    ? `${day.slice(0, 4) === today.slice(0, 4) ? '' : day.slice(0, 4) + ' 年 '}${short(day)}`
    : '下次上场'
  const link = [s.text, { color: c.accent }]
  return (
    <>
      <View style={[s.week, { borderColor: c.line }]}>
        {weekOf(day ?? today).map((d, i) => (
          <View key={d} style={{ alignItems: 'center', gap: 4 }}>
            <Label muted size={13}>{'一二三四五六日'[i]}</Label>
            <View style={[s.day, d === day && { borderWidth: 1, borderStyle: 'dashed', borderColor: c.accent, backgroundColor: c.soft },
              d === today && { backgroundColor: c.accent }]}>
              <Text style={[s.text, { color: d === today ? c.on : c.ink }]}>{+d.slice(-2)}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={[s.line, { marginTop: 20 }]}>
        <CalendarClock size={16} color={c.accent} />
        <Text style={[link, { fontSize: 14 }]}>{suspended ? '原建议已暂停' : day && day < today ? '原定日期' : '下次计划'}
          {day || !suspended ? ` · ${date}` : ''}</Text>
      </View>
      <View style={[s.line, { gap: 14, marginTop: 7 }]}>
        <View style={{ flex: 1, gap: 7 }}>
          <Label pageTitle size={25}>{paused ? '换个观察点' : pick.alternate ? drill.drill : lessons[pick.topic].goal}</Label>
          <Label>{paused ? '先放下这组，回首页选个新重点。'
            : `${drill.count}。${left ? mirrorCue(drill.instruction) : drill.instruction}`}</Label>
          {!suspended && <Pressable accessibilityRole="button" aria-expanded={panel === 'date'}
            onPress={() => show(panel === 'date' ? undefined : 'date')} style={action}>
            <Text style={[link, { fontSize: 14 }]}>{panel === 'date' ? '收起日期' : day ? '换一天' : '选一天'}</Text>
            <ChevronRight size={15} color={c.accent} />
          </Pressable>}
        </View>
        {!paused && <View style={{ width: '29%', maxWidth: 110 }}><PracticeArt pick={pick} left={left} /></View>}
      </View>
      {!suspended && panel === 'date' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {[1, 2, 3, 4, 5, 6, 7, 0].map((n) => {
            const next = n ? offsetDay(today, n) : undefined
            const active = next === day
            return (
              <Pressable key={n} accessibilityRole="button" aria-selected={active}
                accessibilityLabel={next ? `安排到 ${next}` : '先不定日期'}
                onPress={() => { update({ ...visit, day: next }); show(undefined) }}
                style={({ pressed }) => [s.date, { borderColor: c.line, backgroundColor: active ? c.accent : c.panel, opacity: pressed ? 0.65 : 1 }]}>
                <Text style={[s.text, { fontSize: 14, color: active ? c.on : c.ink }]}>{next ? next.slice(5).replace('-', '.') : '先不定'}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      {!paused && (
        <View style={[s.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Pressable accessibilityRole="button" onPress={() => study(pick)} style={action}>
            <CirclePlay size={17} color={c.accent} />
            <Text style={link}>看练习示范</Text>
            <ChevronRight size={16} color={c.accent} />
          </Pressable>
          <Button title="记下这次练习" onPress={() => record(pick)} />
        </View>
      )}
      {(!suspended || result) && <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: c.line }}>
        <SectionTitle>上次试这组的感受</SectionTitle>
        <Label muted size={15}>{result ? `「${drill.drill}」` : `试过「${drill.drill}」了吗？`}</Label>
        {panel === 'result' ? (
          <View ref={choices}>
            {visitResults.map((answer) => (
              <Pressable key={answer} accessibilityRole="button" aria-selected={answer === result}
                onPress={() => { update({ ...visit, result: answer }); show(undefined) }}
                style={({ pressed }) => [s.answer, { borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
                <Text style={[s.text, { color: answer === result ? c.accent : c.ink }]}>{answer}</Text>
                {answer === result && <Check size={18} color={c.accent} />}
              </Pressable>
            ))}
            <View style={[s.line, { justifyContent: 'space-between' }]}>
              <Button title={result ? '取消' : '先不填'} onPress={() => show(undefined)} />
              {!!result && <Button title="清除感受" onPress={() => { update({ day }); show(undefined) }} />}
            </View>
          </View>
        ) : (
          <Pressable accessibilityRole="button" aria-expanded={false} onPress={() => show('result')}
            style={({ pressed }) => [s.cta, { backgroundColor: result ? c.soft : c.accent, opacity: pressed ? 0.65 : 1 }]}>
            <Text style={[s.text, { color: result ? c.accent : c.on }]}>{result ? `${result} · 更改` : '记下感受'}</Text>
          </Pressable>
        )}
      </View>}
      <View style={[s.line, { marginTop: 18, flexWrap: 'wrap', justifyContent: 'space-between' }]}>
        <Label muted size={13}>{plan.temporary ? '只在本次体验中保留' : '只存本机，换重点时清除'}</Label>
        <Button title="取消下次重点" onPress={plan.clear} />
      </View>
    </>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  text: { fontFamily: font(), fontSize: 15, fontWeight: '600', lineHeight: 22 },
  week: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, paddingBottom: 16 },
  day: { width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  date: { width: '23%', marginHorizontal: '1%', marginVertical: 3, borderWidth: 1, borderRadius: 13,
    minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  answer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 47, borderBottomWidth: 1 },
  cta: { marginTop: 12, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 19, minHeight: 46, borderRadius: 23 },
})
const action = ({ pressed }: { pressed: boolean }) => [s.line, { minHeight: 44, alignSelf: 'flex-start' as const, opacity: pressed ? 0.6 : 1 }]
