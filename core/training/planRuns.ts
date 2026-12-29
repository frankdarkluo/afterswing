import { z } from 'zod'
import { focusByName, focuses, isServe, situations, tagFor } from '../coaching/planCatalog.ts'
import { noteTypes } from '../coaching/planText.ts'
import type { PlanItem, SavedPlan } from '../coaching/planExchange.ts'
import { recordedServes, serveRate, serveTypes, session, type Block, type Training } from './training.ts'

export function serveFor(focus: string): Block['serve'] {
  if (focus === '一发入区') return '一发'
  if (focus === '二发入区') return '二发'
  if (isServe(focus)) return '未区分'
}

const amount = z.int().min(1, '请填实际数量，没数可选「练过没数」。').max(9999, '每项总数最多 9999。')
const sample = z.strictObject({
  type: z.enum(serveTypes),
  counted: z.int().min(1, '请填写实际统计的发球数。').max(9999),
  hits: z.int().nonnegative().max(9999),
}).refine(s => s.hits <= s.counted, '进界数不能超过统计球数。')
const note = z.string().trim().min(1).max(500)
export const ratings = ['有帮助', '没帮助', '还不确定'] as const
export const runItem = z.strictObject({
  focus: z.string().refine(name => focuses.some(f => f.label === name)),
  status: z.enum(['完成', '练过', '调整', '跳过']),
  actual: amount.optional(),
  sets: z.int().min(1).max(100, '一项最多记 100 组。').optional(),
  reps: amount.optional(),
  situation: z.enum(situations).optional(),
  serves: z.array(sample).min(1).max(2).optional(),
  note: note.optional(),
  noteType: z.enum(noteTypes).optional(),
  coachNote: note.optional(),
  aiNote: note.optional(),
  // null explicitly withdraws a legacy vote without deleting the original words.
  feedback: z.enum(ratings).nullish(),
}).refine(r => (r.status === '完成' || r.status === '调整') === (r.actual !== undefined), '请核对实际数量。')
  .refine(r => r.sets === undefined && r.reps === undefined ||
    !!r.sets && !!r.reps && r.sets * r.reps === r.actual, '请核对实际组数和每组数量。')
  .refine(({ status, focus, situation }) => !situation || (status !== '跳过' &&
    focuses.some(f => f.label === focus && f.settings.includes(situation))), '请核对实际情境。')
  .refine(r => (!r.noteType || !!r.note) && (r.status !== '跳过' ||
    (!r.note && !r.coachNote && !r.aiNote && r.feedback === undefined)), '请核对这项感受。')
  .refine(r => !(r.noteType === '教练反馈' && r.coachNote || r.noteType === 'AI 假设' && r.aiNote), '同一来源只填一次。')
  .refine(({ focus, serves, actual }) => {
    if (!serves) return true
    const series = serveFor(focus)
    if (!series || !actual || serves.some(s => series !== '未区分' && s.type !== series)) return false
    return serves.length === 1 || (serves[0].type !== serves[1].type && !serves.some(s => s.type === '未区分'))
  }, '请按实发项目记录，合计和一二发不能重复。')
  .refine(r => !r.serves || r.serves.reduce((n, s) => n + s.counted, 0) <= (r.actual ?? 0),
    '统计球数不能超过实际发球数。')
export type RunItem = z.infer<typeof runItem>

export function personalRating(item: Pick<RunItem, 'feedback' | 'note' | 'noteType'>) {
  if (item.feedback !== undefined) return item.feedback ?? undefined
  if (item.noteType && item.noteType !== '个人感受') return
  const text = item.note?.trim().replace(/[。！!]+$/, '')
  if (text === '有帮助' || text === '没帮助') return text
}

const results = z.array(runItem).min(1).max(8)
  .refine(list => list.some(r => r.status !== '跳过'), '都没练就不用记球记。')
export const planRun = z.strictObject({
  trainingId: z.uuid(),
  date: z.iso.date(),
  revision: z.string().regex(/^[0-9a-f]{16}$/),
  linked: z.literal(true).optional(),
  items: results,
  note: note.optional(),
})
export type PlanRun = z.infer<typeof planRun>

// Two exercises can share a focus but differ in suggested dosage and instructions.
export function runMatchesPlan(run: PlanRun, items: readonly PlanItem[]): boolean {
  return run.items.length === items.length && run.items.every((r, index) => {
    const item = items[index]
    return r.focus === item.focus && (r.status !== '完成' || (r.actual === item.sets * item.reps &&
      (!r.sets || (r.sets === item.sets && r.reps === item.reps))))
  })
}

// Local change detector only. Keep no second copy of a linked journal's text.
// Parsing first canonicalizes object-key order after an account sync or restore.
export function runRevision(training: Training) {
  return localRevision(JSON.stringify(session.parse(training)))
}

export function localRevision(body: string) {
  let key = 14695981039346656037n
  for (let i = 0; i < body.length; i++) key = BigInt.asUintN(64, (key ^ BigInt(body.charCodeAt(i))) * 1099511628211n)
  return key.toString(16).padStart(16, '0')
}

export function availableRuns(plan: SavedPlan, sessions: readonly Training[], today: string): PlanRun[] {
  if (!plan.runs?.length) return []
  const byId = new Map(sessions.map(row => [row.id, row]))
  return plan.runs.filter(run => {
    const row = byId.get(run.trainingId)
    if (!row || row.date !== run.date || run.date < plan.date || run.date > today || !runMatchesPlan(run, plan.items))
      return false
    if (run.revision === runRevision(row)) return true
    // Older editors filled in a missing rawText on save. Reconstruct only
    // that exact one-way edit, never relax the write-side revision check.
    const { rawText, ...before } = row
    return rawText === row.text && run.revision === runRevision(before)
  }).sort((a, b) => b.date.localeCompare(a.date))
}

export function serveSummary({ type, counted, hits }: NonNullable<RunItem['serves']>[number]) {
  return `${type === '未区分' ? '' : type}进界 ${serveRate(hits, counted)}`
}

// Never place private feedback, plan instructions or an AI's inferred goal in a journal.
export function linkedVolume(row: Training) {
  const balls = row.blocks.reduce((n, block) => n + block.balls, 0)
  return [balls ? `原球记共记 ${balls} 球` : '原球记未记球数', ...recordedServes([row])].join(' · ')
}

export function runSummary(item: RunItem, linked = false) {
  if (linked && item.status !== '跳过') return [item.focus, item.situation, '已关联球记'].filter(Boolean).join(' · ')
  const unit = focusByName(item.focus).unit
  const volume = item.actual ? `${unit === '球' ? '实打 ' : ''}${item.actual} ${unit}` :
    item.status === '跳过' ? '跳过' : '练过，没数'
  const groups = item.sets ? `${item.sets} 组 × ${item.reps} ${unit}` : undefined
  return [item.focus, item.situation, groups, volume, ...(item.serves ?? []).map(serveSummary)].filter(Boolean).join(' · ')
}

export function runGroups(done: RunItem[]) {
  const blocks: Block[] = []
  const practiced: NonNullable<Training['practiced']> = []
  for (const { focus, actual, serves, sets, reps, situation, status } of results.parse(done)) {
    if (status === '跳过') continue
    const { id, unit } = focusByName(focus)
    const tag = tagFor(focus)
    const serve = serveFor(focus)
    const context = situation === '比赛' ? { match: true as const } : situation && { method: situation }
    const shot = { category: id.split('-')[0], ...(tag && { tag }), ...(serve && { serve }), ...context }
    if (!actual) practiced.push(shot)
    else if (unit === '次' || unit === '轮') practiced.push({ ...shot, unit, amount: actual })
    else if (sets && reps && !serves) {
      for (let n = 0; n < sets; n++) blocks.push({ ...shot, balls: reps })
    } else {
      // A serve sample is a subset, not another drill. An overall score cannot
      // be divided into set-by-set successes the player never reported.
      let remaining = actual
      for (const s of serves ?? []) {
        blocks.push({ ...shot, serve: s.type, balls: s.counted, hits: s.hits })
        remaining -= s.counted
      }
      if (remaining) blocks.push({ ...shot, balls: remaining })
    }
  }
  return { blocks, practiced }
}

export function runTraining(id: string, date: string, items: RunItem[], text: string): Training {
  const { blocks, practiced } = runGroups(items)
  const done = items.filter(r => r.status !== '跳过')
  const kind = done.every(r => r.situation === '比赛') ? '比赛' : done.every(r => r.situation === '对拉') ? '对拉' :
    done.every(r => isServe(r.focus)) ? '发球练习' : '自练'
  return session.parse({
    id, date, kind,
    text: text.trim() || done.map(r => r.focus).join('、'),
    blocks, ...(practiced.length && { practiced }),
  })
}
