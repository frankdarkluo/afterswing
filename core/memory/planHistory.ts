import { decline, noRetention, safety } from '../feedback/intent.mjs'
import { recentOn } from '../feedback/context.mjs'
import { helpfulDays } from '../feedback/strategy.ts'
import { focusByName, focusFor, tagFor } from '../coaching/planCatalog.ts'
import { validInstruction, type ExercisePlan, type PackSettings, type PlanItem, type SavedPlan } from '../coaching/planExchange.ts'
import { selectedNoteTypes } from '../coaching/planText.ts'
import { availableRuns, linkedVolume, personalRating, runSummary, serveFor, type PlanRun, type RunItem } from '../training/planRuns.ts'
import { actualSituation, type Training } from '../training/training.ts'
import { withholdFromPack, withholdRun } from './planContext.ts'

type Scope = Pick<PackSettings, 'cardId' | 'situation' | 'notes'>
type Result = NonNullable<NonNullable<SavedPlan['legacy']>['outcome']>
type Retest = {
  date: string; minutes: number; plan: ExercisePlan; text: string; dose?: number | string
  feedback?: Result['userFeedback']; hidden: boolean; linked?: boolean; legacy?: SavedPlan['legacy']; item?: RunItem
}

function oldResult(result: Result, unit: string) {
  const { date, attempts, successfulAttempts, userFeedback } = result
  const count = attempts === undefined ? '' : successfulAttempts === undefined ?
    `实际 ${attempts} ${unit}` : `原标准达标 ${successfulAttempts}/${attempts} ${unit}`
  return [date, count, userFeedback].filter(Boolean).join(' · ')
}

function sameMethod(a: ExercisePlan, b: ExercisePlan) {
  const clean = (s: string) => s.replace(/\s+/g, '').replace(/[。.!！]+$/, '')
  return a.focus === b.focus && clean(a.instruction) === clean(b.instruction)
}

// A number is a total, not proof of a set breakdown. Only a direct “练过没数”
// is a no-count trial: on a link, “练过” says nothing about the journal's dose.
function actualDose(row: Training, run: PlanRun, item: RunItem) {
  if (!item.situation) return
  if (!run.linked) return item.status === '练过' ? '未数' : item.sets ? `${item.sets}×${item.reps}` : item.actual
  const tag = tagFor(item.focus)
  if (!tag) return
  const category = tag.split('.')[0], serve = serveFor(item.focus)
  const numbered = serve === '一发' || serve === '二发'
  // A link has no per-item offsets. Don't assign the same group to two drills.
  if (run.items.some(other => other !== item && other.status !== '跳过' &&
    (!other.situation || other.situation === item.situation) && focusByName(other.focus).id.startsWith(category + '-') &&
    (!tagFor(other.focus) || tagFor(other.focus) === tag && serveFor(other.focus) === serve))) return
  const groups = [...row.blocks, ...row.practiced ?? []].filter(b => {
    if (b.category !== category || b.tag && b.tag !== tag ||
      numbered && b.serve && b.serve !== '未区分' && b.serve !== serve) return false
    const situation = actualSituation(row, b)
    return !situation || situation === item.situation
  })
  const [first] = groups
  if (!first || groups.some(b => actualSituation(row, b) !== item.situation ||
      (numbered ? b.serve !== serve : b.tag !== tag))) return
  const { unit } = focusByName(item.focus)
  if (!('balls' in first)) return groups.length === 1 && first.unit === unit ? first.amount : undefined
  if (unit !== '球') return
  if (groups.length === 1) return first.balls
  // Serve sample splits and heterogeneous groups do not establish a set shape.
  if (!serve && groups.every(b => 'balls' in b && b.hits === undefined && b.balls === first.balls))
    return `${groups.length}×${first.balls}`
}

function sameTrial(a: Retest, b: Retest) {
  return a.minutes === b.minutes && sameMethod(a.plan, b.plan) &&
    a.legacy?.plan.cue === b.legacy?.plan.cue && a.legacy?.plan.successCriteria === b.legacy?.plan.successCriteria &&
    a.legacy?.plan.verificationMethod === b.legacy?.plan.verificationMethod &&
    a.plan.reps === b.plan.reps && a.plan.sets === b.plan.sets && a.dose !== undefined && a.dose === b.dose
}

function previousWin(rows: Retest[], like: Retest, cutoff: string) {
  const wins = rows.filter(t => t.feedback === '有帮助' && sameTrial(t, like))
  const day = helpfulDays(wins.map(t => t.date), cutoff).at(-2)
  return day ? wins.find(t => t.date === day) : undefined
}

function lastLoss(rows: Retest[], plan: ExercisePlan) {
  return rows.find(t => t.feedback === '没帮助' && sameMethod(t.plan, plan))
}

// Changing a dose cannot evade a veto. Recovery needs the *failed* trial's
// conditions, not two recent successes at an easier dose or in another drill.
function held(rows: Retest[], plan: ExercisePlan) {
  const loss = lastLoss(rows, plan)
  if (loss && !previousWin(rows, loss, loss.date)) return loss
}

export function planHistory(target: Scope, plans: readonly SavedPlan[], today: string, candidate?: ExercisePlan,
  sessions: readonly Training[] = []) {
  const { label, unit } = focusFor(target.cardId)
  const includeVotes = selectedNoteTypes(target.notes).includes('个人感受')
  const matches = (item: PlanItem) => item.focus === label && item.situation === target.situation
  const rows = plans.filter(p => p.date <= today && p.items.some(item => item.focus === label))
  const byId = new Map(sessions.map(s => [s.id, s]))
  const all: Retest[] = []
  for (const row of rows) {
    const { minutes, legacy } = row
    const runs = availableRuns(row, sessions, today)
    row.items.forEach(({ situation, ...plan }, index) => {
      if (plan.focus !== label) return
      const hidden = !validInstruction(plan.instruction) || withholdFromPack(plan.instruction) ||
        !!legacy && [legacy.plan.cue, legacy.plan.verificationMethod, legacy.plan.successCriteria, legacy.nextCheck ?? ''].some(withholdFromPack)
      const old = legacy?.outcome
      if (old && target.situation === situation && old.userFeedback !== '没做' && old.date <= today) {
        // Historical "successful attempts" were recorded against an arbitrary old target.
        const volume = old.attempts ? ` · 实际 ${old.attempts} ${unit}` : ''
        const vote = includeVotes && old.userFeedback ? ` · ${old.userFeedback}` : ''
        all.push({ date: old.date, minutes, plan, legacy, hidden, feedback: old.userFeedback, dose: old.attempts ?? '未数',
          text: `${old.date} · ${label}（${situation}）${volume}${vote}` })
      }
      for (const run of runs) {
        const item = run.items[index]
        if (item.status === '跳过' || (item.situation ?? situation) !== target.situation) continue
        const session = byId.get(run.trainingId)!
        const privateRun = withholdRun(session, row, run, index)
        // A missing actual situation is not a successful test of the target.
        const rating = personalRating(item)
        const feedback = !item.situation && rating === '有帮助' ? undefined : rating
        all.push({ date: run.date, minutes, plan, legacy, item, feedback, linked: run.linked, dose: actualDose(session, run, item),
          hidden: hidden || privateRun, text: `${run.date} · ${runSummary(item, run.linked)}${item.situation ? '' : '（实际情境未记）'}` })
      }
    })
  }
  const newest = (a: Retest, b: Retest) =>
    b.date.localeCompare(a.date) || Number(b.feedback === '没帮助') - Number(a.feedback === '没帮助')
  // Only the shared projection expires. Keep the complete, valid local
  // history for holds; a private vote cannot even reorder same-day samples.
  const recent = all.filter(t => recentOn(t.date, today))
  const trials = recent.filter(t => !t.hidden && (t.item || includeVotes || t.legacy?.outcome?.attempts))
    .map(t => includeVotes ? t : { ...t, feedback: undefined }).sort(newest)
  all.sort(newest)
  const latest = trials[0]
  const veto = (plan: ExercisePlan) => held(trials, plan)
  const retired = (plan: ExercisePlan) => !!held(all, plan)
  const loss = latest && veto(latest.plan)
  const secondDay = latest?.feedback === '有帮助' && !loss
    ? previousWin(trials, latest, lastLoss(trials, latest.plan)?.date ?? '') : undefined
  // Keep the actual reason for a decision even if several more recent rows
  // contain only uncounted practice. Frame and training keys stay on device.
  const key = [candidate && veto(candidate), loss, latest, secondDay].filter((t): t is Retest => !!t)
  const selected = [...new Set([...key, ...trials])].slice(0, 3)
  // A private run must not reappear via its ordinary diary block either.
  // An existing journal is the sole authority on numbers. Linking an
  // exercise adds context and feedback but must not hide or replace its stats.
  const represented = [...selected.filter(t => !t.linked), ...recent.filter(t => t.hidden)]
  const representedItems = new Set(represented.flatMap(t => t.item ? [t.item] : []))
  const evidence = selected.map(t => {
    const vote = includeVotes && t.item?.feedback ? ` · 本人评价：${t.item.feedback}` : ''
    const method = t.feedback === '没帮助' && veto(t.plan) === t ? ` · 不再重复「${t.plan.instruction}」`
      : vote ? ` · 练法「${t.plan.instruction}」` : ''
    return { type: t.linked ? '关联' : !t.item && !t.legacy?.outcome?.attempts ? '反馈' : '训练', text: t.text + vote + method }
  })
  const last = rows.find(p => p.items.some(matches))
  const old = last?.legacy?.outcome && last.legacy.outcome.date <= today ? last.legacy.outcome : undefined
  if (last && recentOn(last.date, today) && !last.runs?.length && (!old || old.userFeedback === '没做') &&
      !last.items.some(p => withholdFromPack(p.instruction))) {
    evidence.push({ type: '计划', text: `${last.date} · ${label} · 已采纳，${old ? '没做' : '未反馈'}` })
  }
  const mode = !latest ? 'first' : loss ? 'change' : secondDay ? 'uncued' : latest.feedback === '有帮助' ? 'retry' : 'practice'
  const privateVeto = (plan: ExercisePlan) => retired(plan) && !veto(plan)
  const previous = latest && { date: latest.date, minutes: latest.minutes, plan: latest.plan, feedback: latest.feedback,
    note: includeVotes && latest.item?.noteType === '个人感受' ? latest.item.note : undefined }
  function localLoss(plan: ExercisePlan) {
    const loss = held(all, plan)
    if (!loss || loss.hidden || !includeVotes) return
    const note = loss.item?.noteType === '个人感受' && recentOn(loss.date, today) ? loss.item.note : undefined
    return { date: loss.date, note }
  }
  return { evidence, representedItems, mode, retired, privateVeto, previous,
    lastLoss: (plan: ExercisePlan) => lastLoss(all, plan)?.date, localLoss }
}

export function isRetired(item: PlanItem, plans: readonly SavedPlan[], today: string, sessions?: readonly Training[]) {
  return planHistory({ cardId: focusByName(item.focus).id, situation: item.situation }, plans, today, undefined, sessions).retired(item)
}

export function isPlanLookup(question: string) {
  const q = question.replace(/\s/g, '')
  return /^(?:帮我查(?:一下)?|看看|查看)?我?(?:上次|最近|上一份)?(?:从|的)?(?:ChatGPT|Claude|外部AI|AI)?(?:里)?(?:带回|导入|拿回|粘回)(?:来|过)?的?(?:训练)?计划(?:是(?:什么|哪一份)|是什么内容|练了没|有用吗|效果如何|怎么样|的?反馈(?:怎么样)?)?[？?。]*$/i.test(q) &&
    !decline.test(q) && !noRetention(q) && !safety(q)
}

// A narrow, on-device lookup. Do not inject an imported chat into ordinary
// turns, or present a previous goal as something the player actually did.
export function returnedPlanReply(plans: readonly SavedPlan[] | undefined, question: string, today: string,
  sessions: readonly Training[] = []) {
  if (!isPlanLookup(question)) return
  if (!plans) return '没有查阅计划。可以点「安排训练」查看已采纳的计划。'
  const item = plans.find(p => p.source === 'external' && p.date <= today)
  if (!item) return '还没有在本机采纳过带回的计划。'
  const source = /ChatGPT|Claude/i.test(question) ? '本机没记录是哪家 AI，以下是最近带回的计划。' : ''
  const list = item.items.map(p => `${p.focus}（${p.situation}）${p.sets} 组 × ${p.reps} ${focusByName(p.focus).unit}`)
  const run = availableRuns(item, sessions, today)[0]
  const old = item.legacy?.outcome
  const detail = run?.linked ? linkedVolume(sessions.find(s => s.id === run.trainingId)!) : undefined
  const recorded = run?.items.map(r => [runSummary(r, run.linked), r.feedback && `本人评价：${r.feedback}`].filter(Boolean).join(' · '))
  const actual = run && recorded ? `最近一次记录（${run.date}）：${[...recorded, detail].filter(Boolean).join('；')}。`
    : old && old.date <= today ? `本人反馈：${oldResult(old, focusByName(item.items[0].focus).unit)}。`
    : '还没有可核对的反馈，不知道是否练过。'
  return `${source}${item.date} 采纳的计划：${list.join('；')}。\n${actual}`
}
