import { useEffect, useId, useState, type RefObject } from 'react'
import { Keyboard, Platform, Pressable, View } from 'react-native'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import Ellipsis from 'lucide-react-native/icons/ellipsis'
import MessageSquareText from 'lucide-react-native/icons/message-square-text'
import NotebookPen from 'lucide-react-native/icons/notebook-pen'
import Pencil from 'lucide-react-native/icons/pencil'
import Video from 'lucide-react-native/icons/video'
import { focusByName } from '@afterswing/core/coaching/planCatalog.ts'
import type { SavedPlan } from '@afterswing/core/coaching/planExchange.ts'
import { linkedVolume, personalRating, runTraining, serveFor, type PlanRun, type RunItem } from '@afterswing/core/training/planRuns.ts'
import type { Training } from '@afterswing/core'
import { Field, styles, useColors } from '../ui'
import { CourtButton, CourtText, useCourtLayout } from '../ui/Courtside'
import { CoachForm } from './PracticeReply'
import { grouped, GroupCounts, parseRun, RunFields, volumeError, words, type Draft } from './PlanRunFields'

export type RunEdit = {
  plan: SavedPlan
  id: string
  date: string
  linked: boolean
  row?: Training
  previous?: PlanRun
}
type Selection = { at: number; only?: '个人感受' | '教练反馈' | '进界' }
type Panel = Selection & { before: { drafts: Draft[]; note: string; text: string; dirty: boolean } }
const medium = { fontWeight: '500' } as const

function ExerciseRow({ name, draft, change, linked, mixed, open }: {
  name: string; draft: Draft; change: (d: Draft) => void; linked: boolean; mixed: boolean; open: (only?: '进界') => void
}) {
  const c = useColors()
  const { unit } = focusByName(draft.focus)
  const skipped = draft.status === '跳过'
  const uncounted = draft.status === '练过'
  const quantity = skipped ? '跳过' : uncounted ? '练过，没数' : !grouped(draft) ?
    (draft.actual ? `共 ${draft.actual} ${unit}` : '填总数') : undefined
  const compact = !linked && !!quantity
  const quantityId = useId()
  const more = <Ellipsis size={19} color={c.accent} strokeWidth={1.8} />
  const edit = () => open()
  const serving = !linked && !skipped && !uncounted && !!draft.actual && !!serveFor(draft.focus)
  const samples = draft.serves?.map(s => {
    const which = s.type === '未区分' || draft.focus.startsWith(s.type) ? '' : s.type
    return s.counted !== undefined && s.hits !== undefined ? `${which}统计 ${s.counted} 球，进 ${s.hits}` : '核对进界'
  })
  return <View style={{ borderBottomWidth: 1, borderColor: c.line }}>
    <View style={[styles.row, { flexWrap: 'nowrap', gap: 2, minHeight: linked || quantity ? 47 : 57 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name} · 修改`}
        accessibilityHint={linked ? '情境和反馈' : '数量、情境和反馈'} onPress={edit}
        accessibilityValue={compact ? { text: quantity } : undefined}
        {...(compact && Platform.OS === 'web' && { 'aria-describedby': quantityId })}
        style={({ pressed }) => [styles.row, { flex: 1, alignSelf: 'stretch', flexWrap: 'nowrap', minHeight: 44, opacity: pressed ? 0.6 : 1 }]}>
        <View style={[styles.row, { flex: 1, gap: 5, rowGap: 0 }]}>
          <CourtText strong>{name}</CourtText>
          {mixed && !linked && !quantity && <CourtText size={14}>{unit}</CourtText>}
        </View>
        {compact && <>
          <View nativeID={quantityId}><CourtText size={14}>{quantity}</CourtText></View>
          <View style={styles.iconButton}>{more}</View>
        </>}
      </Pressable>
      {linked ? <>
        <CourtButton title="关联这项" label={`${name} · 关联这项`} style={{ width: 76 }} active={uncounted}
          onPress={() => change({ ...draft, status: '练过' })} />
        <CourtButton title="跳过" label={`${name} · 跳过`} style={{ width: 48 }} active={skipped}
          onPress={() => change({ ...draft, status: '跳过' })} />
      </> : !quantity && <GroupCounts {...{ draft, name, change }} />}
      {!compact && <Pressable accessible={false} tabIndex={-1} onPress={edit}
        style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}>{more}</Pressable>}
    </View>
    {serving && <Pressable accessibilityRole="button" accessibilityLabel={`${name} · ${samples ? '修改进界' : '记进界'}`}
      onPress={() => open('进界')} style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', minHeight: 44, gap: 6, opacity: pressed ? 0.6 : 1 }]}>
      <CourtText size={14} style={medium}>实发 {draft.actual} 球</CourtText>
      <CourtText size={14} strong style={{ flex: 1, textAlign: 'right' }}>{samples?.join('\n') ?? '记进界'}</CourtText>
      <ChevronRight size={16} color={c.ink} strokeWidth={1.8} />
    </Pressable>}
  </View>
}

export function PlanRunEditor({ edit, busy, cancel, confirm, runClose, message, canAddShot }: {
  edit: RunEdit; busy: boolean; cancel: () => void
  confirm: (items: RunItem[], text: string, note: string, withShot: boolean) => void
  runClose?: RefObject<(() => void) | null>; message: string; canAddShot: boolean
}) {
  const { plan, date, row, previous, linked } = edit
  const c = useColors()
  const { narrow } = useCourtLayout()
  const [drafts, change] = useState<Draft[]>(() => previous?.items.map(item =>
    linked && item.status !== '跳过' ? { ...item, status: '练过' as const } : item) ?? plan.items.map(({ focus }) => ({ focus })))
  const [note, setNote] = useState(previous?.note ?? '')
  const [text, setText] = useState(() => !linked && previous && row &&
    runTraining(row.id, date, previous.items, '').text !== row.text ? row.text : '')
  const [panel, show] = useState<Panel>()
  const [notesOpen, showNotes] = useState(false)
  const [dirty, touch] = useState(false)
  const [leaving, ask] = useState(false)
  const [wantsShot, attach] = useState(false)
  const withShot = canAddShot && wantsShot
  const names = plan.items.map(({ focus }, i, list) => list.some((r, k) => i !== k && r.focus === focus) ? `${focus} · ${i + 1}` : focus)
  const units = new Set(plan.items.map(item => focusByName(item.focus).unit))
  const results = drafts.map(parseRun)
  const checked = results.flatMap(r => r.success ? [r.data] : [])
  const missing = results.findIndex(r => !r.success)
  const skipped = drafts.every(d => d.status === '跳过')
  const invalid = results.findIndex((r, i) => {
    const d = drafts[i]
    // A single valid entry in a pair is normal while typing. Don't move the next field out from under a tap.
    const incomplete = d.status === '调整' && (d.sets === undefined && d.reps || d.reps === undefined && d.sets)
    return !r.success && !!d.status && !incomplete
  })
  const hint = skipped ? '都没练就不用记球记。' : invalid < 0 ? '' : `${names[invalid]}：${volumeError(drafts[invalid], results[invalid])}`
  function changed() { touch(true); ask(false) }
  function update(i: number, d: Draft) {
    changed()
    change(list => list.map((r, k) => k === i ? d : r))
  }
  function view(p?: Selection, session = false) {
    Keyboard.dismiss()
    showNotes(session)
    show(p && { ...p, before: panel?.before ?? { drafts, note, text, dirty } })
  }
  useEffect(() => {
    if (!runClose) return
    runClose.current = () => {
      if (busy) return
      Keyboard.dismiss()
      if (panel) view()
      else if (withShot) attach(false)
      else if (dirty) ask(true)
      else cancel()
    }
    return () => { runClose.current = null }
  }, [runClose, busy, dirty, panel, withShot, cancel])

  if (panel) {
    const { at, only } = panel
    const opinion = only === '个人感受' || only === '教练反馈'
    const valid = opinion ? !drafts[at].confirmVoice : results[at].success
    const issue = !opinion && volumeError(drafts[at], results[at])
    return <CoachForm key="detail" court footer={<>
      {!!issue && <View accessibilityRole="alert"><CourtText size={14} style={{ color: c.danger }}>{issue}</CourtText></View>}
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <CourtButton title="取消" disabled={busy} onPress={() => {
          const { before } = panel
          change(before.drafts); setNote(before.note); setText(before.text); touch(before.dirty)
          view()
        }} />
        <CourtButton primary title={only ? '完成' : '记下这项'} label={only ? '完成' : `${names[at]} · 收起`}
          style={{ width: '60%' }} disabled={busy || !valid} onPress={() => view()} />
      </View>
    </>}>
      <View pointerEvents={busy ? 'none' : 'auto'} style={{ gap: 10, paddingTop: 7 }}>
        {opinion && drafts.filter(d => d.status !== '跳过').length > 1 ? <View style={[styles.row, { rowGap: 0 }]}>
          {drafts.map((d, i) => d.status !== '跳过' && <CourtButton key={i} title={names[i]} active={at === i}
            style={{ flexGrow: 1, paddingHorizontal: 6 }} onPress={() => view({ at: i, only })} />)}
        </View> : <CourtText size={17} strong>{names[at]}{only === '进界' ? ` · 实发 ${drafts[at].actual} 球` : ''}</CourtText>}
        <RunFields key={at} draft={drafts[at]} name={names[at]} item={plan.items[at]} change={d => update(at, d)}
          linked={linked} only={only} />
        {only === '个人感受' && <>
          <CourtButton title="补充笔记（选填）" expanded={notesOpen} onPress={() => showNotes(!notesOpen)} />
          {notesOpen && <>
            <CourtText>本场感受</CourtText>
            <Field label="本场感受" placeholder="选填" value={note} maxLength={500}
              editable={!busy} onChangeText={v => { changed(); setNote(v) }} />
            {!linked && <>
              <CourtText>球记正文 · 随球记备份和同步</CourtText>
              <Field label="球记正文" placeholder="选填，不填只记练了什么" value={text} maxLength={500}
                editable={!busy} multiline style={{ minHeight: 72 }} onChangeText={v => { changed(); setText(v) }} />
            </>}
          </>}
        </>}
      </View>
    </CoachForm>
  }

  const active = drafts.findIndex(d => !!d.status && d.status !== '跳过')
  const first = active >= 0 ? active : drafts.findIndex(d => d.status !== '跳过')
  const mine = drafts.findIndex(d => d.status !== '跳过' && (words(d, '个人感受').trim() || personalRating(d)))
  const coach = drafts.findIndex(d => d.status !== '跳过' && words(d, '教练反馈').trim())
  const brief = mine >= 0 ? words(drafts[mine], '个人感受').trim() || personalRating(drafts[mine]) : note.trim() || text.trim()
  const title = withShot ? (linked ? '关联并加一拍' : '保存并加一拍') : previous ? '保存修改' : linked ? '确认关联' : '保存到球记'
  const footer = leaving ? <>
    <CourtText>还有内容没保存。要放弃吗？</CourtText>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <CourtButton title="放弃填写" destructive commit disabled={busy} onPress={cancel} />
      <CourtButton title="继续填写" primary style={{ width: '60%' }} onPress={() => ask(false)} />
    </View>
  </> : <>
    {!!(message || hint) && <View accessibilityRole="alert"><CourtText size={14} style={{ color: c.danger }}>{message || hint}</CourtText></View>}
    <View accessibilityLiveRegion="polite">
      <CourtButton primary commit={missing < 0} title={missing < 0 ? title : `记${names[missing]}`} disabled={busy || skipped}
        onPress={() => {
          Keyboard.dismiss()
          if (missing >= 0) view({ at: missing })
          else confirm(checked, text, note.trim(), withShot)
        }} />
    </View>
  </>
  return <CoachForm key="table" court footer={footer}>
    <View pointerEvents={busy ? 'none' : 'auto'} style={{ paddingTop: 3 }}>
      {linked && row ? <View style={{ gap: 6, paddingBottom: 10, borderBottomWidth: 1, borderColor: c.line }}>
        <CourtText strong>{linkedVolume(row)}</CourtText>
        <CourtText>只关联练过的项目，球数以原球记为准。</CourtText>
      </View> : drafts.some(grouped) && <View style={[styles.row, { borderBottomWidth: 1, borderColor: c.line, flexWrap: 'nowrap', minHeight: 35,
        paddingBottom: 7, gap: 2 }]}>
        <CourtText size={14} style={[medium, { flex: 1 }]}>练习</CourtText>
        <CourtText size={14} style={[medium, { textAlign: 'center', width: narrow ? 44 : 64 }]}>组数</CourtText>
        <View style={{ width: 18 }} />
        <CourtText size={14} style={[medium, { textAlign: 'center', width: narrow ? 53 : 64 }]}>
          {units.size === 1 ? `${[...units][0]}/组` : '每组'}
        </CourtText>
        <View style={{ width: 44 }} />
      </View>}
      {drafts.map((d, i) => <ExerciseRow key={i} name={names[i]} draft={d} linked={linked} mixed={units.size > 1}
        change={next => update(i, next)} open={only => view({ at: i, only })} />)}
      {!skipped && <Pressable accessibilityRole="button" accessibilityLabel={brief ? '修改感受' : '写下感受'}
        onPress={() => view({ at: mine >= 0 ? mine : first, only: '个人感受' }, mine < 0 && !!brief)}
        style={({ pressed }) => ({ paddingTop: brief ? narrow ? 18 : 20 : 8, paddingBottom: brief ? 24 : 8,
          gap: 6, opacity: pressed ? 0.6 : 1 })}>
        <View style={[styles.row, { minHeight: brief ? 24 : 44, gap: 7, flexWrap: 'nowrap' }]}>
          <NotebookPen size={17} strokeWidth={1.8} color={c.ink} />
          <CourtText size={brief ? 14 : 15} style={[medium, { flex: 1 }]}>
            {mine >= 0 ? `我的感受 · ${names[mine]}` : note.trim() ? '本场感受' : brief ? '球记正文' : '写下感受'}
          </CourtText>
          {brief ? <Pencil size={16} color={c.ink} strokeWidth={1.8} /> : <ChevronRight size={17} color={c.ink} strokeWidth={1.8} />}
        </View>
        {!!brief && <CourtText size={16} strong lines={2}>{brief}</CourtText>}
      </Pressable>}
      {!skipped && <View style={[styles.row, { gap: 0, borderTopWidth: 1, borderColor: c.line, paddingTop: 4 }]}>
        <CourtButton title={coach >= 0 ? '教练反馈' : '加教练反馈'} label="教练反馈" style={{ flex: 1 }}
          icon={<MessageSquareText size={17} strokeWidth={1.8} color={c.ink} />}
          onPress={() => view({ at: coach >= 0 ? coach : first, only: '教练反馈' })} />
        {canAddShot && <View style={{ width: 1, height: 18, backgroundColor: c.line }} />}
        {canAddShot && <CourtButton title={withShot ? '取消加一拍' : '加一拍'} disabled={busy} style={{ flex: 1 }}
          icon={<Video size={17} strokeWidth={1.8} color={c.ink} />} onPress={() => { Keyboard.dismiss(); attach(!withShot) }} />}
      </View>}
    </View>
  </CoachForm>
}
