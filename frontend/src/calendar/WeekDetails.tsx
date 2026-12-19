import { View, Pressable, Text } from 'react-native'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import NotebookPen from 'lucide-react-native/icons/notebook-pen'
import { type Training, strokes, weeklyRates } from '@afterswing/core'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { Button, font, Label, useColors } from '../ui'
import { Group, Row } from '../ui/Sections'
import { compareTraining, linked, short, note } from './review'
import { exercise } from '../today/drills'
import { PracticeArt } from '../today/PracticeCourt'
import { practiceTap } from '../ui/practiceTap'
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
  return (
    <>
      <Group plain title={selected === today ? '今天 · ' + short(selected) : short(selected)}>
        {selectedRows.map(({ row, pick, match }, index) => {
          const previous = match?.previous
          const group = match?.group
          return (
            <View key={row.id} style={{ gap: 10, paddingBottom: 14 }}>
              <Row
                title={row.kind + (row.minutes ? ` · ${row.minutes} 分钟` : '')}
                label={example ? undefined : '查看原记录'}
                value={example ? undefined : '查看原记录'}
                divider={index > 0}
                icon={<NotebookPen size={19} strokeWidth={1.8} color={c.accent} />}
                onPress={example ? undefined : () => open(row)}
              />
              {pick && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    borderBottomWidth: 1,
                    borderColor: c.line,
                    paddingBottom: 16,
                  }}
                >
                  <View style={{ width: '32%', maxWidth: 96 }}>
                    <PracticeArt pick={pick} left={left} />
                  </View>
                  <View style={{ flex: 1, gap: 9 }}>
                    <Label size={21}>{exercise(pick).drill}</Label>
                    <Label muted size={14}>{lessons[pick.topic].goal}</Label>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="再看练习"
                      onPress={() => study(pick)}
                      style={({ pressed }) => ({
                        alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center',
                        gap: 6, minHeight: 44, opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <CirclePlay size={18} color={c.accent} />
                      <Text style={{ fontFamily: font(), fontSize: 15, fontWeight: '600', color: c.accent }}>再看练习</Text>
                    </Pressable>
                  </View>
                </View>
              )}
              {previous ? (
                <>
                  <Label size={18}>这次有什么不同？</Label>
                  {group && (
                    <Label muted size={14}>
                      {strokes[group.category].name} {group.tag ? strokes[group.category].tags[group.tag] : ''}{' '}
                      · {group.method} · 进球 / 总球数
                    </Label>
                  )}
                  {match.subject && (
                    <Label muted size={14}>
                      {match.subject} · 两次{row.kind}的原话
                    </Label>
                  )}
                  <View>
                    {[previous, row].map((r, i) => (
                      <Pressable
                        key={r.id}
                        disabled={example}
                        accessibilityRole="button"
                        onPress={() => open(r)}
                        style={({ pressed }) => ({
                          flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 45, opacity: pressed ? 0.6 : 1,
                        })}
                      >
                        <Label size={14} muted>
                          {r.date.startsWith(y) ? short(r.date) : r.date}
                        </Label>
                        <View style={{ width: 10, alignSelf: 'stretch', alignItems: 'center' }}>
                          <View
                            style={{
                              width: 1,
                              position: 'absolute',
                              top: i ? 0 : 12,
                              bottom: i ? undefined : 0,
                              height: i ? 12 : undefined,
                              backgroundColor: c.line,
                            }}
                          />
                          <View
                            style={{
                              height: 8,
                              width: 8,
                              marginTop: 8,
                              borderRadius: 5,
                              borderWidth: 1,
                              borderColor: c.accent,
                              backgroundColor: i ? c.accent : c.paper,
                            }}
                          />
                        </View>
                        <View style={{ flex: 1, paddingBottom: i ? 0 : 11 }}>
                          {match.totals && <Label size={18}>{match.totals[i]}</Label>}
                          {!!r.text && <Label size={15} muted={!i}>{r.text}</Label>}
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <>
                  <Label>{note(row)}</Label>
                  {pick && (
                    <Label muted size={14}>
                      下次再记同一个练习，就能回看两次的变化。
                    </Label>
                  )}
                </>
              )}
              {pick && row.practice && (
                <>
                  <Label>「{exercise(pick).drill}」对你有帮助吗？</Label>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['有帮助', '还不确定', '没帮助'] as const).map((result) => {
                      const active = row.practice?.result === result
                      return (
                        <Pressable
                          key={result}
                          accessibilityRole="button"
                          aria-selected={active}
                          style={({ pressed }) => ({
                            flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
                            borderRadius: 12, borderWidth: 1, borderColor: active ? c.accent : c.line,
                            backgroundColor: active ? c.soft : c.paper, opacity: pressed ? 0.6 : 1,
                          })}
                          onPress={() => {
                            practiceTap()
                            const updated = {
                              ...row,
                              practice: { ...row.practice!, result: active ? undefined : result },
                            }
                            save(updated)
                          }}
                        >
                          <Label size={15}>{result}</Label>
                        </Pressable>
                      )
                    })}
                  </View>
                  {!example && <Button title="再记一次这个练习" onPress={() => record(pick)} />}
                </>
              )}
            </View>
          )
        })}
        {!selectedRows.length && <Label muted>这天没有训练记录。</Label>}
      </Group>
      {rates.length > 0 && (
        <Group plain title="每周练习">
          {rates.map((t, i) => {
            const category = strokes[t.category]
            const tag = t.tag && category.tags[t.tag]
            const shot = tag?.includes(category.name) ? tag : [category.name, tag].filter(Boolean).join(' · ')
            return (
              <Row
                key={[t.week, t.category, t.method, t.tag].join('/')}
                title={`${shot} · ${t.method}`}
                detail={`${t.week} 起 · ${t.hits} / ${t.balls} 球`}
                value={`${t.rate}%`}
                divider={i > 0}
              />
            )
          })}
          <View style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: c.line }}>
            <Label muted size={13}>同一周、同一练法，记满 20 球再算进球率。</Label>
          </View>
        </Group>
      )}
    </>
  )
}
