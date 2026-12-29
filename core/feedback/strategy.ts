import type { InterventionResponse, PersonalModel, RevisionHistory, StrategyMemory } from '../memory/personal.ts'

export type Method = { topic: string; context: string; lessonId: string; cue: string; drill: string; check: string }
export function methodKey(m: Method) {
  return JSON.stringify([m.topic, m.context, m.cue, m.drill, m.check])
}

export type Trial = {
  method: Method
  response: InterventionResponse
  feedbackDay?: string
  revisions: RevisionHistory[]
}

// The day of a loss never counts as a new day of positive feedback.
export function helpfulDays(wins: Iterable<string>, cutoff: string) {
  return [...new Set(wins)].filter(day => day > cutoff).sort()
}

export function strategy(trials: Trial[]): StrategyMemory | undefined {
  const wins = new Map<string, InterventionResponse>()
  const losses = new Set<string>()
  let cutoff = ''
  for (const { response, feedbackDay, revisions } of trials) {
    for (const r of revisions) {
      if (r.status === 'rejected') return
      if (r.at > cutoff) cutoff = r.at
    }
    if (response.result === '没帮助') losses.add(response.at)
    if (response.result === '有帮助' && feedbackDay) wins.set(feedbackDay, response)
  }
  for (const day of losses) if (day > cutoff) cutoff = day
  const days = helpfulDays(wins.keys(), cutoff)
  if (days.length < 2) return
  const latest = days.at(-1)!
  const method = trials.find((t) => t.response === wins.get(latest))!.method
  return { ...method, refs: days.map((d) => wins.get(d)!.ref), updatedAt: latest }
}

// A single source of negative evidence for the opening prompts and both
// recommendation paths. Never treat a skipped or uncertain exercise as a loss.
export function withdrawnMethods(model: PersonalModel) {
  const restored = new Set(model.strategies.map(methodKey))
  const held: { method: Method; at: string; kind: 'corrected' | 'ineffective'; permanent: boolean; claim?: string }[] = []
  for (const h of model.hypotheses) {
    if (h.status !== 'rejected') continue
    // A later mention updates the hypothesis, not the day the player vetoed it.
    const veto = h.evidence.find((e) => e.kind === 'correction')
    const at = veto?.undated ? '' : veto?.at ?? h.updatedAt
    held.push({ method: h, at, kind: 'corrected', permanent: true, claim: h.claim })
  }
  for (const r of model.history) {
    if (!restored.has(methodKey(r))) held.push({ method: r, at: r.at, kind: 'corrected', permanent: r.status === 'rejected' })
  }
  for (const r of model.responses) {
    if (r.result === '没帮助' && !restored.has(methodKey(r)))
      held.push({ method: r, at: r.at, kind: 'ineffective', permanent: false })
  }
  return held
}
