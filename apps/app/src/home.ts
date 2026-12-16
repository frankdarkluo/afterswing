import { lessons } from './homeLessons.ts'

// A local preference per notebook. Opening a lesson never creates a training observation.
export const sections = ['focus', 'drill', 'motion'] as const
export type Section = (typeof sections)[number]
export type Topic = keyof typeof lessons
export const topics = Object.keys(lessons) as Topic[]
export type HomeState = {
  section: Section
  pinned?: Section
  focus?: Topic
  alternate?: boolean
  remaining?: Topic[]
}
export const batchSize = 3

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
