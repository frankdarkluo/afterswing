import { useContext, useEffect, useState } from 'react'
import { Animated, Easing, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import PencilLine from 'lucide-react-native/icons/pencil-line'
import { practiceLines, summarize, trainingLabel, type Training } from '@afterswing/core'
import { localDay } from '@afterswing/core/feedback/context.mjs'
import { dateText } from '@afterswing/core/training/time.mjs'
import { font, Label, styles, useColors } from '../ui'
import { ReducedMotion } from '../ui/Motion'
import { Group, Row } from '../ui/Sections'
import { concern } from './note'

const CheckPath = Animated.createAnimatedComponent(Path)

export function SaveCheck({ text }: { text: '已保存' | '已同步' }) {
  const c = useColors()
  const { bottom } = useSafeAreaInsets()
  const reduce = useContext(ReducedMotion)
  const [progress] = useState(() => new Animated.Value(reduce ? 1 : 0))
  const [done, hide] = useState(false)
  useEffect(() => {
    if (done) return
    if (reduce) {
      progress.setValue(1)
      const timer = setTimeout(() => hide(true), 1200)
      return () => clearTimeout(timer)
    }
    const animation = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: false }),
      Animated.delay(780),
      Animated.timing(progress, { toValue: 2, duration: 180, useNativeDriver: false }),
    ])
    animation.start(({ finished }) => { if (finished) hide(true) })
    return () => animation.stop()
  }, [done, progress, reduce])
  if (done) return null
  return (
    <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" testID="save-check" style={{
      position: 'absolute', bottom: bottom + 86, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
      gap: 7, paddingHorizontal: 17, minHeight: 42, borderRadius: 21, backgroundColor: c.accent,
      opacity: progress.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [6, 0, 0] }) }],
    }}>
      <Svg width={21} height={21} viewBox="0 0 24 24">
        <CheckPath d="M4 12l5 5 11-11" fill="none" stroke={c.on} strokeWidth={2.6}
          strokeLinecap="round" strokeLinejoin="round" strokeDasharray="24 24"
          strokeDashoffset={progress.interpolate({ inputRange: [0.2, 1], outputRange: [24, 0], extrapolate: 'clamp' })} />
      </Svg>
      <Text style={{ color: c.on, fontFamily: font(), fontWeight: '600', fontSize: 15 }}>{text}</Text>
    </Animated.View>
  )
}

export function Saved({ row, status, edit, consult, result }: {
  row: Training; status?: string; edit: () => void; consult: () => void; result?: React.ReactNode
}) {
  const c = useColors()
  const icon = { size: 19, strokeWidth: 1.8, color: c.accent }
  const dated = row.date !== localDay()
  return (
    <Group plain>
      <View style={{ paddingVertical: 16, gap: 9 }}>
        {(status || dated) && (
          <View accessibilityLiveRegion="polite" style={[styles.row, { justifyContent: 'space-between' }]}>
            {!!status && <Label>{status}</Label>}
            {dated && <Label>{dateText(row.date)}</Label>}
          </View>
        )}
        <Label size={20}>
          {trainingLabel(row)}
          {row.minutes ? ' · ' + row.minutes + ' 分钟' : ''}
          {row.score ? ' · ' + row.score : ''}
        </Label>
        {!!row.text && <Label>{row.text}</Label>}
        {row.blocks.length > 0 && <Label size={17}>
          {row.blocks.some(b => b.serve) ? '已记 ' : `${row.blocks.length} 组 · `}{summarize([row]).balls} 球
        </Label>}
        {practiceLines(row).map((line, i) => <Label key={i} size={17}>{line}</Label>)}
        {result}
      </View>
      {concern(row.text) && (
        <Row title="问教练" icon={<MessageCircle {...icon} />} divider onPress={consult} />
      )}
      <Row title={result ? '修改记录与复测' : '修改记录'} icon={<PencilLine {...icon} />} divider onPress={edit} />
    </Group>
  )
}
