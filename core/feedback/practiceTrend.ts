import type { Recall } from '../memory/recall.ts'
import { appliesTo, coversSet, matchesConditions, recentOn } from './context.mjs'

export type PracticeTrend = {
  kind: 'keep' | 'retry' | 'switch' | 'veto' | 'pause' | 'uncertain' | 'skipped'
  days: string[]
}

type Scope = Pick<Recall['ratings'][number], 'card' | 'tags' | 'at'>

// A private observation and the public drill it illustrates have different IDs.
// Recall is newest first; only a promoted series can supply two supporting days.
export function practiceTrend(recall: Recall, card: string, tags: string[], today: string): PracticeTrend | undefined {
  const relevant = (row: Scope) => row.card === card && row.at <= today && appliesTo(row.tags, tags)
  const matches = (row: Scope) => matchesConditions(row.tags, tags) && recentOn(row.at, today)
  const hints = recall.hints.filter(h => relevant(h) && (h.kind !== 'ineffective' || coversSet(h.tags, tags)))
  const ratings = recall.ratings.filter(relevant)
  const wins = hints.flatMap(h => {
    if (h.kind !== 'helpful' || !matches(h)) return []
    const days = [...new Set(h.days)].slice(-2)
    return days.length === 2 && days[0] && days[0] < days[1] && days[1] === h.at
      ? [{ series: h.series, tags: h.tags, days }] : []
  })

  // A broader pause or loss can be overcome for one narrower situation, not vice versa.
  const veto = hints.find(h => h.kind === 'corrected' && h.permanent)
  if (veto) return { kind: 'veto', days: veto.at ? [veto.at] : [] }
  const held = hints.find(h => h.kind !== 'helpful' && !wins.some(w =>
    h.at && w.days[0] > h.at && (w.series === h.series || w.tags.some(tag => !h.tags.includes(tag))) &&
    h.tags.every(tag => tag === '两侧' || w.tags.includes(tag))))
  if (held) {
    if (held.kind === 'corrected') return { kind: 'pause', days: held.at ? [held.at] : [] }
    // A legacy loss still blocks the drill, but its suggestion date is not a feedback date.
    const dated = held.at && ratings.some(r => r.series === held.series && r.result === '没帮助' && r.at === held.at)
    return { kind: 'switch', days: dated ? [held.at] : [] }
  }

  const latest = ratings.find(r => matches(r) && (r.result === '有帮助' || r.result === '没帮助'))
  if (latest?.result === '没帮助') return { kind: 'switch', days: [latest.at] }
  const proven = wins.find(w => !latest || w.series === latest.series)
  if (proven) return { kind: 'keep', days: proven.days }
  if (latest) return { kind: 'retry', days: [latest.at] }
  const other = ratings.find(matches)
  if (other) return { kind: other.result === '没做' ? 'skipped' : 'uncertain', days: [other.at] }
}
