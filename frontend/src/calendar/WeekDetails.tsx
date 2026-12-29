import { View, Pressable, Text } from 'react-native'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import Check from 'lucide-react-native/icons/check'
import { actualSituation, type Training, practiceLines, shotName, summarize, trainingLabel, weeklyRates } from '@afterswing/core'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { Button, font, Label, useColors } from '../ui'
import { Group, Row } from '../ui/Sections'
import { compareTraining, linked, short, note } from './review'
import { exercise } from '../today/drills'
import { PracticeArt } from '../today/PracticeCourt'
import { CourtButton } from '../ui/Courtside'
import type { CalendarProps } from './CalendarReview'

type Props = Pick<CalendarProps, 'today' | 'open' | 'left' | 'study' | 'record' | 'save'> & {
  selected: string; data: Training[]; example: boolean
}
export function WeekDetails({ today, open, left, study, record, selected, data, example, save }: Props) {
  const c = useColors()
  const y = selected.slice(0, 4)
  const rates = example ? [] : weeklyRates(data)
  const selectedRows = data.filter(r => r.date === selected).map(row => ({
    row, pick: linked(row), match: compareTraining(row, data),
  }))
  const day = selected === today ? '今天' : `${+selected.slice(8)} 日`
  return (
    <>
      <Group plain title={selectedRows.length === 1 ? undefined : day}>
        {selectedRows.map(({ row, pick, match }, index) => {
          const previous = match?.previous
          const group = match?.group
          const { balls } = summarize([row])
          return (
            <View key={row.id} style={{ gap: 6, paddingBottom: 14 }}>
              <Row
                title={[selectedRows.length === 1 && day, trainingLabel(row), row.minutes && `${row.minutes} 分钟`, balls && `已记 ${balls} 球`].filter(Boolean).join(' · ')}
                label={example ? undefined : '查看原记录'}
                divider={index > 0}
                onPress={example ? undefined : () => open(row)}
              />
              {pick && (
                <Pressable accessibilityRole="button" accessibilityLabel="再看练习"
                  accessibilityHint={`${exercise(pick).drill}，${lessons[pick.topic].goal}`}
                  onPress={() => study(pick)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12,
                    minHeight: 56, opacity: pressed ? 0.6 : 1 })}>
                  <View style={{ width: 42 }}><PracticeArt pick={pick} left={left} /></View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Label size={18}>{exercise(pick).drill}</Label>
                    <Text style={{ fontFamily: font(), fontSize: 14, color: c.accent }}>再看练习</Text>
                  </View>
                  <CirclePlay size={20} color={c.accent} />
                </Pressable>
              )}
              {previous ? (
                <>
                  <Label size={17}>前后对照</Label>
                  {group && (
                    <Label size={15} balance>
                      {shotName(group)} · {actualSituation(row, group)} · {group.serve ? '进界 / 统计球数' : '进球 / 总球数'}
                    </Label>
                  )}
                  {match.subject && (
                    <Label size={15}>{match.subject} · {trainingLabel(row)}</Label>
                  )}
                  <View>
                    {[previous, row].map((r, i) => (
                      <Pressable
                        key={r.id}
                        disabled={example}
                        accessibilityRole={example ? undefined : 'button'}
                        onPress={() => open(r)}
                        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'baseline', gap: 10,
                          paddingVertical: 6, minHeight: 44, borderTopWidth: 1, borderColor: c.line,
                          opacity: pressed ? 0.6 : 1 })}
                      >
                        <Label muted size={14}>{r.date.startsWith(y) ? short(r.date) : r.date}</Label>
                        <View style={{ flex: 1 }}>
                          {match.totals && <Label size={17}>{match.totals[i]}</Label>}
                          {!!r.text && <Label size={15} balance>{r.text}</Label>}
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : <Label size={15} balance>{note(row)}</Label>}
              {practiceLines(row).map((line, i) => <Label key={i} size={15} balance>{line}</Label>)}
              {pick && row.practice && (
                <>
                  <Label size={15}>练后感受</Label>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['有帮助', '还不确定', '没帮助'] as const).map((result) => {
                      const active = row.practice?.result === result
                      return (
                        <CourtButton key={result} title={result} active={active} style={{ flex: 1 }}
                          icon={active && <Check size={14} color={c.accent} />}
                          onPress={() => save({ ...row, practice: { ...row.practice!, result: active ? undefined : result } })} />
                      )
                    })}
                  </View>
                  {!example && <Button title="再记一次" label="再记一次这个练习" onPress={() => record(pick)} />}
                </>
              )}
            </View>
          )
        })}
        {!selectedRows.length && <Label muted>这天没有训练记录。</Label>}
      </Group>
      {rates.length > 0 && (
        <Group plain title="各周命中率">
          {rates.map((t, i) => {
            return (
              <Row
                key={[t.week, t.category, t.method, t.tag, t.serve].join('/')}
                title={`${shotName(t)} · ${t.method}`}
                detail={`${t.week} 起 · ${t.hits} / ${t.balls} 球`}
                value={`${t.rate}%`}
                divider={i > 0}
              />
            )
          })}
          <View style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: c.line }}>
            <Label muted size={14}>同一练法每周统计满 20 球才显示。</Label>
          </View>
        </Group>
      )}
    </>
  )
}
