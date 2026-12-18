import { useState } from 'react'
import { View, Pressable, Text } from 'react-native'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import { type Training, offsetDay, strokes, summarize, weekOf } from '@afterswing/core'
import { Button, Label, useColors, styles, font } from '../ui'
import { compareTraining, linked } from './review'
import { exercise, type Exercise } from '../today/drills'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { PracticeArt } from '../today/PracticeCourt'
import { practiceTap } from '../ui/practiceTap'

type Props = {
  sessions: Training[]
  today: string
  emptyAction: React.ReactNode
  sampleOnOpen: boolean
  left: boolean
  open: (s: Training) => void
  save: (s: Training) => void
  study: (p: Exercise) => void
  record: (p: Exercise) => void
}
function short(date: string) {
  const [_, m, d] = date.split('-')
  return Number(m) + ' 月 ' + Number(d) + ' 日'
}
function sample(date: string): Training[] {
  return ['这次有时间转肩了。', '打完短球还在往前冲。'].map((text, i) => ({
    id: 'sample-' + i,
    date: offsetDay(date, -7 * i),
    text,
    kind: '对拉',
    minutes: 60,
    blocks: [],
    practice: { topic: 'adjust', alternate: false },
  }))
}
export function CalendarReview({
  sessions,
  today,
  left,
  open,
  save,
  study,
  record,
  sampleOnOpen,
  emptyAction,
}: Props) {
  const c = useColors()
  const [demo, setDemo] = useState(() => sample(today))
  const [example, showExample] = useState(sampleOnOpen)
  const data = example ? demo : sessions
  const [selected, select] = useState(sessions[0]?.date ?? today)
  const [expanded, expand] = useState(!sampleOnOpen && !sessions.length)
  const [y, m] = selected.split('-').map(Number)
  const month = selected.slice(0, 7)
  const first = month + '-01'
  const start = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7
  const days = expanded
    ? Array.from({ length: start + new Date(y, m, 0).getDate() }, (_, i) =>
        i < start ? '' : offsetDay(first, i - start),
      )
    : weekOf(selected)
  const dates = new Set(data.map((row) => row.date))
  const inMonth = data.filter((s) => s.date.startsWith(month))
  const stats = summarize(inMonth)
  const selectedRows = data.filter((r) => r.date === selected)
  function move(n: number) {
    if (!expanded) return select(offsetDay(selected, 7 * n))
    const target = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
    select(data.find((s) => s.date.startsWith(target))?.date ?? target + '-01')
  }
  function arrow(delta: number) {
    const Icon = delta < 0 ? ChevronLeft : ChevronRight
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={(delta < 0 ? '上' : '下') + (expanded ? '月' : '周')}
        style={{ minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        onPress={() => move(delta)}
      >
        <Icon size={18} color={c.ink} />
      </Pressable>
    )
  }
  return (
    <>
      <View style={{ gap: 6, paddingBottom: 12, borderBottomWidth: 1, borderColor: c.line }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Label pageTitle size={30}>
            日历
          </Label>
          <View style={[styles.row, { gap: 0 }]}>
            {arrow(-1)}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? '收起整月' : '展开整月'}
              aria-expanded={expanded}
              onPress={() => expand(!expanded)}
              style={[styles.row, { minHeight: 44 }]}
            >
              <Label size={18}>
                {y} 年 {m} 月
              </Label>
              {expanded ? <ChevronUp size={16} color={c.muted} /> : <ChevronDown size={16} color={c.muted} />}
            </Pressable>
            {arrow(1)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {[...'一二三四五六日'].map((w) => (
            <View key={w} style={{ width: '14.28%', alignItems: 'center' }}>
              <Label muted size={14}>
                {w}
              </Label>
            </View>
          ))}
          {days.map((date, i) => {
            if (!date) return <View key={i} style={{ width: '14.28%' }} />
            const active = date === selected
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={date + '，' + data.filter((r) => r.date === date).length + '条记录'}
                aria-selected={active}
                onPress={() => {
                  practiceTap()
                  select(date)
                  expand(false)
                }}
                style={{ width: '14.28%', height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    height: 34,
                    width: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? c.accent : 'transparent',
                    borderWidth: date === today && !active ? 1 : 0,
                    borderColor: c.accent,
                  }}
                >
                  <Text style={{ fontFamily: font(), fontSize: 16, color: active ? c.on : c.ink }}>
                    {Number(date.slice(-2))}
                  </Text>
                  {dates.has(date) && (
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: active ? c.on : c.accent,
                      }}
                    />
                  )}
                </View>
              </Pressable>
            )
          })}
        </View>
        {(selected !== today || example) && (
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {example && (
              <Label muted size={14}>
                训练示例 · 不存入日历
              </Label>
            )}
            <Button
              title={example ? '退出示例' : '回到今天'}
              onPress={() => {
                showExample(false)
                select(today)
                expand(false)
              }}
            />
          </View>
        )}
      </View>
      {selectedRows.map((row) => {
        const pick = linked(row)
        const match = compareTraining(row, data)
        const previous = match?.previous
        const group = match?.group
        return (
          <View key={row.id} style={{ gap: 14 }}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Label>
                {short(selected)} · {row.kind}
                {row.minutes ? ' ' + row.minutes + ' 分钟' : ''}
              </Label>
              {!example && <Button title="查看原记录" onPress={() => open(row)} />}
            </View>
            {pick && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 20,
                  borderBottomWidth: 1,
                  borderColor: c.line,
                  paddingBottom: 16,
                }}
              >
                <View style={{ width: '40%', maxWidth: 124 }}>
                  <PracticeArt pick={pick} left={left} />
                </View>
                <View style={{ flex: 1, gap: 9 }}>
                  <Label size={25}>{exercise(pick).drill}</Label>
                  <Label>{lessons[pick.topic].goal}</Label>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="再看练习"
                    onPress={() => study(pick)}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        alignSelf: 'flex-start',
                        minHeight: 42,
                        borderRadius: 22,
                        paddingHorizontal: 14,
                        borderWidth: 1,
                        borderColor: c.accent,
                        opacity: pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <CirclePlay size={17} color={c.accent} />
                    <Label size={15}>再看练习</Label>
                  </Pressable>
                </View>
              </View>
            )}
            {previous ? (
              <>
                <Label size={21}>这次有什么不同？</Label>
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
                      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 45 }}
                    >
                      <Label size={14} muted>
                        {r.date.startsWith(String(y)) ? short(r.date) : r.date}
                      </Label>
                      <View style={{ width: 10, alignSelf: 'stretch', alignItems: 'center' }}>
                        <View
                          style={{
                            width: 1,
                            position: 'absolute',
                            top: i ? 0 : 12,
                            bottom: i ? undefined : 0,
                            height: i ? 12 : undefined,
                            backgroundColor: c.muted,
                          }}
                        />
                        <View
                          style={{
                            height: 8,
                            width: 8,
                            marginTop: 8,
                            borderRadius: 5,
                            backgroundColor: c.accent,
                          }}
                        />
                      </View>
                      <View style={{ flex: 1, paddingBottom: 11 }}>
                        {match.totals && <Label size={18}>{match.totals[i]}</Label>}
                        {!!r.text && <Label>{r.text}</Label>}
                      </View>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Label>
                  {row.text || row.score || row.blocks.map((b) => strokes[b.category].name).join(' · ')}
                </Label>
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
                      <View
                        key={result}
                        style={{
                          flex: 1,
                          borderRadius: 12,
                          borderColor: c.line,
                          borderWidth: active ? 0 : 1,
                        }}
                      >
                        <Button
                          title={result}
                          primary={active}
                          onPress={() => {
                            practiceTap()
                            const updated = {
                              ...row,
                              practice: { ...row.practice!, result: active ? undefined : result },
                            }
                            if (example) setDemo(demo.map((s) => (s.id === row.id ? updated : s)))
                            else save(updated)
                          }}
                        />
                      </View>
                    )
                  })}
                </View>
                {!example && <Button title="再记一次这个练习" onPress={() => record(pick)} />}
              </>
            )}
          </View>
        )
      })}
      {!selectedRows.length && <Label muted>{data.length ? '这天没有训练记录。' : '还没有记录。'}</Label>}
      {!example && (
        <>
          <Label size={15} muted>
            本月 {stats.count} 次 · 已记 {stats.minutes} 分钟 · {stats.balls} 球
          </Label>
          {!sessions.length && emptyAction}
          {!sessions.some((s) => linked(s)) && (
            <Button
              title="看两次训练的回顾示例"
              onPress={() => {
                showExample(true)
                select(today)
                expand(false)
              }}
            />
          )}
          {expanded &&
            inMonth
              .filter((s) => s.date !== selected)
              .map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  onPress={() => {
                    select(s.date)
                    expand(false)
                  }}
                  style={[styles.line, { borderColor: c.line }]}
                >
                  <Label muted size={14}>
                    {short(s.date)} · {s.kind}
                  </Label>
                  <Label>
                    {s.text || s.score || s.blocks.map((b) => strokes[b.category].name).join(' · ')}
                  </Label>
                </Pressable>
              ))}
        </>
      )}
    </>
  )
}
