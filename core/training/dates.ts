import { localDay } from '../feedback/context.mjs'
import { offsetDay, startOfWeek } from './training.ts'

export type Period = '今天' | '昨天' | '前天' | '本周' | '上周' | '本月' | '上月' | '过去 7 天' | '上次' | '累计'

export function dateOf(date: string, today: string) {
  const [year, month, day] = date.split('-')
  return `${today.startsWith(year) ? '' : year + ' 年 '}${+month} 月 ${+day} 日`
}

const dates: [Period, RegExp][] = [
  ['过去 7 天', /(?:过去|最?近)(?:7天|七天|一周)/],
  ['上周', /上一?个?(?:周|星期|礼拜)/],
  ['本周', /[本这]个?(?:周|星期|礼拜)/],
  ['上月', /上一?个?月/], ['本月', /[本这]个?月/],
  ['今天', /今天|今日/], ['昨天', /昨天|昨日/], ['前天', /前天/],
]
const lastDay: [Period, RegExp] = ['上次', /(?:最近|上|最后)一?[次回]/]

// An unsupported date is different from no date: never broaden “上周三” to the whole notebook.
export function dateScope(q: string) {
  const date = dates.find(([, pattern]) => pattern.test(q)) ?? (lastDay[1].test(q) ? lastDay : undefined)
  const rest = date ? q.replace(date[1], '') : q
  if (dates.some(([, pattern]) => pattern.test(rest)) ||
    /上上个?[周月]|年|周末|月[初底末中]|(?:周|星期|礼拜)[一二三四五六日天](?!发|共)/.test(q) ||
    /月|[一两二三四五六七八九十零〇\d]+个?(?:天|周|星期|礼拜|日|号)|\d+[./-]\d+/.test(rest) ||
    (date?.[0].endsWith('月') && /[上下]半|某天|第.{1,3}周|周[一二三四五六日天]/.test(rest))) return
  return { period: date?.[0], rest }
}

// Both ends are inclusive local calendar days. Never count the rest of this week/month as played.
export function periodWindow(period: Period, today: string) {
  const monday = startOfWeek(today)
  const month = today.slice(0, 8) + '01'
  const lastMonthEnd = offsetDay(month, -1)
  const start = period === '本月' ? month : period === '上月' ? lastMonthEnd.slice(0, 8) + '01'
    : period === '本周' ? monday : period === '上周' ? offsetDay(monday, -7)
    : period === '过去 7 天' ? offsetDay(today, -6) : period === '昨天' ? offsetDay(today, -1)
    : period === '前天' ? offsetDay(today, -2) : period === '今天' ? today : ''
  const end = period === '上月' ? lastMonthEnd : period === '上周' ? offsetDay(monday, -1)
    : period === '昨天' || period === '前天' ? start : today
  return { start, end }
}

export function feedbackWindow(text: string, today = localDay()) {
  // “哪两天” requests evidence, not the last two days.
  const q = text.replace(/\s/g, '').replace(/哪[一两几]?天/g, '')
  const scope = dateScope(q)
  if (!scope || /(?:最近|过去|这|前)几(?:天|周)|(?:上|本|这)周[末初]|(?:周|月|天)之?[前后]|明天|下周/.test(q))
    return 'unsupported' as const
  if (scope.period && scope.period !== '上次') return periodWindow(scope.period, today)
}
