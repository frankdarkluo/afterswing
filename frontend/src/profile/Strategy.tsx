import { recentOn } from '@afterswing/core/feedback/context.mjs'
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + ' · ' + strategy.cue}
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
      <Afterimage topic={strategy.topic} />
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
        <Label size={21}>{strategy.cue}</Label>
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
      <View
        style={[
          styles.row,
          { justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.line, paddingBottom: 10 },
        ]}
      >
        <Button
          title={via ? '‹　返回依据' : '‹　我的'}
          onPress={() => {
            if (!via) return back()
            choose(undefined)
            select(undefined)
            top()
          }}
        />
        <Label size={14} muted>
          {via ? '修正判断' : current ? '对你有帮助' : '以前有效'}
        </Label>
      </View>
      <View style={{ gap: 5 }}>
        <Label size={28}>{strategy.cue}</Label>
        <Label muted size={14}>
          {strategy.topic} · {strategy.context}
        </Label>
        {!via && (
          <Label muted size={14}>
            上次觉得有帮助：{strategy.updatedAt}
          </Label>
        )}
      </View>
      {via ? (
        <>
          <Label size={21}>这条已经不适合你了吗？</Label>
          <View>
            {correctionReasons.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: reason === value }}
                accessibilityLabel={value}
                onPress={() => select(value)}
                style={[styles.row, { minHeight: 60, borderBottomWidth: 1, borderColor: c.line }]}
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
          </View>
          <Label muted size={14}>
            确认后会撤下这条判断，保留训练记录和原来的反馈。
          </Label>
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
          <View style={{ gap: 6 }}>
            <Label size={21}>观察到</Label>
            <Label>你有 {wins.length} 天反馈这句口令有帮助。</Label>
          </View>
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
          <View style={[styles.line, { borderTopWidth: 1, borderColor: c.line }]}>
            <Label size={21}>目前的判断</Label>
            <Label>{current
              ? '再遇到相似情况时，可以先试这句口令。单凭这些反馈，还不能确定失误的原因。'
              : '这组以前有效，最近还没复试。先留作回顾，不把它排在今天的练习前面。'}</Label>
            {!current && <Label muted>{strategy.drill}　{strategy.check}</Label>}
          </View>
          <View style={styles.row}>
            {action('不准确')}
            {action('已经变了')}
          </View>
        </>
      )}
    </>
  )
}
