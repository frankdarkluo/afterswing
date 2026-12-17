import { useEffect, useRef } from 'react'
import { Animated } from 'react-native'
import { useVideoPlayer, VideoView } from 'expo-video'

export function Replay({
  source,
  left,
  slow = false,
}: {
  source: string | number
  left: boolean
  slow?: boolean
}) {
  const opacity = useRef(new Animated.Value(1)).current
  const player = useVideoPlayer(source, (p) => {
    p.loop = false
    p.muted = true
  })
  useEffect(() => {
    player.playbackRate = slow ? 0.5 : 1
  }, [player, slow])
  // Like the 3D viewer, reset only while hidden. Don't stretch or reverse the stroke.
  useEffect(() => {
    const fade = (toValue: number) => Animated.timing(opacity, { toValue, duration: 250, useNativeDriver: false })
    let transition: Animated.CompositeAnimation | undefined
    const end = player.addListener('playToEnd', () => {
      transition?.stop()
      transition = Animated.sequence([Animated.delay(500), fade(0)])
      transition.start(({ finished }) => {
        if (!finished) return
        if (player.playing || player.currentTime < player.duration - 0.1) {
          opacity.setValue(1)
          return
        }
        player.currentTime = 0
        transition = Animated.sequence([fade(1), Animated.delay(300)])
        transition.start(({ finished }) => {
          if (finished && !player.playing && player.currentTime < 0.1) player.play()
        })
      })
    })
    opacity.setValue(1)
    player.play()
    return () => {
      end.remove()
      transition?.stop()
    }
  }, [player, opacity])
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
