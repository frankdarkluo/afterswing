import { lessons } from '../coaching/homeLessons.ts'
import { cardContext, groups, lessonFor, publicCards } from '../coaching/library.ts'
import { recentOn } from '../feedback/context.mjs'
import { quiet, safety } from '../feedback/intent.mjs'
import { personalModel } from './personal.ts'
import { coachInput, coachRecall, selectRecall } from './recall.ts'

// Offline experiment only. Nothing here subscribes to taps or writes back to the player.
type Signal = { day: string } & (
  | { type: 'question'; text: string }
  | { type: 'watch'; card: string; seconds: number; views: number }
)
type Snapshot = { entries: Parameters<typeof personalModel>[0]; signals: Signal[] }

const labels = {
  change: '你感觉首盘之后反手没那么顺了',
  timing: '你留意到球弹起时，反手准备还没做完',
  rush: '你觉得对拉提速后有点赶',
  slow: '你觉得接慢球比较从容',
  counter: '有些反手快球你也接上了',
  rhythm: '你觉得反手跟不上节奏',
  mobility: '你说弯腰有些困难',
  reported: '你转述了教练关于拍面的提醒',
}
const limited = /弯不下腰|弯不了腰|没法弯腰|腰.{0,3}弯不下|弯腰.{0,3}(?:困难|费劲|受限)/
const reported = /(?:教练|老师)[^：:，,。]{0,10}(?:说|提醒|建议|强调|让我|讲|提过)/

// Backhand pilot: project explicit observations only. Don't combine different strokes or
// turn quoted advice, negation or a question into evidence of a technical problem.
function dimension(text: string): keyof typeof labels | undefined {
  if (!groups(text).includes('bh') || safety(text) ||
    /[?？]|如果|假如|是否|并非|不是|不再|没说|没让|不觉得|没觉得|并不|不舒服|没有|没能|没接|没打回/.test(text)) return
  if (reported.test(text)) return /拍面|压拍/.test(text) ? 'reported' : undefined
  if (limited.test(text)) return 'mobility'
  if (/(?:首|第一)盘.{0,6}(?:后|结束|打完)|第二盘/.test(text) && /回落|回到|下滑|不如|变差|又.*跟不上/.test(text)) return 'change'
  if (/(?:弹起|反弹|弹地|落地)(?!之?前)/.test(text) && /引拍|转肩|拉拍|准备|球拍|拍子/.test(text) &&
      /还没|尚未|仍没|才开始/.test(text)) return 'timing'
  if (/慢球|慢速/.test(text) && /舒服|从容|很稳|挺顺/.test(text)) return 'slow'
  if (/快球|快速来球/.test(text) && /接上|接到了|打回|能接住/.test(text)) return 'counter'
  const rushed = /手忙脚乱|仓促|有点赶|来不及|慢半拍|跟不上/.test(text)
  if (rushed && /节奏/.test(text)) return 'rhythm'
  if (rushed && /对拉/.test(text) && /提速|加速|球速变快/.test(text)) return 'rush'
}

export function seasonContext(question: string, today: string, allowed?: Snapshot) {
  if (quiet(question) || safety(question) || /不[太大]舒服/.test(question))
    throw new Error('仅记录或明确不适：沿用设备端处理，不发模型')
  // The archive keeps rawText for provenance. A correction in the editable text must win on recall.
  const model = allowed && personalModel(allowed.entries.map(row =>
    'blocks' in row && row.rawText !== undefined ? { ...row, rawText: row.text } : row), today)
  const recall = model && coachRecall(model)
  const blocked = recall ? selectRecall(recall, [], question).blocked : new Set<string>()
  const recent = (day: string) => recentOn(day, today) && Date.parse(today) - Date.parse(day) < 60 * 86_400_000
  const backhand = groups(question).includes('bh')
  const evidence = (model?.observations ?? []).flatMap((o) => {
    if (!backhand || o.source !== 'training' || !recent(o.at)) return []
    return o.detail.split(/[。；！\n]|[,，](?=[^，,。]{0,6}正手)/).flatMap((sentence) => {
      const key = dimension(sentence)
      return key ? [{ key, at: o.at, sourceRecordId: o.sourceRecordId, label: labels[key] }] : []
    })
  }).sort((a, b) => a.at.localeCompare(b.at))

  // Repeat views and dwell time can break a tie in interest, never create evidence or a drill.
  const score = new Map<string, number>()
  for (const s of allowed?.signals ?? []) {
    if (!recent(s.day) || !backhand) continue
    const id = s.type === 'question' ? coachInput(undefined, [], s.text).cards[0]?.id : s.card
    if (!id?.startsWith('bh-') || blocked.has(id) || !publicCards.some((card) => card.id === id)) continue
    const weight = s.type === 'question' ? 1 : Math.min(s.views / 3, 1) * Math.min(s.seconds / 60, 1)
    if (weight > 0) score.set(id, (score.get(id) ?? 0) + weight)
  }
  const interest = [...score].sort((a, b) => b[1] - a[1])[0]?.[0]
  const { double, single } = cardContext([], question, recall?.facts.backhand)
  const mobility = limited.test(question)
  const quote = reported.test(question) || /(?:教练|老师).{0,15}(?:意思|原话|没听清)/.test(question)
  const emotional = /输|沮丧|挫败|失落|难过|难受|郁闷|烦|丧|烂|糟|泄气|吐槽|发泄|牢骚|抱怨|想说说|不开心|心情不好/.test(question)
  const optOut = /只想说|吐槽|发泄|牢骚|别教|不用教|不想练|不练|先别|先不|不要建议|别给.{0,4}建议/.test(question)
  const asksPractice = !mobility && !quote && !optOut && /想练|怎么练|练习|练一|练法|练练|来一组|怎么改|示范/.test(question)
  const needsGrip = backhand && asksPractice && !single && !double
  const review = !mobility && !quote && !optOut && !asksPractice && (!emotional || /复盘|回顾|[？?]/.test(question))
  const cards = asksPractice && double && !single ? coachInput(recall, [], question).cards.flatMap(({ id }) => {
    const key = lessonFor(id)
    const anim = publicCards.find((card) => card.id === id)?.anim
    if (!key || !anim || !id.startsWith('bh-') || blocked.has(id)) return []
    return [{ ...lessons[key], motion: { id: anim.id, phase: anim.phase } }]
  }) : []
  return { evidence, interest, cards, excluded: blocked.size > 0, mobility, quote, needsGrip, emotional, review }
}
