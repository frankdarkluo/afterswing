import { useEffect, useImperativeHandle, useRef } from 'react'
import { Animated } from 'react-native'
import { useVideoPlayer, VideoView } from 'expo-video'

export function Replay({
  source,
  left,
  slow = false,
  focus,
  ref,
}: {
  source: string | number
  left: boolean
  slow?: boolean
  focus?: { start: number; speed: number }
  ref?: React.Ref<{ pause(): void }>
}) {
  const opacity = useRef(new Animated.Value(1)).current
  const start = focus?.start ?? 0
  const rate = focus?.speed ?? (slow ? 0.5 : 1)
  const player = useVideoPlayer(source, (p) => {
    p.loop = false
    p.muted = true
  })
  const transition = useRef<Animated.CompositeAnimation>(undefined)
  useImperativeHandle(ref, () => ({
    pause() {
      transition.current?.stop()
      opacity.setValue(1)
      player.pause()
    },
  }), [opacity, player])
  useEffect(() => {
    player.playbackRate = rate
  }, [player, rate])
  // Like the 3D viewer, reset only while hidden. Don't stretch or reverse the stroke.
  useEffect(() => {
    const fade = (toValue: number) => Animated.timing(opacity, { toValue, duration: 250, useNativeDriver: false })
    const end = player.addListener('playToEnd', () => {
      transition.current?.stop()
      transition.current = Animated.sequence([Animated.delay(500), fade(0)])
      transition.current.start(({ finished }) => {
        if (!finished) return
        if (player.playing || player.currentTime < player.duration - 0.1) {
          opacity.setValue(1)
          return
        }
        player.currentTime = start
        transition.current = Animated.sequence([fade(1), Animated.delay(300)])
        transition.current.start(({ finished }) => {
          if (finished && !player.playing && Math.abs(player.currentTime - start) < 0.1) player.play()
        })
      })
    })
    opacity.setValue(1)
    if (start) player.currentTime = start
    player.play()
    return () => {
      end.remove()
      transition.current?.stop()
    }
  }, [player, opacity, start])
  return (
    <Animated.View style={{ opacity }}>
      <VideoView
        player={player}
        playsInline
        nativeControls
        surfaceType="textureView"
        contentFit="contain"
        // Expo forwards this style directly to <video> on web, without converting RN arrays.
        style={{ width: '100%', height: 230, transform: left ? 'scaleX(-1)' : undefined }}
      />
    </Animated.View>
  )
}
