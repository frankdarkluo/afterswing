import { useEffect, useRef, useState } from 'react'
import { Image, Platform, Pressable, View } from 'react-native'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import type { PackSettings } from '@afterswing/core/coaching/planExchange.ts'
import { chosenFrames, shotLabel } from '@afterswing/core/memory/planNotes.ts'
import type { ArchiveShot } from '@afterswing/core/memory/shotArchive.ts'
import { posePhases, type PoseFrame } from '@afterswing/core/training/poseFeatures.ts'
import { styles, useColors } from '../ui'
import { CourtButton, CourtText, spaceToggle, useCourtLayout } from '../ui/Courtside'
import { practiceTap } from '../ui/practiceTap'
import { framePreviews } from './planSummary'

export type ReadShot = (shot: ArchiveShot) => Promise<PoseFrame[]>
type Images = NonNullable<PackSettings['images']>
export type Attachment = { label: string; caption: string; source?: string; frame: PoseFrame }

export async function attachments(settings: PackSettings, shots: ArchiveShot[], read: ReadShot): Promise<Attachment[]> {
  const selected = framePreviews(chosenFrames(settings, shots))
  const data = new Map([...new Set(selected.map(s => s.shot))].map(shot => [shot, read(shot)]))
  return Promise.all(selected.map(async ({ shot, frame: ref, label, caption, source }) => {
    const frame = (await data.get(shot))?.find(f => f.id === ref.id && f.phase === ref.phase && f.timestampMs === ref.timestampMs)
    if (!frame) throw Error('关键帧已变化，请重新选图。')
    return { label, frame, caption, source }
  }))
}

// One separately downloadable image for chat windows. Draw only the approved
// JPEG pixels, never original filenames, EXIF, pose coordinates or notebook IDs.
export async function frameSheet(images: Attachment[]) {
  const decoded = await Promise.all(images.map(async ({ frame }) => {
    const img = document.createElement('img')
    img.src = frame.imageDataUrl
    await img.decode()
    return img
  }))
  const width = 696, cols = Math.min(2, images.length)
  const height = Math.max(...decoded.map(img => img.naturalHeight)) + 84
  const canvas = document.createElement('canvas')
  canvas.width = cols * width
  canvas.height = height * Math.ceil(images.length / cols)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('无法生成配图，请在本机重新选图。')
  ctx.fillStyle = '#f3f2ea'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = '20px sans-serif'
  ctx.fillStyle = '#1e3228'
  decoded.forEach((img, i) => {
    const x = (i % cols) * width, y = Math.floor(i / cols) * height
    ctx.drawImage(img, x + (width - img.naturalWidth) / 2, y + 20 + (height - 84 - img.naturalHeight) / 2)
    ctx.fillText(images[i].label, x + 24, y + height - 26, width - 48)
  })
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob)
    else reject(Error('生成配图失败，请重新打开训练包。'))
  }, 'image/jpeg', 0.95))
}

// The individual view is mounted only by a deliberate tap, and must be
// remounted on revision changes, including disabling or deleting a shot.
export function ShotStrip({ shot, read, selection, toggle, disabled }: {
  shot: ArchiveShot; read: ReadShot; selection?: Images; toggle?: (frameId: string) => void; disabled?: boolean
}) {
  const [frames, show] = useState<PoseFrame[]>()
  const [large, zoom] = useState<PoseFrame>()
  const enlarged = useRef<View>(null)
  const c = useColors()
  const { id, revision } = shot
  useEffect(() => {
    if (large && Platform.OS === 'web') {
      const tick = requestAnimationFrame(() =>
        (enlarged.current as unknown as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }))
      return () => cancelAnimationFrame(tick)
    }
  }, [large])
  useEffect(() => {
    let live = true
    read(shot).then(rows => { if (live) show(rows) }, () => { if (live) show([]) })
    return () => { live = false }
  }, [read, id, revision])
  const cell = { width: '31%', gap: 2 } as const
  const thumbnail = { width: '100%', height: 76, borderRadius: 8 } as const
  return (
    <View style={{ gap: 5 }}>
      <View aria-busy={!frames} style={[styles.row, { alignItems: 'flex-start', gap: 6 }]}>
        {shot.frames.map((mark, i) => {
          const f = frames?.[i]
          if (!f) return <View key={mark.id} style={cell}>
            <View style={[thumbnail, { backgroundColor: c.soft }]} />
            <CourtText size={14}>{'\u00a0'}</CourtText>
          </View>
          const selected = toggle ? !!selection?.some(i => i.shotId === id && i.frameId === f.id) : large === f
          const time = `${(f.timestampMs / 1000).toFixed(2)} 秒`
          const press = () => toggle ? toggle(f.id) : zoom(f === large ? undefined : f)
          return <Pressable key={f.id} disabled={disabled} style={cell} {...(toggle && spaceToggle(press, disabled))}
            accessibilityRole={toggle ? 'checkbox' : 'button'} accessibilityState={toggle ? { checked: selected } : undefined}
            aria-checked={toggle ? selected : undefined}
            aria-expanded={toggle ? undefined : selected}
            accessibilityLabel={`${toggle ? '选择' : '查看'}${posePhases[f.phase]} ${time}`}
            onPress={press}>
            <Image source={{ uri: f.imageDataUrl }} resizeMode="contain" onError={() => show([])} style={[thumbnail, {
              backgroundColor: c.paper, borderWidth: selected ? 3 : 1, borderColor: selected ? c.accent : c.line }]} />
            <CourtText size={14} style={{ textAlign: 'center' }}>{toggle && selected ? '✓ ' : ''}{time}</CourtText>
          </Pressable>
        })}
        {frames?.length === 0 && <View accessibilityRole="alert" style={{
          position: 'absolute', inset: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: c.paper,
        }}>
          <CourtText>画面不可用，请重新选择。</CourtText>
        </View>}
      </View>
      {!toggle && large && frames?.includes(large) && <View ref={enlarged} style={{ paddingVertical: 4 }}>
        <Image source={{ uri: large.imageDataUrl }} resizeMode="contain"
          accessibilityLabel={posePhases[large.phase]} style={{ height: 194, width: '100%', borderRadius: 10 }} />
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <CourtText>{posePhases[large.phase]} · {(large.timestampMs / 1000).toFixed(3)} 秒</CourtText>
          <CourtButton title="收起" label="收起大图" onPress={() => zoom(undefined)} />
        </View>
      </View>}
    </View>
  )
}

function FrameRow({ title, value, open, toggle, disabled }: {
  title: string; value?: string; open: boolean; toggle: () => void; disabled?: boolean
}) {
  const c = useColors()
  const { dark } = useCourtLayout()
  const Arrow = open ? ChevronDown : ChevronRight
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{ text: value }}
    aria-expanded={open} disabled={disabled} onPress={() => { practiceTap(); toggle() }}
    style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', minHeight: 48, gap: 5, opacity: disabled ? 0.52 : pressed ? 0.68 : 1 }]}>
    <CourtText style={{ flex: 1, fontWeight: '500' }}>{title}</CourtText>
    {!!value && <CourtText size={14} accent={!dark} style={{ fontWeight: '500' }}>{value}</CourtText>}
    <Arrow size={16} strokeWidth={1.8} color={dark ? c.ink : c.accent} />
  </Pressable>
}

export function FramePicker({ shots, images, set, read, disabled }: {
  shots: ArchiveShot[]; images: Images; set: (picks: Images) => void; read: ReadShot; disabled?: boolean
}) {
  const [open, expand] = useState(false)
  const [selected, select] = useState('')
  const [limit, more] = useState(4)
  const [notice, warn] = useState('')
  function choose(shotId: string, frameId: string) {
    warn('')
    const remaining = images.filter(i => i.shotId !== shotId || i.frameId !== frameId)
    if (remaining.length < images.length) set(remaining)
    else if (images.length < 6) set([...images, { shotId, frameId }])
    else warn('一次最多选 6 张。')
  }
  return <View>
    <FrameRow title="关键帧" open={open} disabled={disabled} toggle={() => expand(!open)}
      value={images.length ? `${images.length} 张` : undefined} />
    {open && <View style={{ gap: 6 }}>
      <CourtText>{shots.length ? '近 90 天 · 留意人脸和场地' : '暂无匹配画面'}</CourtText>
      {shots.slice(0, limit).map(s => {
        const n = images.filter(i => i.shotId === s.id).length
        const shown = selected === s.id
        return <View key={`${s.id}:${s.revision}`}>
          <FrameRow title={shotLabel(s)} value={n && shots.length > 1 ? `${n} 张` : undefined} open={shown} disabled={disabled}
            toggle={() => select(shown ? '' : s.id)} />
          {shown && <ShotStrip shot={s} read={read} selection={images} disabled={disabled} toggle={id => choose(s.id, id)} />}
        </View>
      })}
      {shots.length > limit && <CourtButton title="查看更早的画面" disabled={disabled} onPress={() => more(limit + 4)} />}
      {!!notice && <CourtText>{notice}</CourtText>}
    </View>}
    {!!images.length && <CourtButton title="清空选图" disabled={disabled} onPress={() => { set([]); warn('') }} />}
  </View>
}

export function AttachmentPreview({ files }: { files: Attachment[] }) {
  const { narrow } = useCourtLayout()
  return <View style={{ gap: 10 }}>
    {files.map(({ frame, label, caption, source }, i) => <View key={i} style={{ gap: 4 }}>
      {!!source && <CourtText size={14} strong>{source}</CourtText>}
      <Image source={{ uri: frame.imageDataUrl }} resizeMode="contain" accessibilityLabel={label}
        style={{ width: '100%', height: narrow ? 132 : 174, borderRadius: 10, backgroundColor: '#121a17' }} />
      <CourtText size={14} style={{ fontVariant: ['tabular-nums'] }}>{caption}</CourtText>
    </View>)}
  </View>
}
