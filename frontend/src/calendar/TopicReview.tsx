import { useMemo, useState } from 'react'
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import RotateCw from 'lucide-react-native/icons/rotate-cw'
import { trainingLabel, type Training } from '@afterswing/core'
import { font, Label, styles, useColors } from '../ui'
import { type calendarHistory, comparisonDraft, initialPair, topicPreview } from './review'

export type Selection = { name?: string; ids?: string[]; all?: boolean }
type Props = {
  history: ReturnType<typeof calendarHistory>
  choice: Selection
  change: (next: Selection) => void
  open: (row: Training) => void
  ask: (text: string, ids: string[]) => void
}

const brief = (date: string) => date.slice(5).replace('-', '.')

function Original({ row, name, year, open }: {
  row: Training; name: string; year: boolean; open: Props['open']
}) {
  const c = useColors()
  const { words, highlight, index } = topicPreview(row, name)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`看原文 ${row.date}`} onPress={() => open(row)}
      accessibilityHint={`${trainingLabel(row)}，${words}`}
      style={({ pressed }) => ({ minHeight: 54, gap: 4, paddingVertical: 11, borderTopWidth: 1,
        borderColor: c.line, opacity: pressed ? .6 : 1 })}>
      <View style={styles.row}>
        <Text style={{ fontFamily: font(), color: c.ink, fontSize: 15, fontWeight: '700' }}>
          {year ? row.date : `${+row.date.slice(5, 7)} 月 ${+row.date.slice(8)} 日`}
        </Text>
        <Label muted size={15}>{trainingLabel(row)}</Label>
        <View style={{ flex: 1 }} />
        <ArrowUpRight color={c.muted} size={16} />
      </View>
      <Text numberOfLines={4} style={{ color: c.ink, fontFamily: font(), fontSize: 14, lineHeight: 23,
        ...(Platform.OS === 'web' && { textWrap: 'balance' }) }}>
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
  const year = rows[0].date.slice(0, 4) !== rows.at(-1)?.date.slice(0, 4)
  const question = comparisonDraft(current, pair)
  const action = { fontFamily: font(), color: c.accent, fontWeight: '600', fontSize: 13 } as const
  const kinds = pair.map(trainingLabel)
  const sameKind = kinds[0] === kinds[1]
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
            <Text style={[action, { fontSize: 15, color: name === t.name ? c.accent : c.muted }]}>{t.name}</Text>
            <Label muted size={12}>{t.rows.length}</Label>
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.row, { minHeight: 55, alignContent: 'center', gap: 6, justifyContent: 'space-between' }]}>
        <Pressable disabled={!canSwitch} accessibilityRole={canSwitch ? 'button' : undefined}
          accessibilityLabel={canSwitch ? (all ? '看近 60 天' : '看全部记录') : undefined}
          style={[styles.row, { minHeight: 44, flexWrap: 'nowrap', gap: 4 }]} onPress={() => { change({ all: !all, name }); pick(false) }}>
          <Label muted size={13}>{all ? '全部记录' : '近 60 天'} · {current.days} 个训练日</Label>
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
      {picking && rows.length > 2 && (
        <View style={{ paddingBottom: 14 }}>
          <Label muted size={13}>选两个日期</Label>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 172 }} contentContainerStyle={[styles.row, { gap: 6, paddingVertical: 6 }]}>
            {rows.map((row, i) => {
              const active = ids.includes(row.id)
              const duplicate = rows[i - 1]?.date === row.date || rows[i + 1]?.date === row.date
              const ordinal = duplicate ? ` · ${trainingLabel(row)} ${i + 1}` : ''
              return (
                <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`选择 ${row.date}${ordinal}`} aria-pressed={active} accessibilityState={{ selected: active }}
                  onPress={() => change({ all, name, ids: active ? ids.filter(id => id !== row.id) : [...ids.slice(-1), row.id] })}
                  style={{ paddingHorizontal: active ? 10 : 11, minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center',
                    borderRadius: 10, backgroundColor: active ? c.soft : 'transparent', borderWidth: active ? 2 : 1, borderColor: active ? c.accent : c.line }}>
                  <Label size={14}>{year ? row.date : brief(row.date)}{ordinal}</Label>
                </Pressable>
              )
            })}
          </ScrollView>
        </View>
      )}
      <View accessibilityLiveRegion="polite">
        {pair.map(row => <Original key={row.id} {...{ row, name, year, open }} />)}
      </View>
      {pair.length !== 2 || pair[0].date === pair[1].date ? (
        <Label muted size={14}>{current.days === 1 ? `再记一天${name}，就能对照。` : '请选择两个不同日期。'}</Label>
      ) : (
        <>
          {!sameKind && <Label muted size={15} balance>
            {kinds[0]}和{kinds[1]}，{current.subject ? '只比来球相近的两拍。' : '分开看。'}
          </Label>}
          {question ? (
            <Pressable accessibilityRole="button" accessibilityHint="只填日期和主题，确认后再发送" onPress={() => ask(question, pair.map(r => r.id))}
              style={({ pressed }) => [styles.row, { minHeight: 54, flexWrap: 'nowrap', borderTopWidth: 1,
                borderColor: c.line, opacity: pressed ? .6 : 1 }]}>
              <MessageCircle color={c.accent} size={18} />
              <Text style={[action, { flex: 1, fontSize: 15 }]}>请教练对照</Text>
              <ChevronRight color={c.muted} size={16} />
            </Pressable>
          ) : !!current.subject && (
            <Label muted size={13}>请教练对照，需选各有一篇{current.subject}笔记的两天。</Label>
          )}
        </>
      )}
    </>
  )
}
