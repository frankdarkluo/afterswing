import { Platform, View } from 'react-native'
import { focusFor, type PackSettings } from '@afterswing/core/coaching/planExchange.ts'
import type { PlanPack } from '@afterswing/core/coaching/planPack.ts'
import { noteTypes, selectedNoteTypes } from '@afterswing/core/coaching/planText.ts'
import type { ArchiveShot } from '@afterswing/core/memory/shotArchive.ts'
import { styles, useColors } from '../ui'
import { CheckOption, CourtText } from '../ui/Courtside'
import { FramePicker, type ReadShot } from './PlanAttachments'

type Scope = Pick<PackSettings, 'profile' | 'practice' | 'visual' | 'notes' | 'images'>

export function PlanShare({ settings, pack, enabled, disabled, hasProfile = true, shots, read, change }: {
  settings: PackSettings; pack?: PlanPack; enabled: boolean; disabled: boolean; hasProfile?: boolean
  shots: ArchiveShot[]; read: ReadShot; change: (scope: Scope) => void
}) {
  const c = useColors()
  const { profile, practice, visual, images, minutes } = settings
  const notes = selectedNoteTypes(settings.notes)
  const first = focusFor(settings.cardId)
  const item = pack?.draft.exercises[0]
  const count = (settings.more?.length ?? 0) + 1
  function update(patch: Partial<Scope>) {
    change({ profile, practice, visual, images, notes: [...notes], ...patch })
  }
  return <View>
    <View style={[styles.row, { justifyContent: 'space-between', alignContent: 'center', gap: 4, minHeight: 42, marginTop: 1, marginBottom: 4 }]}>
      <CourtText strong style={{ flexShrink: 1 }}>{first.label}{count > 1 ? `等 ${count} 项` : ''} · 初稿</CourtText>
      <CourtText size={14} style={{ fontWeight: '500' }}>
        {item && count === 1 ? `${item.sets} 组 × ${item.reps} ${first.unit} · ` : ''}{minutes} 分钟
      </CourtText>
    </View>
    {enabled && <View style={{ borderTopColor: c.line, borderTopWidth: 1 }}>
      {(hasProfile || profile) && <CheckOption divider label="训练档案" value={profile} disabled={disabled} change={v => update({ profile: v })} />}
      <CheckOption divider label="同项训练" value={practice} disabled={disabled} change={v => update({ practice: v })} />
      {noteTypes.map(type => <CheckOption divider key={type} label={type} value={notes.includes(type)} disabled={disabled}
        change={v => update({ notes: noteTypes.filter(t => t === type ? v : notes.includes(t)) })} />)}
      {Platform.OS === 'web' && <>
        <CheckOption divider label="画面摘要（文字）" value={visual} disabled={disabled} change={v => update({ visual: v })} />
        {!!notes.length && !visual && !!shots.length &&
          <CourtText size={14} style={{ marginTop: 8 }}>关联画面的反馈还需勾选画面摘要。</CourtText>}
        <FramePicker shots={shots} images={images ?? []} read={read} set={picks => update({ images: picks })} disabled={disabled} />
      </>}
    </View>}
  </View>
}
