import { useImperativeHandle, useState, type Ref } from 'react'
import { View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { acceptTrainingPlan, isUncuedPlan, outcomeFields, outcomeMatchesPlan, repeatTrainingPlan, trainingPlan,
  uncuedTrainingPlan, type OutcomeFields, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { baseline, planMatchesShot, sessionInsight, type Baseline, type Episode,
  type PlannedSession, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { participates, planShot, recordShots } from '@afterswing/core/memory/shotArchive.ts'
import { recentOn } from '@afterswing/core/feedback/context.mjs'
import { outcomeSummary, planInsight, type PlanInsight } from '@afterswing/core/training/trainingComparison.ts'
import { cameraLabels, contextLabels, strokeLabels } from '@afterswing/core/training/visual.ts'
import { Button, Label, styles, useColors } from '../ui'
import { CheckOption, courtDate } from '../ui/Courtside'
import { Group, Lead, LeadTitle, Row } from '../ui/Sections'
import { VisualEditError, type VisualEdit } from './data/visualJournal'
import { PlanCount, TrainingPlanEditor } from './TrainingPlanEditor'
import { TrainingPlanResult } from './TrainingPlanResult'
import { blockedCards, type ReviewScope } from './VisualRequest'

const expiredNotice = '这份计划已超过 90 天，仅供回看。请在新记录中另建计划。'
const heldNotice = '这项判断或练法已被放下，先不重复。'
const replayNotice = '关联画面已设为仅回看，暂不使用这份计划。'
const skipNotice = '没练？回首页点「本次没做」，不记训练。条件不同，可解除关联再单独记。'

function planState(scope: ReviewScope, plan: TrainingPlan,
  source = scope.records.find(r => r.plan?.id === plan.id)): Pick<PlanInsight, 'blocked' | 'latest'> & { replayOnly?: boolean } {
  const d = planShot(source)?.decision
  if (source && scope.records.some(r => recordShots(r).some(s =>
    plan.evidenceRefs.includes(s.episode.id) && !participates(s.episode)))) return { blocked: true, replayOnly: true }
  if (source && (!recentOn(source.date, scope.today) || d?.assessment === 'correction' ||
      d?.observation === 'rejected')) return { blocked: true }
  if (blockedCards(scope, plan.context).has(plan.technicalCardId)) return { blocked: true }
  if (!scope.memory) return { blocked: false }
  if (scope.memory.hypotheses.some(h => h.status === 'rejected' && h.cardId === plan.technicalCardId &&
      planMatchesShot(plan, h.episode))) return { blocked: true }
  return planInsight(scope.memory.plans, plan, scope.today)
}

export function blockedPlan(scope: ReviewScope, plan: TrainingPlan) {
  return planState(scope, plan).blocked
}

function PlanDetail({ plan }: { plan: TrainingPlan }) {
  const [more, expand] = useState(false)
  return (
    <View style={{ gap: 5 }}>
      <Label size={18}>{plan.objective}</Label>
      <Label size={15}>{contextLabels[plan.context]} · {plan.sets} 组 × {plan.ballsPerSet} 球</Label>
      <Label>{plan.cue}</Label>
      <Label size={15}>达标：{plan.successCriteria}</Label>
      <Row title="练法与复测" value={cameraLabels[plan.cameraAngle]} expanded={more} onPress={() => expand(!more)} />
      {more && <>
        <Label>{plan.instruction}</Label>
        <Label>{plan.verificationMethod}</Label>
      </>}
    </View>
  )
}

export function PlanComposer({ original, episode, previous, scope, cancel, accept }: {
  original: TrainingPlan; episode?: Episode; previous?: Baseline; scope: ReviewScope
  cancel: () => void; accept: (plan: TrainingPlan, base?: Baseline) => void
}) {
  const [plan, change] = useState(original)
  const [count, total] = useState(previous?.attempts)
  const [score, success] = useState(previous?.successfulAttempts)
  const [cleared, markCleared] = useState(false)
  const matched = episode && plan.evidenceRefs.includes(episode.id) && planMatchesShot(plan, episode) &&
    plan.context !== 'unknown' && plan.cameraAngle !== 'unknown'
  const base = matched && (count !== undefined || score !== undefined)
    ? baseline.safeParse({ date: episode.date, attempts: count, successfulAttempts: score }) : undefined
  const valid = trainingPlan.safeParse(plan).success
  const expired = episode && !recentOn(episode.date, scope.today)
  const excluded = valid && (expired || blockedPlan(scope, plan))
  function adjust(next: TrainingPlan) {
    // A baseline belongs to the method and scoring rule the player saw when entering it.
    if ((count !== undefined || score !== undefined) &&
        Object.entries(next).some(([key, value]) => plan[key as keyof TrainingPlan] !== value)) {
      total(undefined)
      success(undefined)
      markCleared(true)
    }
    change(next)
  }
  return (
    <Group title={isUncuedPlan(plan) ? '无提示复测' : '下次计划'} contentStyle={{ paddingVertical: 14, gap: 10 }}>
      <TrainingPlanEditor plan={plan} onChange={adjust} />
      {matched && <>
        <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
          <Label size={15}>{courtDate(episode.date)}</Label>
          <Label size={15}>同条件、同标准（选填）</Label>
        </View>
        {cleared && !base && <Label>计划有改动。需要比较时，请按新标准重填基线。</Label>}
        <View style={styles.row}>
          <PlanCount label="基线总球数" optional value={count} change={total} />
          <PlanCount label="基线达标数" optional value={score} change={success} />
        </View>
        {base && !base.success && <Label>请核对基线球数，或两项都留空。</Label>}
      </>}
      {excluded && <Label>{expired ? expiredNotice : heldNotice}</Label>}
      {!plan.evidenceRefs.length && <Label size={15}>新练习不沿用原画面和基线。</Label>}
      <Label size={14}>计划和复测不随球记导出或同步。</Label>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Button title="取消" label="放弃这次调整" onPress={cancel} />
        <Button title="采纳下次计划" disabled={!valid || excluded || base?.success === false}
          onPress={() => accept(acceptTrainingPlan(original, plan), base?.data)} />
      </View>
    </Group>
  )
}

type NextPlanProps = {
  scope: ReviewScope; open: (id: string) => void; run: (source: VisualRecord, skip: boolean) => void; busy: boolean
}

export function NextPlan(props: NextPlanProps) {
  const { scope } = props
  const [selected, select] = useState<string>()
  const choices = scope.records.flatMap(row => {
    const { plan } = row
    if (!plan || (plan.status !== 'accepted' && plan.status !== 'in_progress')) return []
    const key = JSON.stringify([scope.owner, row.trainingId, plan.id, plan.revision, row.sourceRevision])
    const priority = row.needsReview || !recentOn(row.date, scope.today) ? 2 : plan.status === 'in_progress' ? 0 : 1
    return [{ row, plan, key, priority }]
  }).sort((a, b) => a.priority - b.priority)
  if (!choices.length) return null

  // Check history only until we find a runnable plan. An explicit switch may also open a paused one.
  const requested = choices.findIndex(item => item.key === selected)
  let index = Math.max(0, requested)
  let state = planState(scope, choices[index].plan, choices[index].row)
  if (requested < 0 && state.blocked) {
    for (let i = 1; i < choices.length && choices[i].priority < 2; i++) {
      const next = planState(scope, choices[i].plan, choices[i].row)
      if (!next.blocked) { index = i; state = next; break }
    }
  }
  const { key, row, plan } = choices[index]
  const pager = choices.length > 1 ? {
    position: index + 1, total: choices.length, next: () => select(choices[(index + 1) % choices.length].key),
  } : undefined
  // Remount on every switch so a pending skip never transfers to another plan or revision.
  return <NextPlanCard key={key} {...props} row={row} plan={plan} state={state} pager={pager} />
}

function NextPlanCard({ scope, open, run, busy, row, plan, state, pager }: NextPlanProps & {
  row: VisualRecord; plan: TrainingPlan; state: ReturnType<typeof planState>
  pager?: { position: number; total: number; next: () => void }
}) {
  const [skip, confirm] = useState(false)
  const { blocked, latest } = state
  const notice = !recentOn(row.date, scope.today) ? expiredNotice : state.replayOnly ? replayNotice : blocked ? heldNotice :
    row.needsReview ? '目标、持拍手或依据有变化。请打开原记录，重新核对计划。' : undefined
  return (
    <Lead style={{ marginVertical: 10, paddingVertical: 16 }}>
      {pager ? (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Label>计划 {pager.position}/{pager.total} · {row.date}</Label>
          <Button title="切换计划" disabled={busy} onPress={pager.next} />
        </View>
      ) : <Label>下次计划 · {row.date} 选定</Label>}
      <LeadTitle>{plan.objective}</LeadTitle>
      {notice ? <Label>{notice}</Label> : (
        <>
          <Label>{contextLabels[plan.context]} · {plan.sets} 组 × {plan.ballsPerSet} 球</Label>
          <Label size={18}>{plan.cue}</Label>
          {latest ? <Label>上次 · {latest.date} · {outcomeSummary(latest)}</Label> :
            scope.memory && row.baseline && <Label>基线 · {outcomeSummary(row.baseline)}</Label>}
        </>
      )}
      <View style={styles.row}>
        {!notice && !skip && <Button primary title={plan.status === 'in_progress' ? '继续复测' : '开始训练'}
          disabled={busy} onPress={() => run(row, false)} />}
        {!skip && <Button title={row.episode ? '查看上次画面与计划' : '查看计划'} onPress={() => open(row.trainingId)} />}
        <Button title={skip ? '确认没做，放下这组' : '本次没做'} disabled={busy}
          onPress={() => { if (skip) run(row, true); confirm(!skip) }} />
        {skip && <Button title="取消" onPress={() => confirm(false)} />}
      </View>
    </Lead>
  )
}

function ScoreLine({ title, score }: { title: string; score: Baseline }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <Label>{title} · {score.date}</Label>
      <Label>{outcomeSummary(score)}</Label>
    </View>
  )
}

function UncuedOption({ plan, scope, propose }: {
  plan: TrainingPlan; scope: ReviewScope; propose: (draft: TrainingPlan) => void
}) {
  const [id] = useState(randomUUID)
  const draft = uncuedTrainingPlan(plan, id)
  // The player may already have rejected the uncued variant, independently of this exercise.
  if (blockedPlan(scope, draft)) return null
  return <Button title="无提示复测" onPress={() => propose(draft)} />
}

export function ResultSummary({ task, scope, edit, again }: {
  task: PlannedSession; scope: ReviewScope; edit?: () => void; again?: (plan: TrainingPlan) => void
}) {
  const { outcome, plan, source } = task
  if (!outcome) return null
  const insight = scope.memory && sessionInsight(scope.memory, task, scope.today, scope.holds, scope.recall)
  const diff = insight?.scoreComparison
  const repeat = again && source.ownerScope === scope.owner && plan.status === 'completed' && !source.needsReview &&
    outcome.userFeedback !== '没做' && outcome.userFeedback !== '没帮助' && recentOn(outcome.date, scope.today) &&
    !(insight?.blocked ?? blockedPlan(scope, plan)) ? again : undefined
  const uncued = insight && !isUncuedPlan(plan) && (insight.trend?.kind === 'keep' || (diff?.delta ?? 0) > 0)
  return (
    <View style={{ gap: 6 }}>
      <Label size={16}>{plan.objective} · {contextLabels[plan.context]}</Label>
      {diff ? <>
        <ScoreLine title={diff.kind === 'baseline' ? '基线' : '上次'} score={diff.before} />
        <ScoreLine title="本次" score={diff.after} />
        <Label balance>{diff.change}。</Label>
      </> : <Label>{outcome.date} · {outcomeSummary(outcome)}</Label>}
      {outcome.userFeedback && outcome.userFeedback !== '没做' && <Label>练后感受 · {outcome.userFeedback}</Label>}
      {!!outcome.userNotes && <Label>{outcome.userNotes}</Label>}
      {insight && <Label>{insight.suggestion}</Label>}
      {edit && <View style={styles.row}>
        <Button title="更正实际结果" onPress={edit} />
        {repeat && <Button title="再练这组" onPress={() => repeat(repeatTrainingPlan(plan, randomUUID()))} />}
        {repeat && uncued && <UncuedOption plan={plan} scope={scope} propose={repeat} />}
      </View>}
    </View>
  )
}

export function relatedTask(records: VisualRecord[], row?: VisualRecord, planId = row?.outcome?.planId): PlannedSession | undefined {
  if (!planId) return
  const source = records.find(r => r.plan?.id === planId)
  if (!source?.plan || (row && row.ownerScope !== source.ownerScope)) return
  if (row?.outcome && (!outcomeMatchesPlan(source.plan, row.outcome) ||
      row.outcome.trainingId !== row.trainingId || row.outcome.date !== row.date)) return
  return { source, plan: source.plan, outcome: row?.outcome }
}

export function VisualHistory({ records, open }: { records: VisualRecord[]; open: (id: string) => void }) {
  const [expanded, show] = useState(false)
  const [limit, more] = useState(8)
  const rows = records.filter(r => r.episode || r.plan || r.outcome)
  if (!rows.length) return null
  return (
    <>
      <Row title="录像复盘与计划" divider value={`${rows.length} 次`} expanded={expanded}
        onPress={() => show(!expanded)} />
      {expanded && <Group>
        {rows.slice(0, limit).map((r, i) => <Row key={r.trainingId} divider={!!i} title={r.date}
          detail={[r.episode && (r.otherShots?.length ? `${r.otherShots.length + 1} 拍 · ` +
              [...new Set(recordShots(r).map(s => strokeLabels[s.episode.stroke]))].join('、') :
              `${r.episode.focus ?? strokeLabels[r.episode.stroke]} · ${contextLabels[r.episode.context]} · ${cameraLabels[r.episode.cameraAngle]}`),
            recordShots(r).some(s => participates(s.episode) && s.decision?.assessment === 'correction') && '已纠正',
            r.plan?.objective, r.outcome && outcomeSummary(r.outcome),
          ].filter(Boolean).join(' · ')}
          onPress={() => open(r.trainingId)} />)}
        {rows.length > limit && <Button title="查看更早的记录" onPress={() => more(limit + 8)} />}
      </Group>}
    </>
  )
}

export type CollectResult = { collect: () => VisualEdit['finish'] }

// Keep counts independent of the video controls. Analyzing another clip cannot reset a result in progress.
export function Retest({ ref, scope, task, again, detach }: {
  ref: Ref<CollectResult>; scope: ReviewScope; task: PlannedSession
  again?: (plan: TrainingPlan) => void; detach?: () => void
}) {
  const { source, plan, outcome } = task
  const [editing, edit] = useState(!outcome)
  const [same, confirm] = useState(false)
  const [fields, change] = useState<OutcomeFields>(() => {
    if (!outcome) return {}
    const { attempts, successfulAttempts, userFeedback, userNotes } = outcome
    return { attempts, successfulAttempts, userFeedback, userNotes }
  })
  const c = useColors()
  const [expected] = useState(source.sourceRevision)
  const standalone = !outcome && !!detach
  useImperativeHandle(ref, () => ({
    collect() {
      if (!editing) return
      if (standalone && fields.userFeedback === '没做') throw new VisualEditError(skipNotice)
      if (standalone && (source.needsReview || plan.status !== 'in_progress' || blockedPlan(scope, plan)))
        throw new VisualEditError('原计划已变化或停用，请回首页核对，或解除关联再单独记。')
      if (!outcomeFields.safeParse(fields).success)
        throw new VisualEditError('请填写实际结果，或解除这次复测关联。')
      if (!same && fields.userFeedback !== '没做')
        throw new VisualEditError('请确认来球和目标相同。条件变了就单独记，不做对照。')
      return { sourceId: source.trainingId, expected, planId: plan.id, fields, sameConditions: same }
    },
  }))
  return (
    <Group title={editing ? `同条件复测 · ${courtDate(source.date)}` : '本次练习结果'}
      contentStyle={{ gap: 12, paddingVertical: 14 }}>
      {editing ? (
        <>
          <PlanDetail plan={plan} />
          <Button title="查看技术示范" onPress={() => scope.library(plan.technicalCardId)} />
          <View style={{ borderTopWidth: 1, borderColor: c.line }}>
            <CheckOption label="来球、机位、目标和达标标准与计划一致" value={same} change={confirm} />
          </View>
          <TrainingPlanResult value={fields} onChange={change} skipNotice={standalone ? skipNotice : undefined} />
          {(!standalone || fields.userFeedback !== '没做') &&
            <Label size={14}>标题和正文随球记同步，复测结果不同步。</Label>}
          {detach ? <Button title="条件变了，另记这次训练" onPress={detach} /> :
            <Button title="取消调整结果" onPress={() => edit(false)} />}
        </>
      ) : <ResultSummary task={task} scope={scope} edit={() => edit(true)} again={again} />}
    </Group>
  )
}

export function ChosenPlan({ source, pending, scope, revise, remove }: {
  source?: VisualRecord; pending?: TrainingPlan | null; scope: ReviewScope
  revise: (plan: TrainingPlan) => void; remove: () => void
}) {
  const p = pending === undefined ? source?.plan : pending
  if (!p) return null
  const finished = p.status === 'completed'
  const paused = p.status === 'skipped'
  const expired = source && !recentOn(source.date, scope.today)
  const state = planState(scope, p)
  const excluded = !finished && (expired || state.blocked)
  const title = finished ? '已完成计划' : paused ? '这组没做' : expired ? '已过期计划' :
    pending ? '下次计划 · 点顶部保存后生效' : '下次计划'
  return (
    <Group title={title} contentStyle={{ gap: 6, paddingVertical: 12 }}>
      <PlanDetail plan={p} />
      {expired ? <Label>{expiredNotice}</Label> : excluded ? <Label>{state.replayOnly ? replayNotice : heldNotice}</Label> :
        source?.needsReview && !pending && !finished && <Label>档案或依据有变化，请重新核对计划。</Label>}
      <View style={styles.row}>
        <Button title="看技术示范" onPress={() => scope.library(p.technicalCardId)} />
        {!finished && !excluded && !paused && (p.status === 'accepted' || source?.needsReview) && (
          <Button title="调整计划" onPress={() => revise({ ...p, status: 'accepted' })} />
        )}
        {paused && !excluded && <Button title="重设下次计划" onPress={() => revise(repeatTrainingPlan(p, randomUUID(), p.evidenceRefs))} />}
        {!finished && <Button title="移除计划" onPress={remove} />}
      </View>
    </Group>
  )
}
