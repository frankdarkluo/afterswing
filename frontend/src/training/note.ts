import { safety } from '@afterswing/core/feedback/intent.mjs'
import { labelReturns } from '@afterswing/core/feedback/context.mjs'
import type { Training } from '@afterswing/core'
import { capture, quiet, topicOf } from '@afterswing/core/coaching/notebook.mjs'

// Candidates only. Do not manufacture a counted training group from a mention.
export function noteFields(text: string) {
  const { minutes, kind, score, rival } = capture(text)
  const strokes = labelReturns(text)
  const serving = /发球练|练了?.{0,6}发球|二发练|一发练/.test(strokes)
  const mixed = serving && /正[手拍]|反[手拍]|[单双]反|接发|截击|放小球|挑高|步法|高压/.test(strokes)
  const activity: Training['kind'] =
    kind === '比赛'
      ? '比赛'
      : /上课|教练课/.test(text)
        ? '上课'
        : mixed ? '自练' : /对拉/.test(text)
          ? '对拉'
          : serving
            ? '发球练习'
            : '自练'
  return {
    kind: activity,
    minutes: minutes ?? undefined,
    score: activity === '比赛' ? score : undefined,
    rival: activity === '比赛' ? rival : undefined,
  }
}
export function noteTopics(text: string) {
  return [
    ...new Set(
      (labelReturns(text).match(/正手|反手|双反|双手反拍|接发|发球|一发|二发|抛球|截击|切削|步法|高压/g) ?? []).map(
        (word) => topicOf(word) ?? word,
      ),
    ),
  ]
}
export function noteOnly(text: string) {
  return quiet(text) || /不用教练|不想问|(?:别|不要|不想|不用)(?:听|给我|给)?建议/.test(text)
}
// Keep the user's words and use them only when they choose to ask.
export function concern(text: string) {
  if (noteOnly(text)) return
  if (safety(text)) return text
  return text
    .split(/[，。！？；,;?!\n]/)
    .map((part) => part.trim())
    .find(
      (part) =>
        /下网|出界|[打太很偏]晚|容易晚|来不及|慢半拍|跟不上|打不准|不稳|双误|抛不准|总是晚|总晚|怎么办|怎么练/.test(
          part,
        ) &&
        !/不再|没再|没有|没怎么|不怎么|不会再|很少|不容易|好多了|解决了|没下网|没出界|不下网|不出界|减少了/.test(
          part,
        ),
    )
}
