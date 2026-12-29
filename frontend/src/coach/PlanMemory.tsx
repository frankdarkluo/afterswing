import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { recentOn } from '@afterswing/core/feedback/context.mjs'
import {
  fitsShot, memorySuggestion, noteLabel, shotLabel,
  type JournalNote, type MemoryChoice, type MemorySuggestion, type SavedMemory,
} from '@afterswing/core/memory/planNotes.ts'
import type { ArchiveShot } from '@afterswing/core/memory/shotArchive.ts'
import { Field, styles, useColors } from '../ui'
import { CheckOption, CourtButton, CourtText } from '../ui/Courtside'
import { Row } from '../ui/Sections'
import { ShotStrip, type ReadShot } from './PlanAttachments'

const prompts: Record<MemorySuggestion['type'], string> = {
  个人感受: '这是我自己的感受', 教练反馈: '这是我转述的教练意见', 'AI 假设': '仅作为 AI 假设保留',
}

function NoteEditor({ value, change, shots, read, selected = true, children }: {
  value: MemoryChoice; change: (note: MemoryChoice) => void; shots: ArchiveShot[]; read: ReadShot
  selected?: boolean; children?: ReactNode
}) {
  const [linking, link] = useState(false)
  const [limit, more] = useState(3)
  const [height, measure] = useState(48)
  const { shot, ...data } = value
  const matching = shots.filter(s => fitsShot(s, data.focus))
  const valid = !shot || matching.some(s => s.id === shot.id && s.revision === shot.revision)
  return <View style={{ gap: children ? 0 : 6 }}>
    {/* A bottom-anchored sheet moves the checkbox if the quote changes height. */}
    {selected ? <Field label="记忆内容" multiline maxLength={160} value={value.text} onChangeText={text => change({ ...value, text })}
      style={{ minHeight: height, lineHeight: 22, paddingVertical: 1, paddingHorizontal: 7 }} />
      : <View style={{ minHeight: 48, paddingVertical: 2, paddingHorizontal: 8 }} onLayout={e => measure(e.nativeEvent.layout.height)}>
        <CourtText size={16} style={{ lineHeight: 22 }}>{value.text}</CourtText>
      </View>}
    {children}
    {selected && !memorySuggestion.safeParse(data).success && <CourtText>只写一句感受、反馈或猜想，不带成绩、链接或敏感信息。</CourtText>}
    {!!shot && <View>
      <CourtText>{valid ? `本人关联 · ${shotLabel(shot)}` : '画面已变化，请解除或重选。'}</CourtText>
      <CourtButton title="解除画面关联" onPress={() => change(data)} />
    </View>}
    {!!matching.length && <View style={{ opacity: selected ? 1 : 0.52 }}>
      <Row title={shot ? '更换画面' : '关联这一拍'} expanded={selected && linking}
        value={shot ? undefined : '可选'} onPress={selected ? () => link(!linking) : undefined} />
    </View>}
    {selected && linking && <>
      <CourtText>关联只标记哪一拍，不代表模型看过或已确认原因。</CourtText>
      {matching.slice(0, limit).map(s => <View key={`${s.id}:${s.revision}`} style={{ gap: 4 }}>
        <CourtText>{shotLabel(s)} · {s.context}</CourtText>
        <ShotStrip shot={s} read={read} />
        <CourtButton title="选这拍" active={s.id === shot?.id} label={`选这拍 · ${shotLabel(s)}`}
          onPress={() => { change({ ...data, shot: s }); link(false) }} />
      </View>)}
      {limit < matching.length && <CourtButton title="更早的片段" onPress={() => more(limit + 3)} />}
    </>}
  </View>
}

export function MemorySuggestions({ notes, choices, set, shots, read, originals, busy }: {
  notes: MemorySuggestion[]; choices: (MemoryChoice | undefined)[]; set: (picks: (MemoryChoice | undefined)[]) => void
  shots: ArchiveShot[]; read: ReadShot; originals?: JournalNote[]; busy: boolean
}) {
  const c = useColors()
  function choose(index: number, value?: MemoryChoice) {
    set(notes.map((_, i) => i === index ? value : choices[i]))
  }
  return <View style={{ gap: 6 }}>
    {originals ? <CourtText>近 90 天的原话，逐条核对，不改球记。</CourtText>
      : <CourtText size={16} strong>要记住什么？</CourtText>}
    {notes.map((note, i) => {
      const current = choices[i]
      const original = originals?.[i]
      return <View key={i} style={{ paddingTop: 8, borderTopWidth: 1, borderColor: c.line }}>
        {original && <CourtText size={14} strong>{original.date}</CourtText>}
        <NoteEditor value={current ?? note} selected={!!current} change={n => choose(i, n)} read={read}
          shots={original ? shots.filter(s => s.trainingId === original.trainingId) : shots}>
          <CheckOption topic={note.focus} label={prompts[note.type]} disabled={busy} value={!!current}
            change={yes => choose(i, yes ? note : undefined)} />
        </NoteEditor>
      </View>
    })}
  </View>
}

function StoredNote({ note, shots, read, busy, save, enabled, original }: {
  note: SavedMemory; shots: ArchiveShot[]; read: ReadShot; busy: boolean; enabled: boolean; original?: JournalNote
  save: (choice: MemoryChoice | null) => Promise<boolean>
}) {
  const [editing, edit] = useState<MemoryChoice | 'remove'>()
  const [view, toggle] = useState(false)
  const shot = shots.find(s => s.id === note.shotId && fitsShot(s, note.focus))
  const { type, focus, text } = note
  const lostText = !!note.origin && !original
  const removed = lostText || (!!note.shotId && !shot)
  return <View>
    <View style={[styles.row, { flexWrap: 'nowrap', minHeight: 44 }]}>
      <View style={{ flex: 1 }}>
        <CourtText size={14} strong>{noteLabel(type)}</CourtText>
        {note.origin && <CourtText size={14}>球记摘录</CourtText>}
      </View>
      {(!editing || (removed && editing !== 'remove')) && <>
        {!removed && <CourtButton title="编辑" label={`编辑${focus}记忆`} disabled={busy} onPress={() => edit({ type, focus, text, shot })} />}
        <CourtButton title="忘掉" label={`忘掉${focus}记忆`} disabled={busy} onPress={() => edit('remove')} />
      </>}
    </View>
    {(!editing || editing === 'remove') && !removed && <CourtText>{text}</CourtText>}
    {removed && <CourtText>{lostText ? '原记录不可用，已停止引用。' :
      enabled ? '原画面不可用，已停止引用。' : '开启本机记忆后才能核对这拍。'}</CourtText>}
    {editing === 'remove' ? <>
      <CourtText>忘掉这条记忆？不会移除原球记或录像。</CourtText>
      <View style={styles.row}>
        <CourtButton title="确认忘掉" disabled={busy} destructive commit onPress={() => void save(null)} />
        <CourtButton title="取消" disabled={busy} onPress={() => edit(undefined)} />
      </View>
    </> : editing && !removed ? <>
      <NoteEditor value={editing} shots={original ? shots.filter(s => s.trainingId === original.trainingId) : shots}
        change={edit} read={read} />
      <View style={styles.row}>
        <CourtButton title="保存记忆" primary commit disabled={busy} onPress={async () => { if (await save(editing)) edit(undefined) }} />
        <CourtButton title="取消" disabled={busy} onPress={() => edit(undefined)} />
      </View>
    </> : <>
      {!removed && shot && <Row title="查看关联画面" expanded={view} onPress={() => toggle(!view)} detail={shotLabel(shot)} />}
      {!removed && view && shot && <ShotStrip key={`${shot.id}:${shot.revision}`} shot={shot} read={read} />}
    </>}
  </View>
}

type JournalPick = { origin: string; choice: MemoryChoice }
type Add = (list: JournalPick[]) => Promise<boolean>

function FromJournal({ rows, shots, read, busy, add }: {
  rows: JournalNote[]; shots: ArchiveShot[]; read: ReadShot; busy: boolean; add: Add
}) {
  const [open, toggle] = useState(false)
  const [choices, set] = useState<(MemoryChoice | undefined)[]>([])
  const picks = choices.flatMap((choice, i) => choice ? [{ choice, origin: rows[i].origin }] : [])
  const valid = picks.length > 0 && picks.every(({ choice: { shot, ...note } }) => memorySuggestion.safeParse(note).success)
  return <View style={{ gap: 8 }}>
    <Row title="从球记摘取" expanded={open} onPress={() => toggle(!open)} />
    {open && <>
      <MemorySuggestions notes={rows.map(r => r.note)} choices={choices} set={set} originals={rows}
        shots={shots} read={read} busy={busy} />
      <CourtButton title="保存选中的记忆" primary commit disabled={!valid || busy} onPress={() => void add(picks)} />
    </>}
  </View>
}

export function MemoryShelf({ notes, shots, read, busy, save, enabled, originals, today, add }: {
  notes: SavedMemory[]; shots: ArchiveShot[]; read: ReadShot; busy: boolean; enabled: boolean
  originals: JournalNote[]; today: string; add: Add
  save: (note: SavedMemory, choice: MemoryChoice | null) => Promise<boolean>
}) {
  const [limit, more] = useState(6)
  const c = useColors()
  const candidates = originals.filter(o => recentOn(o.date, today) && !notes.some(n => n.origin === o.origin)).slice(0, 8)
  return <>
    {!!candidates.length && <FromJournal key={candidates.map(c => c.origin).join()} rows={candidates}
      shots={shots} read={read} busy={busy} add={add} />}
    {!notes.length && !candidates.length && <CourtText>还没有留下记忆。</CourtText>}
    {notes.slice(0, limit).map((m, i) => {
      const previous = notes[i - 1]
      const heading = m.date !== previous?.date || m.focus !== previous?.focus
      return <View key={JSON.stringify(m)} style={{ borderTopColor: c.line, borderTopWidth: 1, paddingTop: heading ? 10 : 0 }}>
        {heading && <CourtText size={16} strong>{m.date} · {m.focus}</CourtText>}
        <StoredNote note={m} shots={shots} read={read} enabled={enabled} busy={busy} save={n => save(m, n)}
          original={originals.find(o => o.origin === m.origin)} />
      </View>
    })}
    {notes.length > limit && <CourtButton title="更早的记忆" onPress={() => more(limit + 6)} />}
  </>
}
