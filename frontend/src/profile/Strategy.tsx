import { practiceTags, recentOn } from '@afterswing/core/feedback/context.mjs'
import { savedCheck } from '@afterswing/core/coaching/rallyCheck.ts'
import { useState } from 'react'
import { Platform, Pressable, View, useColorScheme } from 'react-native'
import {
  correctionReasons,
  type PersonalModel,
  type StrategyMemory,
  type StrategyRevision,
} from '@afterswing/core'
import { mediaRoot } from '../ui/design'
import { Button, Label, styles, useColors } from '../ui'
import { Group, Lead, LeadTitle, PageHeader, SubpageTitle } from '../ui/Sections'

// A forehand and a backhand check can share a cue. Show the scope before the player undoes one.
export function practiceLabel(id: string, cue: string, context: string) {
  const check = savedCheck(id)
  return check ? [...new Set([check.topic, ...practiceTags(context), cue])].join(' · ') : cue
}

function Afterimage({ topic }: { topic: string }) {
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light'
  if (Platform.OS !== 'web') return null
  const shot =
    topic === '正手'
      ? 'fh.topspin'
      : topic === '反手'
        ? 'bh.two_handed'
        : topic === '发球'
          ? 'sv.flat'
          : undefined
  if (!shot) return null
  const poses = topic === '发球' ? ['contact', 'drop', 'trophy'] : ['contact', 'forward', 'backswing']
  return (
    <View style={{ width: 80, height: 80 }}>
      {poses.map((pose, i) => (
        <img
          alt=""
          key={pose}
          width={80}
          height={80}
          style={{ position: 'absolute', opacity: [0.14, 0.24, 1][i] }}
          src={mediaRoot + 'flat/' + shot + '-' + pose + '-' + theme + '.png'}
        />
      ))}
    </View>
  )
}

export function StrategyCard({ strategy, open }: { strategy: StrategyMemory; open: () => void }) {
  const c = useColors()
  const current = recentOn(strategy.updatedAt)
  const label = current ? '对你有帮助' : '以前有效 · 最近还没复试'
  const cue = practiceLabel(strategy.lessonId, strategy.cue, strategy.context)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + ' · ' + cue}
      accessibilityHint={`你在 ${strategy.refs.length} 天反馈有帮助，点开查看依据`}
      onPress={open}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderColor: c.line,
        gap: 8,
        backgroundColor: pressed ? c.soft : undefined,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {!savedCheck(strategy.lessonId) && <Afterimage topic={strategy.topic} />}
      <View style={{ flex: 1, gap: 5 }}>
        <View style={styles.row}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: current ? c.accent : c.muted,
            }}
          />
          <Label muted size={14}>
            {label}
          </Label>
        </View>
        <Label size={21}>{cue}</Label>
      </View>
      <Label size={22}>›</Label>
    </Pressable>
  )
}

export function StrategyDetail({
  strategy,
  model,
  back,
  top,
  save,
}: {
  strategy: StrategyMemory
  model: PersonalModel
  back: () => void
  top: () => void
  save: (choice: Pick<StrategyRevision, 'via' | 'reason'>) => void
}) {
  const c = useColors()
  const [via, choose] = useState<StrategyRevision['via']>()
  const [reason, select] = useState<StrategyRevision['reason']>()
  const current = recentOn(strategy.updatedAt)
  const refs = new Set(strategy.refs)
  const wins = model.responses.filter((r) => refs.has(r.ref)).sort((a, b) => b.at.localeCompare(a.at))
  const [expanded, expand] = useState(false)
  const action = (value: StrategyRevision['via']) => (
    <View style={{ flex: 1, borderColor: c.accent, borderWidth: 1, borderRadius: 12 }}>
      <Button
        title={value}
        onPress={() => {
          choose(value)
          top()
        }}
      />
    </View>
  )
  return (
    <>
      <PageHeader>
        <SubpageTitle
          title={via ? '修正判断' : current ? '对你有帮助' : '以前有效'}
          label={via ? '‹　返回依据' : '‹　我的'}
          back={() => {
            if (!via) return back()
            choose(undefined)
            select(undefined)
            top()
          }}
        />
      </PageHeader>
      <Lead>
        <LeadTitle>{strategy.cue}</LeadTitle>
        <Label muted size={14}>
          {strategy.topic === strategy.context ? strategy.topic : `${strategy.topic} · ${strategy.context}`}
        </Label>
        {!via && (
          <Label muted size={14}>
            上次觉得有帮助：{strategy.updatedAt}
          </Label>
        )}
      </Lead>
      {via ? (
        <>
          <Group title="这条已经不适合你了吗？">
            {correctionReasons.map((value, i) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: reason === value }}
                accessibilityLabel={value}
                onPress={() => select(value)}
                style={[styles.row, { minHeight: 57, borderTopWidth: i ? 1 : 0, borderColor: c.line, alignContent: 'center' }]}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9,
                    borderWidth: 1,
                    borderColor: c.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {reason === value && (
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent }} />
                  )}
                </View>
                <Label>{value}</Label>
              </Pressable>
            ))}
          </Group>
          <View style={{ marginVertical: 16, paddingHorizontal: 4 }}>
            <Label muted size={14}>确认后会撤下这条判断，保留训练记录和原来的反馈。</Label>
          </View>
          <Button
            primary
            disabled={!reason}
            title="确认更新"
            onPress={() => {
              if (reason) save({ via, reason })
            }}
          />
        </>
      ) : (
        <>
          <Group title="观察到" contentStyle={{ paddingVertical: 14, gap: 12 }}>
            <Label>你有 {wins.length} 天反馈这句口令有帮助。</Label>
            <View style={{ borderLeftWidth: 1, borderColor: c.line, marginLeft: 6, paddingLeft: 19, gap: 18 }}>
              {(expanded ? wins : wins.slice(0, 3)).map((win, i) => (
                <View key={win.ref} style={{ gap: 4 }}>
                  <View
                    style={{
                      position: 'absolute',
                      left: -25,
                      top: 6,
                      width: 11,
                      height: 11,
                      borderRadius: 6,
                      borderColor: c.ink,
                      borderWidth: i === 0 ? 1 : 0,
                      backgroundColor: i === 0 ? c.ball : c.accent,
                    }}
                  />
                  <Label muted size={14}>
                    {win.at} · 教练反馈
                  </Label>
                  <Label>{win.reflection?.trim() ? '“' + win.reflection.trim() + '”' : '有帮助'}</Label>
                </View>
              ))}
              {wins.length > 3 && (
                <Button title={expanded ? '收起' : '查看全部反馈'} onPress={() => expand(!expanded)} />
              )}
            </View>
          </Group>
          <Group title="目前的判断" contentStyle={{ paddingVertical: 14, gap: 10 }}>
            <Label>{current
              ? '再遇到相似情况时，可以先试这句口令。单凭这些反馈，还不能确定失误的原因。'
              : '这组以前有效，最近还没复试。先留作回顾，不把它排在今天的练习前面。'}</Label>
            {!current && <Label muted>{strategy.drill}　{strategy.check}</Label>}
          </Group>
          <View style={[styles.row, { marginTop: 18 }]}>
            {action('不准确')}
            {action('已经变了')}
          </View>
        </>
      )}
    </>
  )
}
