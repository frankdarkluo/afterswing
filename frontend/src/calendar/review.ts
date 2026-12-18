import type { Training, Block } from '@afterswing/core'
import { topics } from '../today/home.ts'
import type { Exercise } from '../today/drills.ts'
import { noteTopics } from '../training/note.ts'

export function linked(row: Training): Exercise | undefined {
  const topic = topics.find((key) => key === row.practice?.topic)
  return topic && row.practice && { topic, alternate: row.practice.alternate }
}

type Review = { previous: Training; group?: Block; totals?: [string, string]; subject?: string }
function rate(row: Training, target: Block) {
  const blocks = row.blocks.filter(
    (b) =>
      b.category === target.category &&
      b.method === target.method &&
      b.tag === target.tag &&
      b.hits !== undefined,
  )
  if (!blocks.length) return
  const hits = blocks.reduce((n, b) => n + b.hits!, 0)
  const balls = blocks.reduce((n, b) => n + b.balls, 0)
  return hits + ' / ' + balls + ' 球'
}

// Explicit exercise wins. Never infer an exercise or a response from a nearby date.
// Otherwise compare recorded groups with the same feed, or quote two single-stroke notes.
export function compareTraining(now: Training, rows: Training[]): Review | undefined {
  const past = rows
    .filter((r) => r.date < now.date && r.id !== now.id)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  if (now.practice) {
    const p = linked(now)
    if (!p) return
    const previous = past.find((r) => r.practice?.topic === p.topic && r.practice.alternate === p.alternate)
    return previous && { previous }
  }
  const plain = past.filter((r) => !r.practice)
  if (now.blocks.length) {
    for (const previous of plain) {
      for (const group of now.blocks) {
        if (group.hits === undefined || !group.method || group.method === '其他') continue
        const before = rate(previous, group)
        if (before) return { previous, group, totals: [before, rate(now, group)!] }
      }
    }
    return
  }
  const subjects = noteTopics(now.text)
  if (subjects.length !== 1) return
  const subject = subjects[0]
  const previous = plain.find((row) => {
    if (row.blocks.length || row.kind !== now.kind) return false
    const earlier = noteTopics(row.text)
    return earlier.length === 1 && earlier[0] === subject
  })
  return previous && { previous, subject }
}
