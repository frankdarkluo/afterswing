import type { Message } from '../coaching/api.ts'
import { beforeDrill, quiet, safety } from '../feedback/intent.mjs'
import { dateScope, periodWindow } from '../training/dates.ts'
import { offsetDay, type Training } from '../training/training.ts'

// A private read, not a new coaching turn. Use the current text, not rawText (the pre-edit original).
const subjects = {
  反手: /反[手拍]|[单双]反/, 正手: /正[手拍]/, 发球: /(?:^|[^接一二])发球(?!线)|(?:^|[^接])[一二]发|抛球|双误/,
  截击: /截击|截球/, 放小球: /放小球|放短/, 接发: /接[一二]?发/,
}
export type DiaryTopic = keyof typeof subjects
const topics = Object.keys(subjects) as DiaryTopic[]
const comparison = new RegExp(String.raw`^对照(\d{4}-\d\d-\d\d)和(\d{4}-\d\d-\d\d)的(${topics.join('|')})笔记[。？?]?$`)
// A video mark can contain several sentences. Exclude the whole line before matching or quoting.
export const diaryProse = (text: string) => text.replace(/^[^\S\r\n]*视频[^\S\r\n]*·.*$/gm, '')

export function diaryTopics(text: string): DiaryTopic[] {
  const body = diaryProse(text)
  return topics.filter(t => subjects[t].test(body))
}

const rolling = /(?:过去|最?近|这)(?:[两2二]个月|60天|六十天)/
const coachSaid = /(?:教练|老师)[^没未不，。；]{0,10}(?:说|讲|提醒|让我|要求|强调|建议|告诉|提过|指出)/
const reported = (s: string) => coachSaid.test(s) || /(?:球友|搭档|朋友)(?:说|建议|觉得)/.test(s)
const setChange = /第一盘|首盘|第二盘|两盘/
const decline = /(?:别|不想|不要|不用|不必|不许|不需要|不允许|不)(?:你|再|去|帮我)?(?:查|读|翻|回顾|看|参考|引用|调用|用).{0,10}(?:笔记|日记|记录|记忆|档案)/
const timing = /准备|转肩|引拍|拉拍|开拍|把拍子带到后面/
const period = /最近|这阵子|[今昨前]天|[这本上]个?[周月]|星期|礼拜|(?:过去|近|这)[一两二三四五六七八九十\d]+个?[周月天]/

type Query = { tags: DiaryTopic[]; when: string; coach: boolean; prep: boolean }

const firstChange = /最?先(?:乱|变|慢|出问题)的?是(?:脚步|步法|移动|转肩|引拍|节奏|拍面)|(?:脚步|步法|移动|转肩|引拍|节奏|拍面)最?先(?:乱|变|慢|出问题)/
const phase = /(?:引拍|拉拍|转肩|挥拍|触球|击球|随挥|收拍|抛球)(?:的?(?:时|阶段|瞬间|那一刻)|前|后)/
const detail = /^(?:第[一二三四五]盘|[首两]盘|来球|球速|最?先[乱变慢]|(?:脚步|步法|移动|转肩|引拍|节奏|拍面)最?先|(?:不是|而是|只在|是在)(?:脚步|步法|移动|转肩|引拍|触球|击球|拍面)|没听清|没记清|不确定)/

// Keep contiguous details in the player's own words. Never cross a change of shot or speaker.
export function diaryExcerpt(text: string, tag: DiaryTopic, coach = false, prep = false) {
  const parts = diaryProse(text).split(/([，,。；;！？!?\n])/)
  let line = ''
  let extended = false
  const matches = () => subjects[tag].test(line) && (!coach || coachSaid.test(line)) && (!prep || timing.test(line))
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i]
    const sep = parts[i - 1]
    const otherShot = topics.some(t => t !== tag && subjects[t].test(part))
    const newVoice = reported(part) || (/我(?:自己|觉得|认为|猜|感觉)/.test(part) && reported(line))
    if (line) {
      extended ||= !/[,，]/.test(sep)
      const next = part.trimStart()
      const continues = detail.test(next) || (reported(line)
        ? next.search(phase) === 0
        : /^我(?:发现)?/.test(next) && next.replace(/^我(?:发现)?/, '').search(firstChange) === 0)
      const related = !extended || (/[，,。；;！!]/.test(sep) && continues && subjects[tag].test(line))
      if (related && !otherShot && !newVoice && !/^\s*(?:换到|另一场|上次|下次|视频 · )/.test(part)) {
        line += sep + part
        continue
      }
      if (matches()) return line.trim() + (/[？?]/.test(sep) ? sep : '')
    }
    line = otherShot && !subjects[tag].test(part) ? '' : part
    extended = false
  }
  return matches() ? line.trim() : undefined
}

function stated(line: string, fact: RegExp) {
  return !/没听清|没记清|不确定|不知道|说不清|是不是|是否|是.{1,8}还是|吗|[？?]/.test(line) &&
    line.split(/[，,。；;！!]|而是/).some(s => {
      const start = s.search(fact)
      return start !== -1 && !/不是|并非|不在|可能|好像|也许|如果/.test(s.slice(0, start))
    })
}

function lookup(q: string, previous?: Query): Query | undefined {
  const tags = diaryTopics(q)
  const coach = /教练|老师/.test(q)
  const explicit = /日记|笔记/.test(q) && /翻|回顾|复盘|看|查|读|对照|比较|提到|写了|原话|记了|根据|结合|[？?]/.test(q)
  if (explicit) return { tags, when: q, coach, prep: timing.test(q) }
  if (/怎么练|怎么改|求练|练法|有用|有效|帮助|反馈|纠正|目标|不想复盘|如何|应该|怎样|怎么变|落点/.test(q)) return
  // Technical contrasts ("直线和斜线有什么不同？") aren't questions about a player's past.
  if (tags.length && (period.test(q) || /记录/.test(q)) &&
    (/翻翻|回顾|复盘|查[看询]/.test(q) || /我/.test(q) && /怎么了|怎么样了|有什么变化|有变化吗|变化如何/.test(q)))
    return { tags, when: q, coach, prep: timing.test(q) }
  if (!previous) return
  const tail = q.replace(/[呀吧啊呢。？?]+$/, '').replace(/^(那|还有)?(先看|只看|换成|看看)?/, '')
  if (/^(反手|双反|单反|正手|发球|截击|放小球|接发)$/.test(tail)) return { ...previous, tags }
  if (/^(教练|老师)(的|具体)?(原话|说过什么|说了什么|怎么说)$/.test(tail)) return { ...previous, coach: true }
  if (tail.length <= 12 && period.test(tail) && /[天月周回次日号]|星期|礼拜/.test(tail) && !/练|打|拍|球/.test(tail))
    return { ...previous, when: tail }
}

function range(q: string, today: string): { start: string; end: string; last?: boolean } | undefined {
  const span = q.match(rolling)?.[0]
  const scope = dateScope(span ? q.replace(span, '') : q)
  if (!scope || (span && scope.period) || /明天|下周|下月|年|[之以]前|上上|几[天周月]|周[初末]|[天周月]前/.test(q)) return
  if (scope.period) return { ...periodWindow(scope.period, today), last: scope.period === '上次' }
  if (!span?.endsWith('月')) return { start: offsetDay(today, -59), end: today }
  // Two calendar months, exclusive lower bound. Clamp the anchor for short months.
  const [year, month, day] = today.split('-').map(Number)
  const end = new Date(Date.UTC(year, month - 2, 0)).getUTCDate()
  return { start: new Date(Date.UTC(year, month - 3, Math.min(day, end) + 1)).toISOString().slice(0, 10), end: today }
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

export function diaryReply(sessions: readonly Training[] | undefined, today: string, question: string,
  history: readonly (Message & { privateRead?: true })[] = [], expectedIds?: readonly string[]) {
  const q = question.replace(/\s/g, '')
  if (quiet(q) || beforeDrill(q)) return
  if (decline.test(q)) return '这次不查笔记。你想从哪一拍聊起？'
  // Inherit only adjacent private requests, never an answer's quoted words or a model turn.
  let previous: Query | undefined
  for (let i = Math.max(0, history.length - 8); i < history.length; i++) {
    const m = history[i]
    if (m.role !== 'user') continue
    const text = m.text.replace(/\s/g, '')
    previous = history[i + 1]?.privateRead && !decline.test(text) ? lookup(text, previous) : undefined
  }
  const query = lookup(q, previous)
  if (!query) return
  const { tags, when, coach: who, prep } = query
  if (!sessions) return '我还不能查看你的训练笔记。可以在「我的 → 训练档案」开启对话记忆。'
  if (!tags.length) return '想查哪一项？可以说「先看反手」，也可以选正手、发球、接发、截击或放小球。'
  if (tags.length !== 1) return '想先看哪一拍的笔记？一次选一项，更容易把前后两次对上。'
  const tag = tags[0]
  const pair = comparison.exec(when)
  const window = pair ? undefined : range(when, today)
  if (!pair && !window) return `这个时段我还不能准确对照。可以试试「帮我回顾最近 60 天的${tag}笔记」。`
  const days = pair?.slice(1, 3)
  const rows = sessions.filter(row => row.date <= today && (!days || days.includes(row.date)) &&
    (!window || (row.date >= window.start && row.date <= window.end)))
  const selected = selectNotes(rows, tag, { coach: who, prep, exact: !!days, last: window?.last })
  // Local calendar picks are ephemeral, never serialized with a message. Replacing
  // one note with a different note on the same date must not redirect a past read.
  if (expectedIds && (!days || expectedIds.length !== 2 || !selected?.other ||
    days.some((date, i) => ![selected.other, selected.recent].some(r => r?.date === date && r.id === expectedIds[i]))))
    return '选中的笔记有变化，请回日历重新选两篇。'
  if (!selected) return days ? '这两个日期没能分别对应到一篇笔记。请回日历重新选两篇。'
    : `这段时间没找到提到${tag}${prep ? '准备' : ''}${who ? '和教练原话' : ''}的笔记。`
  const { recent, other, acrossSets } = selected
  const quotes = (other ? [other, recent] : [recent]).map(n =>
    `${n.date} · ${n.kind}「${n.line.length > 90 ? n.line.slice(0, 90) + '…' : n.line}」`).join('\n')
  const report = [recent, other].find(n => n && reported(n.line))
  if (report) return `${quotes}\n这是笔记里的转述。${stated(report.line, phase) ? '' : '还记得当时指的是哪一拍、哪个瞬间吗？'}`
  if (other && acrossSets && stated(recent.line, firstChange)) return quotes
  const next = window?.last ? '这是最近一次提到它的记录。'
    : !other ? '还没有另一天的记录可供对照，先不下结论。'
    : acrossSets ? '两次的来球未必一样。第一盘前后，接相近的球时，你感觉哪里先变了？'
    : '把两次放在一起看，来球和当时的感觉有什么不同？'
  return `${quotes}\n${next}`
}
