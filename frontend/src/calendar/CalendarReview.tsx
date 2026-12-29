import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import CalendarDays from 'lucide-react-native/icons/calendar-days'
import CalendarClock from 'lucide-react-native/icons/calendar-clock'
import Film from 'lucide-react-native/icons/film'
import History from 'lucide-react-native/icons/history'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { offsetDay, type Training, type TrainingLabel } from '@afterswing/core'
import { exercise, type Exercise } from '../today/drills'
import { Button, font, Label, styles, useColors } from '../ui'
import { PageHeader, Row, SubpageTitle } from '../ui/Sections'
import { practiceTap } from '../ui/practiceTap'
import { calendarHistory, short } from './review'
import { videoMarks } from './markers'
import { Dates } from './Dates'
import { WeekDetails } from './WeekDetails'
import { TopicReview, type Selection } from './TopicReview'
import { VideoReview } from './VideoReview'
import { PracticeVisit, type Plan } from './PracticeVisit'

export type CalendarProps = {
  sessions: Training[]
  today: string
  notice: ReactNode
  visualHistory?: ReactNode
  sampleOnOpen: boolean
  left: boolean
  resume: boolean
  visible: boolean
  saved?: Training
  plan?: Plan
  back: () => void
  top: () => void
  open: (s: Training) => void
  save: (s: Training) => void
  study: (p: Exercise) => void
  record: (p: Exercise) => void
  add: (date: string) => void
  ask: (question: string, ids: string[]) => void
}

function sample(date: string): Training[] {
  return ['这次有时间转肩了。', '打完短球还在往前冲。'].map((text, i) => ({
    id: 'sample-' + i, date: offsetDay(date, -7 * i), text, kind: '对拉', minutes: 60, blocks: [],
    practice: { topic: 'adjust', alternate: false },
  }))
}

const titles = { month: '训练月历', topic: '一拍的变化', clips: '回看这一拍', visit: '练习回访', week: '每周练习', sample: '回顾示例' }
type Detail = 'clips' | 'visit' | 'week' | 'sample'

export function CalendarReview(props: CalendarProps) {
  const { sessions, today, notice, left, sampleOnOpen, back, top, open, save, study, record, add, ask, plan, saved, resume, visible } = props
  const c = useColors()
  const history = useMemo(() => calendarHistory(sessions, today), [sessions, today])
  const marks = useMemo(() => videoMarks(history.past), [history.past])
  // Pick an entry view on arrival. Saving a second note should not whisk the player away from the selected day.
  const [month, showMonth] = useState(!history.canCompare)
  const [detail, show] = useState<Detail | undefined>(sampleOnOpen ? 'sample' : undefined)
  const [choice, change] = useState<Selection>({})
  const [date, selectDate] = useState(history.past[0]?.date ?? today)
  const [kind, filter] = useState<TrainingLabel>()
  const [demo, setDemo] = useState(() => sample(today))
  const base = month || !history.canCompare ? 'month' : 'topic'
  const screen = (detail === 'clips' && !marks.length) || (detail === 'visit' && !plan) ? base : detail ?? base
  const example = screen === 'sample'
  const weekly = screen === 'week' || example
  function select(day: string, type?: TrainingLabel) {
    selectDate(day)
    filter(type)
  }
  useEffect(() => {
    if (!saved) return
    select(saved.date)
    // Saving feedback can scroll the focused choice behind the bottom bar.
    if (typeof document !== 'undefined' && document.activeElement?.matches('[aria-pressed]:focus-visible'))
      document.activeElement.scrollIntoView({ block: 'nearest' })
  }, [saved])
  function navigate(next?: Detail) {
    practiceTap()
    show(next)
    top()
  }
  function leave() {
    if (example) select(today)
    if (screen !== base) navigate()
    else if (month && history.canCompare) { showMonth(false); top() }
    else back()
  }
  function link(target: 'clips' | 'visit' | 'week', value?: string) {
    const Icon = target === 'clips' ? Film : target === 'visit' ? CalendarClock : History
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={target === 'week' ? '按周看练习明细' : titles[target]}
        accessibilityValue={value ? { text: value } : undefined}
        onPress={() => navigate(target)} style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 8, minHeight: 54,
          borderTopWidth: 1, borderColor: c.line, opacity: pressed ? .6 : 1 }]}>
        <Icon size={18} color={c.accent} />
        <Text style={{ fontFamily: font(), color: c.accent, fontWeight: '600', fontSize: 15 }}>{titles[target]}</Text>
        <Text style={{ flex: 1, textAlign: 'right', fontFamily: font(), fontSize: 14, color: c.muted }}>{value}</Text>
        <ChevronRight size={16} color={c.muted} />
      </Pressable>
    )
  }
  return (
    <>
      <PageHeader>
        <SubpageTitle title={titles[screen]} back={leave} />
        {screen !== 'month' && !example && (
          <Pressable accessibilityRole="button" accessibilityLabel="按日期查找" onPress={() => { showMonth(true); navigate() }}
            style={({ pressed }) => ({ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .6 : 1 })}>
            <CalendarDays size={22} color={c.accent} />
          </Pressable>
        )}
      </PageHeader>
      {notice}
      {screen === 'topic' && <TopicReview {...{ history, choice, change, open, ask }} />}
      {screen === 'clips' && <VideoReview {...{ marks, open, left, visible, study }} />}
      {screen === 'visit' && plan && <PracticeVisit {...{ plan, today, left, study, record }} />}
      {(screen === 'month' || weekly) && (
        <Dates {...{ today, open, add, weekly, resume, select }} selected={date} data={example ? demo : weekly ? history.past : sessions}
          kind={weekly ? undefined : kind} planned={example || plan?.suspended ? undefined : plan?.visit?.day} />
      )}
      {example && <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Label muted size={14}>训练示例 · 不存入日历</Label><Button title="退出示例" onPress={leave} />
      </View>}
      {weekly && <WeekDetails {...{ today, open, left, study, record, example }} selected={date}
        data={example ? demo : history.past} save={example ? row => setDemo(demo.map(r => r.id === row.id ? row : r)) : save} />}
      {screen === base && <View style={{ marginTop: 6 }}>
        {props.visualHistory}
        {marks.length > 0 && link('clips', `${marks.length} 个视频标记`)}
        {plan && link('visit', plan.suspended ? '原建议已暂停' : (plan.visit?.day ? short(plan.visit.day) + ' · ' : '') +
          (plan.visit?.result === '没帮助' ? '换个观察点' : exercise(plan.pick).drill))}
        {sessions.length ? link('week') : (
          <Row title="回顾示例" label="看两次训练的回顾示例" divider
            onPress={() => { select(today); setDemo(sample(today)); navigate('sample') }} />
        )}
      </View>}
    </>
  )
}
