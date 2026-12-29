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
export const methods = ['喂球', '定点喂球', '移动喂球', '发球机', '对拉', '对墙', '自练', '其他'] as const
export const serveTypes = ['未区分', '一发', '二发'] as const
const rating = z.int().min(1).max(5).optional()
const shot = {
  category: z.string().refine((id) => Object.hasOwn(strokes, id)),
  tag: z.string().optional(),
  method: z.enum(methods).optional(),
  match: z.literal(true).optional(),
  serve: z.enum(serveTypes).optional(),
}
const matchesStroke = (b: { category: string; tag?: string }) => !b.tag || Object.hasOwn(strokes[b.category]?.tags ?? {}, b.tag)
const realServe = (b: { category: string; tag?: string; serve?: string }) => !b.serve || (b.category === 'sv' && b.tag !== 'sv.toss')
// Practice without a ball count is still a fact. Never turn rounds or swings into balls.
const practiced = z.strictObject({
  ...shot,
  unit: z.enum(['次', '轮']).optional(),
  amount: z.int().positive().max(9999).optional(),
}).refine(matchesStroke, '请选择对应的技术')
  .refine(realServe, '只有实发才能记进界')
  .refine(p => (p.amount === undefined) === (p.unit === undefined), '请核对练习次数和单位')
const block = z
  .object({
    ...shot,
    balls: z.int().positive().max(9999),
    hits: z.int().nonnegative().optional(),
    feel: rating,
    note: z.string().optional(),
  })
  .refine((b) => b.hits === undefined || b.hits <= b.balls, '进球数不能超过球数')
  .refine(matchesStroke, '请选择对应的技术')
  .refine(realServe, '只有实发才能记进界')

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
    practiced: z.array(practiced).max(1000).optional(),
  })
  .refine((s) => s.text.trim() || s.blocks.length || s.score?.trim(), '写一句话或加一组练习')
export type Training = z.infer<typeof session>
export type Block = Training['blocks'][number]

// A mixed entry can be filed as 自练 even when one drill was played in a match.
// Never turn the catch-all session kind (or a plan's target) into a recorded feed.
export function actualSituation(row: Pick<Training, 'kind'>, b: Pick<Block, 'category' | 'method' | 'match'>): Block['method'] | '比赛' {
  if (b.match) return '比赛'
  if (row.kind === '比赛') return !b.method || b.method === '对拉' ? '比赛' : undefined
  if (b.method) return b.method
  if (row.kind === '对拉' && b.category !== 'sv') return '对拉'
}

export function trainingLabel(row: Training) {
  if (row.kind === '比赛' || !row.blocks.some(b => b.match) && !row.practiced?.some(p => p.match)) return row.kind
  return row.blocks.some(b => !b.match) || row.practiced?.some(p => !p.match) ? '混合练习' : '比赛'
}
export type TrainingLabel = ReturnType<typeof trainingLabel>

export function shotName({ category, tag, serve }: Pick<Block, 'category' | 'tag' | 'serve'>) {
  const { name, tags } = strokes[category]
  const detail = tag && tags[tag]
  if (serve && serve !== '未区分')
    return [name, tag !== 'sv.first_second' && detail, serve].filter(Boolean).join(' · ')
  return detail?.includes(name) ? detail : [name, detail].filter(Boolean).join(' · ')
}

export function practiceName(p: NonNullable<Training['practiced']>[number]) {
  return [shotName(p), p.match && '比赛', p.amount ? `${p.amount} ${p.unit}` : '练过，没数'].filter(Boolean).join(' · ')
}

export function serveRate(hits: number, counted: number) {
  const percent = Math.round(1000 * hits / counted) / 10
  const rate = !percent && hits ? '<0.1' : percent === 100 && hits < counted ? '>99.9' : percent
  return `${hits}/${counted}（${rate}%）`
}

export function recordedServes(rows: readonly Pick<Training, 'kind' | 'blocks'>[]) {
  const groups = new Map<string, { hits: number; counted: number }>()
  for (const row of rows) for (const b of row.blocks) {
    if (b.category !== 'sv' || b.tag === 'sv.toss' || !b.serve || b.hits === undefined) continue
    const style = b.tag && b.tag !== 'sv.first_second' && strokes.sv.tags[b.tag]
    const serve = b.serve === '未区分' ? '未区分一二发' : b.serve
    const label = [style, serve, actualSituation(row, b) ?? '情境未记'].filter(Boolean).join(' · ')
    const group = groups.get(label) ?? { hits: 0, counted: 0 }
    group.hits += b.hits
    group.counted += b.balls
    groups.set(label, group)
  }
  return [...groups].map(([label, s]) => `${label} · 进界 ${serveRate(s.hits, s.counted)}`)
}

export function practiceLines(row: Training) {
  const lines = [...(row.practiced ?? []).map(practiceName), ...recordedServes([row])]
  if (trainingLabel(row) !== '混合练习' || !row.blocks.length) return lines
  const totals = new Map<string, number>()
  for (const b of row.blocks) {
    const context = actualSituation(row, b) ?? '情境未记'
    totals.set(context, (totals.get(context) ?? 0) + b.balls)
  }
  return [[...totals].map(([context, balls]) => `${context} ${balls} 球`).join(' · '), ...lines]
}

export function summarize(rows: Training[]) {
  const days = new Set<string>()
  const byKind: Partial<Record<TrainingLabel, number>> = {}
  let minutes = 0,
    balls = 0
  for (const row of rows) {
    days.add(row.date)
    const kind = trainingLabel(row)
    byKind[kind] = (byKind[kind] ?? 0) + 1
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
    { week: string; category: string; method: string; tag?: string; serve?: Block['serve']; balls: number; hits: number }
  >()
  for (const row of rows) {
    const week = startOfWeek(row.date)
    for (const b of row.blocks) {
      const method = b.method && actualSituation(row, b)
      if (b.hits === undefined || !method || method === '其他') continue
      const key = [week, b.category, b.tag, method, b.serve].join('/')
      const t = totals.get(key) ?? {
        week,
        category: b.category,
        tag: b.tag,
        method,
        ...(b.serve && { serve: b.serve }),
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
