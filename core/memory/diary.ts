import type { Message } from '../coaching/api.ts'
import { privateLookup, restrictedReply } from '../coaching/grounding.ts'
import { coachSaid, comparison, diaryProse, diaryTopics, mentions, reported, topics, type DiaryTopic } from '../feedback/subjects.ts'
export { comparison, diaryProse, diaryTopics, otherPlayer, reported, type DiaryTopic } from '../feedback/subjects.ts'
import { isSet, practiceTags, setTerm } from '../feedback/context.mjs'
import { beforeDrill, decline, noRetention, playerBoundary, quiet, safety, writingTask } from '../feedback/intent.mjs'
import { methodIn, trainingEvents, trialTags, trialTopics } from '../feedback/trials.ts'
import type { Training } from '../training/training.ts'
import { asksToContinue, asksToPractise, diaryWindow } from './diaryWindow.ts'
import { attemptReply } from './attempts.ts'
import { fragmentReply } from './proposals.ts'
import { termRecall } from './termRecall.ts'

export { decline, asksToContinue, asksToPractise, diaryWindow }

const setChange = new RegExp(`${setTerm.source}|两盘`)

const timing = /准备|转肩|引拍|拉拍|开拍|把拍子带到后面/
const period = /最近|这阵子|[今昨前]天|[这本上]个?[周月]|星期|礼拜|(?:过去|近|这)[一两二三四五六七八九十\d]+个?[周月天]/

type Query = { tags: DiaryTopic[]; when: string; coach: boolean; prep: boolean; subject?: string; calendarIds?: string[] }
type DiaryMessage = Message & { privateRead?: true; calendarIds?: string[] }

export const footwork = '(?:脚步|脚下|步子|步法|移动|脚(?=$|[，,。；;！!？?]|是|没问题|没乱|不乱))'
export const backswing = '(?:转肩|引拍|拉拍)'
export const racketReady = '拍子(?:倒是)?(?:早就|已经)带好了?'
const motion = `(?:${footwork}|${backswing})`
const aspect = `(?:${motion}|节奏|拍面)`
const trouble = '最?先(?:乱|慢(?!慢|下来)|出问题|跟不上)'
export const firstProblem = (part: string, first = trouble) => `${first}的?是${part}(?![和或、])|${part}${first}`
const firstChange = new RegExp(firstProblem(aspect, `(?:${trouble}|最?先变)`))
const unresolved = new RegExp(`(?:${aspect}|脚)(?:还是|[和或、])(?:${aspect}|脚)${trouble}`)
const compared = new RegExp(`比(?:${aspect}|脚)(?=${trouble})`, 'g')
const corrected = new RegExp(`(${trouble}的)不是${motion}[，,]?而?是`, 'g')
const spoken = new RegExp(`(不是${motion}(?:的?问题|[先太]?[乱晚慢迟]了?)?)是(?=我?${motion})`, 'g')

// In “A 比 B 先乱” B is the comparison, not the observation. Keep the original words for quotes.
export function rallyClaim(text: string) {
  if (unresolved.test(text)) return ''
  return text.replace(compared, '').replace(/(^|[，,。；;我是])脚(?=最?先)/g, '$1脚步')
    .replace(corrected, '$1是').replace(spoken, '$1，而是')
}

const phase = /(?:引拍|拉拍|转肩|挥拍|触球|击球|随挥|收拍|抛球)(?:的?(?:时|阶段|瞬间|那一刻)|前|后)/
const detail = new RegExp(`^(?:${setChange.source}|来球|球速|${trouble}|最?先变|${aspect}最?先|(?:不是|而?是|只在|是在)(?:${motion}|触球|击球|拍面)|没听清|没记清|(?:但是?|不过|这?只是)?(?:是?我)?[也还]?(?:不太?确定|拿不准|猜的))`)
const settled = new RegExp(`^(?:我的?)?(?:${motion}(?:没问题|没乱|不乱|不晚)|${racketReady})`)
const ownDetail = /^(?:球一?落地|球[都一]?[弹蹦]|我?(?:人|脚下)?还(?:在找|没站稳|没找好)|(?:后来|回看才|仔细看才)我?(?:才)?发现|(?:这周|现在|目前|后来)(?:已经|调整|好转|好多了))/

// Keep contiguous details in the player's own words. Never cross a change of shot or speaker.
export function diaryExcerpt(text: string, tag: DiaryTopic, coach = false, prep = false) {
  const parts = diaryProse(text).split(/([，,。；;！？!?\n])/)
  let line = ''
  let extended = false
  const matches = () => mentions(line, tag) && (!coach || coachSaid.test(line)) && (!prep || timing.test(line))
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i]
    const sep = parts[i - 1]
    const otherShot = topics.some(t => t !== tag && mentions(part, t))
    const newVoice = reported(part) || (/我(?:自己|觉得|认为|猜|感觉)/.test(part) && reported(line))
    if (line) {
      extended ||= !/[,，]/.test(sep)
      const next = part.trimStart()
      const continues = detail.test(next) || (reported(line)
        ? next.search(phase) === 0
        : ownDetail.test(next) || settled.test(next) || rallyClaim(next.replace(/^(?:而?是)?(?:我(?:发现)?)?/, '')).search(firstChange) === 0)
      const related = !extended || (/[，,。；;！!]/.test(sep) && continues && mentions(line, tag))
      if (related && !otherShot && !newVoice && !/^\s*(?:换到|另一场|上次|下次|视频 · )/.test(part)) {
        line += sep + part
        continue
      }
      if (matches()) return line.trim() + (/[？?]/.test(sep) ? sep : '')
    }
    line = otherShot && !mentions(part, tag) ? '' : part
    extended = false
  }
  return matches() ? line.trim() : undefined
}

export function stated(line: string, fact: RegExp) {
  return !/没听清|没记清|不太?确定|拿不准|猜的|不知道|说不清|是不是|是否|是.{1,8}还是|吗|[？?]/.test(line) &&
    line.split(/[，,。；;！!]|而是/).some(s => {
      const start = s.search(fact)
      return start !== -1 && !/不是|并非|不在|(?:没有?|未)说|可能|好像|也许|如果/.test(s.slice(0, start))
    })
}

export const planFollowUp = /^(?:那|所以|接下来|我|今天|现在|这次|下次|到底|最?应该|最?该|先|可以|要|再|[，,])*(?:怎么练|咋练|如何练|练什么|练啥|怎样练)[呀呢啊吧。？?]*$/
export const settingFollowUp = new RegExp(`^(?:那|如果是|换到|换成|回到|再说|打到)?[，,]?我?(?:平时|平常|练习时?|练球时?|比赛|打比分|实战|${setTerm.source}|快球|慢球|喂球|对拉){1,3}(?:时|里|的|的话)?(?:呢?[，,]我?)?(?:应该|该)?(?:呢|怎么练|怎么办|练什么|还要继续练?吗|还是这组吗)?[呀啊呢。？?]*$`)
const briefPlan = (q: string) => planFollowUp.test(q) || settingFollowUp.test(q)

function lookup(q: string, previous?: Query): Query | undefined {
  const tags = diaryTopics(q)
  const coach = /教练|老师/.test(q)
  const explicit = /日记|笔记/.test(q) && (asksToPractise.test(q) || asksToContinue.test(q) || /翻|回顾|复盘|看|查|读|对照|比较|提到|写了|原话|记了|根据|结合|[？?]/.test(q)) ||
    /记录/.test(q) && /结合|根据|参考/.test(q) && (asksToPractise.test(q) || asksToContinue.test(q))
  if (explicit) return { tags, when: q, coach, prep: timing.test(q) }
  if (/怎么练|怎么改|求练|练法|有用|有效|帮助|反馈|纠正|目标|不想复盘|如何|应该|怎样|怎么变|落点/.test(q)) return
  // Technical contrasts ("直线和斜线有什么不同？") aren't questions about a player's past.
  if (tags.length && (period.test(q) || /记录/.test(q)) &&
    (/翻翻|回顾|复盘|查[看询]/.test(q) || /我/.test(q) && /怎么了|怎么样了|有什么变化|有变化吗|变化如何/.test(q)))
    return { tags, when: q, coach, prep: timing.test(q) }
  if (!previous) return
  const tail = q.replace(/[呀吧啊呢。？?]+$/, '').replace(/^(那|还有)?(先看|只看|换成|看看)?/, '')
  if (/^(反手|双反|单反|正手|发球|[一二]发|[正反]手截击|截击|放小球|接发|战术|比赛策略)$/.test(tail))
    return { ...previous, tags, subject: tail }
  if (/^(教练|老师)(的|具体)?(原话|说过什么|说了什么|怎么说)$/.test(tail)) return { ...previous, coach: true }
  if (tail.length <= 12 && period.test(tail) && /[天月周回次日号]|星期|礼拜/.test(tail) && !/练|打|拍|球/.test(tail))
    return { ...previous, when: tail }
}

function selectNotes(sessions: readonly Training[], tag: DiaryTopic, { coach = false, prep = false, exact = false, last = false } = {}) {
  const found = sessions.flatMap(row => {
    const line = diaryExcerpt(row.text, tag, coach, prep)
    return line ? [{ id: row.id, date: row.date, kind: row.kind, line }] : []
  }).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  if (!found.length || (exact && (found.length !== 2 || found[0].date === found[1].date))) return
  const own = found.filter(n => !reported(n.line))
  const pool = exact || coach || last || !own.length ? found : own
  const recent = pool[0]
  const past = last ? [] : pool.filter(n => n.date < recent.date)
  // Pair a change within a match with a different day that went well, if explicitly recorded.
  const acrossSets = !coach && setChange.test(recent.line)
  const other = (acrossSets && past.find(n => !safety(n.line) && !/没|不|未|如果|[？?]/.test(n.line) &&
    /接上|打回|稳了|顺了|从容|舒服/.test(n.line))) || past[0]
  return { recent, other, acrossSets }
}

// The calendar supplies its authorized date window. Only suggest a pair of first-person observations.
export function diaryPair(sessions: readonly Training[], tag: DiaryTopic): string[] {
  const pair = selectNotes(sessions, tag)
  if (!pair?.other || reported(pair.recent.line) || reported(pair.other.line)) return []
  return [pair.other.id, pair.recent.id]
}

// Inherit only adjacent private requests, never an answer's quoted words or a model turn.
export function previousDiaryQuery(history: readonly DiaryMessage[]) {
  let previous: Query | undefined
  for (let i = Math.max(0, history.length - 8); i < history.length; i++) {
    const m = history[i]
    if (m.role !== 'user') continue
    const text = m.text.replace(/\s/g, '')
    const reply = history[i + 1]
    // A clarification after a failed lookup does not enlarge its calendar selection.
    if (previous && reply?.privateRead && briefPlan(text)) continue
    previous = reply?.role === 'assistant' && reply.privateRead && !decline.test(text) ? lookup(text, previous) : undefined
    // “那反手呢” keeps the original pair, while “那本月呢” starts a different window.
    if (previous && reply?.calendarIds && comparison.test(text)) previous.calendarIds = reply.calendarIds
    if (previous?.calendarIds && !comparison.test(previous.when)) delete previous.calendarIds
  }
  return previous
}

// Excluded evidence can still answer a direct attribution question. Read it
// here only: a partner's words or an untried plan must never enter the index.
function attribution(sessions: readonly Training[] | undefined, today: string, q: string) {
  const who = /(?:我记得|上次|之前|最近|笔记|日记).{0,45}(?:是我自己|是我[吗么]|我本人|谁试)/.test(q)
  const why = /归到|归因|是因为|造成的[吗么]/.test(q) && /比赛|[单双]打|上次|日记|笔记/.test(q)
  if (!who && !why) return
  const method = methodIn(q)
  const [topic, other] = trialTopics(q)
  const range = diaryWindow(q, today)
  if (!topic || other || !range || (why && !method)) return
  if (!sessions) return '我还不能查看训练笔记。可以把要核对的那段贴在这里。'
  const tags = trialTags(q)
  const matches: { day: string; line: string }[] = []
  let latest = ''
  for (const row of sessions) {
    if (row.date < range.start || row.date > range.end || row.date > today || row.date < latest) continue
    const body = diaryProse(row.text)
    if (quiet(body) || noRetention(body) || decline.test(body) || /记错|写错|撤回/.test(body)) continue
    for (const line of body.split(/[。；;！!\n]/)) {
      if (!trialTopics(line).includes(topic)) continue
      const context = trialTags(line + '，' + row.kind)
      if (!tags.every(t => context.includes(t))) continue
      // "Last" selects the day before checking for a report or untried plan, never the reverse.
      if (range.last && row.date > latest) {
        latest = row.date
        matches.length = 0
      }
      matches.push({ day: row.date, line })
    }
  }
  if (!matches.length && !who && !/上次|日记|笔记/.test(q)) return
  const unsure = who ? '从这些笔记还不能确定是谁试的。' : '从这些笔记还不能确定这招起了什么作用。'
  if (matches.length !== 1) return unsure
  const { day, line } = matches[0]
  if (line.length > 120 || /[？?]|不确定|好像/.test(line) || (method && methodIn(line) !== method)) return unsure
  const quote = `${day} 写的是「${line}」。`
  if (/(?:跟我说|告诉我|[^我]说)(?:他|她|自己)/.test(line)) return quote + '这是转述，不能算成你自己的结果。'
  if (/[他她]|搭[档子]|队友|球友|朋友|教练|老师/.test(line)) return unsure
  if (/打算|本来想|说好|计划/.test(line) && /没想起|没试|没用上|没有做|没照做/.test(line))
    return quote + '有计划，但没照做，不能把结果归到这招上。'
  const [trial, otherTrial] = trainingEvents(line)
  if (!line.includes('我') || !trial?.method || otherTrial || trial.veto || trial.unclear || (!trial.reading && !trial.findings.length)) return unsure
  return quote + (who ? '是你自己试的。' : '这是当时的观察，还不能确定是这招起了作用。')
}

export function diaryReply(sessions: readonly Training[] | undefined, today: string, question: string,
  history: readonly DiaryMessage[] = [], expectedIds?: readonly string[]) {
  const q = question.replace(/\s/g, '')
  if (quiet(q) || beforeDrill(q)) return
  if (decline.test(q)) return restrictedReply(history, q)?.text
  if (writingTask(q)) return
  // Calendar selections stay pinned to their two IDs, even if another entry
  // would match the text. Ordinary private reads recompute from live notes.
  if (!expectedIds && !history.at(-1)?.calendarIds) {
    const read = termRecall(sessions, today, q) ?? fragmentReply(sessions, today, q) ?? attemptReply(sessions, today, q)
    if (read) return read
  } else if (privateLookup(q)) return '刚才只选了两篇笔记，不能据此确认整个训练过程。'
  if (playerBoundary(q)) return
  const source = !expectedIds && !history.at(-1)?.calendarIds && attribution(sessions, today, q)
  if (source) return source
  if (!sessions && asksToContinue.test(q) && /上一?[次回]|之前|原来|以前|过去|笔记|日记|记录|反馈/.test(q))
    return '我还不能查看之前的练习。可以在「我的 → 训练档案」开启对话记忆。'
  const previous = previousDiaryQuery(history)
  // A failed private handoff must not quietly resume an unrelated saved/model conversation.
  if (history.at(-1)?.privateRead && decline.test(history.at(-2)?.text ?? '')) {
    if (briefPlan(q)) return '这次也不查笔记。想先练哪一拍？'
    if (/^(?:那)?(?:为什么|为啥)[呢呀。？?]*$/.test(q)) return '你刚才说不想让我参考记录，所以这次没查笔记。'
  }
  if (previous && briefPlan(q)) {
    if (!sessions) return '我还不能查看你的训练笔记。可以在「我的 → 训练档案」开启对话记忆。'
    if (comparison.test(previous.when)) return '刚才那两篇还不足以选练法。可以回日历重新选两篇。'
    if (previous.tags.length !== 1) return '想先练哪一拍？'
    return `只看刚才那段记录，我还拿不准。${previous.tags[0]}最让你费劲的是哪种来球？`
  }
  const query = lookup(q, previous)
  if (!query) return
  const { tags, when, coach: who, prep } = query
  if (!sessions) return '我还不能查看你的训练笔记。可以在「我的 → 训练档案」开启对话记忆。'
  if (!tags.length) return '想查哪一项？可以说「先看反手」，也可以选正手、发球、接发、截击、放小球或战术。'
  if (tags.length !== 1) return '想先看哪一拍的笔记？一次选一项，更容易把前后两次对上。'
  const tag = tags[0]
  const pair = comparison.exec(when)
  const window = pair ? undefined : diaryWindow(when, today)
  if (!pair && !window) return `这个时段我还不能准确对照。可以试试「帮我回顾最近 60 天的${tag}笔记」。`
  const days = pair?.slice(1, 3)
  const shared = tag === '截击' || tag === '放小球' || tag === '发球' || tag === '战术'
  const scope = practiceTags(query.subject ?? when).filter(t => isSet(t) ||
    (shared && ['正手', '反手', '一发', '二发', '单打', '双打'].includes(t)))
  const rows = sessions.filter(row => row.date <= today && (!days || days.includes(row.date)) &&
    (!window || (row.date >= window.start && row.date <= window.end)) && diaryTopics(row.text).includes(tag) &&
    (!scope.length || scope.every(t => practiceTags(diaryProse(row.text)).includes(t))))
  const selected = selectNotes(rows, tag, { coach: who, prep, exact: !!days, last: window?.last })
  // Local calendar picks are ephemeral, never serialized with a message. Replacing
  // one note with a different note on the same date must not redirect a past read.
  const ids = expectedIds ?? (days && query.calendarIds)
  if (ids && (!days || ids.length !== 2 || !selected?.other ||
    days.some((date, i) => ![selected.other, selected.recent].some(r => r?.date === date && r.id === ids[i]))))
    return '选中的笔记有变化，请回日历重新选两篇。'
  if (!selected) return days ? '这两个日期没能分别对应到一篇笔记。请回日历重新选两篇。'
    : `这段时间没找到提到${tag}${prep ? '准备' : ''}${who ? '和教练原话' : ''}的笔记。`
  const { recent, other, acrossSets } = selected
  const quotes = (other ? [other, recent] : [recent]).map(n =>
    `${n.date} · ${n.kind}「${n.line.length > 90 ? n.line.slice(0, 90) + '…' : n.line}」`).join('\n')
  const report = [recent, other].find(n => n && reported(n.line))
  if (report) return `${quotes}\n这是笔记里的转述。${stated(report.line, phase) ? '' : '还记得当时指的是哪一拍、哪个瞬间吗？'}`
  if (other && acrossSets && stated(rallyClaim(recent.line), firstChange)) return quotes
  const next = window?.last ? '这是最近一次提到它的记录。'
    : !other ? '还没有另一天的记录可供对照，先不下结论。'
    : acrossSets ? '两次的来球未必一样。打到那一盘，接相近的球时，你感觉哪里先变了？'
    : '把两次放在一起看，来球和当时的感觉有什么不同？'
  return `${quotes}\n${next}`
}
