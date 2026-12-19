import type { Training } from '@afterswing/core'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { comparisons, type Shot } from '../training/comparison.ts'

export type VideoMark = {
  id: string
  row: Training
  time: string
  description: string
}

// Use the same record + timestamp identity as the notebook's video observations.
// Read only the current text: rawText can still contain an erased mark.
export function videoMarks(sessions: readonly Training[]): VideoMark[] {
  const marks = new Map<string, VideoMark>()
  for (const row of sessions) {
    if (!row.text.includes('视频 · ')) continue
    for (const line of row.text.split('\n')) {
      const match = /^视频 · (\d+(?:\.\d+)?) 秒(?:\s+(.*))?$/.exec(line.trimEnd())
      if (!match || !Number.isFinite(Number(match[1]))) continue
      const [, time, description = ''] = match
      const id = `${row.id}@${time}`
      marks.set(id, { id, row, time, description })
    }
  }
  return [...marks.values()].sort((a, b) => b.row.date.localeCompare(a.row.date))
}

// Only the exact alignment captions written by VideoInput identify a teaching film.
// Keep the generated native assets out of the notebook parser.
export function teachingIndex(phaseName: (shot: Shot, index: number) => string) {
  const index = new Map<string, { shot: Shot; left?: boolean }>()
  for (const shot of Object.keys(comparisons) as Shot[]) {
    const [label, phase] = comparisons[shot]
    const name = phaseName(shot, phase)
    const mirrored = mirrorCue(name)
    // A neutral caption such as 击球 carries no handedness. Use the profile only in that case.
    index.set(`${label} · ${name}（手动对齐）`, mirrored === name ? { shot } : { shot, left: false })
    if (mirrored !== name) index.set(`${label} · ${mirrored}（手动对齐）`, { shot, left: true })
  }
  return index
}
