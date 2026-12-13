import { useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { launchImageLibraryAsync } from 'expo-image-picker'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useEvent } from 'expo'
import { Line } from './Ledger'
import { Button, Label } from './ui'

export function ChooseVideo({ select, row }: { row?: boolean; select: (uri: string) => void }) {
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function pick() {
    setFailed(false)
    if (Platform.OS === 'web') {
      input.current?.click()
      return
    }
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ['videos'] })
      if (!result.canceled) select(result.assets[0].uri)
    } catch {
      setFailed(true)
    }
  }
  return (
    <>
      {Platform.OS === 'web' && (
        <input
          ref={input}
          hidden
          type="file"
          accept="video/*"
          aria-label="本地视频"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            if (!file.type.startsWith('video/')) return setFailed(true)
            select(URL.createObjectURL(file))
          }}
        />
      )}
      {row ? (
        <Line icon="video" title="选择视频" detail="回看动作" onPress={pick} />
      ) : (
        <Button title="选择视频" onPress={pick} />
      )}
      {failed && <Label>无法读取视频，请检查相册权限或换一段视频。</Label>}
    </>
  )
}

export function Clip({
  uri,
  visible,
  mark,
  close,
}: {
  uri: string
  visible: boolean
  mark: (time: string) => void
  close: () => void
}) {
  const player = useVideoPlayer(uri)
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  useEffect(() => {
    if (!visible) player.pause()
  }, [visible, player])
  return (
    <>
      <VideoView
        player={player}
        playsInline
        nativeControls
        contentFit="contain"
        style={{ width: '100%', height: 260, backgroundColor: '#101713' }}
      />
      {status === 'error' ? (
        <Label>无法播放，请尝试 MP4 格式。</Label>
      ) : (
        <>
          <Label muted>暂停在想回看的一拍。视频仅在本机播放，保存时只记文字和时间点。</Label>
          {status === 'readyToPlay' && (
            <Button
              title="标记这一拍"
              onPress={() => {
                player.pause()
                mark(player.currentTime.toFixed(1))
              }}
            />
          )}
        </>
      )}
      <Button title="移除视频" onPress={close} />
    </>
  )
}
