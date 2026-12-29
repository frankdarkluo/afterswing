import { Platform, Pressable, Text, View } from 'react-native'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import NotebookPen from 'lucide-react-native/icons/notebook-pen'
import { offsetDay, summarize, trainingLabel, weekOf, type Training, type TrainingLabel } from '@afterswing/core'
import { font, Label, styles, useColors, usePageSize } from '../ui'
import { practiceTap } from '../ui/practiceTap'
import { note, short } from './review'
import type { CalendarProps } from './CalendarReview'

const weekdays = '一二三四五六日'
const weekday = (date: string) => (new Date(date + 'T12:00Z').getUTCDay() + 6) % 7
type Props = Pick<CalendarProps, 'today' | 'open' | 'add' | 'resume'> & {
  data: Training[]
  selected: string
  select: (date: string, kind?: TrainingLabel) => void
  kind?: TrainingLabel
  weekly: boolean
  planned?: string
}

function Totals({ rows }: { rows: Training[] }) {
  const c = useColors()
  const { count, minutes, balls } = summarize(rows)
  const large = { color: c.ink, fontFamily: font(true), fontSize: 19, lineHeight: 28 }
  const number = (n: number, unit: string) => (
    <Text style={{ color: c.ink, fontFamily: font(), fontSize: 15 }}><Text style={large}>{n}</Text> {unit}</Text>
  )
  return (
    <View accessibilityLiveRegion="polite" style={[styles.row, { gap: 12, minHeight: 38 }]}>
      {number(count, '次')}
      {minutes >= 60 && number(Math.floor(minutes / 60), '小时')}
      {!!(minutes % 60) && number(minutes % 60, '分')}
      {!minutes && !!count && <Label>未记时长</Label>}
      {!!balls && number(balls, '球')}
      {!!minutes && !balls && <View style={[styles.row, { marginLeft: 'auto', flexWrap: 'nowrap', gap: 4 }]}>
        {[7, 10, 14].map((size, i) => <View key={size} style={{ width: size, height: size, borderRadius: 8,
          backgroundColor: i === 2 ? c.accent : c.fill }} />)}
        <Label>时长</Label>
      </View>}
    </View>
  )
}

export function Dates({ data, today, selected, select, kind, weekly, planned, open, add, resume }: Props) {
  const c = useColors()
  const { width } = usePageSize()
  const month = selected.slice(0, 7)
  const first = month + '-01'
  const start = weekday(first)
  const days = weekly ? weekOf(selected) : Array.from(
    { length: start + new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate() },
    (_, i) => i < start ? '' : offsetDay(first, i - start),
  )
  const inMonth = data.filter(s => s.date.startsWith(month))
  const kinds = [...new Set(inMonth.map(trainingLabel))]
  const filter = kind && kinds.includes(kind) ? kind : undefined
  const filtered = weekly ? data.filter(row => days.includes(row.date)) : inMonth.filter(row => !filter || filter === trainingLabel(row))
  const daily = new Map<string, Training[]>()
  for (const row of filtered) {
    if (!daily.has(row.date)) daily.set(row.date, [])
    daily.get(row.date)!.push(row)
  }
  const active = daily.get(selected) ?? []
  function arrow(delta: number) {
    const Icon = delta < 0 ? ChevronLeft : ChevronRight
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={(delta < 0 ? '上' : '下') + (weekly ? '周' : '月')}
        style={({ pressed }) => ({ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .6 : 1 })}
        onPress={() => {
          if (weekly) return select(offsetDay(selected, 7 * delta))
          const target = offsetDay(first, delta < 0 ? -1 : 32).slice(0, 7)
          select(data.find(s => s.date.startsWith(target))?.date ?? (today.startsWith(target) ? today : target + '-01'))
        }}>
        <Icon size={19} color={c.ink} />
      </Pressable>
    )
  }
  const action = { color: c.accent, fontFamily: font(), fontSize: 15, fontWeight: '600' } as const
  const goToday = (selected !== today || filter) && (
    <Pressable accessibilityRole="button" accessibilityLabel="回到今天" onPress={() => select(today)}
      style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={action}>今天</Text>
    </Pressable>
  )
  return (
    <>
      <View style={[styles.row, { gap: 0 }]}>
        <View style={[styles.row, { flex: 1, alignItems: 'baseline', gap: 9 }]}>
          <Label pageTitle size={26}>{+month.slice(5)} 月</Label>
          <Label>{month.slice(0, 4)}</Label>
        </View>
        {goToday}
        {arrow(-1)}{arrow(1)}
      </View>
      {!weekly && data.length > 0 && <Totals rows={filtered.filter(r => r.date <= today)} />}
      {/* Use the page gutters on small screens instead of clipping Monday and Sunday under zoom. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6,
        marginHorizontal: width < 350 ? -16 : 0 }}>
        {[...weekdays].map(w => <View key={w} style={{ width: '14.28%', alignItems: 'center', paddingVertical: 5,
          borderBottomWidth: 1, borderColor: c.line, marginBottom: 4 }}>
          <Label>{w}</Label>
        </View>)}
        {days.map((date, i) => {
          if (!date) return <View key={i} style={{ width: '14.28%' }} />
          const rows = daily.get(date) ?? []
          const minutes = summarize(rows).minutes
          const played = date <= today && rows.length > 0
          const long = played && minutes >= 75
          const picked = selected === date
          const plannedDay = date === planned
          const size = played ? Math.min(34, 24 + Math.round(minutes / 6)) : 30
          return (
            <Pressable key={date} accessibilityRole="button" aria-selected={picked}
              accessibilityLabel={`${date}，${rows.length}条记录`}
              accessibilityHint={plannedDay ? '约好了练习' : undefined}
              onPress={() => { practiceTap(); select(date, filter) }}
              style={({ pressed }) => ({ width: '14.28%', minHeight: 44, alignItems: 'center',
                justifyContent: 'center', opacity: pressed ? .6 : 1 })}>
              <View style={{ width: 40, maxWidth: '100%', aspectRatio: 1, borderRadius: 20, borderWidth: picked || plannedDay ? 1.25 : 0,
                borderStyle: plannedDay && !picked ? 'dashed' : 'solid', borderColor: picked ? c.ink : c.accent,
                alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: size, height: size, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: long ? c.accent : played ? c.fill : plannedDay ? c.soft : 'transparent' }}>
                  <Text style={{ fontFamily: font(), fontSize: 15, fontWeight: played ? '700' : '400',
                    color: long ? c.on : date > today && !plannedDay ? c.muted : c.ink }}>{+date.slice(8)}</Text>
                </View>
                {date === today && <View style={{ position: 'absolute', bottom: 2, width: 4, height: 4,
                  borderRadius: 2, backgroundColor: long ? c.on : c.ink }} />}
              </View>
            </Pressable>
          )
        })}
      </View>
      {!weekly && (
        <>
          <View style={[styles.row, { borderBottomWidth: 1, borderColor: c.line, marginTop: 8, gap: 0, justifyContent: 'space-around' }]}>
            {kinds.length > 1 && [undefined, ...kinds].map(k => (
              <Pressable key={k ?? '全部'} accessibilityRole="button" aria-selected={filter === k}
                onPress={() => select(inMonth.find(s => !k || trainingLabel(s) === k)!.date, k)}
                style={{ minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center',
                  borderBottomWidth: 2, borderColor: filter === k ? c.accent : 'transparent' }}>
                <Text style={[action, { color: filter === k ? c.accent : c.ink }]}>{k ?? '全部'}</Text>
              </Pressable>
            ))}
          </View>
          <View accessibilityLiveRegion="polite" style={{ paddingVertical: 10 }}>
            {active.map(row => (
              <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`看原文 ${row.date} ${trainingLabel(row)}`}
                onPress={() => open(row)} style={({ pressed }) => ({ minHeight: 57, gap: 5, paddingVertical: 8, opacity: pressed ? .6 : 1 })}>
                <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
                  <View style={{ flex: 1 }}><Label>
                    {short(selected)}　周{weekdays[weekday(selected)]}　·　{trainingLabel(row)}{row.minutes ? `　${row.minutes} 分钟` : ''}
                  </Label></View>
                  <ChevronRight size={17} color={c.muted} />
                </View>
                <Text numberOfLines={3} style={{ fontFamily: font(), color: c.ink, fontSize: 14, lineHeight: 23,
                  ...(Platform.OS === 'web' && { textWrap: 'balance' }) }}>{note(row)}</Text>
              </Pressable>
            ))}
            <View style={[styles.row, { flexWrap: 'nowrap', justifyContent: 'space-between', minHeight: 46 }]}>
              {!active.length && <View style={{ flex: 1 }}>
                <Label>{short(selected)}{selected === planned ? ' · 约好了练习' : selected > today
                  ? ' · 还没到这天' : filter ? ` · 没记${filter}` : data.length ? ' · 没有记录' : ' · 还没有记录'}</Label>
              </View>}
              {selected <= today && (
                <Pressable accessibilityRole="button" onPress={() => add(selected)}
                  style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', minHeight: 44, opacity: pressed ? .6 : 1,
                    paddingHorizontal: active.length ? 0 : 15, borderRadius: 22, backgroundColor: active.length ? 'transparent' : c.accent }]}>
                  <NotebookPen color={active.length ? c.accent : c.on} size={16} />
                  <Text style={[action, !active.length && { color: c.on }]}>
                    {resume ? '继续记录' : active.length ? '再记一篇' : selected === today ? '随手记' : '补记这天'}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </>
      )}
    </>
  )
}
