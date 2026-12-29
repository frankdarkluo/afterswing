import { useEffect, useRef, useState, type RefObject } from 'react'
import { Platform, View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { localDay } from '@afterswing/core/feedback/context.mjs'
import { focusByName } from '@afterswing/core/coaching/planCatalog.ts'
import type { SavedPlan } from '@afterswing/core/coaching/planExchange.ts'
import type { Training } from '@afterswing/core'
import { trainingLabel } from '@afterswing/core/training/training.ts'
import {
  availableRuns, linkedVolume, planRun, runMatchesPlan, runRevision, runSummary, runTraining, type PlanRun, type RunItem,
} from '@afterswing/core/training/planRuns.ts'
import { styles } from '../ui'
import { CourtButton, CourtText, courtDate } from '../ui/Courtside'
import { Group, Row } from '../ui/Sections'
import { PlanRunEditor, type RunEdit } from './PlanRunEditor'
import { CoachScroll } from './PracticeReply'

export type LogView = 'list' | 'link' | { date: string }

type Props = {
  plans: SavedPlan[]
  save: (plans: SavedPlan[]) => Promise<void>
  onView: (view: LogView) => void
  busy: boolean
  again: (item: SavedPlan) => void
  sessions: Training[]
  write: (id: string, data: Training, expected: Training | undefined) => Promise<void>
  verify: () => Promise<void>
  runClose?: RefObject<(() => void) | null>
  addShot?: (row: Training) => void
}

function LinkPicker({ available, pick, cancel }: {
  available: Training[]; pick: (row: Training) => void; cancel: () => void
}) {
  const [limit, show] = useState(5)
  return (
    <>
      <CourtText>{available.length ? '只显示计划当天起未关联的球记。' : '还没有可关联的球记。'}</CourtText>
      <Group plain>
        {available.slice(0, limit).map((row, i) => (
          <Row key={row.id} title={`${row.date} · ${trainingLabel(row)}`} divider={i > 0} onPress={() => pick(row)}
            detail={row.text.slice(0, 100) || row.score || linkedVolume(row)} />
        ))}
      </Group>
      {limit < available.length && <CourtButton title="更早的球记" onPress={() => show(n => n + 5)} />}
      <CourtButton title="返回计划" onPress={cancel} />
    </>
  )
}

function RunHistory({ runs, sessions, edit, busy, detach }: {
  runs: PlanRun[]; sessions: Training[]; edit: (run: PlanRun) => void; busy: boolean; detach: (run: PlanRun) => void
}) {
  const [opened, open] = useState<string | null>()
  const [limit, show] = useState(3)
  const [forget, ask] = useState('')
  return runs.length ? (
    <Group plain title="训练记录">
      {runs.slice(0, limit).map((run, i) => {
        const expanded = opened === undefined ? i === 0 : opened === run.trainingId
        return (
          <View key={run.trainingId}>
            <Row title={`${courtDate(run.date)}${run.linked ? ' · 已关联' : ''}`} divider={i > 0} expanded={expanded}
              detail={expanded ? undefined : `练了 ${run.items.filter(r => r.status !== '跳过').length} 项`}
              onPress={() => !busy && open(expanded ? null : run.trainingId)} />
            {expanded && <View style={{ gap: 6 }}>
              {run.linked && <CourtText>{linkedVolume(sessions.find(r => r.id === run.trainingId)!)}</CourtText>}
              {run.items.map((r, j) => <View key={j}>
                <CourtText strong>{runSummary(r, run.linked)}</CourtText>
                {!!r.feedback && <CourtText>我的评价 · {r.feedback}</CourtText>}
                {!!r.note && <CourtText>{r.noteType ?? '个人感受'} · {r.note}</CourtText>}
                {!!r.coachNote && <CourtText>教练反馈 · {r.coachNote}</CourtText>}
                {!!r.aiNote && <CourtText>AI 假设 · {r.aiNote}</CourtText>}
              </View>)}
              {!!run.note && <CourtText>本场感受 · {run.note}</CourtText>}
              {forget === run.trainingId ? <>
                <CourtText>移除感受、评价和关联？原球记保留。</CourtText>
                <View style={styles.row}>
                  <CourtButton title="确认解除" destructive commit disabled={busy} onPress={() => detach(run)} />
                  <CourtButton title="取消" disabled={busy} onPress={() => ask('')} />
                </View>
              </> : <View style={styles.row}>
                <CourtButton title="修改记录" style={{ flex: 1 }} disabled={busy} onPress={() => edit(run)} />
                <CourtButton title="解除关联" style={{ flex: 1 }} disabled={busy} onPress={() => ask(run.trainingId)} />
              </View>}
            </View>}
          </View>
        )
      })}
      {limit < runs.length && <CourtButton title="更早的训练" disabled={busy} onPress={() => show(n => n + 5)} />}
    </Group>
  ) : null
}

function Legacy({ plan, update, busy }: { plan: SavedPlan; update: (plan: SavedPlan) => void; busy: boolean }) {
  const [expanded, expand] = useState(false)
  if (!plan.legacy) return null
  const { outcome, nextCheck, ...rest } = plan.legacy
  return (
    <>
      <Row title="原计划与反馈" expanded={expanded} onPress={() => expand(!expanded)} />
      {expanded && <>
        <CourtText>{rest.plan.cue} · {rest.plan.successCriteria}</CourtText>
        {outcome && <CourtText>{[outcome.date, outcome.userFeedback,
          outcome.attempts && `实际 ${outcome.attempts}`,
          outcome.successfulAttempts !== undefined && `按原标准达标 ${outcome.successfulAttempts}`].filter(Boolean).join(' · ')}</CourtText>}
        {!!nextCheck && <>
          <CourtText>{nextCheck}</CourtText>
          <CourtButton title="忘掉提醒" disabled={busy} onPress={() => update({ ...plan, legacy: { ...rest, outcome } })} />
        </>}
      </>}
    </>
  )
}

export function PlanLog({ plans, save, onView, busy, again, sessions, write, verify, runClose, addShot }: Props) {
  const today = localDay()
  const [open, expand] = useState<string | undefined>(plans[0]?.id)
  const [edit, setEdit] = useState<RunEdit>()
  const [step, setStep] = useState<'list' | 'link' | 'remove' | 'clear'>('list')
  const [details, showDetails] = useState(false)
  const [message, report] = useState('')
  const [saving, wait] = useState(false)
  const working = useRef(false)
  const written = useRef<Training | undefined>(undefined)
  const locked = busy || saving
  const current = plans.find(p => p.id === open)
  const linking = step === 'link' && !!current
  useEffect(() => { onView(edit ? { date: edit.date } : linking ? 'link' : 'list') }, [edit, linking, onView])
  const status = !!message && <View accessibilityLiveRegion="polite"><CourtText>{message}</CourtText></View>

  function reset() {
    setEdit(undefined)
    written.current = undefined
    report('')
    showDetails(false)
    setStep('list')
  }
  function start(plan: SavedPlan, row?: Training, previous?: PlanRun) {
    if (locked || (previous && !row)) return
    reset()
    setEdit({ plan, id: row?.id ?? randomUUID(), date: row?.date ?? today, linked: previous ? !!previous.linked : !!row, row, previous })
  }
  async function update(plan: SavedPlan | null, row?: Training, review?: Training) {
    if (locked || working.current) return
    working.current = true
    wait(true)
    report('')
    const next = plan ? plans.map(p => p.id === plan.id ? plan : p) : plans.filter(p => p.id !== open)
    async function commit() {
      await verify()
      // The journal is authoritative. If only the link fails, reuse this exact
      // workout on retry; never append a second set of balls or another session.
      if (row) {
        const previous = written.current ?? edit?.row
        const same = sessions.find(s => s.id === row.id)
        if (!same || runRevision(same) !== runRevision(row)) await write(row.id, row, previous)
        written.current = row
      }
      await save(next)
    }
    try {
      // Two tabs can both pass the read check before either writes a new diary
      // row. Serialize that window and re-check the initiating tab's snapshot.
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.locks)
        await navigator.locks.request('afterswing.plan-log', commit)
      else await commit()
      reset()
      if (!plan) expand(next[0]?.id)
      else if (edit) report(edit.linked ? '已关联，原球记不变。' : !edit.previous ? '已记入球记。'
        : row === edit.row ? '已保存，原球记不变。' : '已更新原球记。')
    } catch {
      report(written.current ? '球记已保存，关联未确认。可重试或返回计划关联原球记，不必再记一场。' :
        '保存未确认。请先检查球记和本机计划是否有变更。')
      return
    } finally {
      working.current = false
      wait(false)
    }
    if (review) addShot?.(review)
  }
  function submit(items: RunItem[], text: string, note: string, withShot: boolean) {
    if (!edit || locked) return
    const { plan, id, date, linked } = edit
    let row = linked ? edit.row! : runTraining(id, date, items, text)
    // Editing only local feedback must not rewrite an older journal in the
    // current format (in particular rawText and per-activity match markers).
    if (!linked && edit.previous && edit.row) {
      const before = runTraining(id, date, edit.previous.items, edit.row.text)
      if (JSON.stringify(row) === JSON.stringify(before)) row = edit.row
    }
    const run = planRun.parse({ trainingId: id, date, items, revision: runRevision(row),
      ...(note && { note }), ...(linked && { linked: true }) })
    if (date > localDay() || date < plan.date || !runMatchesPlan(run, plan.items) ||
        (!edit.previous && plans.some(p => p.runs?.some(r => r.trainingId === id)))) {
      report('请重新核对日期和关联的球记。')
      return
    }
    const past = plan.runs ?? []
    const runs = edit.previous ? past.map(r => r.trainingId === id ? run : r) : [run, ...past]
    void update({ ...plan, runs }, linked ? undefined : row, withShot ? row : undefined)
  }

  if (edit) {
    const source = sessions.find(s => s.id === edit.id)
    const expected = written.current ?? edit.row
    if (!saving && (JSON.stringify(current) !== JSON.stringify(edit.plan) ||
      (expected && (!source || runRevision(source) !== runRevision(expected))))) {
      return <CoachScroll court>
        <CourtText>原球记或计划已变化，请重新查看。</CourtText>
        {status}
        <CourtButton title="返回计划" onPress={reset} />
      </CoachScroll>
    }
    return <PlanRunEditor edit={edit} busy={locked} cancel={reset} confirm={submit} runClose={runClose} message={message}
      canAddShot={!!addShot} />
  }
  if (linking) {
    const taken = new Set(plans.flatMap(p => p.runs?.map(r => r.trainingId) ?? []))
    const available = sessions.filter(s => s.date >= current.date && s.date <= today && !taken.has(s.id))
      .sort((a, b) => b.date.localeCompare(a.date))
    return <CoachScroll court key="link"><LinkPicker available={available} pick={row => start(current, row)} cancel={reset} /></CoachScroll>
  }
  return (
    <CoachScroll court>
      {!plans.length && <CourtText>还没有计划</CourtText>}
      {status}
      <Group plain>
        {plans.map((plan, i) => {
          const opened = plan.id === open
          const names = [...new Set(plan.items.map(item => item.focus))]
          const title = names.join('、')
          const single = plan.items.length === 1
          const runs = opened ? availableRuns(plan, sessions, today) : []
          const compact = !!runs.length || plan.items.length > 3
          const stale = (plan.runs?.length ?? 0) - runs.length
          const listed = opened && !compact && !single
          const count = `${plan.items.length} 项`
          const summary = `${courtDate(plan.date)} · ${plan.minutes} 分钟${single || names.length > 3 ? '' : ` · ${count}`}`
          const heading = names.length > 3 ? `${names.slice(0, 2).join('、')}等 ${count}` : title
          return (
            <View key={plan.id}>
              <Row title={listed ? summary : heading} label={title} detail={listed ? undefined : summary} hint={summary}
                expanded={opened} divider={i > 0} onPress={() => {
                  if (!locked) { reset(); expand(opened ? undefined : plan.id) }
                }} />
              {opened && <View style={{ gap: 6, paddingBottom: 12 }}>
                {compact && <Row title="练法与建议量" expanded={details} onPress={() => showDetails(!details)} />}
                {(!compact || details) && plan.items.map((item, j) => <View key={j} style={{ gap: 4, paddingBottom: 6 }}>
                  <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
                    <CourtText strong>{!single && `${item.focus} · `}{item.situation}</CourtText>
                    <CourtText size={14}>{item.sets} 组 × {item.reps} {focusByName(item.focus).unit}</CourtText>
                  </View>
                  <CourtText>{item.instruction}</CourtText>
                  {!!item.successCriteria && <CourtText>进界：{item.successCriteria}</CourtText>}
                </View>)}
                <Legacy plan={plan} busy={locked} update={update} />
                <CourtButton title={runs.length ? '再练一次' : '记录训练'} primary commit disabled={locked || plan.date > today}
                  onPress={() => start(plan)} />
                {step === 'remove' ? <>
                  <CourtText>移除计划、感受和评价？已记的球记保留。</CourtText>
                  <View style={[styles.row, { justifyContent: 'space-between' }]}>
                    <CourtButton title="取消" disabled={locked} onPress={reset} />
                    <CourtButton title="确认移除" disabled={locked} destructive commit onPress={() => update(null)} />
                  </View>
                </> : <View style={styles.row}>
                  <CourtButton title="关联球记" style={{ flex: 1 }} commit disabled={locked} onPress={() => setStep('link')} />
                  <CourtButton title="重新安排" style={{ flex: 1 }} commit disabled={locked} onPress={() => again(plan)} />
                  <CourtButton title="移除计划" style={{ flex: 1 }} commit disabled={locked} onPress={() => setStep('remove')} />
                </View>}
                <RunHistory runs={runs} sessions={sessions} busy={locked}
                  edit={run => start(plan, sessions.find(s => s.id === run.trainingId), run)}
                  detach={run => update({ ...plan, runs: plan.runs?.filter(r => r.trainingId !== run.trainingId) })} />
                {stale > 0 && (step === 'clear' ? <>
                  <CourtText>清除失效关联和对应的感受、评价？球记不受影响。</CourtText>
                  <View style={styles.row}>
                    <CourtButton title="确认清除" disabled={locked} destructive commit onPress={() => update({ ...plan, runs })} />
                    <CourtButton title="取消" disabled={locked} onPress={reset} />
                  </View>
                </> : <Row title="清理失效关联" detail={`${stale} 次球记已变化或不在本机，未计入。`}
                  onPress={() => !locked && setStep('clear')} />)}
              </View>}
            </View>
          )
        })}
      </Group>
    </CoachScroll>
  )
}
