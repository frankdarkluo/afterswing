import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native'

// Stay still until the system preference is known. One listener serves the whole notebook.
export const ReducedMotion = createContext(true)

export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(true)
  useEffect(() => {
    let pending = true
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', (next) => {
      pending = false
      setReduce(next)
    })
    AccessibilityInfo.isReduceMotionEnabled().then((next) => {
      if (pending) setReduce(next)
    }).catch(() => {})
    return () => {
      pending = false
      listener?.remove()
    }
  }, [])
  return <ReducedMotion.Provider value={reduce}>{children}</ReducedMotion.Provider>
}

// RN Web activates the focus trap on animation end. Don't cancel an open sheet's entrance.
export function useSheetAnimation(type: 'fade' | 'slide') {
  const reduce = useContext(ReducedMotion)
  const [animate] = useState(!reduce)
  return animate ? type : 'none'
}

// Follow a changing target, or replay from a small offset after an explicit action.
export function useTween(toValue: number) {
  const reduce = useContext(ReducedMotion)
  const [value] = useState(() => new Animated.Value(toValue))
  const previous = useRef(toValue)
  const play = useCallback((from?: number) => {
    if (reduce) return value.setValue(toValue)
    if (from !== undefined) value.setValue(from)
    Animated.timing(value, {
      toValue, duration: 180, easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    }).start()
  }, [reduce, toValue, value])
  useLayoutEffect(() => {
    if (reduce || previous.current !== toValue) play()
    previous.current = toValue
    return () => value.stopAnimation()
  }, [play, reduce, toValue, value])
  return [value, play] as const
}
