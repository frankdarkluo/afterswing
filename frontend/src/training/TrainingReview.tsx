import { useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import type { Training } from '@afterswing/core'
import { recentOn } from '@afterswing/core/feedback/context.mjs'
import { visualCards, visualReviewGate } from '@afterswing/core/coaching/visualReview.ts'
import { draftTrainingPlan, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { episodeOf, evidenceIds, planMatchesShot, type Baseline, type Episode, type VisualAsset, type VisualDecision,
  type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import { maxTrainingShots, participates, planShot, recordShots, sameCapture, shotFields, withdrawn,
  type ShotDetails } from '@afterswing/core/memory/shotArchive.ts'
import { posePhases, type PoseDraft } from '@afterswing/core/training/poseFeatures.ts'
import { archiveContext, cameraAngle, cameraLabels, comparableVisualHistory, contextLabels, strokeLabels, trainingContext,
  videoStroke, visualCardId, type CameraAngle, type TrainingContext, type VideoStroke,
  type VisualCardId, type VisualClip } from '@afterswing/core/training/visual.ts'
import { outcomeSummary } from '@afterswing/core/training/trainingComparison.ts'
import { Button, Label, styles } from '../ui'
import { CheckOption, CourtButton, CourtText, courtDate } from '../ui/Courtside'
import { Group, Row, SectionTitle } from '../ui/Sections'
import { previewOnly } from '../ui/design'
import { shotLocked, VisualEditError, type ShotEdit, type VisualEdit } from './data/visualJournal'
import { VisualRequest, blockedCards, type ReceivedReview, type ReviewResponse, type ReviewScope } from './VisualRequest'
import { ChosenPlan, PlanComposer, Retest, blockedPlan, relatedTask, type CollectResult } from './PlanReview'
import { ReviewFrames } from './ReviewFrames'
import { PoseSummary, ShotNotes } from './ShotNotes'

// The replay and the diary edit the same pending shot. None of these choices
// is stored until the diary's normal collect/verify/save transaction.
export type FreshShot = { id: string; draft: PoseDraft; stroke?: VideoStroke; keep?: boolean; details?: ShotDetails }
export class ShotChoiceError extends VisualEditError {}
export type ReviewForm = { collect: () => VisualEdit | undefined; verify: () => Promise<void> }
type Loaded = { asset: VisualAsset; record: VisualRecord }

function timeRange(e: Pick<Episode, 'frames'>) {
  const times = [e.frames[0], e.frames.at(-1)!].map(f => (f.timestampMs / 1000).toFixed(2))
  return [...new Set(times)].join('–') + ' 秒'
}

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
        return clip && !!times.length && <Label key={clip.id} size={15}>
          {courtDate(clip.date)} · {times.map(f => (f.timestampMs / 1000).toFixed(3) + ' 秒').join('、')}
        </Label>
      })}
      {!complete && <Label size={15}>这条复核引用了历史画面，请选回原对照拍。</Label>}
      <View style={styles.row}>
        <Button title="画面相符" disabled={!complete} active={value?.observation === 'confirmed'}
          onPress={() => { if (value?.observation !== 'confirmed') update(true, rejected ? 'correction' : 'open') }} />
        <Button title="画面不符" active={value?.observation === 'rejected'} onPress={() => update(false, rejected ? 'correction' : 'open')} />
      </View>
      {!value && <Label size={15}>不符只撤这一拍。相符不代表同意原因。</Label>}
      <Label>{rejected ? '已纠正，不再按这个原因推荐。' : '待验证 · ' + hypothesis.description}</Label>
      <View style={styles.row}>
        {complete && !rejected && value?.observation === 'confirmed' &&
          <Button title={counter ? '这拍可作反证' : '这拍支持假设'} active={value.assessment !== 'open'}
            onPress={() => update(true, value.assessment !== 'open' ? 'open' : counter ? 'counter' : 'support')} />}
        <Button title={rejected ? '撤销纠正' : '停用同条件下的判断'} disabled={!value} active={rejected}
          onPress={() => update(value?.observation === 'confirmed', rejected ? 'open' : 'correction')} />
        {value && <Button title="撤下本次复核" onPress={() => vote(null)} />}
      </View>
      {complete && !held && !rejected && value?.observation !== 'rejected' &&
        <Label>{recommendation.instruction}{'\n'}{recommendation.sets} 组 × {recommendation.ballsPerSet} 球</Label>}
      <Label size={14}>{keep ? '切换画面、观察点或授权前，请先保存。' : '未留图，核对结果不会保存。'}</Label>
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
    <Row title="对照历史画面" value="尚未开启本机记忆" onPress={scope.settings} />
  )
  const choices = memory.records.flatMap(r => recordShots(r)
    .filter(s => !withdrawn(s) && memory.episodes.has(s.episode.id) && comparableVisualHistory(clip, s.episode))
    .map(s => ({ ...r, ...shotFields([s]) })))
  async function load(record: VisualRecord) {
    if (history?.record.episode?.id === record.episode?.id) return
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
        value={history ? courtDate(history.record.date) : choices.length ? `${choices.length} 条` : '暂无匹配'} />
      {open && <>
        <Label size={15}>选不同日期的录像。来球、机位、持拍手和镜像须一致。</Label>
        <View style={styles.row}>
          {choices.map(r => <Button key={r.episode.id}
            title={`${r.date} · ${choices.some(o => o !== r && o.date === r.date) ? timeRange(r.episode) + ' · ' : ''}${r.episode.frames.length} 帧`}
            active={history?.record.episode?.id === r.episode.id} onPress={() => load(r)} />)}
          {history && <Button title="取消对照" onPress={() => { ++serial.current; pick() }} />}
        </View>
      </>}
      {error && <Label>读不到画面，请重新选择。</Label>}
    </View>
  )
}

type ShotHandle = { collect: () => ShotEdit | undefined; verify: () => Promise<void> }

// A usable skeleton is not a stroke classifier. Only the three forehand checks
// can produce a model judgment; the other strokes have replay guides.
const replayGuides = {
  反手: { watch: '从转肩看到挥拍，留意手臂和身体之间的空间。', links: { 单反: 'bh.one_handed', 双反: 'bh.two_handed' } },
  发球: { watch: '看抛球手落下、持拍手举高的先后。骨架不能判断球旋。', links: { 发球抛球: 'sv.toss', 上旋发球: 'sv.kick', 侧旋发球: 'sv.slice' } },
  接发: { watch: '从对方出球看到你迎球，留意转肩和引拍的先后。', links: { 正手接发: 'rt.forehand', 反手接发: 'rt.backhand' } },
  截击: { watch: '看球拍有没有引到身后，碰球后多久回到身前。', links: { 正手截击: 'vo.forehand', 反手截击: 'vo.backhand' } },
}
type DraftShot = { fresh: FreshShot; stroke: VideoStroke }

function ShotReview({ ref, scope, row, fresh, source, stroke, visible, canPlan, propose, invalidatePlan, addStamp,
  queued, multiple, full, enqueue, discard, updateFresh }: {
  ref: Ref<ShotHandle>; scope: ReviewScope; row: Training; fresh?: FreshShot; source?: VisualRecord; stroke: VideoStroke
  visible: boolean; canPlan: boolean; queued: boolean; multiple: boolean; full: boolean
  enqueue: () => void; discard: () => void
  updateFresh: (next: FreshShot) => void
  propose: (plan: TrainingPlan, episode: Episode) => void; invalidatePlan: (id: string) => void; addStamp: (stamp: string) => void
}) {
  const old = source?.episode
  const id = fresh?.id ?? old!.id
  const kind = strokeLabels[stroke]
  const guide = stroke !== 'forehand' ? replayGuides[strokeLabels[stroke]] : undefined
  const anchor = useId()
  const [expanded, expand] = useState(false)
  const [conditions, showConditions] = useState(!!fresh && stroke === 'forehand')
  const [storedDetails, setDetails] = useState<ShotDetails>(() => ({
    enabled: !old || participates(old), focus: old?.focus, feeling: old?.feeling, coachNote: old?.coachNote,
  }))
  const details = fresh?.details ?? storedDetails
  const change = (next: ShotDetails) => fresh ? updateFresh({ ...fresh, details: next }) : setDetails(next)
  const { enabled } = details
  const [stored, loaded] = useState<VisualAsset>()
  const [viewer, setViewer] = useState<'closed' | 'loading' | 'open' | 'error'>('closed')
  const [removing, remove] = useState(false)
  const keep = !!fresh?.keep
  const [skeleton, saveSkeleton] = useState(false)
  const [options, showOptions] = useState(false)
  const [context, situation] = useState<TrainingContext>(old?.context ?? 'unknown')
  const [angle, camera] = useState<CameraAngle>(old?.cameraAngle ?? 'unknown')
  const [ball, seeBall] = useState(false)
  const [racket, seeRacket] = useState(false)
  const [cardId, focus] = useState<VisualCardId>(source?.decision?.review.hypothesis.cardId ?? 'fh-05')
  const [picked, choose] = useState<Loaded>()
  const [response, received] = useState<{ key: string; data: ReceivedReview; verify: ReviewScope['connection']['verifyVisualAccess'] }>()
  const [annotation, decide] = useState<{ key: string; data: VisualDecision | null }>()
  const [withheld, withhold] = useState(false)
  const { owner, memory, connection } = scope
  let asset = stored
  if (fresh) {
    const { samples, ...pose } = fresh.draft
    asset = { clip: { ...pose, id: fresh.id, trainingId: row.id, date: row.date, ownerScope: owner,
      stroke, cameraAngle: angle, context, visibleBall: ball, visibleRacket: racket }, samples }
  }
  const clip = asset?.clip
  const history = picked && clip && memory?.records.some(r => r.trainingId === picked.record.trainingId &&
    r.sourceRevision === picked.record.sourceRevision) && comparableVisualHistory(clip, picked.asset.clip) ? picked : undefined
  const retain = !previewOnly && (fresh ? keep : !!old && !removing)
  const eligible = enabled && (!old || participates(old))
  const checks = eligible && stroke === 'forehand' && trainingContext.safeParse(context).success
  const needsVisibility = checks && old && clip && (!clip.visibleBall || !clip.visibleRacket)
  const missingConditions = old && (old.context === 'unknown' || old.cameraAngle === 'unknown')
  const locked = old && (missingConditions || needsVisibility) && (old.withdrawn || shotLocked(scope.records, old))
  const canFill = old && !removing && !locked && missingConditions
  const filling = canFill && (context !== old.context || angle !== old.cameraAngle)
  // Preview the remaining requirements only. A model or plan must use the saved clip, never this projection.
  const missing = checks && old && clip ? visualReviewGate({
    ...clip, context, cameraAngle: angle, visibleBall: true, visibleRacket: true,
  }, cardId) : []
  const canConfirm = needsVisibility && !locked && !missing.length
  const confirmed = canConfirm && clip && (clip.visibleBall || ball) && (clip.visibleRacket || racket)
  const ready = checks && !filling && !needsVisibility && !missing.length
  const blocked = checks && clip ? blockedCards(scope, clip.context) : new Set<string>()
  if (checks && clip && memory) {
    for (const h of memory.hypotheses)
      if (h.status === 'rejected' && h.episode.context === clip.context &&
          h.episode.dominantHand === clip.dominantHand && h.episode.cameraAngle === clip.cameraAngle)
        blocked.add(h.cardId)
    for (const p of memory.ineffective)
      if (planMatchesShot(p, clip) && p.cue === visualCards[p.technicalCardId].cue) blocked.add(p.technicalCardId)
  }
  const selection = [owner, connection.session, connection.memory.generation, clip?.id, row.date,
    cardId, angle, context, ball, racket, enabled, blocked.has(cardId)].join('/')
  const setting = [selection, history?.asset.clip.id, history?.record.sourceRevision].join('/')
  const previous = useRef(setting)
  const update = annotation?.key === setting ? annotation.data : undefined
  const freshReply = response?.key === setting ? response.data : undefined
  const refs = ready && source?.decision && evidenceIds(source.decision)
  const prior = refs && !scope.records.some(r => recordShots(r).some(s =>
    !participates(s.episode) && refs.includes(s.episode.id))) ? source.decision : undefined
  const sameSource = prior && prior.review.hypothesis.cardId === cardId && (!history ||
    !prior.review.observation.historyFinding || evidenceIds(prior).includes(history.asset.clip.id))
  const reviewed = update === undefined && !freshReply && sameSource ? prior : update ?? undefined
  const reply = freshReply ?? reviewed
  const excluded = reviewed?.assessment === 'correction' || reviewed?.observation === 'rejected'
  if (excluded && reviewed) blocked.add(reviewed.review.hypothesis.cardId)
  const canEdit = !!fresh && !queued && !previewOnly
  useEffect(() => {
    if (canEdit && !keep) {
      saveSkeleton(false)
      invalidatePlan(id)
    }
  }, [canEdit, keep, invalidatePlan, id])
  function reset() {
    if (old) { seeBall(false); seeRacket(false) }
    received(undefined)
    decide(undefined)
    choose(undefined)
    withhold(false)
    invalidatePlan(id)
  }
  function vote(d: VisualDecision | null) {
    if (!d) received(undefined)
    decide({ key: setting, data: d && { ...d, reviewedOn: scope.today } })
    invalidatePlan(id)
  }
  // A hidden comparison must not become live again when the same permissions are re-granted.
  useEffect(() => {
    if (picked && !history) choose(undefined)
    if (previous.current !== setting) {
      previous.current = setting
      received(undefined)
      decide(undefined)
      withhold(false)
      invalidatePlan(id)
    }
  }, [setting, picked, history, invalidatePlan, id])
  useImperativeHandle(ref, () => ({
    async verify() {
      if (retain && eligible && update && freshReply && response) {
        try {
          await response.verify(freshReply.config, freshReply.use)
        } catch {
          throw new VisualEditError('连接或授权已变化，请重新核对。未保存这次模型复查。')
        }
      }
    },
    collect() {
      if (removing) return { id, asset: null }
      if (!retain) return
      const patch: ShotEdit = { id }
      if (fresh && clip) {
        patch.asset = { clip, ...(skeleton && { samples: fresh.draft.samples }) }
      }
      const feeling = details.feeling?.trim() || undefined, coachNote = details.coachNote?.trim() || undefined
      if (!old || enabled !== participates(old) || old.focus !== details.focus || feeling !== old.feeling || coachNote !== old.coachNote)
        patch.details = { ...details, feeling, coachNote }
      if (filling || confirmed) patch.fill = { context, cameraAngle: angle,
        ...(confirmed && { confirm: { cardId, visibleBall: true, visibleRacket: true } }) }
      if (eligible && update !== undefined) patch.decision = update
      return patch.asset || patch.details || patch.fill || patch.decision !== undefined ? patch : undefined
    },
  }))
  async function reviewStored() {
    if (!source || viewer === 'loading') return
    // Folding the pictures must not reset a pending review, comparison or permission.
    if (stored) return setViewer(viewer === 'open' ? 'closed' : 'open')
    setViewer('loading')
    try {
      loaded(await scope.readVisual(source))
      setViewer('open')
    } catch {
      setViewer('error')
    }
  }
  function demo(lesson: string, title: string) {
    if (!clip) return
    const { ownerScope, trainingId, dominantHand } = clip
    const target = { ownerScope, trainingId, dominantHand, id, sourceRevision: source?.sourceRevision, anchor: `${anchor}-${lesson}` }
    const label = `看示范 · ${title}`
    return <View key={lesson} nativeID={target.anchor}>
      <Button title={guide ? title + '示范' : label} label={label} onPress={() => scope.library(lesson, target)} />
    </View>
  }
  function plan(shot: VisualAsset) {
    const { dominantHand, cameraAngle, context } = shot.clip
    const data = reply?.review
    const retest = data?.observation.finding === 'counter'
    propose(draftTrainingPlan({
      id: randomUUID(), technicalCardId: cardId, context: trainingContext.parse(context), cameraAngle, dominantHand,
      evidenceRefs: reviewed ? evidenceIds(reviewed) : [shot.clip.id],
      sets: data?.recommendation.sets, ballsPerSet: data?.recommendation.ballsPerSet,
      instruction: data?.recommendation.instruction,
      ...(retest && { cue: '无提示复测', objective: '复测正手的深区命中率' }),
    }), episodeOf(shot))
  }
  const rule = visualCards[cardId]
  const fold = queued || (!!old && multiple)
  const name = stroke === 'forehand' ? '正手' : kind
  const marks = fresh?.draft.frames.filter(f => f.phase !== 'unmarked') ?? []
  const settingLabels = [contextLabels[context], cameraLabels[angle]]
    .filter(t => t !== '未确定').join(' · ')
  const header = fold && <Row title={`${details.focus ?? kind} · ${timeRange(fresh?.draft ?? old!)}`}
    detail={[queued ? '待保存' : undefined, removing ? '待删除' : !enabled ? '仅回看' : undefined, settingLabels]
      .filter(Boolean).join(' · ')}
    expanded={expanded} onPress={() => expand(!expanded)} />
  if (fold && !expanded) return <Group contentStyle={{ marginTop: 6 }}>{header}</Group>
  return (
    <Group plain={!!fresh && !queued} title={!fold && old ? `回放 · ${name}` : undefined}
      contentStyle={{ paddingVertical: fresh ? 4 : 12, gap: fresh ? 3 : 6, marginTop: fold ? 6 : 0 }}>
      {header}
      {old && <>
        <Label>{[!fold && settingLabels, old.dominantHand === 'left' ? '左手' : '右手', old.mirrored && '镜像',
          `${old.frames.length} 帧`, !fold && timeRange(old)].filter(Boolean).join(' · ')}</Label>
        {!removing && <CourtButton title={viewer === 'open' ? '收起关键帧' : '查看关键帧'}
          expanded={viewer === 'open'} disabled={viewer === 'loading'} onPress={reviewStored} />}
        {viewer === 'error' && <Label>画面不可用，请重新打开。</Label>}
        {!removing && stored && viewer === 'open' && <>
          <ReviewFrames current={stored} inspect={eligible} past={checks ? history?.asset : undefined}
            review={checks ? reply?.review : undefined} />
          {checks && demo(cardId, rule.name)}
        </>}
      </>}
      {canEdit && fresh && (full ? <Label>已选满 {maxTrainingShots} 拍。新画面只作临时回看。</Label> :
        <CheckOption label={`保留这拍${name}`} value={keep}
          change={v => updateFresh({ ...fresh, keep: v })} />)}
      {!removing && !previewOnly && <>
        <CheckOption label="这拍参与分析" value={enabled} change={v => { reset(); change({ ...details, enabled: v }) }} />
        {!enabled ? <CourtText>仅回看，不复查、不归纳、不分享。</CourtText> :
          !eligible ? <CourtText>保存后重开即可分析。</CourtText> :
          fresh && !retain && <CourtText>本次不留图。</CourtText>}
      </>}
      {(canFill || (fresh && (retain || (eligible && stroke === 'forehand')))) && <>
        <Row title={canFill ? '补充情境与机位' : '训练情境与机位'} divider expanded={conditions}
          value={settingLabels || (checks ? '复查前选' : '选填')}
          onPress={() => showConditions(!conditions)} />
        {conditions && <>
          {(!old || old.context === 'unknown') && <View style={styles.row}>
            {archiveContext.options.filter(k => k !== 'unknown').map(k => (
              <Button key={k} title={contextLabels[k]} active={context === k}
                onPress={() => { reset(); situation(context === k ? 'unknown' : k) }} />
            ))}
          </View>}
          {(!old || old.cameraAngle === 'unknown') && <>
            <Label>拍摄机位</Label>
            <View style={styles.row}>
              {cameraAngle.options.filter(k => k !== 'unknown').map(k => (
                <Button key={k} title={cameraLabels[k]} active={angle === k}
                  onPress={() => { reset(); camera(angle === k ? 'unknown' : k) }} />
              ))}
            </View>
          </>}
          {fresh && checks && <>
            <CheckOption label="关键画面中看得清球" value={ball} change={v => { reset(); seeBall(v) }} />
            <CheckOption label="关键画面中看得清球拍" value={racket} change={v => { reset(); seeRacket(v) }} />
          </>}
          {filling && <Label>点「保存」后生效。</Label>}
        </>}
      </>}
      {!removing && !checks && eligible && stroke === 'forehand' &&
        <Label>这类来球可回看。复查请另选定点喂球、移动喂球、对拉或比赛。</Label>}
      {retain && <ShotNotes stroke={stroke} details={details} change={change} />}
      {fresh && <>
        {!row.text.trim() && !row.blocks.length &&
          <CourtText>请先写一句球记{marks.length ? '，或在留存选项中写入手标时刻' : ''}。</CourtText>}
        {(retain || marks.length > 0) && <>
          <Row title="留存选项" value={retain ? skeleton ? '关键帧和骨架' : '关键帧' : '手标时刻'}
            divider expanded={options} onPress={() => showOptions(!options)} />
          {options && <>
            {retain && <>
              <CheckOption label="另存骨架序列" value={skeleton} change={saveSkeleton} />
              <CourtText size={14}>原片、关键帧和骨架不同步。</CourtText>
            </>}
            {marks.length > 0 && <>
              <CourtButton title="把手标时刻写进日记"
                onPress={() => addStamp(marks.map(f =>
                  `视频 · ${(f.timestampMs / 1000).toFixed(3)} 秒　${name} · ${posePhases[f.phase]}（手动标记）`).join('\n'))} />
              <CourtText size={14}>写入正文的时刻会随球记备份和同步。</CourtText>
            </>}
          </>}
        </>}
        {queued ? <Button title="移除这拍" destructive onPress={discard} /> :
          keep && <CourtButton title="留好这拍，继续选" onPress={enqueue} />}
      </>}
      {!removing && asset && !checks && queued && <ReviewFrames current={asset} inspect={eligible} />}
      {!removing && clip && guide && <>
        <Label>{guide.watch}</Label>
        <View style={[styles.row, { gap: 0 }]}>
          {Object.entries(guide.links).map(([title, lesson]) => demo(lesson, title))}
        </View>
      </>}
      {!removing && eligible && clip && <PoseSummary clip={clip} />}
      {!removing && checks && asset && clip && <>
        <View style={[styles.row, { gap: 2, marginHorizontal: -8 }]}>
          {visualCardId.options.map(k => <Button key={k} title={visualCards[k].name} active={cardId === k}
            onPress={() => { if (cardId !== k) { reset(); focus(k) } }} />)}
        </View>
        <Label>{rule.preferredCamera.map(k => cameraLabels[k]).join('或')} · 手标{rule.requiredEvents.map(k => posePhases[k]).join('、')}
          {rule.reviewStatus === 'pending' && '\n技术卡待审，仅供参考。'}</Label>
        {viewer !== 'open' && demo(cardId, rule.name)}
        {ready && <HistoryPicker key={selection} scope={scope} clip={clip} history={history}
          pick={pair => { received(undefined); decide(undefined); choose(pair); invalidatePlan(id) }} />}
        {fresh && (queued || history || reply) && <ReviewFrames current={asset} past={history?.asset} review={reply?.review} />}
        {needsVisibility && locked ? <Label>这拍已有复核、纠正或计划记录。请另选一拍。</Label> :
          missing.length ? <Label>{context === 'unknown' || angle === 'unknown' ? '请先补充训练情境与机位。' :
            `请重新选拍并标记。${missing.join(' ')}`}</Label> :
          needsVisibility && <>
            {!clip.visibleBall && <CheckOption label="关键画面中看得清球" value={ball} change={seeBall} />}
            {!clip.visibleRacket && <CheckOption label="关键画面中看得清球拍" value={racket} change={seeRacket} />}
            <Label size={15}>{confirmed ? '保存后重开这拍，再选复查。' : '两项都看清才能确认。'}</Label>
          </>}
        {visible && ready && <VisualRequest key={setting + blocked.has(cardId)} scope={scope} clip={clip} saved={fresh ? undefined : source}
          history={history} cardId={cardId} blocked={blocked} receive={(result, hold) => {
            withhold(!!hold)
            received(result && { data: result, key: setting, verify: connection.verifyVisualAccess })
            decide(undefined)
            invalidatePlan(id)
          }} />}
        {reply && <ReviewDecision reply={reply} value={reviewed} vote={vote} keep={retain} current={clip}
          past={history?.asset.clip} held={withheld || blocked.has(cardId)} />}
        {reviewed && memory && memory.hypotheses.filter(h => h.evidence.some(e => e.ref === 'video:' + clip.id)).map(h =>
          <Label key={h.cardId}>同条件记录 · {h.claim}：{h.status === 'supported' ?
            '多次支持，仍非定论' : h.status === 'rejected' ? '已放下' : '待验证'}（截至上次保存）</Label>)}
        {ready && canPlan && !withheld && !previewOnly && (!reply?.review.observation.historyFinding || history) &&
          !blocked.has(cardId) && !excluded && !visualReviewGate(clip, cardId).length && (
          !retain ? <Label>先保留这拍，再拟计划。</Label> :
          !reply || reviewed?.observation === 'confirmed'
            ? <Button title={reply ? '加入下次计划' : '按技术卡拟一组'} onPress={() => plan(asset)} />
            : <Label>先核对画面，再选择是否加入下次计划。</Label>
        )}
      </>}
      {old && <>
        {removing && <Label size={15}>点顶部「保存」后删除画面、骨架、备注和相关复核、计划。保留球记和实测结果。</Label>}
        <Button destructive={!removing} title={removing ? '保留这拍' : '删除这拍'}
          onPress={() => { remove(!removing); reset() }} />
      </>}
    </Group>
  )
}

export function TrainingReview({ ref, scope, row, visible, fresh, run, detach, addStamp, nextShot, updateFresh }: {
  ref: Ref<ReviewForm>; scope: ReviewScope; row: Training; visible: boolean; fresh?: FreshShot
  run?: string; detach: () => void; addStamp: (stamp: string) => void; nextShot: () => void
  updateFresh: (next: FreshShot) => void
}) {
  const source = scope.records.find(r => r.trainingId === row.id)
  const [expected] = useState(source?.sourceRevision ?? 0)
  const [editing, propose] = useState<{ plan: TrainingPlan; shot?: Episode }>()
  const [pending, adopt] = useState<{ plan: TrainingPlan | null; baseline?: Baseline | null; shot?: Episode }>()
  const [queued, queue] = useState<DraftShot[]>([])
  const stroke = fresh?.stroke
  const saved = recordShots(source)
  const full = saved.length + queued.length >= maxTrainingShots
  const duplicate = fresh && (saved.some(s => sameCapture(s.episode, fresh.draft)) ||
    queued.some(s => sameCapture(s.fresh.draft, fresh.draft)))
  const open = fresh && stroke && !duplicate ? { fresh, stroke } : undefined
  const slots: { id: string; stroke: VideoStroke; fresh?: FreshShot; source?: VisualRecord; queued: boolean }[] = [
    ...saved.map(s => ({ id: s.episode.id, stroke: s.episode.stroke, source: { ...source!, ...shotFields([s]) }, queued: false })),
    ...queued.map(s => ({ ...s, id: s.fresh.id, queued: true })),
    ...(open ? [{ ...open, id: open.fresh.id, queued: false }] : []),
  ]
  const handles = useRef(new Map<string, ShotHandle>())
  const result = useRef<CollectResult>(null)
  const task = relatedTask(scope.records, source, run)
  const stale = expected !== (source?.sourceRevision ?? 0)
  const invalidatePlan = useCallback((id: string) => {
    propose(prev => prev?.shot?.id === id ? undefined : prev)
    adopt(prev => prev?.shot?.id === id ? undefined : prev)
  }, [])
  useEffect(() => {
    const gone = (id: string) => id !== fresh?.id && !queued.some(s => s.fresh.id === id) &&
      !recordShots(source).some(s => s.episode.id === id)
    propose(prev => prev?.shot && gone(prev.shot.id) ? undefined : prev)
    adopt(prev => prev?.shot && gone(prev.shot.id) ? undefined : prev)
  }, [fresh?.id, queued, source])
  useImperativeHandle(ref, () => ({
    async verify() {
      await Promise.all([...handles.current.values()].map(s => s.verify()))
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
      if (fresh?.keep && !stroke) throw new ShotChoiceError('请先选这拍的动作，或取消留关键帧。')
      if (fresh?.keep && duplicate) throw new ShotChoiceError('这段画面已经选过，请换到另一拍或取消留帧。')
      if (fresh?.keep && full) throw new ShotChoiceError(`每次训练最多留 ${maxTrainingShots} 拍，请先移除不需要的画面。`)
      const shots: ShotEdit[] = []
      for (const slot of slots) {
        const form = handles.current.get(slot.id)
        if (!form) throw new VisualEditError('画面已变化，请重新核对。')
        const patch = form.collect()
        if (patch) shots.push(patch)
      }
      const finish = result.current?.collect()
      if (pending?.plan && !recentOn(row.date, scope.today)) throw new VisualEditError('请在近期的训练中另建计划。')
      if (pending?.plan && blockedPlan(scope, pending.plan)) throw new VisualEditError('这组练法已被排除，请移除计划。')
      if (!pending && !finish && !shots.length) return
      return { expected, ...(shots.length && { shots }), ...(pending && { plan: pending.plan, baseline: pending.baseline }), finish }
    },
  }))
  if (stale || (run && !task)) return <Label>计划或画面已变化，请重新打开这篇记录。</Label>
  const canPlan = !source?.plan && !pending && !editing && recentOn(row.date, scope.today)
  return (
    <>
      {task && <Retest key={task.plan.id} ref={result} task={task} scope={scope}
        detach={run ? detach : undefined} again={canPlan ? plan => propose({ plan }) : undefined} />}
      {source?.outcome && !task && <Label>本次 · {outcomeSummary(source.outcome)}。原计划已移除，结果不再用于比较。</Label>}
      {fresh && <Group plain contentStyle={{ paddingVertical: 6, gap: 4 }}>
        <CourtText strong>{fresh.keep && !stroke ? '选动作后随球记留帧' : '这拍是什么动作？'}</CourtText>
        <View style={[styles.row, { gap: 4 }]}>
          {videoStroke.options.map(k =>
            <CourtButton key={k} title={strokeLabels[k]} label={`这拍是${strokeLabels[k]}`} active={stroke === k}
              style={{ flexGrow: 1 }} onPress={() => {
                invalidatePlan(fresh.id)
                // Reclassifying a stroke must not silently transfer its local
                // retention choice, notes or model review to a different one.
                updateFresh(stroke ? { id: fresh.id, draft: fresh.draft, stroke: stroke === k ? undefined : k } :
                  { ...fresh, stroke: k })
              }} />)}
        </View>
        {fresh.keep && stroke && (fresh.details?.feeling || fresh.details?.coachNote) &&
          <CourtText size={14}>换动作会清除这拍的备注并重置留帧选择。</CourtText>}
        {duplicate && <Label>这段画面已经选过，请换到另一拍。</Label>}
      </Group>}
      {!!queued.length && <Label>{queued.length} 拍待保存</Label>}
      {!fresh && saved.length > 1 && <SectionTitle>回放 · {saved.length} 拍</SectionTitle>}
      {(open ? [slots.at(-1)!, ...slots.slice(0, -1)] : slots).map(slot => (
        <ShotReview key={`${slot.id}:${slot.stroke}`} ref={form => {
          if (form) handles.current.set(slot.id, form)
          else handles.current.delete(slot.id)
        }} {...slot} {...{ scope, row, visible, canPlan, invalidatePlan, addStamp, full }}
          multiple={slots.length > 1}
          updateFresh={shot => slot.queued
            ? queue(list => list.map(s => s.fresh.id === shot.id ? { ...s, fresh: shot } : s))
            : updateFresh(shot)}
          enqueue={() => {
            if (!open || full) return
            queue([...queued, open])
            nextShot()
          }}
          discard={() => {
            invalidatePlan(slot.id)
            queue(queued.filter(s => s.fresh.id !== slot.id))
          }}
          propose={(plan, shot) => propose({ plan, shot })} />
      ))}
      {editing ? <PlanComposer original={editing.plan} scope={scope}
        episode={editing.shot ?? planShot(source)?.episode}
        previous={pending ? pending.baseline ?? undefined : source?.baseline} cancel={() => propose(undefined)}
        accept={(plan, baseline) => { adopt({ plan, baseline: baseline ?? null, shot: editing.shot }); propose(undefined) }} /> :
        <ChosenPlan source={source} pending={pending?.plan} scope={scope} revise={plan => propose({ plan, shot: pending?.shot })}
          remove={() => adopt(source?.plan ? { plan: null } : undefined)} />}
      {pending?.plan === null && <Label>点顶部「保存」后移除这份计划。</Label>}
    </>
  )
}
