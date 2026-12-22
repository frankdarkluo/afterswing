import { countOf } from '../feedback/results.ts'
import { decline, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { diaryProse } from '../feedback/subjects.ts'
import { dateScope, periodWindow } from '../training/dates.ts'
import { offsetDay, startOfWeek, type Training } from '../training/training.ts'
import { validDay } from './personal.ts'

export const asksToPractise = /(?:怎么|怎样|如何|咋)(?:去|开始)?(?:训?练|安排训练)|练(?:点|些)?什么|给我.{0,5}练(?:法|习)|来一组/
export const asksToContinue = /(?:继续|接着)(?:这么|这样|照旧|按.{0,8}|原来[的那组]*|之前的?|上次的?)?练|还[要该能]?练.{0,6}(?:上次|原来|之前|这组|那组)|(?:继续|坚持)(?:下去)?(?:吗|呢|[？?]|.{0,6}(?:练|这组|那组|还是))|(?:要不要|该不该|需要|还是|应该|要|该)换(?:个|一?种)?练法|(?:[这那][组招]|练法)还[要该能]?用吗|这组还(?:要|该)?练吗|还是这组吗/
const rolling = /(?:过去|最?近|这)(?:[两2二]个月|60天|六十天)/

export function diaryWindow(q: string, today: string): { start: string; end: string; last?: boolean; fixed?: true } | undefined {
  // “今天怎么练” dates the practice, not the notes. Keep “今天的日记” and ambiguous ranges intact.
  if (asksToPractise.test(q) || asksToContinue.test(q))
    q = q.replace(/(?:今天|今日)(?=[^日记笔录，,。]{0,16}(?:怎么|怎样|如何|咋|练什么|继续|坚持|换练法))/, '')
  const span = q.match(rolling)?.[0]
  const scope = dateScope(span ? q.replace(span, '') : q)
  if (!scope || (span && scope.period) || /明天|下周|下月|年|[之以]前|上上|几[天周月]|周[初末]|[天周月]前/.test(q)) return
  if (scope.period) return { ...periodWindow(scope.period, today), last: scope.period === '上次', fixed: true }
  if (!span?.endsWith('月')) return { start: offsetDay(today, -59), end: today }
  // Two calendar months, exclusive lower bound. Clamp the anchor for short months.
  const [year, month, day] = today.split('-').map(Number)
  const end = new Date(Date.UTC(year, month - 2, 0)).getUTCDate()
  return { start: new Date(Date.UTC(year, month - 3, Math.min(day, end) + 1)).toISOString().slice(0, 10), end: today }
}

const calendar = /(?:(\d{4})年)?([一二三四五六七八九十\d]{1,2})月(?:([一二三四五六七八九十\d]{1,3})[日号])?|(\d{4}-\d\d-\d\d)|(上一?个?|[本这]个?)?(?:周|星期|礼拜)([一二](?!发|共)|[三四五六日天])/
const temporal = /[年月周]|[昨前今明][天日]|近来|最近|这阵子|近[几\d一两三四五六七八九十]|[天日号][前后]|星期|礼拜|[零一二两三四五六七八九十\d][日天号]|\d[./-]\d/
const unsupported = /明[天日]|后天|大前天|[前昨今明][早晚夜]|[上下]午|早上|晚上|下(?:一?个)?(?:周|月|星期|礼拜)|上上|[春夏秋冬][季天训节]|赛季|季度|[上中下]旬|[上下]半[月季]|[几些]个?(?:[天周月]|日子|星期|礼拜)|(?:过去|近|这|前|上)(?:几|两|[二三四五六七八九十\d]+)[场次回]/
const partial = /(?:月|周|星期|礼拜|[今昨前]天)(?:[之以]?[前后]|的?[前后上下]半|初|末)|月的?(?![一二]发|一共)[零一二三四五六七八九十\d]/

// The reference day is the day the player wrote “照周一那招”, not the day they ask.
export function calendarDate(q: string, today: string) {
  const match = calendar.exec(q)
  if (!match) return
  const [literal, year, month, day, iso, week, weekday] = match
  const before = q.slice(0, match.index), after = q.slice(match.index + literal.length)
  if (unsupported.test(q) || temporal.test(before) || temporal.test(after) ||
      /[零一二三四五六七八九十\d][和或、-]?$|[至到]$/.test(before) || /^(?:[之以]?[前后]|[初底中末到至]|\d)/.test(after)) return
  // “七月二十” must not turn into all of July. “七月二发” names a serve.
  if (month && !day && partial.test(q)) return
  if (iso) return validDay(iso) ? { start: iso, end: iso } : undefined
  if (weekday) {
    const index = '一二三四五六日'.indexOf(weekday === '天' ? '日' : weekday)
    const start = offsetDay(startOfWeek(today), index - (week?.startsWith('上') ? 7 : 0))
    return { start, end: start }
  }
  const m = countOf(month), d = day ? countOf(day) : 1
  const start = `${year ?? today.slice(0, 4)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  if (!validDay(start)) return
  const end = day ? start : new Date(Date.UTC(Number(start.slice(0, 4)), m, 0)).toISOString().slice(0, 10)
  return { start, end }
}

type Window = { start: string; end: string; last?: boolean; fixed?: true }

// “最早” may lift the default lookback, never a stated month or an unsupported range.
export function requestedWindow(q: string, today: string, all = false): Window | undefined {
  const request = q.replace(/\s/g, '').replace(/哪一?[天年]|几月几[日号]|几号|(?:是在?|在)几月/g, '')
  if (calendar.test(request)) {
    const range = calendarDate(request, today)
    if (!range || range.start > today) return
    return { ...range, end: range.end < today ? range.end : today, fixed: true }
  }
  if (unsupported.test(request) || partial.test(request) || /(?:近|这|前|过去)几日/.test(request)) return
  const bounded = temporal.test(request) || rolling.test(request)
  if (all && !bounded) return { start: '', end: today }
  return diaryWindow(bounded ? request : request.replace(/[以之]前/g, ''), today)
}

// A pair is two single-day lookups, not permission to read the interval
// between them. Validate both with the single-date rules, including modifiers.
const days = new RegExp(`${calendar.source}|[今昨前]天`, 'g')
export function requestedPair(q: string, today: string) {
  const [a, b, extra] = q.matchAll(days)
  if (!a || !b || extra || a[0] === b[0] || a[0].endsWith('月') || b[0].endsWith('月')) return
  const pair = [b, a].map(other => requestedWindow(q.replace(other[0], '·').replace(/(?:从)?·到|到·/g, '·'), today))
  if (pair.some(r => !r?.fixed || r.start !== r.end) || pair[0]?.start === pair[1]?.start) return
  return pair.map(r => r!.start).sort()
}

// Reconstruct from current, visible revisions on a private read. Never index
// pre-edit text, model answers or video annotations as practice evidence.
export function visibleEntries(sessions: readonly Training[], range: Window) {
  const rows = []
  for (const row of new Map(sessions.map(r => [r.id, r])).values()) {
    if ('deleted' in row || 'type' in row || !validDay(row.date) || row.date < range.start || row.date > range.end) continue
    const prose = [row.text, ...(row.blocks ?? []).map(b => b.note ?? '')]
      .map(text => diaryProse(text).trim()).filter(Boolean).join('\n')
    if (!prose || quiet(prose) || noRetention(prose) || decline.test(prose) || safety(prose)) continue
    rows.push({ id: row.id, date: row.date, kind: row.kind, prose })
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

// A stable row identity is useful for a local check-in, not part of a read packet.
export function visibleNotes(sessions: readonly Training[], range: Window) {
  return visibleEntries(sessions, range).map(({ date, kind, prose }) => ({ date, kind, prose }))
}
