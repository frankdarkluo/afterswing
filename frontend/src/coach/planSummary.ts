import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import type { focusFor } from '@afterswing/core/coaching/planCatalog.ts'
import { noteTypes } from '@afterswing/core/coaching/planText.ts'
import { type chosenFrames, noteLabel, shotLabel } from '@afterswing/core/memory/planNotes.ts'
import { posePhases } from '@afterswing/core/training/poseFeatures.ts'

// Display only. Never use these excerpts for recall, consent or the clipboard.
export function drillTitle(focus: ReturnType<typeof focusFor>) {
  return Object.values(lessons).find(l => l.card === focus.id)?.drill ?? focus.cue.replace(/。$/, '')
}

// Keep the export order. A return to an earlier shot needs its heading again.
export function framePreviews(picks: ReturnType<typeof chosenFrames>) {
  const multiple = picks.some(p => p.shot !== picks[0].shot)
  return picks.map(({ shot, frame, label }, i) => {
    const time = (frame.timestampMs / 1000).toFixed(frame.timestampMs % 10 ? 3 : 2)
    const source = multiple && picks[i - 1]?.shot !== shot ? shotLabel(shot) : undefined
    return { shot, frame, label, source, caption: `${posePhases[frame.phase]} ${time} 秒` }
  })
}

export function noteBody(type: string, text: string) {
  return type === noteLabel('教练反馈') ? text.replace(/^教练说[，：](?=\S)/, '') : text
}

// Only a single, exactly matching drill can stand in for the note's context.
// Keep shot times, links, unknown situations and multi-drill notes intact.
export function notePreview(type: string, text: string, topic: string) {
  const date = text.slice(0, 10)
  const prefix = `${date} · ${topic}：`
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !text.startsWith(prefix) || !noteTypes.some(t => noteLabel(t) === type)) return
  return { date, body: noteBody(type, text.slice(prefix.length)) }
}

export function trainingSummary(text: string, instruction?: string) {
  const same = ` · 练法「${instruction}」`
  const detail = instruction && text.endsWith(same) ? text.slice(0, -same.length) : text
  // Only match the generated volume at the start of a run, never quoted words.
  return detail.replace(/^((\d+) 组 × (\d+) (球|轮|次)) · (?:实打 )?(\d+) \4(?= · |$)/,
    (full, groups, sets, reps, _unit, actual) => Number(sets) * Number(reps) === Number(actual) ? groups : full)
}
