import type { ExternalTrainingFact, Training } from './training.ts'

export type Turn = {
  type: 'coach'
  id: string
  date: string
  text: string
  topic?: string
  reply: string
  previous?: string
  lesson?: { id: string; cue: string; guess: string; how: string; check: string; card: string }
  result?: '有帮助' | '没帮助' | '还不确定' | '没做'
  respondedOn?: string
  correctedOn?: string
  limited?: boolean
  reflection?: string
  evidence?: string
  feedback?: { result?: string; rejected?: boolean }
  rejected?: boolean
  question?: string
}
export type Profile = {
  type: 'profile'
  id: 'profile'
  goal: string
  ntrp?: string
  years?: string
  hand?: '左手' | '右手'
  backhand?: '单反' | '双反'
  hasCoach?: boolean
  coachNote?: string
  // Legacy-only input retained so existing local profiles and coach regression behavior keep working.
  condition?: string
}
export type Entry = Training | Turn | Profile | ExternalTrainingFact

export type ExplicitFacts = Omit<Profile, 'condition' | 'type' | 'id'>
export type VideoObservation = { source: 'video'; id: string; at: string; detail: string }
export type Observation =
  | VideoObservation
  | { source: 'training'; id: string; at: string; detail: string }
  | { source: 'external-training'; id: string; at: string; detail: ExternalTrainingFact }

// An assessment is a separate judgement about an existing observation and a
// specific coaching claim. A missing source or deleted turn cannot count.
export type Assessment = {
  turnId: string
  source: Observation['source']
  observationId: string
  kind: 'support' | 'counter'
}

export type Evidence = {
  ref: string
  at: string
  kind: 'report' | 'support' | 'counter' | 'ineffective' | 'correction'
}
export type Hypothesis = {
  claim: string
  evidence: Evidence[]
  createdAt: string
  updatedAt: string
  confidence: number
  status: 'candidate' | 'supported' | 'rejected'
}

// A score for prioritizing experiments, never a probability of diagnosis.
// Only independent observations explicitly assessed as support can promote a cause.
export function revise(claim: string, input: readonly Evidence[]): Hypothesis {
  const byRef = new Map<string, Evidence>()
  for (const item of input) {
    if (!item.ref.trim() || !Number.isFinite(Date.parse(item.at))) throw Error('Invalid evidence')
    const prev = byRef.get(item.ref)
    if (
      !prev ||
      item.kind === 'correction' ||
      (prev.kind !== 'correction' && Date.parse(item.at) >= Date.parse(prev.at))
    )
      byRef.set(item.ref, item)
  }
  const evidence = [...byRef.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  if (!claim.trim() || !evidence.length) throw Error('Missing claim or evidence')
  const count = (k: Evidence['kind']) => evidence.filter((e) => e.kind === k).length
  const support = count('support')
  const counter = count('counter')
  const rejected = count('correction') > 0 || (counter >= 2 && counter >= support)
  const score = 40 + 20 * support - 30 * counter - 10 * count('ineffective')
  return {
    claim,
    evidence,
    createdAt: evidence[0].at,
    updatedAt: evidence[evidence.length - 1].at,
    confidence: rejected ? 0 : Math.max(5, Math.min(95, score)) / 100,
    status: rejected ? 'rejected' : score >= 75 ? 'supported' : 'candidate',
  }
}

export function practiceContext(text: string, limited = false) {
  if (limited) return 'off-court'
  if (/慢球|慢速|喂球/.test(text)) return 'slow'
  if (/快球|快速/.test(text)) return 'fast'
  if (/二发|双误/.test(text)) return 'second-serve'
  return 'general'
}
type Method = { topic: string; context: string; lessonId: string; cue: string }
export type InterventionResponse = Method & {
  ref: string
  at: string
  executed: boolean | undefined
  result?: Turn['result']
  reflection?: string
}
export type StrategyMemory = Method & { refs: string[]; updatedAt: string }
export type PersonalModel = {
  facts?: ExplicitFacts
  observations: Observation[]
  hypotheses: (Hypothesis & Method)[]
  responses: InterventionResponse[]
  strategies: StrategyMemory[]
}

function validDay(value?: string): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value)
  )
}

// Rebuild from one owner's visible snapshots. Deletion, edits and undo automatically
// withdraw their evidence. Neither scores nor strategy copies enter the sync queue.
export function personalModel(
  entries: readonly Entry[],
  video: readonly VideoObservation[] = [],
  assessments: readonly Assessment[] = [],
): PersonalModel {
  const model: PersonalModel = { observations: [], hypotheses: [], responses: [], strategies: [] }
  const groups = new Map<
    string,
    { method: Method; claim: string; evidence: Evidence[]; trials: InterventionResponse[] }
  >()
  const snapshots = new Map(entries.map((e) => [e.id, e]))
  const corrections = new Map<string, Turn>()
  for (const item of snapshots.values()) {
    if ('type' in item && item.type === 'coach' && item.previous && item.feedback)
      corrections.set(item.previous, item)
  }
  for (const e of snapshots.values()) {
    if ('blocks' in e) {
      model.observations.push({ source: 'training', id: e.id, at: e.date, detail: e.rawText ?? e.text })
    } else if (e.type === 'external-training') {
      model.observations.push({ source: e.type, id: e.id, at: e.startedAt, detail: { ...e } })
    } else if (e.type === 'profile') {
      const { ntrp, years, hand, backhand, goal, hasCoach, coachNote } = e
      model.facts = {
        ntrp,
        years,
        hand,
        backhand,
        goal,
        hasCoach,
        coachNote: hasCoach ? coachNote : undefined,
      }
    } else if (e.lesson && e.topic && e.lesson.guess.trim() && validDay(e.date)) {
      const method = {
        topic: e.topic,
        context: practiceContext(e.text, e.limited),
        lessonId: e.lesson.id,
        cue: e.lesson.cue,
      }
      const key = JSON.stringify([method, e.lesson.guess, e.lesson.how, e.lesson.check])
      const group = groups.get(key) ?? {
        method,
        claim: e.lesson.guess,
        evidence: [] as Evidence[],
        trials: [] as InterventionResponse[],
      }
      groups.set(key, group)
      const at = validDay(e.respondedOn) ? e.respondedOn : e.date
      const executed =
        e.result === '没做' ? false : e.result === '有帮助' || e.result === '没帮助' ? true : undefined
      const response = { ...method, ref: e.id, at, executed, result: e.result, reflection: e.reflection }
      model.responses.push(response)
      group.trials.push(response)
      group.evidence.push({ ref: 'turn:' + e.id, at: e.date, kind: 'report' })
      const training = e.evidence && snapshots.get(e.evidence)
      if (training && 'blocks' in training && validDay(training.date))
        group.evidence.push({ ref: 'note:' + training.id, at: training.date, kind: 'report' })
      // A free-text correction can veto an old guess. Positive inference never earns a win.
      const followUp = corrections.get(e.id)
      if (followUp && validDay(followUp.date)) {
        if (e.rejected === undefined && followUp.feedback?.rejected)
          group.evidence.push({ ref: 'correction:' + followUp.id, at: followUp.date, kind: 'correction' })
        if (!e.result && followUp.feedback?.result === '没帮助') {
          group.evidence.push({ ref: 'response:' + followUp.id, at: followUp.date, kind: 'ineffective' })
          group.trials.push({
            ...response,
            at: followUp.date,
            ref: followUp.id,
            result: '没帮助',
            executed: true,
          })
        }
      }
      if (e.rejected)
        group.evidence.push({
          ref: 'correction:' + e.id,
          at: validDay(e.correctedOn) ? e.correctedOn : e.date,
          kind: 'correction',
        })
      if (e.result === '没帮助') group.evidence.push({ ref: 'response:' + e.id, at, kind: 'ineffective' })
    }
  }
  model.observations.push(...video)
  const observations = new Map(model.observations.map((o) => [o.source + ':' + o.id, o]))
  const byTurn = new Map<string, Evidence[]>()
  for (const a of assessments) {
    const ref = a.source + ':' + a.observationId
    const observation = observations.get(ref)
    if (!observation || !Number.isFinite(Date.parse(observation.at))) continue
    const evidence = byTurn.get(a.turnId) ?? []
    evidence.push({ ref, at: observation.at, kind: a.kind })
    byTurn.set(a.turnId, evidence)
  }
  for (const { method, claim, evidence, trials } of groups.values()) {
    for (const item of evidence.slice()) {
      if (item.ref.startsWith('turn:')) evidence.push(...(byTurn.get(item.ref.slice(5)) ?? []))
    }
    const hypothesis = revise(claim, evidence)
    model.hypotheses.push({ ...method, ...hypothesis })
    if (hypothesis.status === 'rejected') continue
    const wins = new Map<string, string>()
    // Negative feedback wins ties when the historical record has only a date.
    trials.sort(
      (a, b) => a.at.localeCompare(b.at) || Number(a.result === '没帮助') - Number(b.result === '没帮助'),
    )
    for (const trial of trials) {
      if (trial.result === '没帮助') wins.clear()
      if (trial.result === '有帮助') wins.set(trial.at, trial.ref)
    }
    if (wins.size >= 2)
      model.strategies.push({ ...method, refs: [...wins.values()], updatedAt: [...wins.keys()].at(-1)! })
  }
  model.strategies.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return model
}
