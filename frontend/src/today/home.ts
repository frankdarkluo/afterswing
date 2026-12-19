import { session, type Turn } from '@afterswing/core'
import { lessons, topics, type Topic } from '@afterswing/core/coaching/homeLessons.ts'
import type { Exercise } from './drills.ts'

// A local preference per notebook. Opening a lesson never creates a training observation.
export const sections = ['focus', 'drill', 'motion'] as const
export type Section = (typeof sections)[number]
export { topics, type Topic }
export const visitResults = ['有帮助', '没帮助', '还不确定', '没做'] as const
export type Visit = { day?: string; result?: (typeof visitResults)[number] }
export type HomeState = {
  section: Section
  pinned?: Section
  focus?: Topic
  alternate?: boolean
  sourceTurn?: string
  visit?: Visit
  remaining?: Topic[]
}
export const batchSize = 3

// Keep only the next date and last impression, never a history or a training record.
function readVisit(value: unknown): Visit | undefined {
  if (!value || typeof value !== 'object') return
  const visit: Visit = {}
  const day = 'day' in value && session.shape.date.safeParse(value.day).data
  const result = 'result' in value && visitResults.find((r) => r === value.result)
  if (day) visit.day = day
  if (result) visit.result = result
  return day || result ? visit : undefined
}

export function toggleHomeFocus(state: HomeState, topic: Topic, alternate = false, sourceTurn?: string): HomeState {
  const clear = state.focus === topic && !!state.alternate === alternate
  return { ...state, focus: clear ? undefined : topic, alternate: !clear && alternate,
    sourceTurn: clear || alternate ? undefined : sourceTurn, visit: undefined }
}

export function changeVisit(state: HomeState, pick: Exercise, visit: Visit): HomeState {
  if (state.focus !== pick.topic || !!state.alternate !== pick.alternate) return state
  return { ...state, visit: readVisit(visit) }
}

// Skip a paused topic only in automatic suggestions. Keep the full library and the saved focus editable.
export function homeRotation(state: HomeState, turns: readonly Turn[] = [], hidden?: ReadonlySet<string>) {
  // Follow only an explicit pin from this reply. A separately chosen drill is not a vote on the coach's theory.
  const source = state.sourceTurn ? turns.find(t => t.id === state.sourceTurn) : undefined
  const suspended = !!state.sourceTurn && (!source?.lesson || !state.focus || source.lesson.card !== lessons[state.focus].card ||
    !!source.rejected || source.result === '没帮助' || !!hidden?.has(source.id))
  const skip = suspended || state.visit?.result === '没帮助' ? state.focus : undefined
  const questions = (state.remaining ?? topics).slice(0, batchSize).filter((topic) => topic !== skip)
  const topic = state.focus && !skip ? state.focus : questions[0]
  return { skip, suspended, questions, first: { topic, alternate: topic === state.focus && !!state.alternate } }
}

export function shuffle(input: Topic[], random: () => number) {
  const copy = [...input]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Keep the familiar opening trio, then draw without replacement. Across rounds
// exclude the last visible trio from the next draw, including after a reload.
export function changeQuestions(state: HomeState, random = Math.random): HomeState {
  const current = state.remaining ?? topics
  if (current.length > batchSize) {
    const rest = current.slice(batchSize)
    return { ...state, remaining: state.remaining ? rest : shuffle(rest, random) }
  }
  const available = shuffle(
    topics.filter((t) => !current.includes(t)),
    random,
  )
  return {
    ...state,
    remaining: [
      ...available.slice(0, batchSize),
      ...shuffle([...available.slice(batchSize), ...current], random),
    ],
  }
}

export function openHome(raw: string | null, random = Math.random): HomeState {
  const initial: HomeState = { section: 'focus' }
  if (!raw) return initial
  let saved
  try {
    saved = JSON.parse(raw)
  } catch {
    return initial
  }
  if (!sections.includes(saved?.section)) return initial
  const pinned = sections.includes(saved.pinned) ? saved.pinned : undefined
  const focus = topics.includes(saved.focus) ? saved.focus : undefined
  const other = sections.filter((s) => s !== saved.section)
  const state: HomeState = { section: pinned ?? other[Math.floor(random() * other.length)], pinned, focus }
  if (focus && saved.alternate === true) state.alternate = true
  if (focus && !state.alternate && session.shape.id.safeParse(saved.sourceTurn).success) state.sourceTurn = saved.sourceTurn
  if (focus && saved.visit && (saved.alternate === undefined || typeof saved.alternate === 'boolean')) {
    const visit = readVisit(saved.visit)
    if (visit) state.visit = visit
  }
  const rows = saved.remaining
  if (
    Array.isArray(rows) &&
    rows.length &&
    rows.length % batchSize === 0 &&
    new Set(rows).size === rows.length &&
    rows.every((t) => topics.includes(t))
  )
    state.remaining = rows
  return state
}
