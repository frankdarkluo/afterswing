import { z } from 'zod'
import { focuses, focusFor, tagFor } from '../coaching/planCatalog.ts'
import type { PackSettings, SavedPlan } from '../coaching/planExchange.ts'
import { memorySuggestion, safePlanText, selectedNoteTypes, type MemorySuggestion } from '../coaching/planText.ts'
import { differentSituation, practiceTags, recentOn } from '../feedback/context.mjs'
import { decline, noRetention, safety } from '../feedback/intent.mjs'
import { feedbackCandidates } from '../training/noteCapture.ts'
import { availableRuns, localRevision } from '../training/planRuns.ts'
import { posePhases } from '../training/poseFeatures.ts'
import { actualSituation, type Training } from '../training/training.ts'
import { validDay } from './personal.ts'
import { type PlanContextSource, fitsShot, shareableShot, withheldSources, withholdFromPack, withholdRun } from './planContext.ts'
import { archiveShots, type ArchiveShot } from './shotArchive.ts'

export { fitsShot, memorySuggestion, type MemorySuggestion }

export const savedMemory = memorySuggestion.safeExtend({
  id: z.uuid(), date: z.iso.date().refine(validDay), shotId: z.string().min(1).max(256).optional(),
  origin: z.string().regex(/^[0-9a-f]{16}$/).optional(),
})
export type SavedMemory = z.infer<typeof savedMemory>
export type MemoryChoice = MemorySuggestion & { shot?: ArchiveShot }
export type JournalNote = {
  origin: string; date: string; trainingId: string; note: MemorySuggestion; situation?: string
}

// No association comes from a model. The selected player, shot, revision
// and live permission must still match when the player actually accepts it.
export function confirmMemory(choice: MemoryChoice, shots: ArchiveShot[], date: string, id: string, original?: JournalNote) {
  const { shot, ...note } = choice
  if (original && (date !== original.date || note.type !== original.note.type || note.focus !== original.note.focus ||
    (shot && shot.trainingId !== original.trainingId))) throw Error('请核对这条记忆的球记来源。')
  if (shot && !shots.some(s => s.id === shot.id && s.trainingId === shot.trainingId && s.revision === shot.revision &&
      s.enabled && !s.withdrawn && s.date <= date && fitsShot(s, note.focus)))
    throw Error('关联画面已变化，请重新选择。')
  return savedMemory.parse({ ...note, id, date, ...(shot && { shotId: shot.id }), ...(original && { origin: original.origin }) })
}

export function noteLabel(type: MemorySuggestion['type']) {
  return type === '教练反馈' ? '教练反馈（本人转述）' : type === 'AI 假设' ? 'AI 假设（待核对）' : type
}

const shotName = (s: ArchiveShot) => s.focus ?? `${s.stroke} · 未细分`
export function shotLabel(s: ArchiveShot) {
  return `${s.date} · ${shotName(s)} · ${(s.frames[0].timestampMs / 1000).toFixed(2)} 秒`
}

function wrongServe(focus: string, text?: string) {
  if (!text || (focus !== '一发入区' && focus !== '二发入区')) return false
  const line = text.normalize('NFKC').replace(/\s+/g, '').replace(/第?1发/g, '一发').replace(/第?2发/g, '二发')
  return /接[一二]发|接发球/.test(line) || (focus === '一发入区' ? /二发(?!力)|双误/ : /一发(?!力)/).test(line)
}

// The picker may offer an unclassified picture. Choosing a picture does
// not opt its measurements or the player's comments into a specific drill.
export function matchesEvidence(s: ArchiveShot, focus: string) {
  if (!s.focus || !fitsShot(s, focus)) return false
  if (focus === '接一发') return s.focus === focus
  return !wrongServe(focus, s.feeling) && !wrongServe(focus, s.coachNote)
}

function currentSessions(source: PlanContextSource) {
  return [...new Map(source.entries.filter((r): r is Training => 'blocks' in r).map(r => [r.id, r])).values()]
}

// These quotes are only candidates for a manual, local selection. Recompute
// the anchors from the live source instead of keeping another copy of the log.
export function journalNotes(source: PlanContextSource | undefined, plans: readonly SavedPlan[], today: string,
  includeOlder = false): JournalNote[] {
  if (!source) return []
  const sessions = currentSessions(source).filter(r => validDay(r.date) && r.date <= today && (includeOlder || recentOn(r.date, today)))
  const withheld = withheldSources(sessions, plans, today)
  const result: JournalNote[] = []
  function extract(id: string, date: string, text: string, labels: string[], setting: (name: string) => string | undefined,
    inferred?: (name: string) => string | undefined) {
    for (const note of feedbackCandidates(text, labels)) {
      const situation = setting(note.focus)
      const actual = situation ?? inferred?.(note.focus)
      if (withheld.note(id, note.focus, actual)) continue
      const origin = localRevision(JSON.stringify([id, date, text, note, situation]))
      // A new inference rule must not orphan existing quote anchors.
      result.push({ origin, trainingId: id, date, note, situation: actual })
    }
  }
  for (const row of sessions) {
    if (withheld.whole.has(row.id)) continue
    const groups = [...row.blocks, ...row.practiced ?? []]
    const matches = (name: string) => groups.filter(b => b.tag && b.tag === tagFor(name) &&
      (b.tag !== 'sv.first_second' || `${b.serve}入区` === name))
    const labels = focuses.filter(f => matches(f.label).length).map(f => f.label)
    extract(row.id, row.date, row.text, labels, name => {
      // A legacy group without an explicit method had no method in its quote anchor.
      const ways = new Set(matches(name).map(b => b.match || b.method || row.kind === '比赛' ? actualSituation(row, b) : undefined))
      if (ways.size === 1) return [...ways][0]
      if (!ways.size && (row.kind === '对拉' || row.kind === '比赛')) return row.kind
    }, name => {
      const ways = new Set(matches(name).map(b => actualSituation(row, b)))
      if (ways.size === 1) return [...ways][0]
    })
  }
  for (const plan of plans) for (const run of availableRuns(plan, sessions, today)) {
    // The overall comment has no reliable per-item anchor.
    if (!run.note || withheld.note(run.trainingId, undefined)) continue
    const items = run.items.filter(i => i.status !== '跳过')
    extract(run.trainingId, run.date, run.note, items.map(i => i.focus), name => items.find(i => i.focus === name)?.situation)
  }
  return [...new Map(result.map(r => [r.origin, r])).values()].sort((a, b) => b.date.localeCompare(a.date))
}

// No frames are loaded while selecting topics or preparing a text-only preview.
export function usableShots(source?: PlanContextSource, today?: string, plans: readonly SavedPlan[] = [], includeOlder = false): ArchiveShot[] {
  if (!source?.visuals.length) return []
  const rows = currentSessions(source)
  const withheld = withheldSources(rows, plans, today ?? '9999-12-31')
  const sessions = new Map(rows.map(r => [r.id, r]))
  const current = new Map<string, PlanContextSource['visuals'][number]>()
  for (const row of source.visuals) {
    if (row.ownerScope !== source.owner || row.date !== sessions.get(row.trainingId)?.date || !validDay(row.date)) continue
    if ((current.get(row.trainingId)?.sourceRevision ?? 0) < row.sourceRevision) current.set(row.trainingId, row)
  }
  return archiveShots([...current.values()]).filter(s => s.enabled && !s.withdrawn && s.frames.length &&
    (!today || (includeOlder ? s.date <= today : recentOn(s.date, today))) && shareableShot(s) && !withheld.shot(s))
}

export function matchingShots(s: PackSettings, source?: PlanContextSource, today?: string, plans: readonly SavedPlan[] = []) {
  const choices = [s, ...s.more ?? []]
  return usableShots(source, today, plans).filter(shot => choices.some(c =>
    shot.context === c.situation && fitsShot(shot, focusFor(c.cardId).label)))
}

export function chosenFrames(s: PackSettings, shots: readonly ArchiveShot[]) {
  return (s.images ?? []).map(({ shotId, frameId }) => {
    const shot = shots.find(p => p.id === shotId && p.enabled && !p.withdrawn)
    const frame = shot?.frames.find(f => f.id === frameId)
    if (!shot || !frame) throw Error('所选画面已变化或不再参与分析，请重新选图。')
    const label = `${shot.date} · ${shotName(shot)} · ${shot.context} · ${shot.camera} · ${posePhases[frame.phase]} ${(frame.timestampMs / 1000).toFixed(3)} 秒`
    return { shot, frame, label }
  })
}

// Only included in the local preview comparison and receipt digest. In
// particular an edit can replace the pixels without changing a phase label.
export function planEvidenceKey(s: PackSettings, source?: PlanContextSource, today?: string, plans: readonly SavedPlan[] = []) {
  if (!s.images?.length) return ''
  return JSON.stringify(chosenFrames(s, matchingShots(s, source, today, plans)).map(({ shot }) => shot.revision))
}

export function preparationMark(shot: ArchiveShot) {
  const prep = shot.features.preparationToBounceMs
  if (prep !== undefined)
    return `手标：准备完成${prep === 0 ? '与落地同时' : `比落地${prep < 0 ? '晚' : '早'} ${Math.abs(prep)} 毫秒`}`
}

function angleRange(name: string, min?: number, max?: number) {
  if (min === undefined || max === undefined) return
  const from = Math.round(min), to = Math.round(max)
  return `${name}二维投影 ${from === to ? from : `${from}–${to}`}°`
}

function shotDetail(shot: ArchiveShot) {
  const { features: f } = shot
  const detail = [shot.context, shot.camera, `${shot.hand}持拍`, shot.mirrored ? '镜像' : '未镜像',
    shot.quality.occlusion && '部分遮挡',
    preparationMark(shot), angleRange('肘部', f.elbowMinDeg, f.elbowMaxDeg), angleRange('膝部', f.kneeMinDeg, f.kneeMaxDeg),
  ].filter(Boolean).join(' · ')
  return `${shotLabel(shot)} · ${detail}`
}

type Evidence = { type: string; text: string }
const noteText = safePlanText(240)

export function planExtras(s: PackSettings, source: PlanContextSource | undefined,
  plans: readonly SavedPlan[], memories: readonly SavedMemory[], today: string): Evidence[] {
  const types = selectedNoteTypes(s.notes)
  if (!source || (!s.visual && !types.length && !s.images?.length)) return []
  const targets = [s, ...s.more ?? []].map(t => ({ focus: focusFor(t.cardId).label, situation: t.situation }))
  const candidates = s.visual || s.images?.length ? matchingShots(s, source, today, plans) : []
  const selected = chosenFrames(s, candidates)
  const shots = s.visual ? candidates.filter(shot => targets.some(t =>
    shot.context === t.situation && matchesEvidence(shot, t.focus))) : []
  const out: Evidence[] = selected.map(({ label }) => ({ type: '另附关键帧', text: label }))
  if (s.visual) {
    const shown = new Set([...selected.map(f => f.shot).filter(shot => shots.includes(shot)), ...shots.slice(0, 3)])
    for (const shot of shown) out.push({ type: '姿态摘要', text: shotDetail(shot) })
  }
  if (!types.length) return out
  const rows: { focus: string; counter: boolean; entry: Evidence }[] = []
  const seen = new Set<string>()
  function note(focus: string, type: MemorySuggestion['type'], at: string, text?: string) {
    if (!types.includes(type) || !text || wrongServe(focus, text) || withholdFromPack(text) || !noteText.safeParse(text).success) return
    const entry = { type: noteLabel(type), text: `${at}：${text}` }
    const key = JSON.stringify(entry)
    if (seen.has(key)) return
    seen.add(key)
    // Preserve an explicit contrary report among similar quotes. This affects
    // excerpt selection only. It is not an exercise vote.
    const counter = type === '个人感受' && /没(?:有)?帮助|更赶|反而更(?:累|急|慢|紧|差)|没用/.test(text)
    rows.push({ focus, counter, entry })
  }
  const originals = memories.some(m => m.origin) ? journalNotes(source, plans, today) : []
  for (const m of memories) {
    if (!recentOn(m.date, today)) continue
    const original = m.origin ? originals.find(x => x.origin === m.origin) : undefined
    if (m.origin && !original) continue
    // Sharing a note about an image also requires visual-memory consent.
    const shot = m.shotId ? shots.find(p => p.id === m.shotId && matchesEvidence(p, m.focus)) : undefined
    if (m.shotId && (!s.visual || !shot)) continue
    if (!targets.some(t => t.focus === m.focus && (!original?.situation || t.situation === original.situation) &&
        (!shot || t.situation === shot.context) && !differentSituation(practiceTags(m.text), practiceTags(
          `${m.focus} · ${t.situation}${t.situation === '比赛' ? '' : ' · 练习'}`
        )))) continue
    const where = original?.situation ? ` · ${original.situation}` : ''
    const link = shot && shot.date === m.date && shot.focus === m.focus
      ? `${(shot.frames[0].timestampMs / 1000).toFixed(2)} 秒` : shot && shotLabel(shot)
    note(m.focus, m.type, `${m.date} · ${m.focus}${where}${link ? ` · 本人关联 ${link}` : ''}`, m.text)
  }
  const sessions = currentSessions(source)
  for (const plan of plans) for (const run of availableRuns(plan, sessions, today)) {
    if (!recentOn(run.date, today)) continue
    const session = sessions.find(t => t.id === run.trainingId)!
    run.items.forEach((item, i) => {
      if (item.status === '跳过' || withholdRun(session, plan, run, i) || !targets.some(t => t.focus === item.focus &&
        t.situation === (item.situation ?? plan.items[i].situation))) return
      const at = `${run.date} · ${item.focus} · ${item.situation ?? '实际情境未记'}`
      note(item.focus, item.noteType ?? '个人感受', at, item.note)
      note(item.focus, '教练反馈', at, item.coachNote)
      note(item.focus, 'AI 假设', at, item.aiNote)
    })
  }
  if (s.visual) for (const shot of shots) {
    const target = targets.find(t => t.situation === shot.context && matchesEvidence(shot, t.focus))!
    note(target.focus, '个人感受', shotLabel(shot), shot.feeling)
    note(target.focus, '教练反馈', shotLabel(shot), shot.coachNote)
  }
  rows.sort((a, b) => b.entry.text.slice(0, 10).localeCompare(a.entry.text.slice(0, 10)))
  const keep = new Set(targets.map(t => rows.find(r => r.focus === t.focus && r.counter) ?? rows.find(r => r.focus === t.focus)))
  keep.delete(undefined)
  // After reserving each focus and its counterexample, give separately
  // selected sources a turn before repeats. Do not reorder older receipts.
  if (Array.isArray(s.notes)) {
    const covered = new Set([...keep].map(r => r?.entry.type))
    for (const row of rows) if (keep.size < 8 && !covered.has(row.entry.type)) {
      covered.add(row.entry.type)
      keep.add(row)
    }
  }
  for (const row of rows) if (keep.size < 8) keep.add(row)
  return [...out, ...rows.filter(r => keep.has(r)).map(r => r.entry)]
}

function lookupTopic(text: string) {
  const match = /^请?(?:帮我)?(?:看看|查看|回顾|查一下)?我?的?(?:最近|上次)?(?:带回|保存|有哪些|有什么)?的?(?:关于)?(.{0,8}?)的?(?:训练)?记忆(?:有哪些|有什么|里有什么|是什么|还有什么|呢|吗)?[？?。]*$/.exec(text.replace(/\s+/g, ''))
  if (!match || decline.test(text) || noRetention(text) || safety(text)) return
  const topic = match[1]
  if (!topic || focuses.some(f => f.label === topic || f.category === topic) ||
    /^(?:上旋|侧旋|一发|二发|双反|单反|接发)$/.test(topic)) return topic
}

export function isMemoryLookup(text: string) {
  return lookupTopic(text) !== undefined
}

export function memoryReply(text: string, source: PlanContextSource | undefined, memories: readonly SavedMemory[] | undefined,
  today: string, plans: readonly SavedPlan[] = []) {
  const topic = lookupTopic(text)
  if (topic === undefined) return
  if (!source || !memories) return '未查阅记忆。你可以在「安排训练」里查看本机保存的内容。'
  const shots = usableShots(source, today, plans, true)
  const originals = memories.some(m => m.origin) ? journalNotes(source, plans, today, true) : []
  const rows = memories.flatMap(m => {
    if (m.date > today || (m.origin && !originals.some(o => o.origin === m.origin))) return []
    const category = focuses.find(f => f.label === m.focus)?.category
    if ((topic === '一发' || topic === '二发') && m.focus !== `${topic}入区`) return []
    if (!m.focus.includes(topic) && category !== topic && !(topic === '接发' && category === '接发球')) return []
    const shot = shots.find(s => s.id === m.shotId && fitsShot(s, m.focus))
    if (m.shotId && !shot) return []
    return [{ date: m.date, text: `${m.date} · ${m.focus} · ${noteLabel(m.type)}：${m.text}${shot ? `（本人关联 ${shotLabel(shot)}）` : ''}` }]
  })
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(r => r.text).join('\n') ||
    '没有找到对应的已确认记忆。'
}
