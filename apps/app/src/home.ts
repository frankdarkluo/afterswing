// A single local preference per notebook. Never turn a tap into a training observation.
export const sections = ['focus', 'drill', 'motion'] as const
export type Section = (typeof sections)[number]
export const topics = ['rally', 'serve', 'recover'] as const
export type Topic = (typeof topics)[number]
export type HomeState = { section: Section; pinned?: Section; focus?: Topic }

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
  // Avoid showing the same panel twice in a row on random startup.
  const other = sections.filter((s) => s !== saved.section)
  return { section: pinned ?? other[Math.floor(random() * other.length)], pinned, focus }
}

export function nextSection(current: Section) {
  return sections[(sections.indexOf(current) + 1) % sections.length]
}
