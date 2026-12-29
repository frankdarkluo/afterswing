import { clips, pairedFilm, type publicCards } from '@afterswing/core/coaching/library.ts'
import { isSide } from '@afterswing/core/feedback/context.mjs'

type Card = (typeof publicCards)[number]
export type CardEntry = {
  id: string
  // Local navigation only. Never put a notebook or shot identifier in a viewer URL.
  replay?: { ownerScope: string; trainingId: string; id: string; dominantHand: 'left' | 'right'; sourceRevision?: number; anchor: string }
  backhandDemo?: boolean
  missingSide?: string
  check?: { id: string; view: 'film' | 'board' | 'text' }
}

export function tacticBoard(id: string, web: boolean) {
  const steps = clips[id]?.sequence
  if (web && (id.startsWith('tc-') || id === 'dr-05') && steps?.length &&
      steps.every(step => step.asset.startsWith('tactics/'))) return steps
}

const filmSide: Record<string, string> = {
  'dr.forehand': '正手', 'dr.backhand': '反手',
  'vo.forehand': '正手', 'vo.backhand': '反手', 'vo.drop_volley': '反手',
  'vo.half_volley': '正手', 'vo.first_recovery': '正手',
}

export function takeFor(card: Card, comparing = false) {
  const clip = clips[card.id]
  const other = comparing ? clip.alternate : undefined
  const stroke = other?.id ?? card.anim?.id
  const film = (other ?? clip).video && stroke ? other?.id ?? clip.flatId ?? stroke : undefined
  const demo = filmSide[stroke ?? ''] ?? ''
  const side = pairedFilm(card.id) ? demo : ''
  return {
    stroke, film, side, demo, wide: !!clip.flatId,
    poster: other?.phases[0] ?? card.anim?.phase,
    caption: other?.cue ?? card.closeup?.caption,
    phases: other?.phases ?? card.closeup?.phases,
    start: other?.seconds[0] ?? card.closeup?.seconds[0],
  }
}

// A voiced clip has a fixed subject and handedness. Don't borrow it from the
// other side of a comparison, another problem, or the generic mother motion.
export function explanationFor(card: Card, comparing = false, missingSide?: string) {
  if (missingSide || (comparing && !pairedFilm(card.id))) return
  return card.id + (pairedFilm(card.id) ? comparing ? '-bh' : '-fh' : '')
}

// A left-handed mirror changes handedness, never which side of the body played the shot.
export function cardEntry(card: Card, tags?: string[], backhand = false): CardEntry {
  const asked = tags?.find(isSide) ?? (backhand ? '反手' : undefined)
  const backhandDemo = asked === '反手' && !!pairedFilm(card.id)
  const { demo, stroke } = takeFor(card, backhandDemo)
  const side = demo || (card.id.startsWith('bh-') ? '反手' :
    card.id.startsWith('fh-') || stroke === 'sv.serve_volley' ? '正手' : '')
  return { id: card.id, backhandDemo, missingSide: side && asked !== side ? asked : undefined }
}

export function checkEntry(card: Card, check: { id: string; tags?: string[]; backhandDemo?: boolean },
  web: boolean, available: (film: string) => boolean): CardEntry {
  const entry = cardEntry(card, check.tags, check.backhandDemo)
  const { film } = takeFor(card, entry.backhandDemo)
  const playable = film && !entry.missingSide && available(film)
  const view = playable ? 'film' : tacticBoard(card.id, web) ? 'board' : 'text'
  return { ...entry, check: { id: check.id, view } }
}

const views: Record<string, string> = { 正面: 'front', 背后: 'back', 前斜: 'front3q', 侧面: 'side', 俯视: 'top' }
// Deliberately build the viewer URL from public card data, never the check or its evidence.
export function viewerQuery(card: Card, { stroke, phases }: ReturnType<typeof takeFor>, left: boolean) {
  const query = new URLSearchParams({ stroke: stroke ?? '', from: card.id })
  if (left) query.set('mirror', '1')
  const flat = clips[card.id].flatId
  if (flat) query.set('flat', flat)
  const shot = card.closeup
  if (shot && phases) {
    query.set('phase', phases[0])
    query.set('until', phases[phases.length - 1])
    query.set('view', views[shot.view])
    query.set('speed', String(shot.speed))
    query.set('parts', shot.parts.join(','))
  }
  return query
}
