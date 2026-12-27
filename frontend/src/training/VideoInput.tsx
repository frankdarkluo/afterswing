import { useEffect, useRef, useState, useMemo } from 'react'
import { Platform, View, Pressable, Text, useColorScheme } from 'react-native'
import { launchImageLibraryAsync } from 'expo-image-picker'
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video'
import { useEvent } from 'expo'
import Video from 'lucide-react-native/icons/video'
import { Button, font, Label, styles, useColors } from '../ui'
import { homeMedia } from '../today/homeMedia'
import { comparison, comparisons, type Shot } from './comparison'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import type { PoseDraft } from '@afterswing/core/training/poseFeatures.ts'
import { practiceTap } from '../ui/practiceTap'
import { PoseOverlay, PoseReview } from './PoseReview'
import { PlayerCrop } from './PlayerCrop'
import type { VideoCrop } from './videoCrop'

export function ChooseVideo({ select, replacing }: { replacing: boolean; select: (uri: string, file?: File) => void }) {
  const c = useColors()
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
            if (!file.size || !file.type.startsWith('video/')) return setFailed(true)
            select(URL.createObjectURL(file), file)
          }}
        />
      )}
      <Pressable
        accessibilityRole="button"
        onPress={pick}
        style={({ pressed }) => [styles.row, {
          alignSelf: 'flex-start', flexWrap: 'nowrap', minHeight: 44, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1,
        }]}
      >
        <Video size={19} strokeWidth={1.8} color={c.accent} />
        <Text style={{ fontFamily: font(), fontSize: 15, fontWeight: '600', color: c.accent }}>
          {replacing ? '更换视频' : '添加视频'}
        </Text>
      </Pressable>
      {failed && <View accessibilityRole="alert"><Label size={14}>无法读取视频，请检查相册权限或换一段视频。</Label></View>}
    </>
  )
}

// Some static hosts cannot serve byte ranges. Buffer just the selected public
// film so seeking works. The user's local URL never goes through fetch.
function useDemoSource(file: string | number | null) {
  const [loaded, update] = useState<{ file: string; uri: string | null }>()
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof file !== 'string') return
    const controller = new AbortController()
    let uri: string | undefined
    async function load() {
      try {
        const r = await fetch(file as string, { signal: controller.signal })
        if (!r.ok) throw Error()
        const blob = await r.blob()
        if (controller.signal.aborted) return
        uri = URL.createObjectURL(blob)
        update({ file: file as string, uri })
      } catch {
        if (!controller.signal.aborted) update({ file: file as string, uri: null })
      }
    }
    void load()
    return () => {
      controller.abort()
      if (uri) URL.revokeObjectURL(uri)
      update(undefined)
    }
  }, [file])
  if (Platform.OS !== 'web' || typeof file !== 'string') return file
  return loaded?.file === file ? loaded.uri : undefined
}

export function Clip({
  uri,
  file,
  onPose,
  visible,
  mark,
  close,
  left,
}: {
  uri: string
  file?: File
  onPose?: (draft: PoseDraft | null) => void
  visible: boolean
  mark: (time: string, description?: string) => void
  close: () => void
  left: boolean
}) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const player = useVideoPlayer(uri)
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  const [shot, choose] = useState<Shot>()
  const [picker, pick] = useState(false)
  const [anchor, align] = useState(0)
  const [mirrored, mirror] = useState(left)
  const [pose, setPose] = useState<PoseDraft | null>(null)
  const [skeleton, showSkeleton] = useState(true)
  const [crop, setCrop] = useState<VideoCrop>()
  const [framing, frame] = useState(false)
  const playback = useRef<View>(null)
  const videoRef = useRef<VideoView>(null)
  const reviewing = visible && !shot && !picker && status === 'readyToPlay'
  const video = Platform.OS === 'web' && videoRef.current?.nativeRef.current
  const height = shot ? 196 : 260
  const source = useDemoSource(shot ? homeMedia(shot, dark).video : null)
  const demo = useVideoPlayer(source ?? null, (p) => {
    p.muted = true
  })
  useEffect(() => {
    if (!visible || source == null) player.pause()
  }, [visible, player, source])
  function reset() {
    player.pause()
    demo.pause()
    player.playbackRate = 1
    pick(false)
    choose(undefined)
  }
  function select(next: Shot) {
    player.pause()
    demo.pause()
    if (!shot) align(player.currentTime)
    choose(next)
    pick(false)
    practiceTap()
  }
  return (
    <>
      {shot && (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Label size={21}>这一拍</Label>
          <Button
            title={picker ? '收起选择' : '换动作'}
            onPress={() => {
              player.pause()
              demo.pause()
              pick(!picker)
            }}
          />
        </View>
      )}
      {picker && (
        <View style={{ gap: 6 }}>
          <Label muted>示范会对齐暂停处。</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {(Object.keys(comparisons) as Shot[]).map((key) => (
              <View key={key} style={{ width: '33.33%' }}>
                <Button title={comparisons[key][0]} active={key === shot} onPress={() => select(key)} />
              </View>
            ))}
          </View>
          {!shot && <Button title="取消对照" onPress={() => pick(false)} />}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 4 }}>
        <View ref={playback} style={{ flex: 1, gap: 6 }}>
          {shot && <Label size={15}>我的录像</Label>}
          <VideoView
            ref={videoRef}
            player={player}
            playsInline
            nativeControls={!shot && !framing}
            contentFit="contain"
            style={{ width: '100%', height, backgroundColor: '#101713', borderRadius: 12 }}
          />
          {reviewing && pose && skeleton && <PoseOverlay player={player} videoRef={videoRef} draft={pose} crop={crop} />}
          {reviewing && video && (framing || crop) && (
            <PlayerCrop key={framing ? 'edit' : 'preview'} editing={framing} crop={crop} displayHeight={height}
              width={video.videoWidth} height={video.videoHeight} close={next => { setCrop(next); frame(false) }} />
          )}
        </View>
        {shot && source != null && (
          <View style={{ flex: 1, gap: 6 }}>
            <Label size={15}>{comparisons[shot][0]} · 示范</Label>
            <VideoView
              player={demo}
              key={source}
              playsInline
              nativeControls={false}
              contentFit="contain"
              style={{
                width: '100%',
                height: 196,
                backgroundColor: c.paper,
                borderRadius: 12,
                transform: mirrored ? 'scaleX(-1)' : undefined,
              }}
            />
          </View>
        )}
      </View>
      {Platform.OS === 'web' && file && onPose && (
        <PoseReview
          {...{ player, videoRef, file, left, skeleton, showSkeleton, crop }}
          active={reviewing && !framing}
          editCrop={() => frame(true)}
          fullFrame={() => setCrop(undefined)}
          draft={pose}
          onPose={next => {
            setPose(next)
            onPose(next)
          }}
          reveal={() => (playback.current as unknown as HTMLElement)?.scrollIntoView?.({ block: 'nearest' })}
        />
      )}
      {status === 'error' ? (
        <Label>无法播放，请尝试 MP4 格式。</Label>
      ) : shot && source == null ? (
        <Label muted>{source === null ? '示范暂时无法播放，请稍后重试。' : '正在载入示范…'}</Label>
      ) : shot ? (
        <Compare
          key={source}
          {...{ player, demo, shot, anchor, align, mirrored, mirror, mark }}
          active={visible && !picker}
        />
      ) : (
        !picker && !framing && (
          <>
            <Label size={14} muted>默认只记标注和时间点，不上传原片。{Platform.OS !== 'web' && '姿态分析请用网页版。'}</Label>
            {status === 'readyToPlay' && (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Button
                    primary
                    title="和示范对照"
                    onPress={() => {
                      player.pause()
                      pick(true)
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="标记这一拍"
                    onPress={() => {
                      player.pause()
                      mark(player.currentTime.toFixed(1))
                    }}
                  />
                </View>
              </View>
            )}
          </>
        )
      )}
      {shot && <Button title="只看我的录像" onPress={reset} />}
      <Button
        title="移除视频"
        onPress={() => {
          reset()
          close()
        }}
      />
    </>
  )
}

function Compare({
  player,
  demo,
  shot,
  anchor,
  align,
  mirrored,
  mirror,
  active,
  mark,
}: {
  player: VideoPlayer
  demo: VideoPlayer
  shot: Shot
  anchor: number
  align: (n: number) => void
  mirrored: boolean
  mirror: (b: boolean) => void
  active: boolean
  mark: (s: string, note: string) => void
}) {
  const c = useColors()
  const { steps, motionSeconds } = homeMedia(shot, useColorScheme() === 'dark')
  const [label, index] = comparisons[shot]
  const [phase, show] = useState<number>(index)
  const [playing, play] = useState(false)
  const [added, confirm] = useState(false)
  const [position, positionAt] = useState(anchor)
  const { status } = useEvent(demo, 'statusChange', { status: demo.status })
  const duration = player.duration
  const reference = demo.duration
  const fraction = steps[index][2]
  const sync = useMemo(
    () => comparison(anchor, duration, reference, fraction, motionSeconds),
    [anchor, duration, reference, fraction, motionSeconds],
  )
  function pause() {
    player.pause()
    demo.pause()
    play(false)
  }
  function seek(t: number) {
    if (!sync) return
    player.currentTime = t
    demo.currentTime = sync.demoTime(t)
    positionAt(t)
  }
  useEffect(() => {
    if (!active) {
      pause()
      return
    }
    if (sync && status === 'readyToPlay' && !playing) {
      seek(sync.anchor)
      show(index)
      confirm(false)
    }
  }, [sync, active, status])
  useEffect(() => {
    if (!playing || !sync) return
    const timer = setInterval(() => {
      const t = player.currentTime
      positionAt(t)
      if (t >= sync.end - 0.02 || !active) {
        pause()
        seek(sync.anchor)
        show(index)
      } else if (Math.abs(demo.currentTime - sync.demoTime(t)) > 0.085) {
        demo.currentTime = sync.demoTime(t)
      }
    }, 70)
    return () => clearInterval(timer)
  }, [playing, sync, active, player, demo])
  if (status === 'error') return <Label>示范暂时无法播放，你仍可单独回看自己的录像。</Label>
  if (!sync || status !== 'readyToPlay') return <Label muted>正在准备对照…</Label>
  const step = steps[phase]
  const caption = (s: string) => (mirrored ? mirrorCue(s) : s)
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        {steps.map(([name, , time], i) => (
          <Pressable
            accessibilityRole="button"
            aria-selected={i === phase && !playing}
            accessibilityLabel={'对照' + caption(name)}
            key={i}
            disabled={!sync.available(time)}
            onPress={() => {
              pause()
              show(i)
              seek(sync.localTime(time))
              practiceTap()
            }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              borderBottomWidth: i === phase && !playing ? 2 : 1,
              borderColor: i === phase && !playing ? c.accent : c.line,
              opacity: sync.available(time) ? 1 : 0.4,
            }}
          >
            <Label size={15} muted={i !== phase}>
              {caption(name)}
            </Label>
          </Pressable>
        ))}
      </View>
      <View style={{ height: 3, backgroundColor: c.line }}>
        <View
          style={{
            width: (Math.min(100, Math.max(0, (100 * (position - sync.start)) / (sync.end - sync.start))) +
              '%') as `${number}%`,
            height: 3,
            backgroundColor: c.accent,
          }}
        />
      </View>
      <Label size={19}>{playing ? '留意两边动作的先后顺序' : caption(step[1])}</Label>
      <Button
        primary
        title={playing ? '暂停对照' : '同步慢放 · 0.5×'}
        onPress={() => {
          if (playing) {
            pause()
            const t = Math.max(sync.start, Math.min(sync.end, player.currentTime))
            seek(t)
            const distance = (i: number) => Math.abs(sync.localTime(steps[i][2]) - t)
            show(
              [0, 1, 2]
                .filter((i) => sync.available(steps[i][2]))
                .sort((i, j) => distance(i) - distance(j))[0] ?? index,
            )
            return
          }
          seek(sync.start)
          player.playbackRate = 0.5
          demo.playbackRate = 0.5
          demo.play()
          player.play()
          play(true)
        }}
      />
      <Label muted size={14}>
        手动对齐 · 录像 {sync.anchor.toFixed(2)} 秒 ↔ 示范「{caption(steps[index][0])}」
      </Label>
      <View style={[styles.row, { justifyContent: 'space-between', gap: 0 }]}>
        {[-1, 1].map((dir) => (
          <Button
            key={dir}
            title={dir < 0 ? '早 0.04 秒' : '晚 0.04 秒'}
            onPress={() => {
              pause()
              align(Math.min(duration, Math.max(0, sync.anchor + dir * 0.04)))
            }}
          />
        ))}
        <Button title={mirrored ? '右手示范' : '左手示范'} onPress={() => mirror(!mirrored)} />
      </View>
      <Button
        title={added ? '已写入笔记' : '把对照时间记到笔记'}
        disabled={added}
        onPress={() => {
          pause()
          mark(sync.anchor.toFixed(2), label + ' · ' + caption(steps[index][0]) + '（手动对齐）')
          confirm(true)
        }}
      />
    </>
  )
}
