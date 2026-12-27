import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import type { Training } from '@afterswing/core'
import { recentOn } from '@afterswing/core/feedback/context.mjs'
import { visualCards, visualReviewGate } from '@afterswing/core/coaching/visualReview.ts'
import { draftTrainingPlan, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { episodeOf, evidenceIds, planMatchesShot, type Baseline, type Episode, type VisualAsset, type VisualDecision,
  type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { posePhases, type PoseDraft } from '@afterswing/core/training/poseFeatures.ts'
import { cameraAngle, cameraLabels, comparableVisualHistory, contextLabels, trainingContext, visualCardId,
  type CameraAngle, type TrainingContext, type VisualCardId, type VisualClip } from '@afterswing/core/training/visual.ts'
import { outcomeSummary } from '@afterswing/core/training/trainingComparison.ts'
import { Button, Label, styles } from '../ui'
import { Group, Row } from '../ui/Sections'
import { previewOnly } from '../ui/design'
import { VisualEditError, type VisualEdit } from './data/visualJournal'
import { CheckOption, VisualRequest, blockedCards, type ReceivedReview, type ReviewResponse, type ReviewScope } from './VisualRequest'
import { ChosenPlan, PlanComposer, Retest, blockedPlan, relatedTask, type CollectResult } from './PlanReview'
import { ReviewFrames } from './ReviewFrames'

export type FreshShot = { id: string; draft: PoseDraft }
export type ReviewForm = { collect: () => VisualEdit | undefined; verify: () => Promise<void> }
type Loaded = { asset: VisualAsset; record: VisualRecord }

function ReviewDecision({ reply, value, vote, keep, current, past, held }: {
  reply: ReviewResponse; value?: VisualDecision; vote: (d: VisualDecision | null) => void; keep: boolean
  current: VisualClip; past?: VisualClip; held: boolean
}) {
  const { observation, hypothesis, recommendation } = reply.review
  const counter = observation.finding === 'counter'
  const rejected = value?.assessment === 'correction'
  const complete = !observation.historyFinding || !!past
  function update(confirmed: boolean, assessment: VisualDecision['assessment'] = 'open') {
    vote({ review: reply.review, model: reply.model, observation: confirmed ? 'confirmed' : 'rejected', assessment, reviewedOn: '' })
  }
  return (
    <View style={{ gap: 6 }}>
      <Label size={18}>画面复查 · {reply.model}</Label>
      <Label>{observation.description}</Label>
      {[current, past].map(clip => {
        const times = observation.evidenceFrames.filter(f => f.episodeId === clip?.id)
        return clip && !!times.length && <Label key={clip.id} size={14} muted>
          {clip.date} · {times.map(f => (f.timestampMs / 1000).toFixed(3) + ' 秒').join('、')}
        </Label>
      })}
      {!complete && <Label size={14}>这条复核引用了历史画面。选回原对照拍后，才能重新确认或用它拟计划。</Label>}
      <View style={styles.row}>
        <Button title="画面相符" disabled={!complete} active={value?.observation === 'confirmed'}
          onPress={() => { if (value?.observation !== 'confirmed') update(true, rejected ? 'correction' : 'open') }} />
        <Button title="画面不符" active={value?.observation === 'rejected'} onPress={() => update(false, rejected ? 'correction' : 'open')} />
      </View>
      <Label muted size={14}>只确认画面，不代表同意对原因的推测。</Label>
      <Label size={16}>{rejected ? '已纠正，不再按这个原因推荐。' : '待验证 · ' + hypothesis.description}</Label>
      <View style={styles.row}>
        {complete && !rejected && value?.observation === 'confirmed' &&
          <Button title={counter ? '这拍可作反证' : '这拍支持假设'} active={value.assessment !== 'open'}
            onPress={() => update(true, value.assessment !== 'open' ? 'open' : counter ? 'counter' : 'support')} />}
        <Button title={rejected ? '撤销纠正' : '这条判断不对'} disabled={!value} active={rejected}
          onPress={() => update(value?.observation === 'confirmed', rejected ? 'open' : 'correction')} />
        {value && <Button title="撤下本次复核" onPress={() => vote(null)} />}
      </View>
      {complete && !held && !rejected && value?.observation !== 'rejected' && <Label size={15}>
        可试 · {recommendation.instruction} {recommendation.sets} 组，每组 {recommendation.ballsPerSet} 球。
      </Label>}
      <Label muted size={14}>{keep ?
        '点顶部「保存」才保留你的核对和纠正。切换观察点、画面或授权前请先保存。' :
        '尚未勾选保留画面，本次核对和纠正不会入档。'}</Label>
    </View>
  )
}

function HistoryPicker({ scope, clip, history, pick }: {
  scope: ReviewScope; clip: VisualClip; history?: Loaded; pick: (next?: Loaded) => void
}) {
  const [open, expand] = useState(false)
  const [error, fail] = useState(false)
  const serial = useRef(0)
  useEffect(() => () => { ++serial.current }, [])
  const memory = scope.memory
  if (!memory) return previewOnly ? null : (
    <Row title="对照历史画面" detail="尚未开启本机记忆，未查历史。" onPress={scope.settings} />
  )
  const choices = memory.records.filter(r => r.episode && comparableVisualHistory(clip, r.episode))
  async function load(record: VisualRecord) {
    if (history?.record.trainingId === record.trainingId) return
    const ticket = ++serial.current
    fail(false)
    try {
      await scope.connection.memory.verify('local')
      const asset = await scope.readVisual(record)
      await scope.connection.memory.verify('local')
      if (ticket === serial.current) pick({ asset, record })
    } catch {
      if (ticket === serial.current) fail(true)
    }
  }
  return (
    <View>
      <Row divider title="对照历史画面" expanded={open} onPress={() => expand(!open)}
        detail={history ? history.record.date + ' · 仅本机对照' : `更早且同条件 · ${choices.length} 条`} />
      {open && <>
        <Label muted size={14}>只比较不同训练日、同来球、机位、持拍手及镜像设置的正手。不混用同一段录像。</Label>
        <View style={styles.row}>
          {choices.map(r => <Button key={r.trainingId} title={`${r.date} · ${r.episode!.frames.length} 帧`}
            active={history?.record.trainingId === r.trainingId} onPress={() => load(r)} />)}
          {history && <Button title="取消对照" onPress={() => { ++serial.current; pick() }} />}
        </View>
      </>}
      {error && <Label size={14}>无法读取这条画面，请重新选择。</Label>}
    </View>
  )
}

type ShotPatch = Pick<VisualEdit, 'asset' | 'decision'>
type ShotHandle = { collect: () => ShotPatch; verify: () => Promise<void> }

// A usable skeleton is not a stroke classifier. Only confirmed groundstroke forehands
// enter the existing review/retention pipeline; the other choices stay in this editor.
const replayGuides = {
  反手: { watch: '从转肩看到挥拍，留意手臂和身体之间的空间。', links: { 单反: 'bh.one_handed', 双反: 'bh.two_handed' } },
  发球: { watch: '回看抛球手何时落下、持拍手何时举过头。不要从骨架猜球旋。', links: { 发球抛球: 'sv.toss', 上旋发球: 'sv.kick', 侧旋发球: 'sv.slice' } },
  接发: { watch: '从对方出球看到你迎球，留意转肩和引拍的先后。', links: { 正手接发: 'rt.forehand', 反手接发: 'rt.backhand' } },
  截击: { watch: '看球拍有没有引到身后，碰球后多久回到身前。', links: { 正手截击: 'vo.forehand', 反手截击: 'vo.backhand' } },
}
type ShotKind = '底线正手' | keyof typeof replayGuides

function ShotReview({ ref, scope, row, fresh, source, visible, canPlan, propose, invalidatePlan, addStamp }: {
  ref: Ref<ShotHandle>; scope: ReviewScope; row: Training; fresh?: FreshShot; source?: VisualRecord
  visible: boolean; canPlan: boolean
  propose: (plan: TrainingPlan, episode: Episode) => void; invalidatePlan: () => void; addStamp: (stamp: string) => void
}) {
  const [stored, loaded] = useState<VisualAsset>()
  const [error, fail] = useState(false)
  const [removing, remove] = useState(false)
  const [keep, save] = useState(false)
  const [skeleton, saveSkeleton] = useState(false)
  const [context, situation] = useState<TrainingContext>('unknown')
  const [angle, camera] = useState<CameraAngle>('unknown')
  const [ball, seeBall] = useState(false)
  const [racket, seeRacket] = useState(false)
  const [cardId, focus] = useState<VisualCardId>(source?.decision?.review.hypothesis.cardId ?? 'fh-05')
  const [picked, choose] = useState<Loaded>()
  const [response, received] = useState<{ key: string; data: ReceivedReview; verify: ReviewScope['connection']['verifyVisualAccess'] }>()
  const [annotation, decide] = useState<{ key: string; data: VisualDecision | null }>()
  const [withheld, withhold] = useState(false)
  const old = source?.episode
  const { owner, memory, connection } = scope
  let asset = stored
  if (fresh) {
    const { samples, ...pose } = fresh.draft
    asset = { clip: { ...pose, id: fresh.id, trainingId: row.id, date: row.date, ownerScope: owner,
      stroke: 'forehand', cameraAngle: angle, context, visibleBall: ball, visibleRacket: racket }, samples }
  }
  const clip = asset?.clip
  const history = picked && clip && memory?.records.some(r => r.trainingId === picked.record.trainingId &&
    r.sourceRevision === picked.record.sourceRevision) && comparableVisualHistory(clip, picked.asset.clip) ? picked : undefined
  const retain = !previewOnly && (fresh ? keep && !old : !!old && !removing)
  const blocked = clip ? blockedCards(scope, clip.context) : new Set<string>()
  for (const h of memory?.hypotheses ?? [])
    if (clip && h.status === 'rejected' && h.episode.context === clip.context &&
        h.episode.dominantHand === clip.dominantHand && h.episode.cameraAngle === clip.cameraAngle)
      blocked.add(h.cardId)
  for (const p of memory?.ineffective ?? [])
    if (clip && planMatchesShot(p, clip) && p.cue === visualCards[p.technicalCardId].cue) blocked.add(p.technicalCardId)
  const selection = [owner, connection.session, connection.memory.generation, clip?.id, row.date,
    cardId, angle, context, ball, racket, blocked.has(cardId)].join('/')
  const setting = [selection, history?.record.trainingId, history?.record.sourceRevision].join('/')
  const previous = useRef(setting)
  const update = annotation?.key === setting ? annotation.data : undefined
  const freshReply = response?.key === setting ? response.data : undefined
  const prior = !fresh && source?.decision
  const sameSource = prior && prior.review.hypothesis.cardId === cardId && (!history ||
    !prior.review.observation.historyFinding || evidenceIds(prior).includes(history.asset.clip.id))
  const reviewed = update === undefined && !freshReply && sameSource ? prior : update ?? undefined
  const reply = freshReply ?? reviewed
  const excluded = reviewed?.assessment === 'correction' || reviewed?.observation === 'rejected'
  if (excluded && reviewed) blocked.add(reviewed.review.hypothesis.cardId)
  const canEdit = !!fresh && !old && !previewOnly
  function reset() {
    received(undefined)
    decide(undefined)
    choose(undefined)
    withhold(false)
    invalidatePlan()
  }
  function vote(d: VisualDecision | null) {
    if (!d) received(undefined)
    decide({ key: setting, data: d && { ...d, reviewedOn: scope.today } })
    invalidatePlan()
  }
  // A hidden comparison must not become live again when the same permissions are re-granted.
  useEffect(() => {
    if (picked && !history) choose(undefined)
    if (previous.current !== setting) {
      previous.current = setting
      received(undefined)
      decide(undefined)
      withhold(false)
      invalidatePlan()
    }
  }, [setting, picked, history, invalidatePlan])
  useImperativeHandle(ref, () => ({
    async verify() {
      if (retain && update && freshReply && response) {
        try {
          await response.verify(freshReply.config, freshReply.use)
        } catch {
          throw new VisualEditError('连接或授权已变化，请重新核对。未保存这次模型复查。')
        }
      }
    },
    collect() {
      if (removing) return { asset: null }
      if (!retain) return {}
      const patch: ShotPatch = {}
      if (fresh && clip) {
        if (context === 'unknown' || angle === 'unknown') throw new VisualEditError('要保留这拍正手，请选来球条件和机位。')
        patch.asset = { clip, ...(skeleton && { samples: fresh.draft.samples }) }
      }
      if (update !== undefined) patch.decision = update
      return patch
    },
  }))
  async function reviewStored() {
    if (!source) return
    try {
      loaded(await scope.readVisual(source))
    } catch {
      fail(true)
    }
  }
  function plan(shot: VisualAsset) {
    const { dominantHand, cameraAngle, context } = shot.clip
    const data = reply?.review
    const retest = data?.observation.finding === 'counter'
    propose(draftTrainingPlan({
      id: randomUUID(), technicalCardId: cardId, context, cameraAngle, dominantHand,
      evidenceRefs: reviewed ? evidenceIds(reviewed) : [shot.clip.id],
      sets: data?.recommendation.sets, ballsPerSet: data?.recommendation.ballsPerSet,
      instruction: data?.recommendation.instruction,
      ...(retest && { cue: '无提示复测', objective: '复测正手的深区命中率' }),
    }), episodeOf(shot))
  }
  const rule = visualCards[cardId]
  return (
    <Group title={fresh ? '复盘这一拍 · 正手' : '本机画面 · 正手'} contentStyle={{ paddingVertical: 14, gap: 8 }}>
      {old && !fresh && <>
        <Label>{contextLabels[old.context]} · {cameraLabels[old.cameraAngle]} · {old.dominantHand === 'left' ? '左手' : '右手'}
          {old.mirrored ? ' · 镜像' : ''} · {old.frames.length} 帧</Label>
        {!stored && !removing && <Button title="查看本机关键帧" onPress={reviewStored} />}
        {error && <Label>画面不可用，请重新打开。</Label>}
        {removing && <Label>点顶部「保存」后删除画面、骨架、引用它的复核和计划。原日记和自己填的实际结果仍保留。</Label>}
        <Button destructive={!removing} title={removing ? '保留画面' : '删除本机视觉证据'}
          onPress={() => { remove(!removing); reset() }} />
      </>}
      {fresh && (
        <>
          <Label muted size={14}>来球条件</Label>
          <View style={styles.row}>
            {trainingContext.options.filter(k => k !== 'unknown').map(k => (
              <Button key={k} title={contextLabels[k]} active={context === k} onPress={() => { if (context !== k) { reset(); situation(k) } }} />
            ))}
          </View>
          <Label muted size={14}>拍摄机位</Label>
          <View style={styles.row}>
            {cameraAngle.options.filter(k => k !== 'unknown').map(k => (
              <Button key={k} title={cameraLabels[k]} active={angle === k} onPress={() => { if (angle !== k) { reset(); camera(k) } }} />
            ))}
          </View>
          <CheckOption label="关键画面中看得清球" value={ball} change={v => { reset(); seeBall(v) }} />
          <CheckOption label="关键画面中看得清球拍" value={racket} change={v => { reset(); seeRacket(v) }} />
          {canEdit && <>
            <CheckOption label="保存笔记时，在本机保留这拍正手的关键帧、标记与动作摘要" value={keep}
              change={v => { save(v); if (!v) { saveSkeleton(false); invalidatePlan() } }} />
            {keep && <>
              <CheckOption label="另存本机骨架序列" value={skeleton} change={saveSkeleton} />
              <Label muted size={14}>不保存原片，不随笔记同步或导出。可在原记录中移除。</Label>
            </>}
          </>}
          {old && <Label size={14}>这篇已留有一拍，新的只作临时查看。另记一篇可保存新画面。</Label>}
          {!row.text.trim() && !row.blocks.length &&
            <Label size={14}>保存前写一句球记，或把手标时刻写进正文。正文按普通笔记备份和同步。</Label>}
          <Button title="把手标时刻写进日记" disabled={!fresh.draft.frames.some(f => f.phase !== 'unmarked')}
            onPress={() => addStamp(fresh.draft.frames.filter(f => f.phase !== 'unmarked').map(f =>
              `视频 · ${(f.timestampMs / 1000).toFixed(3)} 秒　正手 · ${posePhases[f.phase]}（手动标记）`).join('\n'))} />
        </>
      )}
      {!removing && asset && clip && <>
        <View style={styles.row}>
          {visualCardId.options.map(k => <Button key={k} title={visualCards[k].name} active={cardId === k}
            onPress={() => { if (cardId !== k) { reset(); focus(k) } }} />)}
        </View>
        <Label size={14} muted>建议{rule.preferredCamera.map(k => cameraLabels[k]).join('或')}机位 · 手标{rule.requiredEvents.map(k => posePhases[k]).join('、')}
          {rule.reviewStatus === 'pending' && '。技术卡待审，供复查参考。'}</Label>
        <Button title={`看示范 · ${rule.name}`} onPress={() => scope.library(cardId, fresh?.draft.dominantHand)} />
        <HistoryPicker key={selection} scope={scope} clip={clip} history={history}
          pick={pair => { received(undefined); decide(undefined); choose(pair); invalidatePlan() }} />
        {(!fresh || history || reply) && <ReviewFrames current={asset} past={history?.asset} review={reply?.review} />}
        {visible && <VisualRequest key={setting + blocked.has(cardId)} scope={scope} clip={clip} saved={fresh ? undefined : source}
          history={history} cardId={cardId} blocked={blocked} receive={(result, hold) => {
            withhold(!!hold)
            received(result && { data: result, key: setting, verify: connection.verifyVisualAccess })
            decide(undefined)
            invalidatePlan()
          }} />}
        {reply && <ReviewDecision reply={reply} value={reviewed} vote={vote} keep={retain} current={clip}
          past={history?.asset.clip} held={withheld || blocked.has(cardId)} />}
        {reviewed && memory && memory.hypotheses.filter(h => h.evidence.some(e => e.ref === 'video:' + clip.id)).map(h =>
          <Label key={h.cardId} muted size={14}>同条件记录 · {h.claim}：{h.status === 'supported' ?
            '多次支持，仍非定论' : h.status === 'rejected' ? '已放下' : '待验证'}（截至上次保存）</Label>)}
        {canPlan && !withheld && !previewOnly && (!reply?.review.observation.historyFinding || history) &&
          !blocked.has(cardId) && !excluded && !visualReviewGate(clip, cardId).length && (
          !retain ? <Label size={14} muted>想把建议做成可追溯的训练计划，请先允许本机保留这一拍。</Label> :
          !reply || reviewed?.observation === 'confirmed'
            ? <Button primary={!!reply} title={reply ? '加入下次计划' : '按技术卡拟一组'} onPress={() => plan(asset)} />
            : <Label size={14}>先核对画面，再选择是否加入下次计划。</Label>
        )}
      </>}
    </Group>
  )
}

export function TrainingReview({ ref, scope, row, visible, fresh, run, detach, addStamp }: {
  ref: Ref<ReviewForm>; scope: ReviewScope; row: Training; visible: boolean; fresh?: FreshShot
  run?: string; detach: () => void; addStamp: (stamp: string) => void
}) {
  const source = scope.records.find(r => r.trainingId === row.id)
  const [expected] = useState(source?.sourceRevision ?? 0)
  const [editing, propose] = useState<{ plan: TrainingPlan; shot?: Episode }>()
  const [pending, adopt] = useState<{ plan: TrainingPlan | null; baseline?: Baseline | null; shot?: Episode }>()
  const [selection, select] = useState<{ id: string; kind: ShotKind }>()
  const kind = fresh && selection?.id === fresh.id ? selection.kind : undefined
  const guide = kind && kind !== '底线正手' ? replayGuides[kind] : undefined
  const shot = useRef<ShotHandle>(null)
  const result = useRef<CollectResult>(null)
  const task = relatedTask(scope.records, source, run)
  const stale = expected !== (source?.sourceRevision ?? 0)
  const invalidatePlan = useCallback(() => {
    propose(prev => prev?.shot ? undefined : prev)
    adopt(prev => prev?.shot ? undefined : prev)
  }, [])
  useEffect(() => {
    const id = fresh?.id ?? source?.episode?.id
    propose(prev => prev?.shot && prev.shot.id !== id ? undefined : prev)
    adopt(prev => prev?.shot && prev.shot.id !== id ? undefined : prev)
  }, [fresh?.id, source?.episode?.id])
  useImperativeHandle(ref, () => ({
    async verify() {
      await shot.current?.verify()
      if (pending?.shot && pending.plan && pending.plan.evidenceRefs.length > 1) {
        try {
          await scope.connection.memory.verify('local')
        } catch {
          throw new VisualEditError('对照画面的授权已变化，请重新核对。')
        }
      }
    },
    collect() {
      if (stale || (run && !task)) throw new VisualEditError('复盘或计划已变化，请重新打开，未覆盖原记录。')
      if (editing) throw new VisualEditError('请先采纳下次计划，或放弃这次调整。')
      if (source && (source.episode || source.outcome || source.plan) && source.date !== row.date)
        throw new VisualEditError('这篇已关联复盘或计划，请保留原日期。不同训练日请另记一篇。')
      const patch = shot.current?.collect() ?? {}
      const finish = result.current?.collect()
      if (pending?.plan && !recentOn(row.date, scope.today)) throw new VisualEditError('请在近期的训练中另建计划。')
      if (pending?.plan && blockedPlan(scope, pending.plan)) throw new VisualEditError('这组练法已被排除，请移除计划。')
      if (!pending && !finish && !Object.keys(patch).length) return
      return { expected, ...patch, ...(pending && { plan: pending.plan, baseline: pending.baseline }), finish }
    },
  }))
  if (stale || (run && !task)) return <Label>计划或画面已变化，请重新打开这篇记录。</Label>
  const canPlan = !source?.plan && !pending && !editing && recentOn(row.date, scope.today)
  return (
    <>
      {task && <Retest key={task.plan.id} ref={result} task={task} scope={scope}
        detach={run ? detach : undefined} again={canPlan ? plan => propose({ plan }) : undefined} />}
      {source?.outcome && !task && <Label size={14}>本次 · {outcomeSummary(source.outcome)}。原计划已移除，结果不再用于比较。</Label>}
      {fresh && <Group title="回看动作" contentStyle={{ paddingVertical: 10, gap: 4 }}>
        <Label size={14} muted>确认骨架一直跟着你，再选这一拍的动作。</Label>
        <View style={[styles.row, { gap: 0 }]}>
          {(['底线正手', '反手', '发球', '接发', '截击'] as const).map(k =>
            <Button key={k} title={k} label={`这拍是${k}`} active={kind === k}
              onPress={() => { invalidatePlan(); select(kind === k ? undefined : { id: fresh.id, kind: k }) }} />)}
        </View>
        {guide && <>
          <Label size={15}>{guide.watch}</Label>
          <View style={[styles.row, { gap: 0 }]}>
            {Object.entries(guide.links).map(([title, id]) =>
              <Button key={id} title={title} label={`看示范 · ${title}`}
                onPress={() => scope.library(id, fresh.draft.dominantHand)} />)}
          </View>
          <Label muted size={13}>仅在本机回看，不保存画面或发送给教练。</Label>
        </>}
      </Group>}
      {(fresh ? kind === '底线正手' : !!source?.episode) && <ShotReview key={fresh?.id ?? source?.episode?.id} ref={shot}
        {...{ scope, row, fresh, source, visible, canPlan, invalidatePlan, addStamp }}
        propose={(plan, shot) => propose({ plan, shot })} />}
      {editing ? <PlanComposer original={editing.plan} scope={scope}
        episode={editing.shot ?? source?.episode}
        previous={pending ? pending.baseline ?? undefined : source?.baseline} cancel={() => propose(undefined)}
        accept={(plan, baseline) => { adopt({ plan, baseline: baseline ?? null, shot: editing.shot }); propose(undefined) }} /> :
        <ChosenPlan source={source} pending={pending?.plan} scope={scope} revise={plan => propose({ plan, shot: pending?.shot })}
          remove={() => adopt(source?.plan ? { plan: null } : undefined)} />}
      {pending?.plan === null && <Label>点顶部「保存」后移除这份计划。</Label>}
    </>
  )
}
