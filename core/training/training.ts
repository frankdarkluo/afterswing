import { z } from 'zod'
import categories from '../../content/taxonomy/training-tags.json' with { type: 'json' }

// The old lob tags did not record which side hit the ball. Keep their IDs and
// labels for validation, exports and statistics without guessing a side.
const retiredLobs = { 'lb.defensive': '防守挑高', 'lb.topspin': '上旋挑高' }
export const strokes: Record<string, { name: string; tags: Record<string, string> }> = {
  ...categories,
  lb: { ...categories.lb, tags: { ...categories.lb.tags, ...retiredLobs } },
}

export function tagChoices({ category, tag }: Pick<Block, 'category' | 'tag'>) {
  return Object.entries(strokes[category].tags).filter(([id]) => id === tag || !Object.hasOwn(retiredLobs, id))
}

export function copyBlock(block: Block) {
  const copy = { ...block }
  if (copy.tag && Object.hasOwn(retiredLobs, copy.tag)) delete copy.tag
  return copy
}

export const kinds = ['上课', '自练', '对拉', '发球练习', '比赛', '体能', '其他'] as const
export const methods = ['喂球', '发球机', '对拉', '对墙', '其他'] as const
const rating = z.int().min(1).max(5).optional()
const block = z
  .object({
    category: z.string().refine((id) => Object.hasOwn(strokes, id)),
    tag: z.string().optional(),
    method: z.enum(methods).optional(),
    balls: z.int().positive().max(9999),
    hits: z.int().nonnegative().optional(),
    feel: rating,
    note: z.string().optional(),
  })
  .refine((b) => b.hits === undefined || b.hits <= b.balls, '进球数不能超过球数')
  .refine((b) => !b.tag || Object.hasOwn(strokes[b.category]?.tags ?? {}, b.tag), '请选择对应的技术')

export const session = z
  .object({
    id: z.uuid(),
    date: z.iso.date(),
    kind: z.enum(kinds),
    text: z.string(),
    rawText: z.string().optional(),
    // An explicit exercise link. Calendar reactions are not coaching evidence.
    practice: z
      .object({
        topic: z.string().min(1).max(64),
        alternate: z.boolean(),
        result: z.enum(['有帮助', '还不确定', '没帮助']).optional(),
      })
      .optional(),
    minutes: z.int().positive().max(1440).optional(),
    place: z.string().optional(),
    partner: z.string().optional(),
    feel: rating,
    score: z.string().optional(),
    rival: z.string().optional(),
    blocks: z.array(block),
  })
  .refine((s) => s.text.trim() || s.blocks.length || s.score?.trim(), '写一句话或加一组练习')
export type Training = z.infer<typeof session>
export type Block = Training['blocks'][number]

export function summarize(rows: Training[]) {
  const days = new Set<string>()
  const byKind: Partial<Record<Training['kind'], number>> = {}
  let minutes = 0,
    balls = 0
  for (const row of rows) {
    days.add(row.date)
    byKind[row.kind] = (byKind[row.kind] ?? 0) + 1
    minutes += row.minutes ?? 0
    for (const group of row.blocks) balls += group.balls
  }
  return { days: days.size, count: rows.length, byKind, minutes, balls }
}

// Training dates are local calendar labels. Use UTC arithmetic to cross DST boundaries.
export function offsetDay(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function startOfWeek(date: string) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

export function weekOf(date: string) {
  const monday = startOfWeek(date)
  return Array.from({ length: 7 }, (_, i) => offsetDay(monday, i))
}

// Unknown hits are not misses. Never pool different feeds, strokes or weeks.
export function weeklyRates(rows: Training[]) {
  const totals = new Map<
    string,
    { week: string; category: string; method: string; tag?: string; balls: number; hits: number }
  >()
  for (const row of rows) {
    const week = startOfWeek(row.date)
    for (const b of row.blocks) {
      if (b.hits === undefined || !b.method || b.method === '其他') continue
      const key = [week, b.category, b.tag, b.method].join('/')
      const t = totals.get(key) ?? {
        week,
        category: b.category,
        tag: b.tag,
        method: b.method,
        hits: 0,
        balls: 0,
      }
      t.balls += b.balls
      t.hits += b.hits
      totals.set(key, t)
    }
  }
  return [...totals.values()]
    .filter((t) => t.balls >= 20)
    .map((t) => ({ ...t, rate: Math.round((t.hits * 100) / t.balls) }))
}

export * from './local.ts'
export * from './external.ts'
export * from '../memory/personal.ts'
