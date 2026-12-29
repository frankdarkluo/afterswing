import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useMemo, type ReactNode, type Ref } from 'react'
import { Modal, Platform, View, Pressable, ScrollView, Text, useColorScheme, useWindowDimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { launchImageLibraryAsync } from 'expo-image-picker'
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video'
import { useEvent } from 'expo'
import Video from 'lucide-react-native/icons/video'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import Play from 'lucide-react-native/icons/play'
import { font, Label, styles, useColors } from '../ui'
import { CourtButton as Button, CourtText, useCourtLayout } from '../ui/Courtside'
import { homeMedia } from '../today/homeMedia'
import { comparison, comparisons, type Shot } from './comparison'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import type { PoseDraft } from '@afterswing/core/training/poseFeatures.ts'
import { strokeLabels } from '@afterswing/core/training/visual.ts'
import { practiceTap } from '../ui/practiceTap'
import { PoseOverlay, PoseReview } from './PoseReview'
import type { PoseLayer } from './PoseLens'
import { PlayerCrop } from './PlayerCrop'
import type { FreshShot } from './TrainingReview'
import type { VideoCrop } from './videoCrop'

export function ChooseVideo({ select, replacing, pending }: {
  replacing: boolean; select: (uri: string, file?: File) => void; pending?: () => void
}) {
  const c = useColors()
  const [failed, setFailed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function pick() {
    setFailed(false)
    if (pending) return pending()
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
      {Platform.OS === 'web' && !pending && (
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
        <Text style={{ fontFamily: font(), fontSize: 13, fontWeight: '600', color: c.accent }}>
          {replacing ? '更换视频' : '添加视频'}
        </Text>
      </Pressable>
      {failed && <View accessibilityRole="alert"><Label>无法读取视频，请检查相册权限或换一段视频。</Label></View>}
    </>
  )
}

// A web dialog keeps the same video element, clock, decoder and manual marks
// mounted while the user writes in the diary. A closed dialog is inert.
function ReplayScreen({ visible, leave, children }: { visible: boolean; leave: () => void; children: ReactNode }) {
  const c = useColors()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current
    if (!visible || !el) return
    el.showModal()
    return () => el.close()
  }, [visible])
  const screen = <SafeAreaView style={{ height: '100%', backgroundColor: c.paper }}>
    <View style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View>
  </SafeAreaView>
  if (Platform.OS !== 'web') return <Modal visible={visible} onRequestClose={leave}>{screen}</Modal>
  return <dialog ref={dialog} aria-label="这一拍的回放" onCancel={e => { e.preventDefault(); leave() }}
    style={{ margin: 0, padding: 0, border: 0, width: '100%', height: '100%', maxWidth: 'none',
      maxHeight: 'none', overflow: 'hidden', backgroundColor: c.paper }}>{screen}</dialog>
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
  fresh,
  updateFresh,
  onPose,
  nextShot,
  visible,
  mark,
  close,
  left,
}: {
  uri: string
  file?: File
  fresh?: FreshShot
  updateFresh: (next: FreshShot) => void
  onPose?: (draft: PoseDraft | null) => void
  nextShot?: Ref<() => void>
  visible: boolean
  mark: (time: string, description?: string) => void
  close: () => void
  left: boolean
}) {
  const c = useColors()
  const { narrow, dark, pad } = useCourtLayout()
  const { width, height: screenHeight } = useWindowDimensions()
  const [opened, open] = useState(true)
  const [menu, more] = useState(false)
  const active = visible && opened
  const player = useVideoPlayer(uri)
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing })
  const [shot, choose] = useState<Shot>()
  const [picker, pick] = useState(false)
  const [anchor, align] = useState(0)
  const [mirrored, mirror] = useState(left)
  const pose = fresh?.draft
  const title = fresh?.details?.focus ?? (fresh?.stroke ? strokeLabels[fresh.stroke] : '这一拍')
  const [layer, selectLayer] = useState<PoseLayer>('画面')
  const [crop, setCrop] = useState<VideoCrop>()
  const [framing, frame] = useState(false)
  const playback = useRef<ScrollView>(null)
  const next = useRef<() => void>(null)
  const videoRef = useRef<VideoView>(null)
  const reviewing = active && !shot && !picker && status === 'readyToPlay'
  const video = Platform.OS === 'web' && videoRef.current?.nativeRef.current
  const height = shot ? 196 : Math.min((Math.min(width, 560) - pad * 2) * .8, Math.max(144, screenHeight * .45))
  const customPlayer = Platform.OS === 'web' && !!file && !!onPose
  const source = useDemoSource(shot ? homeMedia(shot, dark).video : null)
  const demo = useVideoPlayer(source ?? null, (p) => {
    p.muted = true
  })
  useEffect(() => {
    if (!active || source == null) player.pause()
  }, [active, player, source])
  useImperativeHandle(nextShot, () => () => {
    open(true)
    next.current?.()
  })
  function reveal() {
    playback.current?.scrollTo({ y: 0, animated: false })
  }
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
  function leave() {
    player.pause()
    demo.pause()
    if (shot || picker) reset()
    more(false)
    frame(false)
    open(false)
  }
  return (
    <>
      <Button title={`看回放 · ${title}`} label="看回放" style={{ alignSelf: 'stretch', justifyContent: 'flex-start' }}
        icon={<Play size={18} color={dark ? c.ink : c.accent} />} onPress={() => { open(true); reveal() }} />
      <ReplayScreen visible={active} leave={leave}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: narrow ? 54 : 62, paddingHorizontal: pad, gap: 3 }}>
          <Button title="" label="返回球记" icon={<ChevronLeft size={21} strokeWidth={1.8} color={c.ink} />}
            style={{ marginLeft: -12 }} onPress={leave} />
          <View style={{ flex: 1 }}><Label pageTitle size={24}>{title}</Label></View>
          {shot ? <Button title={picker ? '收起选择' : '换动作'} onPress={() => {
            player.pause()
            demo.pause()
            pick(!picker)
          }} /> : !picker && !framing && <Button title="" label="更多回放操作" expanded={menu}
            icon={<Ellipsis color={dark ? c.ink : c.accent} size={21} strokeWidth={1.8} />}
            style={{ marginRight: -9 }} onPress={() => { player.pause(); more(!menu); reveal() }} />}
        </View>
        <ScrollView ref={playback} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: pad, paddingTop: 6, paddingBottom: 12 }}>
          {menu && <View style={{ borderBottomWidth: 1, borderColor: c.line, paddingBottom: 8, marginBottom: 10 }}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              {status === 'readyToPlay' && <>
                <Button title="和示范对照" onPress={() => { more(false); pick(true) }} />
                <Button title="标记这一拍" onPress={() => {
                  player.pause()
                  mark(player.currentTime.toFixed(1))
                  leave()
                }} />
              </>}
              {!fresh?.keep && <Button title="移除视频" onPress={() => { reset(); close() }} />}
            </View>
            <CourtText size={14}>{fresh?.keep ? '这拍待保存。取消留帧后可移除视频。' :
              Platform.OS === 'web' ? '不存原片，留帧与分享分开选择。' : '原片不保存、不上传。姿态分析请用网页版。'}</CourtText>
          </View>}
          {picker && (
            <View style={{ gap: 6 }}>
              <Label>示范会对齐暂停处。</Label>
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
            <View style={{ flex: 1, gap: 6 }}>
              {shot && <Label>我的录像</Label>}
              <VideoView
                ref={videoRef}
                player={player}
                playsInline
                nativeControls={!customPlayer && !shot && !framing}
                contentFit="contain"
                style={{ width: '100%', height, backgroundColor: c.paper, borderRadius: 10 }}
              />
              {reviewing && pose && fresh.details?.enabled !== false && layer !== '画面' &&
                <PoseOverlay player={player} videoRef={videoRef} draft={pose} crop={crop} layer={layer} />}
              {reviewing && video && (framing || crop) && (
                <PlayerCrop key={framing ? 'edit' : 'preview'} editing={framing} crop={crop} displayHeight={height}
                  width={video.videoWidth} height={video.videoHeight} close={next => { setCrop(next); frame(false) }} />
              )}
              {reviewing && customPlayer && !framing && <Pressable accessibilityRole="button"
                accessibilityLabel={isPlaying ? '暂停这段回放' : '继续播放原片'} style={{ position: 'absolute', inset: 0, zIndex: 3 }}
                onPress={() => isPlaying ? player.pause() : player.play()} />}
            </View>
            {shot && source != null && (
              <View style={{ flex: 1, gap: 6 }}>
                <Label>{comparisons[shot][0]} · 示范</Label>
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
          {customPlayer && (
            <PoseReview
              {...{ player, videoRef, file, uri, left, layer, selectLayer, crop, fresh, updateFresh, reveal }}
              nextShot={next}
              active={reviewing && !framing}
              editCrop={() => frame(true)}
              fullFrame={() => setCrop(undefined)}
              onPose={next => {
                if (next) mirror(next.dominantHand === 'left')
                onPose(next)
              }}
            />
          )}
          {status === 'error' ? (
            <Label>无法播放，请尝试 MP4 格式。</Label>
          ) : shot && source == null ? (
            <Label>{source === null ? '示范暂时无法播放，请稍后重试。' : '正在载入示范…'}</Label>
          ) : shot ? (
            <Compare
              key={source}
              {...{ player, demo, shot, anchor, align, mirrored, mirror, mark }}
              active={active && !picker}
            />
          ) : null}
          {shot && <Button title="只看我的录像" onPress={reset} />}
        </ScrollView>
        <View style={{ paddingTop: 12, paddingHorizontal: pad, paddingBottom: narrow ? 16 : 22 }}>
          <Button primary={!framing} title="回到球记" onPress={leave} />
        </View>
      </ReplayScreen>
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
  if (!sync || status !== 'readyToPlay') return <Label>正在准备对照…</Label>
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
            <Label>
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
      <Label>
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
