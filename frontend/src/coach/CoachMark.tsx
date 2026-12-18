import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { Label, useColors } from '../ui'

// Keep the ball still. Only the three-quarter outer arc from the brand mark rotates.
export function CoachMark({ active = false, size = 30 }: { active?: boolean; size?: number }) {
  const color = useColors()
  const angle = useRef(new Animated.Value(0)).current
  const [reduce, setReduce] = useState(true)
  useEffect(() => {
    if (!active) return
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduce)
      .catch(() => {})
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce)
    return () => listener.remove()
  }, [active])
  useEffect(() => {
    if (!active || reduce) return
    const animation = Animated.loop(
      Animated.timing(angle, {
        toValue: 1,
        duration: 950,
        easing: Easing.linear,
        useNativeDriver: false,
        isInteraction: false,
      }),
    )
    animation.start()
    return () => {
      animation.stop()
      angle.setValue(0)
    }
  }, [active, angle, reduce])
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Circle cx={20} cy={20} r={18} stroke={color.soft} fill="none" strokeWidth={3.7} />
        <Circle cx={20} cy={20} r={11} fill={color.ball} />
        <Path
          d="M12 12.5Q18 20 12 27.5 M28 12.5Q22 20 28 27.5"
          fill="none"
          stroke="#0d1210"
          strokeWidth={2}
        />
      </Svg>
      <Animated.View
        testID={active ? 'coach-orbit' : undefined}
        style={{
          position: 'absolute',
          transform: [{ rotate: angle.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Path
            d="M20 2 A18 18 0 1 1 2 20"
            fill="none"
            stroke={color.accent}
            strokeWidth={3.7}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  )
}
export function Working({ text }: { text: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <CoachMark active size={24} />
      <Label muted>{text}</Label>
    </View>
  )
}
