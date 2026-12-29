import { useId, useRef, useState } from 'react'
import { Platform, Pressable, type ScrollView, View } from 'react-native'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import { alternateFor, drillFor, focusByName, focusFor, focuses } from '@afterswing/core/coaching/planCatalog.ts'
import { exercise, targetsOf, volumeEdits, type ExercisePlan, type PackSettings, type PlanItem, type Proposal, type Target } from '@afterswing/core/coaching/planExchange.ts'
import { suggestedSets, type PlanPack } from '@afterswing/core/coaching/planPack.ts'
import { memorySuggestion, type MemoryChoice } from '@afterswing/core/memory/planNotes.ts'
import type { ArchiveShot } from '@afterswing/core/memory/shotArchive.ts'
import { PlanCount } from '../training/TrainingPlanEditor'
import { Button, Choices, Field, Label, styles, useColors, usePageSize } from '../ui'
import { CheckOption, CourtActions, CourtButton, CourtText, courtDate } from '../ui/Courtside'
import { Row } from '../ui/Sections'
import { MemorySuggestions } from './PlanMemory'
import type { ReadShot } from './PlanAttachments'
import { PlanDemo } from './PlanBench'
import { drillTitle, notePreview, trainingSummary } from './planSummary'
import { CoachForm } from './PracticeReply'

const paths = [
  ['正手', ['正手', '挑高球']],
  ['反手', ['反手', '切削']],
  ['发球与接发', ['发球', '接发球']],
  ['网前与高压', ['截击', '高压', '放小球']],
  ['步法', ['步法']],
] as const

export function FocusPicker({ target, choose, back, empty }: {
  target: PackSettings; choose: (items: Target[]) => void; back: () => void; empty?: boolean
}) {
  const [picks, set] = useState(() => empty ? [] : targetsOf(target))
  const [query, search] = useState('')
  const { width } = usePageSize()
  const searchText = query.trim().replaceAll('截球', '截击').replaceAll('脚步', '步法')
  const options = focuses.filter(f => `${f.label} ${f.category} ${f.goal}`.includes(searchText))
  return <CoachForm court footer={<CourtActions secondary={<CourtButton title="取消" onPress={back} />}>
    <CourtButton title="完成选择" primary
      disabled={!picks.length} onPress={() => choose(picks)} />
  </CourtActions>}>
    <Field label="搜索训练重点" placeholder="可多选：上旋、接发、步法…" value={query} onChangeText={search} maxLength={30} />
    <View style={[styles.row, { minHeight: 44, flexWrap: 'nowrap' }]}>
      <CourtText size={14}>已选 {picks.length} / 8</CourtText>
      <CourtText size={14} style={{ flex: 1 }}>{picks.map(p => focusFor(p.cardId).label).join('、')}</CourtText>
      {!!picks.length && <CourtButton title="清空" onPress={() => set([])} />}
    </View>
    {paths.map(([title, categories]) => {
      const section = options.filter(f => categories.some(name => name === f.category))
      return !!section.length && <View key={title} style={{ gap: 3, marginTop: 10 }}>
        <CourtText strong>{title}</CourtText>
        <View style={[styles.row, { gap: 4 }]}>
          {section.map(f => {
            const on = picks.some(p => p.cardId === f.id)
            return <View key={f.id} style={{ width: width < 355 ? '48%' : '32%' }}>
              <CourtButton title={f.label} active={on} disabled={!on && picks.length >= 8} onPress={() =>
                set(on ? picks.filter(p => p.cardId !== f.id) : [...picks, { cardId: f.id, situation: f.settings[0] }])} />
            </View>
          })}
        </View>
      </View>
    })}
    {!options.length && <Label>没有找到，换个动作名称试试。</Label>}
  </CoachForm>
}

export function PlanConditions({ target, done, requireChoice, index, pack }: {
  target: PackSettings; done: (items: Target[], minutes: PackSettings['minutes']) => void; requireChoice: boolean; index: number; pack?: PlanPack
}) {
  const [items, setItems] = useState(() => targetsOf(target))
  const [duration, setDuration] = useState(target.minutes)
  const [open, expand] = useState(requireChoice ? 0 : index)
  const [missing, ask] = useState(() => requireChoice ? items.map((_, i) => i) : [])
  const invalid = items.find(t => t.volume && !volumeEdits.safeParse(t.volume).success)
  return <CoachForm court footer={<>
    {!!invalid && <CourtText>{focusFor(invalid.cardId).label}：1–20 组，每组 1–100。</CourtText>}
    <CourtButton title="看初稿" primary disabled={!!missing.length || !!invalid} onPress={() => done(items, duration)} />
  </>}>
    <CourtText strong>总时长</CourtText>
    <View style={[styles.row, { marginVertical: 8 }]}>
      {([10, 20, 30] as const).map(minutes => <CourtButton key={minutes} active={minutes === duration} style={{ flex: 1 }}
        title={`${minutes} 分钟`} onPress={() => setDuration(minutes)} />)}
    </View>
    {items.map(({ cardId, situation, volume }, i) => {
      const f = focusFor(cardId)
      const suggested = pack && duration === pack.minutes && situation === pack.task[i].situation ? pack.draft.exercises[i] : undefined
      const sets = volume?.sets ?? suggested?.sets ?? suggestedSets(duration, items.length)
      const reps = volume?.reps ?? suggested?.reps ?? f.reps
      const update = (patch: Partial<Target>) => setItems(items.map((t, n) => i === n ? { ...t, ...patch } : t))
      return <View key={i}>
        <Row title={f.label} value={missing.includes(i) ? '请选择情境' : open === i ? undefined : situation} expanded={open === i}
          onPress={() => expand(open === i ? -1 : i)} divider={!!i} />
        {open === i && <View style={{ gap: 8, paddingBottom: 8 }}>
          <View style={[styles.row, { gap: 4 }]}>
            {f.settings.map(next => <CourtButton key={next} title={next} style={{ paddingHorizontal: 8 }}
              active={!missing.includes(i) && next === situation} onPress={() => {
                const remaining = missing.filter(n => n !== i)
                ask(remaining)
                if (remaining.length) expand(remaining[0])
                if (situation !== next) update({ situation: next, alternate: undefined })
              }} />)}
          </View>
          {!requireChoice && <View style={styles.row}>
            <PlanCount label="组数" value={sets || undefined}
              change={n => update({ volume: { ...volume, sets: n ?? 0 } })} />
            <PlanCount label={`每组${f.unit}数`} value={reps || undefined}
              change={n => update({ volume: { ...volume, reps: n ?? 0 } })} />
          </View>}
        </View>}
      </View>
    })}
  </CoachForm>
}

export function ExerciseCard({ item, divider, situation, preview, expanded, toggle }: {
  item: ExercisePlan; divider?: boolean; situation: string; preview?: boolean; expanded?: boolean; toggle?: () => void
}) {
  const c = useColors()
  const id = useId()
  const focus = focusByName(item.focus)
  const brief = preview && item.instruction === focus.instruction
  const volume = `${item.sets} 组 × ${item.reps} ${focus.unit}`
  const Icon = expanded ? ChevronUp : CirclePlay
  const body = <View nativeID={id} style={{ gap: 5, paddingVertical: preview ? 5 : 10, borderTopWidth: divider ? 1 : 0, borderColor: c.line }}>
    <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
      <CourtText size={16} strong>{item.focus} · {situation}</CourtText>
      <View style={[styles.row, { flexWrap: 'nowrap' }]}>
        <CourtText size={14}>{volume}</CourtText>
        {toggle && <Icon size={18} color={c.accent} />}
      </View>
    </View>
    <CourtText style={{ lineHeight: 22, ...(Platform.OS === 'web' && { textWrap: 'pretty' }) }}>
      {brief ? drillTitle(focus) : item.instruction}
    </CourtText>
    {!preview && !!item.successCriteria && <CourtText size={14}>进界：{item.successCriteria}</CourtText>}
  </View>
  if (!toggle) return body
  return <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? '收起示范' : '看示范'} · ${item.focus}`}
    aria-expanded={expanded} aria-describedby={id} accessibilityHint={`${situation}，${volume}。${item.instruction}`}
    onPress={() => {
      toggle()
      if (expanded && Platform.OS === 'web') requestAnimationFrame(() =>
        document.getElementById(id)?.scrollIntoView({ block: 'nearest' }))
    }} style={({ pressed }) => ({ opacity: pressed ? 0.68 : 1 })}>{body}</Pressable>
}

export function memoryScope(pack: PlanPack, images: number, requested = false) {
  const { facts, evidence } = pack.memory
  const count = evidence.filter(e => e.type !== '另附关键帧').length + Number(!!(facts.hand || facts.backhand || facts.frequency))
  if (!count && !images) return requested ? '无匹配记录，仅技术卡和初稿' : '仅技术卡和初稿'
  return [count && `${count} 条`, images && `${images} 张图`].filter(Boolean).join(' · ')
}

export function MemoryPreview({ pack, preview }: { pack: PlanPack; preview?: boolean }) {
  const c = useColors()
  const single = preview && pack.task.length === 1 ? pack.task[0] : undefined
  const { facts, evidence } = pack.memory
  const profile = [facts.hand, facts.backhand, facts.frequency].filter(Boolean).join(' · ')
  const shown = evidence.filter(e => e.type !== '另附关键帧')
  if (!profile && !shown.length) return null
  // Group only the two generated training prefixes. Keep each sample, its
  // situation and denominator intact; unrecognized lines stay verbatim.
  const days = new Map<string, Map<string, string[]>>()
  const other: typeof shown = []
  for (const row of shown) {
    const match = row.type === '训练' && /^(\d{4}-\d\d-\d\d) · ((?:(?:上课|发球练习) · )?[^·（]+(?:（[^）]+）)?) · (.+)$/.exec(row.text)
    if (!match) { other.push(row); continue }
    const [, date, focus, detail] = match
    const groups = days.get(date) ?? new Map<string, string[]>()
    const prefix = `${single?.situation} · `
    const summary = single && focus === single.focus && detail.startsWith(prefix)
      ? prefix + trainingSummary(detail.slice(prefix.length), pack.draft.exercises[0]?.instruction) : detail
    groups.set(focus, [...groups.get(focus) ?? [], summary])
    days.set(date, groups)
  }
  return <View style={{ gap: 9 }}>
    {!!profile && <CourtText>档案 · {profile}</CourtText>}
    {[...days].map(([date, groups]) => <View key={date} style={{ gap: 5 }}>
      <CourtText strong>{date} · 训练</CourtText>
      {[...groups].map(([focus, details]) => details.length === 1
        ? <CourtText key={focus}>{focus} · {details[0]}</CourtText>
        : <View key={focus}>
          <CourtText>{focus}</CourtText>
          {details.map((line, i) => <CourtText key={i}>• {line}</CourtText>)}
        </View>)}
    </View>)}
    {other.map((e, i) => {
      const note = single && notePreview(e.type, e.text, `${single.focus} · ${single.situation}`)
      return <View key={i} style={{ borderTopColor: c.line, borderTopWidth: 1, paddingTop: 12, gap: 5 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <CourtText strong size={16}>{e.type}</CourtText>
          {note && <CourtText size={14}>{courtDate(note.date)}</CourtText>}
        </View>
        <CourtText>{note?.body ?? e.text}</CourtText>
      </View>
    })}
  </View>
}

function itemFrom(e: ExercisePlan, i: number, pack: PlanPack): PlanItem {
  const task = pack.task[i]?.focus === e.focus ? pack.task[i] : pack.task.find(t => t.focus === e.focus)
  return { ...e, situation: task?.situation ?? focusByName(e.focus).settings[0] }
}

export function ReviewPlan({ pack, settings, proposal, shots, read, busy, message, accept, back, left }: {
  pack: PlanPack; settings: PackSettings; proposal?: Proposal; shots: ArchiveShot[]; read: ReadShot; busy: boolean
  message: string; accept: (items: PlanItem[], choices: MemoryChoice[]) => void; back: () => void; left: boolean
}) {
  const [items, set] = useState(() => ((proposal ?? pack.draft).exercises ?? []).map((p, i) => itemFrom(p, i, pack)))
  const [include, includePlan] = useState(!proposal)
  const [picks, select] = useState<(MemoryChoice | undefined)[]>([])
  const [shown, expand] = useState(false)
  const [editing, edit] = useState(false)
  const [demo, showDemo] = useState<number>()
  const scroll = useRef<ScrollView>(null)
  const chosen = picks.filter((m): m is MemoryChoice => !!m)
  const valid = !include || items.every(({ situation, ...p }) => exercise.safeParse(p).success)
  const confirmed = chosen.every(({ shot, ...m }) => memorySuggestion.safeParse(m).success &&
    (!shot || shots.some(s => s.id === shot.id && s.revision === shot.revision)))
  const ready = (include || !!chosen.length) && valid && confirmed
  const save = `保存 ${chosen.length} 条记忆`
  const title = include ? `采纳 ${items.length} 项${chosen.length ? ` · ${save}` : ''}`
    : chosen.length ? `仅${save}` : '请选择要保留的内容'
  function update(i: number, patch: Partial<PlanItem>) {
    set(items.map((item, n) => n === i ? { ...item, ...patch } : item))
  }
  function changeSituation(i: number, situation: PlanItem['situation']) {
    const item = items[i]
    const { id } = focusByName(item.focus)
    // Retarget our own stock drills, never rewrite the player's or the assistant's wording.
    if (!proposal && item.instruction === drillFor(id, item.situation).instruction)
      return update(i, { situation, instruction: drillFor(id, situation).instruction })
    if (!proposal && item.instruction === alternateFor(id, item.situation))
      return update(i, { situation, instruction: alternateFor(id, situation) })
    update(i, { situation })
  }
  const error = !valid ? '练法用单行短句，1–20 组，每组 1–100。不含成绩或链接。'
    : !confirmed ? '请核对勾选的记忆和关联画面。' : message
  const footer = <>
    {error ? <View accessibilityRole="alert"><CourtText>{error}</CourtText></View> :
      proposal && <CourtText size={14}>只存选中的内容，不算练过。</CourtText>}
    {proposal ? <View accessibilityLiveRegion="polite">
      <CourtButton primary commit title={title} disabled={!ready || busy}
        onPress={() => ready && accept(include ? items : [], chosen)} />
    </View> : <CourtButton title="保存计划" primary commit disabled={!ready || busy} onPress={() => accept(items, [])} />}
  </>
  return <CoachForm court footer={footer} scrollRef={scroll}>
    {!!proposal && <CourtText size={14}>同名的旧回复也可能匹配，请核对内容。</CourtText>}
    {items.length > 0 && <View style={[styles.row, { justifyContent: 'space-between' }]}>
      {proposal ? <View style={{ flex: 1 }}><CheckOption label="采纳这份计划" value={include} disabled={busy}
        change={v => { includePlan(v); edit(false) }} /></View> :
        <CourtText>{items.length > 1 && `${items.length} 项 · `}约 {pack.minutes} 分钟</CourtText>}
      {include && <CourtButton title={editing ? '预览' : '编辑计划'} label={editing ? '预览修改后的计划' : undefined}
        disabled={busy || (editing && !valid)}
        onPress={() => { showDemo(undefined); edit(!editing) }} />}
    </View>}
    {items.map((p, i) => editing ? <View key={i} style={{ gap: 6, marginVertical: 6 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Label size={18}>{p.focus}</Label>
        {items.length > 1 && <Button title="移除" label={`移除${p.focus}`} disabled={busy} onPress={() => set(items.filter((_, k) => k !== i))} />}
      </View>
      <Choices options={focusByName(p.focus).settings} value={p.situation} onChange={situation => changeSituation(i, situation)} />
      <Field label="怎么练" editable={!busy} multiline maxLength={240} value={p.instruction}
        style={{ minHeight: 76, lineHeight: 22 }} onChangeText={instruction => update(i, { instruction })} />
      <View style={styles.row}>
        <PlanCount label="组数" value={p.sets || undefined} change={n => update(i, { sets: n ?? 0 })} />
        <PlanCount label={`每组${focusByName(p.focus).unit}数`} value={p.reps || undefined} change={n => update(i, { reps: n ?? 0 })} />
      </View>
    </View> : <View key={i} style={demo === i && { paddingBottom: 10 }}
      onLayout={e => {
        // RN Web starts observing only on mount. At large zoom, keep the controls above the footer.
        const pane = scroll.current
        if (demo !== i || !pane) return
        const { y, height } = e.nativeEvent.layout
        const visible = Platform.OS === 'web' ? pane.getScrollableNode().clientHeight : height
        pane.scrollTo({ y: y + Math.max(0, height - visible), animated: false })
      }}>
      <ExerciseCard item={p} divider={!!i} situation={p.situation} expanded={demo === i}
        toggle={proposal ? undefined : () => showDemo(demo === i ? undefined : i)} />
      {demo === i && <PlanDemo id={focusByName(p.focus).id} left={left} />}
    </View>)}
    {!!proposal && (!!pack.memory.evidence.length || !!Object.keys(pack.memory.facts).length) && <View>
      <Row title="这次提供的材料" expanded={shown} onPress={() => expand(!shown)} />
      {shown && <>
        <CourtText strong>{memoryScope(pack, settings.images?.length ?? 0)}</CourtText>
        <MemoryPreview pack={pack} />
      </>}
    </View>}
    {!!proposal?.memory?.length && <MemorySuggestions notes={proposal.memory} choices={picks} set={select} shots={shots} read={read} busy={busy} />}
    {proposal && <CourtButton title="重新粘贴" onPress={back} disabled={busy} />}
  </CoachForm>
}
