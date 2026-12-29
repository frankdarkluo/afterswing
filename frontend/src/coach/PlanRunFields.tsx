import { useState } from 'react'
import { View } from 'react-native'
import { focusByName } from '@afterswing/core/coaching/planCatalog.ts'
import type { PlanItem } from '@afterswing/core/coaching/planExchange.ts'
import { noteTypes } from '@afterswing/core/coaching/planText.ts'
import { suggestedSource } from '@afterswing/core/training/noteCapture.ts'
import { personalRating, ratings, runItem, serveFor, serveSummary, type RunItem } from '@afterswing/core/training/planRuns.ts'
import { Field, styles, useColors } from '../ui'
import { CourtButton, CourtText, useCourtLayout } from '../ui/Courtside'

type Sample = NonNullable<RunItem['serves']>[number]
type PartialSample = { type: Sample['type']; counted?: number; hits?: number }
type Voice = NonNullable<RunItem['noteType']>
export type Draft = Partial<Omit<RunItem, 'serves'>> & { focus: string; serves?: PartialSample[]; confirmVoice?: Voice }
type Props = { draft: Draft; name: string; change: (d: Draft) => void }

// Let the player switch back before saving, but never log hidden counts or a skipped drill's feedback.
export function parseRun({ confirmVoice, ...d }: Draft) {
  if (d.status === '跳过') return runItem.safeParse({ focus: d.focus, status: d.status })
  if (confirmVoice) return { success: false as const, error: { issues: [{ message: `请确认「${confirmVoice}」这句话的来源。` }] } }
  const uncounted = d.status === '练过' && { actual: undefined, sets: undefined, reps: undefined, serves: undefined }
  return runItem.safeParse({ ...d, ...uncounted, note: d.note?.trim() || undefined, noteType: d.note?.trim() ? d.noteType : undefined,
    coachNote: d.coachNote?.trim() || undefined, aiNote: d.aiNote?.trim() || undefined })
}

export function volumeError(d: Draft, result: ReturnType<typeof parseRun>) {
  if (result.success || !d.status) return ''
  if (d.status === '调整' && !d.actual) return '请填实际数量，没数可选「练过没数」。'
  if (d.serves?.some(s => s.counted === undefined || s.hits === undefined)) return '请填统计球数和进界数。'
  return result.error.issues[0].message
}

function Count({ label, value, change, width }: {
  label: string; value?: number; change: (n?: number) => void; width?: number
}) {
  const { tint } = useCourtLayout()
  return <Field label={label} value={value?.toString() ?? ''} onChangeText={s => {
    if (/^\d*$/.test(s)) change(s ? Number(s) : undefined)
  }} keyboardType="number-pad" inputMode="numeric" maxLength={4} placeholder="—" selectTextOnFocus
    style={{ ...(width ? { width } : { flex: 1 }), minWidth: 44, minHeight: 44, paddingVertical: 4, paddingHorizontal: width ? 2 : 4, backgroundColor: tint,
      borderWidth: 0, borderRadius: 8, textAlign: 'center', fontWeight: '600', fontVariant: ['tabular-nums'] }} />
}

export function grouped(d: Draft) {
  return !d.status || (d.status === '完成' || d.status === '调整') && (d.sets !== undefined || d.reps !== undefined)
}

export function GroupCounts({ draft, name, change, wide }: Props & { wide?: boolean }) {
  const { narrow } = useCourtLayout()
  const { unit } = focusByName(draft.focus)
  function setPair(sets?: number, reps?: number) {
    change({ ...draft, sets, reps, status: sets === undefined && reps === undefined ? undefined : '调整',
      actual: sets && reps ? sets * reps : undefined })
  }
  return <>
    <Count label={`${name} 组数`} width={wide ? undefined : narrow ? 44 : 64} value={draft.sets}
      change={sets => setPair(sets, draft.reps)} />
    <CourtText style={{ width: 18, textAlign: 'center' }}>×</CourtText>
    <Count label={`${name} 每组${unit}数`} width={wide ? undefined : narrow ? 53 : 64} value={draft.reps}
      change={reps => setPair(draft.sets, reps)} />
  </>
}

function Options<T extends string>({ options, value, select, prefix }: {
  options: readonly T[]; value?: T; select: (t: T) => void; prefix?: string
}) {
  return <View style={[styles.row, { columnGap: 6, rowGap: 0 }]}>
    {options.map(t => <CourtButton key={t} title={t} label={prefix && `${prefix} · ${t}`}
      active={t === value} style={{ flexGrow: 1, paddingHorizontal: 4 }} onPress={() => select(t)} />)}
  </View>
}

function ServeCount({ draft, name, change, direct }: Props & { direct?: boolean }) {
  const type = serveFor(draft.focus)
  if (!type) return null
  const set = (serves?: PartialSample[]) => change({ ...draft, serves })
  if (!draft.serves && !direct) return <CourtButton title="记进界" label={`${name} · 记进界`} onPress={() => set([{ type }])} />
  const serves: PartialSample[] = draft.serves ?? [{ type }]
  const split = serves.length === 2
  const parsed = parseRun(draft)
  return <View style={{ gap: 6 }}>
    <CourtText strong>只记数过的发球</CourtText>
    {type === '未区分' && <Options options={['未区分', '一发', '二发', '分开记'] as const}
      value={split ? '分开记' : serves[0].type} select={choice => {
        const sample = (t: Sample['type']) => serves.find(s => s.type === t) ?? { type: t }
        set(choice === '分开记' ? [sample('一发'), sample('二发')] : [sample(choice)])
      }} />}
    {serves.map((s, i) => {
      const prefix = split ? s.type : ''
      const patch = (delta: Partial<PartialSample>) => set(serves.map((r, k) => i === k ? { ...r, ...delta } : r))
      return <View key={s.type} style={[styles.row, { flexWrap: 'nowrap' }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <CourtText size={14}>{prefix}统计球数</CourtText>
          <Count label={`${prefix}统计球数`} value={s.counted} change={counted => patch({ counted })} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <CourtText size={14}>{prefix}进界数</CourtText>
          <Count label={`${prefix}进界数`} value={s.hits} change={hits => patch({ hits })} />
        </View>
      </View>
    })}
    {parsed.success && parsed.data.serves?.map(s => <CourtText key={s.type}>{serveSummary(s)}</CourtText>)}
    {!!draft.serves && <CourtButton title="不记进界" onPress={() => set()} />}
  </View>
}

const byVoice = { 个人感受: 'note', 教练反馈: 'coachNote', 'AI 假设': 'aiNote' } as const
export function words(draft: Draft, source: Voice) {
  if ((draft.noteType ?? '个人感受') === source) return draft.note ?? ''
  return source === '个人感受' ? '' : draft[byVoice[source]] ?? ''
}

// Keep old note + noteType records intact on a no-op edit. Only a text edit moves a voice to its own field.
function Opinion({ draft, name, change, source }: Props & { source: Voice }) {
  const [voice, select] = useState(source)
  const [auto, suggest] = useState(draft.confirmVoice === source || source === '个人感受' && !words(draft, source))
  const rated = personalRating(draft)
  const value = words(draft, voice)
  const conflict = draft.confirmVoice === voice
  function write(text: string, next: Voice) {
    const row = { ...draft, note: words(draft, '个人感受'), coachNote: words(draft, '教练反馈'), aiNote: words(draft, 'AI 假设') }
    // Never overwrite a second, independently recorded comment when inferring the source.
    if (conflict) row.confirmVoice = undefined
    if (voice !== next && words(draft, next)) {
      row.confirmVoice = voice
      next = voice
    }
    row[byVoice[voice]] = ''
    row[byVoice[next]] = text
    row.noteType = row.note ? '个人感受' : undefined
    select(next)
    change(row)
  }
  return <View style={{ gap: 6 }}>
    {source === '个人感受' && <>
      <CourtText strong>这招管用吗？</CourtText>
      <Options options={ratings} value={rated} prefix={name}
        select={feedback => change({ ...draft, feedback: rated === feedback ? null : feedback })} />
    </>}
    <CourtText strong>来源</CourtText>
    <View style={[styles.row, { gap: 6 }]}>
      {noteTypes.map(t => <CourtButton key={t} title={t} active={!conflict && t === voice} disabled={voice !== t && !!words(draft, t)}
        style={{ flex: 1 }} onPress={() => { suggest(false); write(value, t) }} />)}
    </View>
    <Field label="这项感受" placeholder={voice === '教练反馈' ? '教练当时怎么说？' : voice === 'AI 假设' ? '哪一点还要核对？' : '打起来怎么样？'}
      multiline maxLength={500} value={value} style={{ minHeight: 82 }}
      onChangeText={text => write(text, auto ? suggestedSource(text) : voice)} />
    {conflict && <CourtText size={14}>这项已有{suggestedSource(value)}。请确认新内容的来源，或另行补充原话。</CourtText>}
  </View>
}

export function RunFields({ item, draft, name, change, linked, only }: Props & {
  item: PlanItem; linked: boolean; only?: Voice | '进界'
}) {
  const c = useColors()
  const [voice, show] = useState<Voice>()
  const { unit, settings } = focusByName(item.focus)
  const counted = !linked && draft.status !== '跳过' && draft.status !== '练过'
  const total = counted && !grouped(draft)
  const props = { draft, name, change }
  if (only === '进界') return <ServeCount {...props} direct />
  if (only) return <Opinion {...props} source={only} />
  return <View style={{ gap: 6 }}>
    {name !== item.focus && <CourtText>{item.instruction}</CourtText>}
    {!linked && <>
      <CourtButton title={`按计划 · ${item.sets} 组 × ${item.reps} ${unit}`} label={`${name} · 按计划`}
        active={draft.status === '完成'} onPress={() => change({ ...draft, status: '完成', sets: item.sets,
          reps: item.reps, actual: item.sets * item.reps })} />
      {counted && <>
        <CourtText size={14}>{total ? `实际总${unit}数` : `实际组数 × 每组${unit}数`}</CourtText>
        <View style={[styles.row, { flexWrap: 'nowrap' }]}>
          {total ? <Count label={`实际总${unit}数`} value={draft.actual} change={actual => change({ ...draft, actual, status: '调整' })} />
            : <GroupCounts {...props} wide />}
          <CourtButton title={total ? '按组记' : '按总数'} onPress={() => change({ ...draft, sets: undefined, reps: undefined,
            status: total ? undefined : '调整', actual: total ? undefined : draft.actual })} />
        </View>
      </>}
    </>}
    <View style={[styles.row, { gap: 6 }]}>
      {!linked && !counted && <CourtButton title="改填数量" style={{ flex: 1 }} onPress={() => change({ ...draft,
        status: draft.actual !== undefined || draft.sets !== undefined || draft.reps !== undefined ? '调整' : undefined })} />}
      <CourtButton title={linked ? '关联这项' : '练过，没数'} label={`${name} · ${linked ? '关联这项' : '练过没数'}`}
        style={{ flex: 1 }} active={draft.status === '练过'} onPress={() => change({ ...draft, status: '练过' })} />
      <CourtButton title="跳过" label={`${name} · 跳过`} style={{ flex: 1 }} active={draft.status === '跳过'}
        onPress={() => change({ ...draft, status: '跳过' })} />
    </View>
    {counted && <ServeCount {...props} />}
    {draft.status !== '跳过' && <>
      <CourtText strong>实际情境 · 选填</CourtText>
      <Options options={settings} value={draft.situation}
        select={s => change({ ...draft, situation: draft.situation === s ? undefined : s })} />
      {voice ? <>
        <Opinion {...props} source={voice} />
        <CourtButton title="收起感受" label={`${name} · 收起感受`} onPress={() => show(undefined)} />
      </> : <View style={[styles.row, { borderTopWidth: 1, borderColor: c.line }]}>
        {noteTypes.map(t => <CourtButton key={t} title={t === '个人感受' ? '我的感受' : t}
          label={`${name} · ${t === '个人感受' ? '补充感受' : t}`} style={{ flex: 1 }} onPress={() => show(t)} />)}
      </View>}
    </>}
  </View>
}
