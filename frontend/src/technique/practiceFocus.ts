import { focuses, tagFor } from '@afterswing/core/coaching/planCatalog.ts'
import type { CardEntry } from './demo.ts'
import { guides } from './guides.ts'

// A source card isn't necessarily the drill's goal: fh-03 is about contact, not depth.
// Only prefill problem cards whose actual instruction matches the named focus.
const directProblems = new Set([
  'fh-02', 'fh-05', 'fh-10', 'fh-15', 'fh-17', 'fh-19', 'bh-05', 'bh-13', 'bh-19',
  'sv-01', 'sv-10', 'sv-14', 'sv-17', 'sv-18', 'sv-20', 'sv-21', 'rt-01',
  'vo-01', 'vo-03', 'vo-05', 'dr-04', 'fw-02', 'fw-03', 'fw-05', 'lb-01', 'oh-02',
])

export function practiceFocus({ id, check, missingSide }: CardEntry) {
  if (check || missingSide) return
  const guide = guides.find(g => g.id === id)
  if (!guide && !directProblems.has(id)) return
  const matches = focuses.filter(f => guide ? f.label === guide.label || tagFor(f.label) === id : f.id === id)
  if (matches.length === 1) return matches[0].label
}
