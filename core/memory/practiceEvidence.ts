import { publicCards } from '../coaching/library.ts'
import { netShot } from '../coaching/questions.ts'
import { rallyCheck } from '../coaching/rallyCheck.ts'
import { skillCheck } from '../coaching/skillChecks.ts'
import { appliesTo, differentSituation, isSet, isSide, matchesConditions, practiceTags, serveReturn, setTerm } from '../feedback/context.mjs'
import { decline, noRetention, quiet, safety } from '../feedback/intent.mjs'
import { clauseBreak, rejectAdjustment, rejectsMethod, stoppedWorking, trainingEvents, type Observation } from '../feedback/trials.ts'
import { offsetDay, type Training } from '../training/training.ts'
import {
  backswing, diaryExcerpt, diaryProse, diaryTopics, firstProblem, footwork, otherPlayer, racketReady, rallyClaim, reported, stated,
} from './diary.ts'
import { validDay } from './personal.ts'
import { shotEvidence } from './shotEvidence.ts'
import type { Progress, SkillNote } from './skillDecision.ts'

export const late = /跟不上|赶不上|来不及|慢半拍|又.{0,4}赶|状态.{0,6}回到|不[太够]?顺|不行了|掉了|变差/
export const sameSpeed = /(?:来球|球速|速度)(?:的?速度)?(?:都|也|基本|几乎)?(?:差不多|相近|一样|没(?:怎么|什么)?变)/
const feet = new RegExp(firstProblem(footwork))
const looking = /(?:落地|[弹蹦]起|球一[弹蹦])(?:时|的?时候)?.{0,5}还(?:在(?:找位|挪步|倒腾脚)|没(?:有)?(?:站稳|找好位置|到位))/
const prep = new RegExp(`${firstProblem(backswing)}|${backswing}(?:太|有点|还是|总是)?(?:晚|慢|迟)了?`)
const racket = /(?:还?没(?:来得及)?(?:把)?拍子?(?:带|拉)到(?:身后|后面)|拍子?还?没(?:带|拉)?到(?:身后|后面))/
const uncertain = /是不是|不确定|不知道|可能|也许|好像|似乎|猜|以为|如果|假如|说不清|不记得|[?？]/
// “脚步先乱，转肩没问题” only rules out the second cue.
const sameClause = '[^，,。；;！!\n]{0,5}'
const prepCue = `(?:${backswing}|准备)`
const ruledOut = `并非|不是|不在|别${sameClause}|不用[^，,。；;！!\n]{0,4}`
export const notFeet = new RegExp(`(?:${ruledOut})${footwork}|` +
  `${footwork}${sameClause}(?:没有?乱|不乱|没问题|很稳|已经稳了|早就稳了)|(?:已经|早就|一直都?)站稳`)
export const notPrep = new RegExp(`(?:${ruledOut}|没有?(?:一点|任何|什么)?)${prepCue}|` +
  `${prepCue}${sameClause}(?:不晚|没有?晚|不慢|很早|没有?乱|不乱|没问题)|${racketReady}`)
export const withdrawal = /撤回|收回|写错了|记错了|(?:已经|终于|现在|这回|这次)(?:全程|都|也){0,2}(?:能跟上|跟得上)|不再赶|(?:不再|没有?(?:再|出现)?)(?:跟不上|赶不上|来不及|慢半拍)|(?:已经|现在|这周|目前|后来)(?:都|也)?(?:好多了|好转了|没问题了|调整过来)|调整过来就好了/
export const specialty = new RegExp(`截[击球放]|切削|削球|小球|放短|挑高|${serveReturn.source}|网前|高压`)
const worked = /有用(?!力)|管用|有效|有帮助|挺顺|挺好|还行|能跟上|没问题/
const pivot = new RegExp(`(?:[，,。；;！!\n](?:但是?|不过|可是?|而|结果)?|但是?|不过|可是|一到|一(?=打)|换到|换成)(?=(?:我|一到|到了?|打到|一打|一上|一换|在|今天|这次|正式|了){0,3}(?:平时|平常|练习|练球|训练时|打?比赛|打?比分|实战|${setTerm.source}|快球|慢球|喂球|对拉))`, 'g')
// Dictation may omit every comma. Only infer one after a completed claim, not “首盘和第二盘”.
const spokenBreak = new RegExp(`(?:${worked.source}|${stoppedWorking.source}|太[晚迟慢大深]|了)[的了]?(?=打?比赛|打比分|实战|${setTerm.source}|平[时常])`, 'g')
export { rejectsMethod }

// Only an attempt or a qualifier may separate the exercise and its outcome.
const attempt = /(?:[，,]|[这那]个?(?:招|组|套|办法|练法)|[试练做][了过](?:(?:好多|好几|[一二两三四五六七八九十几\d]{1,3})[次回遍组])?|对?我俩?|还是|现在|后来|根本|完全|真的?|[又也就都挺很]){1,8}$/
const settingOnly = new RegExp(`^(?:[正反]手|[单双]打|[一二]发|发球|半?截[击放]|放小球|战术|一?打?比赛|打比分|实战|${setTerm.source}|平[时常]|练习|练球|[快慢]球|喂球|对拉){1,8}$`)
const outcome = new RegExp(`(?:${stoppedWorking.source}|${worked.source})[了的呀啊呢吧俩]{0,3}(?=[，,]|$)`, 'g')
const skillCues = publicCards.flatMap(({ id }) => [skillCheck(id), skillCheck(id, true)]).filter(c => c !== undefined)
const shortCue = (cue: string) => cue.replace(/^(?:小球|二发|截击)/, '')

export function namedSkill(reference: string, words: string) {
  const [match, other] = skillCues.filter(c => c.reference === reference && words.includes(shortCue(c.cue)))
  if (!other) return match?.id
}

function spokenCue(words: string) {
  return words.replace(/球一?落地(?:时|的时候)?[就先]?[看盯](?:一下|着)?拍子/g, '落地时看引拍')
    .replace(/(?:瞄准?|对准)发球区的?正?中(?:间|央)/g, '二发找中间')
    .replace(/盯着?第([一二])跳/g, '看第$1跳')
}

// Partition at each result, not each comma: “A，试了三次，没用，B 有用”.
// An opposing claim about A cancels the inference; praise for B never becomes a vote.
function failedChecks(note: Note, prose: string, before?: string) {
  const titleOnly = 'family' in note && !note.card
  const checks = 'family' in note
    ? skillCues.filter(c => note.card ? c.reference === note.card : c.id.startsWith(note.family + '-'))
    : (['feet', 'prep', 'pace', 'adjust', 'contrast'] as const).map(w => rallyCheck(note.side, w))
  const cue = (name: string) => titleOnly ? name : shortCue(name)
  const failed = new Set<string>(), helped = new Set<string>()
  let last: string | undefined
  for (const line of prose.replace(/[^\S\n]/g, '').split(/[。；;！!\n]|但是?|不过|可是/)) {
    if (/如果|假如|假设|万一/.test(line)) continue
    let start = 0
    for (const hit of line.matchAll(outcome)) {
      const prefix = line.slice(start, hit.index)
      const part = prefix + hit[0]
      start = hit.index + hit[0].length
      if (uncertain.test(part) || /不是|并非|没有?[练试做]|未[练试做]/.test(part)) continue
      let head = prefix.replace(attempt, '')
      const loss = rejectsMethod(part)
      if (loss && before && settingOnly.test(head)) head = before.split(worked)[0].replace(attempt, '')
      if (!titleOnly) head = spokenCue(head)
      const [match, other] = checks.filter(c => head.includes(cue(c.cue)))
      if (other) continue
      if (loss && match && head.endsWith(cue(match.cue))) failed.add(match.id)
      if (head) last = match?.id
      if (last && !loss && positive(part)) helped.add(last)
    }
  }
  return checks.filter(c => failed.has(c.id) && !helped.has(c.id))
}

function positive(text: string) {
  return stated(text, worked) && !stoppedWorking.test(text) && !uncertain.test(text) &&
    !/没(?:有)?[练试做能]|未[练试做]|谈不上|算不上|不(?:太|算|是|够|能|再)|并没/.test(text)
}

// “平时有用，比赛没用” is not a vote on whichever suggestion happens to be last.
export function mixedResults(text: string) {
  if (!worked.test(text) || !rejectsMethod(text)) return
  const scoped = text.replace(spokenBreak, '$&，').split(clauseBreak).filter(s => settingLabel(practiceTags(s)))
  const good = scoped.filter(positive), bad = scoped.filter(rejectsMethod)
  if (good.length !== 1 || bad.length !== 1) return
  const yes = practiceTags(good[0]), no = practiceTags(bad[0])
  if (differentSituation(yes, no)) return { yes: settingLabel(yes), no }
}

// Conditions are fixed labels, not text recovered from the notebook.
export function settingLabel(tags: string[]) {
  const pace = tags.includes('快球') ? '快球' : tags.includes('慢球') ? '慢球' : ''
  const play = tags.includes('喂球') ? `喂${pace || '球'}` : tags.includes('对拉') ? pace + '对拉' : pace ? '接' + pace : ''
  if (tags.includes('比赛')) return (tags.find(t => t === '单打' || t === '双打') ?? '比赛') +
    (tags.find(isSet) ?? '') + play
  return tags.includes('练习') ? '平时' + (play || '练习') : play
}

// Resolve a single explicit contrast, not arbitrary ellipsis across players or shots.
// Only the stroke can carry across the boundary, never a symptom, result or feed.
export function splitSetting(text: string) {
  if (reported(text) || otherPlayer(text) || /如果|假如|也许|不确定|[“「『"]/.test(text)) return
  text = text.replace(spokenBreak, '$&，')
  // “双打，第一盘…” narrows the setting. Only split on a real change;
  // for three or more settings keep just the final unambiguous observation.
  let cut, multiple = false
  for (const boundary of text.matchAll(pivot)) {
    if (boundary.index > 400) break
    const before = text.slice(0, boundary.index), after = text.slice(boundary.index + boundary[0].length)
    const a = practiceTags(before), b = practiceTags(after)
    if (!settingLabel(cut ? practiceTags(before.slice(cut.start)) : a) || (!differentSituation(a, b) &&
        !(b.includes('比赛') && !a.includes('比赛') && /喂球|对拉/.test(before)))) continue
    multiple = !!cut
    cut = { before, after, a, b, start: boundary.index + boundary[0].length }
  }
  if (!cut) return
  const { before, after, a, b } = cut
  const [topic, other] = diaryTopics(text)
  if (!topic || other || topic === '接发' || /一发/.test(text) && /二发|双误/.test(text) ||
      /正[手拍]/.test(text) && /反[手拍]/.test(text) || /单打/.test(text) && /双打/.test(text)) return
  const shot = netShot(text)
  const label = topic === '截击' ? shot === 'vo-06' ? '截放' : shot === 'vo-07' ? '半截击' : topic : topic
  const serve = topic === '发球' ? a.find(t => t === '一发' || t === '二发') : undefined
  const format = b.includes('比赛') && a.includes('比赛') ? a.find(t => t === '单打' || t === '双打') : undefined
  const side = topic === '截击' || topic === '放小球' ? a.find(isSide) ?? '' : ''
  const anchor = serve && !b.includes(serve) ? serve : diaryTopics(after).includes(topic) ? '' : label
  const current = (format && !b.includes(format) ? format : '') + (b.some(isSide) ? '' : side) + anchor + after
  const from = !multiple && positive(before) ? settingLabel(a) : ''
  return { before: multiple ? '' : before, current, from }
}

// “原来我以为 …，后来才发现 …” supplies a new observation, not two diagnoses.
function latestClaim(text: string) {
  const change = /[，,。；;](?:但(?:是)?|不过)?(?:后来|现在|这次|这周|目前|最近|其实)(?:我)?(?:才?发现)?/.exec(text)
  if (change && /以为|猜|以前|之前|原来|上个?月|上周/.test(text.slice(0, change.index)))
    return text.slice(change.index + 1)
  return text
}

// Match a *stated* observation, not a proposed cause, another player's comment or a negated cue.
export function observation(text: string): 'feet' | 'adjust' | 'racket' | 'prep' | undefined {
  const line = rallyClaim(latestClaim(text)).replace(/(落地|弹起|蹦起)(时|的时候)?[，,]/g, '$1$2')
  if (reported(line) || otherPlayer(line) || uncertain.test(line) || withdrawal.test(line)) return
  const adjusting = stated(line, looking)
  const position = !notFeet.test(line) && (adjusting || stated(line, feet))
  const behind = stated(line, racket)
  const preparation = !notPrep.test(line) && (behind || stated(line, prep))
  if (position && preparation) return
  if (position) return adjusting ? 'adjust' : 'feet'
  if (preparation) return behind ? 'racket' : 'prep'
}

function noteTags(row: Training, text: string, split: boolean) {
  const tags = practiceTags(text)
  return split || differentSituation(tags, practiceTags(row.kind)) ? tags : practiceTags(`${row.kind} ${text}`)
}

function rallyEvidence(row: Training, prose: string, split: boolean, from?: string) {
  const [side] = diaryTopics(prose)
  if (side !== '反手' && side !== '正手') return
  const line = diaryExcerpt(prose, side)
  if (!line || diaryTopics(line).length !== 1 || specialty.test(line) || reported(line) || otherPlayer(prose) || /[“「『"]/.test(line)) return
  const current = latestClaim(line)
  const withdrawn = withdrawal.test(current) || /撤回|收回|写错了|记错了|[这那]是上个?(?:月|周|星期|礼拜)的事/.test(prose)
  const fact = withdrawn ? undefined : observation(line)
  const tags = noteTags(row, line, split)
  const later = tags.some(t => isSet(t) && t !== '第一盘')
  const { id, date, kind } = row
  return {
    id, date, kind, side, later, fact, tags, from,
    // Retain the date even when we can't suggest a drill. Do not skip over a newer correction.
    struggle: !withdrawn && (later || split) && stated(current, late),
    lost: !withdrawn && rejectsMethod(current),
    faded: /状态.{0,6}回到/.test(current),
    withdrawn: withdrawn || (!fact && (notFeet.test(current) || notPrep.test(current))),
    same: !uncertain.test(current) && stated(current, sameSpeed),
    grip: /单手?反/.test(line) ? '单反' : /双手?反/.test(line) ? '双反' : undefined,
  }
}

export type RallyNote = NonNullable<ReturnType<typeof rallyEvidence>> & { unsuitable?: string }
export type Note = RallyNote | SkillNote

// Search only the selected days, newest first. A symptom isn't a retrial; both
// days of a proven recovery must follow the objection to that exact exercise.
export function openObjections<T extends Note>(notes: readonly T[] | undefined, tags: string[],
  ...choices: [string, Progress | undefined][]) {
  if (!notes?.length) return
  const objections = choices.flatMap(([id, progress]) => {
    const source = notes.find(n => n.unsuitable === id && appliesTo(n.tags, tags) &&
      matchesConditions(n.tags.filter(t => t !== '稳定性'), tags))
    return !source || (progress?.kind === 'keep' && progress.days[0] > source.date) ? [] : [source]
  })
  if (objections.length) return objections
}

function readNote(row: Training, prose: string, split = false, from?: string, before?: string): Note[] {
  const skill = shotEvidence(prose, 'note')
  const { id, date, kind } = row
  const note: Note | undefined = skill ? { ...skill, id, date, kind, tags: noteTags(row, prose, split), from }
    : rallyEvidence(row, prose, split, from)
  if (!note) return []
  if (!rejectsMethod(prose)) return [note]
  if ('family' in note ? note.ambiguous || note.avoid?.length
    : note.withdrawn || reported(prose) || /[“「『"]/.test(prose) || diaryTopics(prose).length !== 1) return [note]
  const failures = failedChecks(note, 'side' in note ? latestClaim(prose) : prose, from && before)
  // Naming a drill can retire it, but isn't a report of the underlying symptom.
  if ('family' in note && !note.card) note.ambiguous = true
  if (!failures.length) return [note]
  return failures.map(c => 'family' in note ? { ...note, card: c.reference, unsuitable: c.id } : { ...note, lost: true, unsuitable: c.id })
}

function evidence(row: Training): Note[][] {
  if (!validDay(row.date)) return []
  const prose = diaryProse(row.text).trim()
  if (!prose || quiet(prose) || noRetention(prose) || decline.test(prose) || safety(prose) || /弯不下腰/.test(prose)) return []
  const shift = splitSetting(prose)
  const current = shift ? readNote(row, shift.current, true, shift.from, shift.before) : readNote(row, prose)
  const notes = current.length ? [current] : []
  // “平时还行” doesn't replace an earlier, more specific observation, or earn a vote.
  if (shift?.before && current.length && !/以前|上个?月|上周|以为/.test(shift.before)) {
    const earlier = readNote(row, shift.before, true)
    const first = earlier[0]
    if (first && ('family' in first ? first.observed || first.avoid || first.ambiguous
      : first.fact || first.struggle || first.lost || first.withdrawn)) notes.push(earlier)
  }
  return notes
}
export type Experience = Pick<Training, 'id' | 'date'> & Observation
type Indexed = Pick<Training, 'id' | 'text' | 'date' | 'kind'> & { notes: Note[][]; trials?: Experience[] }
export type RallyIndex = {
  live: ReadonlySet<Note>; sorted: readonly Note[]; ambiguous: ReadonlySet<string>
  experiences: readonly Experience[]
  between: (start: string, end: string) => Iterable<Experience>
  contains: (source: Experience) => boolean
}

function experiences(item: Indexed): Experience[] {
  if (item.trials) return item.trials
  const { id, date, text, kind } = item
  if (!validDay(date)) return []
  item.trials = trainingEvents(text, kind).flatMap(({ counts, unclear, ...t }) =>
    !unclear && (t.veto || t.topic && (t.findings.length || t.reading)) ? [{ id, date, ...t }] : [])
  return item.trials
}
export const dayKey = (n: Note) => n.date + ('family' in n ? n.family : n.side) + n.tags.join()
function conflicts(n: Note, r: Note) {
  if (n.unsuitable !== r.unsuitable || n.from !== r.from) return true
  if ('family' in n || 'family' in r)
    return !('family' in n && 'family' in r) || n.card !== r.card || n.observed !== r.observed || n.ambiguous !== r.ambiguous
  return r.fact !== n.fact || r.same !== n.same || r.later !== n.later || r.lost !== n.lost ||
    r.kind !== n.kind || r.withdrawn !== n.withdrawn || r.struggle !== n.struggle || r.tags.join() !== n.tags.join()
}

// One cache per authorized notebook. A sync may recreate every JS row; parse only changed prose.
// Decisions hold the identity of a small projection, not the note, rawText or a generated summary.
export function createRallyIndex(today?: string) {
  const cutoff = today ? offsetDay(today, -90) : ''
  let cache = new Map<string, Indexed>()
  let snapshot: RallyIndex | undefined
  return (sessions: readonly Training[]) => {
    const next = new Map<string, Indexed>()
    let changed = sessions.length !== cache.size
    for (const row of sessions) {
      const old = cache.get(row.id)
      const { id, text, date, kind } = row
      const item = old && old.date === date && old.kind === kind && old.text === text
        ? old : { id, text, date, kind, notes: evidence(row) }
      changed ||= old !== item
      next.set(row.id, item)
    }
    if (!changed && snapshot) return snapshot
    cache = next
    const live = new Set<Note>(), days = new Map<string, Note[]>(), ambiguous = new Set<string>()
    // Two losses in one passage are not two conflicting reports of the same day.
    for (const { notes } of cache.values()) for (const passage of notes) {
      const key = dayKey(passage[0])
      const first = days.get(key)
      if (first && (first.length !== passage.length || first.some((n, i) => conflicts(n, passage[i])))) ambiguous.add(key)
      else days.set(key, passage)
      for (const note of passage) live.add(note)
    }
    const sorted = [...live].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    // Warm only the recommendation window and enduring vetoes. Older observations
    // are read on an explicit date lookup, never copied into the player profile.
    const rows = [...next.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    const trials = rows.flatMap(row => row.date >= cutoff ? experiences(row) :
      rejectAdjustment.test(row.text) ? experiences(row).filter(t => t.veto) : [])
    function* between(start: string, end: string) {
      for (const row of rows) {
        if (row.date < start) break
        if (row.date <= end) yield* experiences(row)
      }
    }
    snapshot = { live, sorted, ambiguous, experiences: trials, between,
      contains: source => next.get(source.id)?.trials?.includes(source) ?? false }
    return snapshot
  }
}
