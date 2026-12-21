import { Fragment, useMemo, useState } from 'react'
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import RotateCw from 'lucide-react-native/icons/rotate-cw'
import type { Training } from '@afterswing/core'
import { font, Label, styles, useColors } from '../ui'
import { QuestionIcon } from '../today/QuestionIcon'
import type { Topic } from '../today/home'
import { type calendarHistory, comparisonDraft, initialPair, topicPreview } from './review'

export type Selection = { name?: string; ids?: string[]; all?: boolean }
type Props = {
  history: ReturnType<typeof calendarHistory>
  choice: Selection
  change: (next: Selection) => void
  open: (row: Training) => void
  ask: (text: string, ids: string[]) => void
}

const illustrations: Record<string, Topic> = {
  反手: 'backhand', 正手: 'rally', 发球: 'serve', 接发: 'return', 截击: 'volley',
  放小球: 'drop', 切削: 'slice', 步法: 'adjust', 高压: 'smash', 挑高球: 'lob',
}
const brief = (date: string) => date.slice(5).replace('-', '.')

// Equal spacing represents the order of the training days, not a performance score.
function Timeline({ days, selected }: { days: string[]; selected: string[] }) {
  const c = useColors()
  const [width, measure] = useState(0)
  if (days.length < 2) return null
  const step = (width - 18) / (days.length - 1)
  const x = (i: number) => 9 + i * step
  const anchors = days.flatMap((date, i) => selected.includes(date) ? [i] : [])
  const close = anchors.length === 2 && x(anchors[1]) - x(anchors[0]) < 66
  const stride = Math.max(1, Math.ceil(10 / Math.max(step, 1)))
  return (
    <View accessible accessibilityLabel={`按时间排序的 ${days.length} 个训练日`}
      onLayout={({ nativeEvent }) => measure(nativeEvent.layout.width)} style={{ height: close ? 74 : 58 }}>
      <View style={{ height: 1, position: 'absolute', left: 9, right: 9, top: 15, backgroundColor: c.line }} />
      {!!width && days.map((date, i) => {
        const active = selected.includes(date)
        const edge = i === 0 || i === days.length - 1
        if (!active && !edge && (i % stride || anchors.some(j => Math.abs(i - j) * step < 12))) return null
        const label = active || (edge && anchors.every(j => Math.abs(i - j) * step >= 66))
        const size = active ? 16 : 9
        return (
          <Fragment key={date}>
            <View style={{ position: 'absolute', width: size, height: size, left: x(i) - size / 2, top: 15 - size / 2, borderRadius: 9,
              backgroundColor: active ? c.ball : c.soft, borderColor: active ? c.ink : c.muted, borderWidth: active ? 1.4 : 1 }} />
            {label && <Text style={{ position: 'absolute', fontFamily: font(), fontSize: 12, lineHeight: 18,
              width: 48, left: Math.max(0, Math.min(x(i) - 24, width - 48)),
              textAlign: i === 0 ? 'left' : i === days.length - 1 ? 'right' : 'center',
              top: close && i === anchors[1] ? 47 : 30, fontWeight: active ? '700' : '400',
              color: active ? c.accent : c.muted }}>{brief(date)}</Text>}
          </Fragment>
        )
      })}
    </View>
  )
}

function Original({ row, name, last, year, open }: {
  row: Training; name: string; last: boolean; year: boolean; open: Props['open']
}) {
  const c = useColors()
  const { words, highlight, index } = topicPreview(row, name)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`看原文 ${row.date}`} onPress={() => open(row)}
      style={({ pressed }) => ({ minHeight: 54, paddingBottom: 19, paddingLeft: 24, opacity: pressed ? .6 : 1 })}>
      {!last && <View style={{ position: 'absolute', left: 5, width: 1, top: 12, bottom: -12, backgroundColor: c.line }} />}
      <View style={{ position: 'absolute', top: 7, left: .5, width: 10, height: 10, borderRadius: 5, borderWidth: 1,
        borderColor: c.accent, backgroundColor: last ? c.accent : c.paper }} />
      <View style={[styles.row, { marginBottom: 5 }]}>
        <Text style={{ fontFamily: font(), color: c.ink, fontSize: 14, fontWeight: '700' }}>
          {year ? row.date : `${+row.date.slice(5, 7)} 月 ${+row.date.slice(8)} 日`}
        </Text>
        <Label muted size={14}>·　{row.kind}</Label>
        <View style={{ flex: 1 }} />
        <ArrowUpRight color={c.muted} size={16} />
      </View>
      <Text numberOfLines={4} style={{ color: c.ink, fontFamily: font(), fontSize: 16, lineHeight: 28 }}>
        {index < 0 ? words : <>{words.slice(0, index)}<Text style={{ backgroundColor: c.fill }}>{highlight}</Text>{words.slice(index + highlight.length)}</>}
      </Text>
    </Pressable>
  )
}

export function TopicReview({ history, choice, change, open, ask }: Props) {
  const c = useColors()
  const wide = useWindowDimensions().width > 350
  const [picking, pick] = useState(false)
  const all = !!choice.all || !(history.recent[0]?.days > 1)
  const list = all ? history.all : history.recent
  const current = list.find(s => s.name === choice.name) ?? list[0]
  const { name, rows } = current
  const initial = useMemo(() => initialPair(current), [current])
  const ids = rows.length <= 2 ? rows.map(r => r.id) :
    choice.name === name && choice.ids?.every(id => rows.some(r => r.id === id)) ? choice.ids : initial
  const pair = rows.filter(r => ids.includes(r.id)).reverse()
  const days = Array.from(new Set(rows.map(r => r.date))).reverse()
  const year = days[0].slice(0, 4) !== days.at(-1)?.slice(0, 4)
  const question = comparisonDraft(current, pair)
  const action = { fontFamily: font(), color: c.accent, fontWeight: '600', fontSize: 14 } as const
  const sameKind = pair[0]?.kind === pair[1]?.kind
  const canSwitch = history.all !== history.recent && history.recent[0]?.days > 1
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -4 }}
        contentContainerStyle={{ minWidth: '100%', justifyContent: 'space-between', gap: wide ? 8 : 0, borderBottomWidth: 1, borderColor: c.line }}>
        {list.map(t => (
          <Pressable accessibilityRole="button" accessibilityLabel={t.name} aria-selected={name === t.name}
            accessibilityValue={{ text: `${t.rows.length} 篇` }} key={t.name}
            onFocus={({ currentTarget: tab }) => {
              if (typeof HTMLElement !== 'undefined' && tab instanceof HTMLElement && tab.matches(':focus-visible'))
                tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            }}
            onPress={() => { change({ name: t.name, all }); pick(false) }}
            style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 5, paddingHorizontal: 4, minHeight: 46, minWidth: 44, opacity: pressed ? .65 : 1,
              outlineOffset: -2, outlineColor: c.accent, borderBottomWidth: 2, borderColor: name === t.name ? c.accent : 'transparent' }]}>
            <Text style={[action, { fontSize: 16, color: name === t.name ? c.accent : c.muted }]}>{t.name}</Text>
            <Label muted size={12}>{t.rows.length}</Label>
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.row, { minHeight: 55, alignContent: 'center', gap: 6, justifyContent: 'space-between' }]}>
        <Pressable disabled={!canSwitch} accessibilityRole={canSwitch ? 'button' : undefined}
          accessibilityLabel={canSwitch ? (all ? '看近 60 天' : '看全部记录') : undefined}
          style={[styles.row, { minHeight: 44, flexWrap: 'nowrap', gap: 4 }]} onPress={() => { change({ all: !all, name }); pick(false) }}>
          <Label muted size={13}>{all ? '全部记录' : '近 60 天'}　·　{rows.length} 篇{wide ? `提到${name}` : ''}</Label>
          {canSwitch && <ChevronRight color={c.muted} size={14} />}
        </Pressable>
        {rows.length > 2 && (
          <Pressable accessibilityRole="button" aria-expanded={picking} onPress={() => pick(!picking)}
            style={[styles.row, { minHeight: 44, flexWrap: 'nowrap', gap: 5 }]}>
            <Text style={action}>{picking ? '收起' : '换两篇'}</Text>
            <RotateCw color={c.accent} size={14} />
          </Pressable>
        )}
      </View>
      {picking && rows.length > 2 ? (
        <View style={{ paddingBottom: 14 }}>
          <Label muted size={13}>选两篇对照，点已选日期可取消。</Label>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 172 }} contentContainerStyle={[styles.row, { gap: 6, paddingVertical: 6 }]}>
            {rows.map((row, i) => {
              const active = ids.includes(row.id)
              const duplicate = rows[i - 1]?.date === row.date || rows[i + 1]?.date === row.date
              const ordinal = duplicate ? ` · ${row.kind} ${i + 1}` : ''
              return (
                <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`选择 ${row.date}${ordinal}`} aria-selected={active}
                  onPress={() => change({ all, name, ids: active ? ids.filter(id => id !== row.id) : [...ids.slice(-1), row.id] })}
                  style={{ paddingHorizontal: 11, minHeight: 44, alignItems: 'center', justifyContent: 'center',
                    borderRadius: 12, backgroundColor: active ? c.soft : 'transparent', borderWidth: 1, borderColor: active ? c.accent : c.line }}>
                  <Label size={14}>{year ? row.date : brief(row.date)}{ordinal}</Label>
                </Pressable>
              )
            })}
          </ScrollView>
        </View>
      ) : <Timeline days={days} selected={pair.map(r => r.date)} />}
      <View accessibilityLiveRegion="polite">
        {pair.map((row, i) => <Original key={row.id} {...{ row, name, year, open }} last={i === pair.length - 1} />)}
      </View>
      {pair.length !== 2 || pair[0].date === pair[1].date ? (
        <Label muted size={14}>{current.days === 1 ? `再有一天记到${name}，就能前后对照。` : '选两个不同的日期，放在一起看。'}</Label>
      ) : (
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 13, gap: 5 }}>
          <View style={styles.row}>
            {illustrations[name] && <QuestionIcon topic={illustrations[name]} />}
            <View style={{ flex: 1 }}>
              <Label size={18}>{sameKind ? '两次练习，放在一起看' : `${pair[0].kind}和${pair[1].kind}，分开看`}</Label>
            </View>
          </View>
          <Label muted size={14}>{sameKind || !current.subject ? '留意当时的练法和感受。' : '先找来球相近的两拍，再比当时的感受。'}</Label>
          {question ? (
            <Pressable accessibilityRole="button" accessibilityHint="只填日期和主题，确认后再发送" onPress={() => ask(question, pair.map(r => r.id))}
              style={({ pressed }) => [styles.row, { minHeight: 46, flexWrap: 'nowrap', alignSelf: 'flex-start', opacity: pressed ? .6 : 1 }]}>
              <MessageCircle color={c.accent} size={17} /><Text style={action}>请教练对照</Text><ChevronRight color={c.accent} size={16} />
            </Pressable>
          ) : !!current.subject && (
            <Label muted size={13}>请选两个不同日期，每天只有一篇提到{current.subject}的笔记，再请教练对照。</Label>
          )}
        </View>
      )}
    </>
  )
}
