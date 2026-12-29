import { z } from 'zod'
import { noRetention, safety } from '../feedback/intent.mjs'
import { focuses } from './planCatalog.ts'

// Shared validation for text pasted from another app. Never deserialize a chat as a fact.
const privateOrActive = /[\p{Cc}\p{Cf}\u2028\u2029<>`]|\b(?:https?:|www\.|data:|file:|javascript:|bearer\s|sk-[a-z0-9_-]{10})|(?:api[_ -]?key|密钥|令牌|授权码|密码)\s*[:：=]|[\w.+-]+@[\w.-]+\.[a-z]+/iu
export const safePlanText = (max: number) => z.string().trim().min(1).max(max)
  .refine(t => !privateOrActive.test(t) && !safety(t), '请只保留简短、安全的网球练习内容。')

const score = /\d+\s*%|\d+\s*\/\s*\d+|[\d零〇一二两三四五六七八九十百]+\s*(?:球|个|发)\s*[,里]?\s*(?:进|中|达标)|(?:打了|完成了?|实打|发进|命中|进了)\s*(?:\d+|[零〇一二两三四五六七八九十百]+[球个发组])/
export const containsPlanResult = (text: string) => score.test(text.normalize('NFKC'))
export const noteTypes = ['个人感受', '教练反馈', 'AI 假设'] as const
export const memorySuggestion = z.strictObject({
  type: z.enum(noteTypes),
  focus: z.string().trim().refine(name => focuses.some(f => f.label === name)),
  text: safePlanText(160).refine(t => !containsPlanResult(t) && !/风况|风速|风向/.test(t) && !noRetention(t), '记忆只留想法，不填成绩。'),
})
export type MemorySuggestion = z.infer<typeof memorySuggestion>

// Pre-selection receipts used a single checkbox. Read those verbatim; new
// exports opt into each source separately, before ranking or counting notes.
export function selectedNoteTypes(selection?: boolean | MemorySuggestion['type'][]) {
  return selection === true ? noteTypes : selection || []
}
