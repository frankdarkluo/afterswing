import { actualSituation, offsetDay, strokes, type Training, type Block } from '@afterswing/core'
import { diaryExcerpt, diaryPair, diaryProse, diaryTopics, type DiaryTopic } from '@afterswing/core/memory/diary.ts'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { topics } from '../today/home.ts'
import { exercise, type Exercise } from '../today/drills.ts'

export function short(date: string) {
  return `${+date.slice(5, 7)} 月 ${+date.slice(8)} 日`
}

export function note(row: Training) {
  return row.text || row.score || row.blocks.map(b => `${strokes[b.category].name} ${b.balls} 球`).join(' · ')
}

export function linked(row: Training): Exercise | undefined {
  const topic = topics.find((key) => key === row.practice?.topic)
  return topic && row.practice && { topic, alternate: row.practice.alternate }
}

export type Series = { name: string; rows: Training[]; days: number; subject?: DiaryTopic }

const categoryName = (id: string) => id === 'rt' ? '接发' : strokes[id]?.name

function noteSubjects(text: string) {
  const mentions = diaryTopics(text)
  const names = new Set<string>(mentions)
  for (const word of diaryProse(text).match(/切削|步法|脚步|高压|挑高|战术/g) ?? [])
    names.add(word === '脚步' ? '步法' : word === '挑高' ? '挑高球' : word)
  return { names, mentions }
}

// A note can mention a serve but contain a recorded backhand drill. Show why it belongs to this topic.
export function topicPreview(row: Training, name: string) {
  const { names, mentions } = noteSubjects(row.text)
  if (!names.has(name)) {
    const groups = row.blocks.filter(b => categoryName(b.category) === name)
    const pick = linked(row)
    const words = groups.map(b => {
      const balls = b.hits === undefined ? b.balls : `${b.hits} / ${b.balls}`
      const method = actualSituation(row, b) === '比赛' ? '比赛' : b.method
      return `${method ? method + ' ' : ''}${balls} 球`
    }).join('、') || (pick && categoryName(lessons[pick.topic].card.split('-')[0]) === name && exercise(pick).drill)
    return { words: words ? `${name} · ${words}` : name, highlight: name, index: 0 }
  }
  const body = diaryProse(row.text).trim()
  const tag = mentions.find(t => t === name)
  const line = (tag ? diaryExcerpt(body, tag) : body.split(/[。；！？\n]/).find(s => noteSubjects(s).names.has(name)))?.trim() || body
  const words = body.length > 56 || body.includes('\n') ? line : body
  // Consume 挑高球 as a shot, not a 高球 condition. Keep the match in its own passage.
  const terms = /挑高球|(?:第[一二三四五]盘|首盘)(?:之?[前后])?|[快慢深浅高低]球|喂球|对拉/g
  const condition = [...line.matchAll(terms)].find(([word]) => word !== '挑高球')
  const start = words.indexOf(line)
  const offset = condition?.index ?? line.indexOf(name)
  return { words, highlight: condition?.[0] ?? name, index: start < 0 || offset < 0 ? -1 : start + offset }
}

// Compare days, not mentions. Structured drills can be browsed without pretending
// that the player wrote a sentence which the coach could quote.
function series(rows: Training[]) {
  const groups = new Map<string, Series>()
  for (const row of rows) {
    const { names, mentions } = noteSubjects(row.text)
    const pick = linked(row)
    const categories = [...row.blocks, ...row.practiced ?? []].map(b => b.category)
    if (pick) categories.push(lessons[pick.topic].card.split('-')[0])
    for (const id of categories) {
      const name = categoryName(id)
      if (name) names.add(name)
    }
    for (const name of names) {
      const group: Series = groups.get(name) ?? { name, rows: [], days: 0 }
      if (row.date !== group.rows.at(-1)?.date) group.days++
      group.rows.push(row)
      group.subject ??= mentions.find(t => t === name)
      groups.set(name, group)
    }
  }
  return [...groups.values()].sort((a, b) => b.days - a.days || b.rows.length - a.rows.length)
}

export function calendarHistory(sessions: readonly Training[], today: string) {
  const past = sessions.filter(s => s.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  const start = offsetDay(today, -59)
  const rows = past.filter(s => s.date >= start)
  const recent = series(rows)
  const all = rows.length === past.length ? recent : series(past)
  return { past, all, recent, canCompare: all[0]?.days > 1 }
}

export function initialPair({ rows, subject }: Series) {
  const ids = subject && diaryPair(rows, subject)
  if (ids?.length) return ids
  const earlier = rows.find(s => s.date !== rows[0].date)
  return earlier ? [earlier.id, rows[0].id] : [rows[0].id]
}

// Date-only handoff must be unambiguous. Do not insert excerpts or IDs into a draft.
export function comparisonDraft({ rows, subject }: Series, pair: Training[]) {
  if (!subject || pair.length !== 2 || pair[0].date === pair[1].date) return
  for (const item of pair) {
    const matches = rows.filter(r => r.date === item.date && diaryTopics(r.text).includes(subject))
    if (matches.length !== 1 || matches[0].id !== item.id) return
  }
  return `对照 ${pair[0].date} 和\n${pair[1].date} 的${subject}笔记`
}

type Review = { previous: Training; group?: Block; totals?: [string, string]; subject?: string }
function rate(row: Training, target: Block, situation: string) {
  const blocks = row.blocks.filter(
    (b) =>
      b.category === target.category &&
      actualSituation(row, b) === situation &&
      b.tag === target.tag &&
      b.serve === target.serve &&
      b.hits !== undefined,
  )
  if (!blocks.length) return
  const hits = blocks.reduce((n, b) => n + b.hits!, 0)
  const balls = blocks.reduce((n, b) => n + b.balls, 0)
  return hits + ' / ' + balls + ' 球'
}

// Explicit exercise wins. Never infer an exercise or a response from a nearby date.
// Otherwise compare recorded groups with the same feed, or quote two single-stroke notes.
export function compareTraining(now: Training, rows: Training[]): Review | undefined {
  const past = rows
    .filter((r) => r.date < now.date && r.id !== now.id)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  if (now.practice) {
    const p = linked(now)
    if (!p) return
    const previous = past.find((r) => r.practice?.topic === p.topic && r.practice.alternate === p.alternate)
    return previous && { previous }
  }
  const plain = past.filter((r) => !r.practice)
  if (now.blocks.length) {
    for (const previous of plain) {
      for (const group of now.blocks) {
        const situation = actualSituation(now, group)
        if (group.hits === undefined || !situation || situation === '其他') continue
        const before = rate(previous, group, situation)
        if (before) return { previous, group, totals: [before, rate(now, group, situation)!] }
      }
    }
    return
  }
  const { names } = noteSubjects(now.text)
  if (names.size !== 1) return
  const [subject] = names
  const previous = plain.find((row) => {
    if (row.blocks.length || row.kind !== now.kind) return false
    const earlier = noteSubjects(row.text).names
    return earlier.size === 1 && earlier.has(subject)
  })
  return previous && { previous, subject }
}
