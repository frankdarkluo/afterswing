import { localDay, playFrequencies, practiceContext } from '../feedback/context.mjs'
import { acceptsCorrection } from '../feedback/intent.mjs'
import { methodKey, strategy, type Method, type Trial } from '../feedback/strategy.ts'
import type { ExternalTrainingFact, Training } from '../training/training.ts'
export { methodKey, withdrawnMethods } from '../feedback/strategy.ts'
export { playFrequencies, practiceContext, practiceTags } from '../feedback/context.mjs'

export type Turn = {
  type: 'coach'
  // A deliberately saved public exercise and rating, not a model transcript.
  source?: 'card-feedback'
  id: string
  date: string
  text: string
  topic?: string
  reply: string
  previous?: string
  reference?: { id: string; practice: boolean; backhandDemo?: true; offerContext?: string }
  lesson?: { id: string; cue: string; guess: string; how: string; check: string; card: string }
  result?: '有帮助' | '没帮助' | '还不确定' | '没做'
  respondedOn?: string
  correctedOn?: string
  limited?: boolean
  reflection?: string
  evidence?: string
  feedback?: { result?: string; rejected?: boolean; paused?: boolean }
  rejected?: boolean
  question?: string
  assessments?: Assessment[]
  revisions?: StrategyRevision[]
}
export type Profile = {
  type: 'profile'
  id: 'profile'
  goal: string
  ntrp?: string
  years?: string
  hand?: '左手' | '右手'
  backhand?: '单反' | '双反'
  frequency?: (typeof playFrequencies)[number]
  hasCoach?: boolean
  coachNote?: string
  // Legacy-only input retained so existing local profiles and coach regression behavior keep working.
  condition?: string
}
export type Entry = Training | Turn | Profile | ExternalTrainingFact

export type ExplicitFacts = Omit<Profile, 'condition' | 'type' | 'id'>
type Provenance = { id: string; sourceRecordId: string; at: string }
export type Observation = Provenance &
  (
    | { source: 'training' | 'video'; detail: string }
    | { source: 'external-training'; detail: ExternalTrainingFact }
  )
export type Assessment = {
  source: Observation['source']
  observationId: string
  reviewedBy: 'user' | 'coach'
  kind: 'support' | 'counter'
}
export const correctionReasons = ['暂时不适用', '现在相反', '这条判断本来就不对'] as const
export type StrategyRevision = {
  id: string
  at: string
  via: '不准确' | '已经变了'
  reason: (typeof correctionReasons)[number]
  refs: string[]
}
export type Evidence = {
  ref: string
  at: string
  kind: 'report' | 'support' | 'counter' | 'ineffective' | 'correction'
  // Legacy vetoes still count, but their source day isn't a known correction date.
  undated?: true
  // Correlated observations of one workout only get a single vote.
  unit?: string
  reviewedBy?: Assessment['reviewedBy']
}
export type Hypothesis = {
  claim: string
  evidence: Evidence[]
  createdAt: string
  updatedAt: string
  score: number
  confidence: number
  status: 'open' | 'supported' | 'rejected'
}
const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)
export function validDay(value?: string): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value)
  )
}

// Normalize the timestamp order independently of the system timezone.
function instant(value: string) {
  if (validDay(value)) return Date.parse(value)
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return NaN
  return Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(value) ? value : value + 'Z')
}
const weight = { report: 0, support: 1, ineffective: 2, counter: 3, correction: 4 }
function evidenceOrder(a: Evidence, b: Evidence) {
  return (
    instant(a.at) - instant(b.at) ||
    weight[a.kind] - weight[b.kind] ||
    compare(a.ref, b.ref) ||
    compare(a.reviewedBy ?? '', b.reviewedBy ?? '') ||
    compare(a.unit ?? '', b.unit ?? '')
  )
}

// The score ranks experiments. It is not the probability of a diagnosis.
export function revise(claim: string, input: readonly Evidence[]): Hypothesis {
  if (!claim.trim() || !input.length) throw Error('Missing claim or evidence')
  const byRef = new Map<string, Evidence>()
  for (const item of input) {
    if (!item.ref.trim() || !Number.isFinite(instant(item.at))) throw Error('Invalid evidence')
    const old = byRef.get(item.ref)
    if (
      !old ||
      (old.kind !== 'correction' && item.kind === 'correction') ||
      ((old.kind === 'correction') === (item.kind === 'correction') && evidenceOrder(old, item) < 0)
    )
      byRef.set(item.ref, { ...item })
  }
  const evidence = [...byRef.values()].sort(evidenceOrder)
  const votes = new Map<string, 'support' | 'counter'>()
  const failed = new Set<string>()
  for (const e of evidence) {
    const unit = e.unit ?? e.ref
    if (e.kind === 'ineffective') failed.add(unit)
    if (e.kind === 'counter' || (e.kind === 'support' && !votes.has(unit))) votes.set(unit, e.kind)
  }
  const support = [...votes.values()].filter((v) => v === 'support').length
  const counter = votes.size - support
  const veto = evidence.some((e) => e.kind === 'correction')
  const score = veto ? 0 : Math.max(5, Math.min(95, 40 + 20 * support - 30 * counter - 10 * failed.size))
  return {
    claim,
    evidence,
    createdAt: evidence[0].at,
    updatedAt: evidence.at(-1)!.at,
    score,
    confidence: score / 100,
    status: veto || (counter >= 2 && counter >= support) ? 'rejected' : score >= 75 ? 'supported' : 'open',
  }
}

export type InterventionResponse = Method & {
  ref: string
  trainingId?: string
  rawContext: string
  at: string
  feedbackDay?: string
  executed: boolean | undefined
  result: '有帮助' | '没帮助' | '还不确定' | '未知'
  reflection?: string
}
export type StrategyMemory = Method & { refs: string[]; updatedAt: string }
export type RevisionHistory = Method &
  StrategyRevision & { status: 'rejected' | 'superseded'; sourceRecordId: string }
export type PersonalModel = {
  facts?: ExplicitFacts
  observations: Observation[]
  hypotheses: (Hypothesis & Method)[]
  responses: InterventionResponse[]
  strategies: StrategyMemory[]
  history: RevisionHistory[]
}

// The replica already hides tombstones. Snapshot replay also accepts explicit
// deletions for import/tests. Only repeated IDs depend on input order.
type Snapshot = Entry | { id: string; deleted: true }
function canonical(entries: readonly Snapshot[]) {
  const live = new Map<string, Entry>()
  for (const row of entries) {
    if ('deleted' in row && row.deleted) live.delete(row.id)
    else if (!('deleted' in row)) live.set(row.id, row)
  }
  return [...live.values()].sort((a, b) => compare(a.id, b.id))
}

// Project after resolving edits/deletions, before counting votes. Never save this view over a source record.
export function throughDay<T extends Entry>(rows: readonly T[], today: string): T[] {
  return rows.filter((row) => {
    if (!('type' in row) || row.type === 'coach') return !row.date || row.date <= today
    if (row.type !== 'external-training') return true
    const at = row.startedAt
    return (validDay(at) ? at : localDay(new Date(instant(at)))) <= today
  }).map((row) => {
    if (!('type' in row) || row.type !== 'coach') return row
    const { respondedOn, correctedOn, revisions } = row
    if (respondedOn && respondedOn > today && validDay(respondedOn))
      row = { ...row, result: undefined, respondedOn: undefined, reflection: undefined }
    if (correctedOn && correctedOn > today && validDay(correctedOn))
      row = { ...row, rejected: undefined, correctedOn: undefined }
    if (Array.isArray(revisions) && revisions.some((r) => r?.at > today))
      row = { ...row, revisions: revisions.filter((r) => r?.at <= today) }
    return row
  })
}

function observe(rows: Entry[], training: Map<string, Training>): Observation[] {
  const observations: Observation[] = []
  for (const row of rows) {
    const sourceRecordId = row.id
    if ('blocks' in row) {
      observations.push({
        id: row.id,
        sourceRecordId,
        source: 'training',
        at: row.date,
        detail: row.rawText ?? row.text,
      })
      // Only existing, user-marked video moments. Never infer motion from text.
      const marks = new Map<string, string>()
      for (const line of row.text.split('\n')) {
        const match = /^视频 · (\d+(?:\.\d+)?) 秒(?:\s|$)/.exec(line)
        if (match) marks.set(match[1], line.trim())
      }
      for (const [time, detail] of marks)
        observations.push({ id: row.id + '@' + time, sourceRecordId, source: 'video', at: row.date, detail })
    } else if (row.type === 'external-training') {
      // JSON round-trips drop optional undefined keys. Never expose a stale link.
      const detail: ExternalTrainingFact = JSON.parse(JSON.stringify(row))
      if (
        detail.linkStatus !== 'linked' ||
        !detail.linkedTrainingId ||
        !training.has(detail.linkedTrainingId)
      ) {
        delete detail.linkedTrainingId
        if (detail.linkStatus === 'linked') detail.linkStatus = 'unlinked'
      }
      observations.push({ id: row.id, sourceRecordId, source: row.type, at: row.startedAt, detail })
    }
  }
  return observations
}

function assessed(turn: Turn, observations: Map<string, Observation>): Evidence[] {
  const result: Evidence[] = []
  if (!Array.isArray(turn.assessments)) return result
  for (const a of turn.assessments) {
    if (!a || !['user', 'coach'].includes(a.reviewedBy) || !['support', 'counter'].includes(a.kind)) continue
    const ref = a.source + ':' + a.observationId
    const o = observations.get(ref)
    if (!o || !Number.isFinite(instant(o.at))) continue
    const trainingId = o.source === 'external-training' ? o.detail.linkedTrainingId : o.sourceRecordId
    if (!trainingId || (o.source === 'external-training' && trainingId !== turn.evidence)) continue
    result.push({ ref, unit: 'training:' + trainingId, at: o.at, kind: a.kind, reviewedBy: a.reviewedBy })
  }
  return result
}

export function personalModel(entries: readonly Snapshot[], today = localDay()): PersonalModel {
  const rows = throughDay(canonical(entries), today)
  const training = new Map(rows.filter((r): r is Training => 'blocks' in r).map((t) => [t.id, t]))
  const observations = observe(rows, training)
  const byRef = new Map(observations.map((o) => [o.source + ':' + o.id, o]))
  const model: PersonalModel = { observations, hypotheses: [], responses: [], strategies: [], history: [] }
  const profile = rows.find((e): e is Profile => 'type' in e && e.type === 'profile')
  if (profile) {
    const { ntrp, years, hand, backhand, frequency, goal, hasCoach, coachNote } = profile
    model.facts = { ntrp, years, hand, backhand, frequency, goal, hasCoach, coachNote: hasCoach ? coachNote : undefined }
  }
  const turns = rows
    .filter((r): r is Turn => 'type' in r && r.type === 'coach' && validDay(r.date))
    .sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id))
  const corrections = new Map<string, Turn>()
  const failures = new Map<string, Turn>()
  const pauses = new Map<string, Turn>()
  for (const t of turns) {
    if (!t.previous) continue
    if (t.feedback?.rejected) corrections.set(t.previous, t)
    if (t.feedback?.paused) pauses.set(t.previous, t)
    if (t.feedback?.result === '没帮助') failures.set(t.previous, t)
  }
  const claims = new Map<string, { method: Method; claim: string; evidence: Evidence[] }>()
  const methods = new Map<string, Trial[]>()
  for (const t of turns) {
    if (!t.lesson || !t.topic) continue
    const { cue, how: drill, check, id: lessonId, guess } = t.lesson
    const method = {
      topic: t.topic,
      context: practiceContext(t.text, t.limited),
      lessonId,
      cue,
      drill,
      check,
    }
    const trainingId = t.evidence && training.has(t.evidence) ? t.evidence : undefined
    // Button choices take precedence. Unambiguous negative text on a later
    // turn can withdraw a preference, but text matching never earns a win.
    const failure = !t.result ? failures.get(t.id) : undefined
    const result = failure ? '没帮助' : t.result === '有帮助' || t.result === '没帮助' ? t.result : '未知'
    const feedbackDay = failure?.date ?? (validDay(t.respondedOn) ? t.respondedOn : undefined)
    const at = feedbackDay ?? t.date
    const response: InterventionResponse = {
      ...method,
      ref: t.id,
      trainingId,
      rawContext: t.text,
      at,
      feedbackDay,
      executed: t.result === '没做' ? false : result === '未知' ? undefined : true,
      result: t.result === '还不确定' ? t.result : result,
      reflection: t.reflection,
    }
    model.responses.push(response)
    const key = methodKey(method)
    const trials = methods.get(key) ?? []
    const revisions: RevisionHistory[] = []
    // A typed pause belongs to its own follow-up. Undo or deletion of that
    // follow-up restores the original trial without changing its result.
    const pause = pauses.get(t.id)
    if (pause) {
      const item: RevisionHistory = {
        ...method, id: pause.id, sourceRecordId: pause.id, at: pause.date, refs: [t.id],
        status: 'superseded', via: '已经变了', reason: '暂时不适用',
      }
      revisions.push(item)
      model.history.push(item)
    }
    trials.push({ method, response, feedbackDay, revisions })
    methods.set(key, trials)
    if (!guess.trim()) continue
    const claimKey = JSON.stringify([method.topic, method.context, guess])
    const group = claims.get(claimKey) ?? { method, claim: guess, evidence: [] as Evidence[] }
    claims.set(claimKey, group)
    group.evidence.push({ ref: 'turn:' + t.id, at: t.date, kind: 'report' }, ...assessed(t, byRef))
    if (trainingId)
      group.evidence.push({ ref: 'note:' + trainingId, at: training.get(trainingId)!.date, kind: 'report' })
    const correction = corrections.get(t.id)
    if (t.rejected)
      group.evidence.push({
        ref: 'correction:' + t.id,
        at: validDay(t.correctedOn) ? t.correctedOn : t.date,
        undated: validDay(t.correctedOn) ? undefined : true,
        kind: 'correction',
      })
    else if (correction && acceptsCorrection(t, correction))
      group.evidence.push({ ref: 'correction:' + correction.id, at: correction.date, kind: 'correction' })
    if (result === '没帮助')
      group.evidence.push({
        ref: 'response:' + (failure?.id ?? t.id),
        unit: key + at,
        at,
        kind: 'ineffective',
      })
  }
  const rejected = new Set<string>()
  for (const { method, claim, evidence } of claims.values()) {
    const h = revise(claim, evidence)
    model.hypotheses.push({ ...method, ...h })
    if (h.status === 'rejected') rejected.add(methodKey(method))
  }
  model.hypotheses.sort((a, b) => b.score - a.score || compare(b.updatedAt, a.updatedAt))
  const byId = new Map(turns.map((t) => [t.id, t]))
  for (const [key, trials] of methods) {
    const live = new Set(trials.map((t) => t.response.ref))
    for (const trial of trials) {
      const sourceRecordId = trial.response.ref
      const revisions = byId.get(sourceRecordId)?.revisions
      if (!Array.isArray(revisions)) continue
      for (const r of revisions) {
        if (!r || !validDay(r.at) || !correctionReasons.includes(r.reason) || !Array.isArray(r.refs)) continue
        const refs = r.refs.filter((ref: string) => live.has(ref))
        const item: RevisionHistory = {
          ...trial.method,
          ...r,
          sourceRecordId,
          refs,
          status: r.reason === '这条判断本来就不对' ? 'rejected' : 'superseded',
        }
        trial.revisions.push(item)
        model.history.push(item)
      }
    }
    const learned = strategy(trials)
    if (learned && !rejected.has(key)) model.strategies.push(learned)
  }
  model.strategies.sort((a, b) => compare(b.updatedAt, a.updatedAt) || compare(methodKey(a), methodKey(b)))
  model.history.sort((a, b) => compare(a.at, b.at) || compare(a.id, b.id))
  return model
}
