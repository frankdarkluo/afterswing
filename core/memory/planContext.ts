import { dismissedCards, publicCards } from '../coaching/library.ts'
import { focuses, situations, tagFor } from '../coaching/planCatalog.ts'
import type { PackSettings, SavedPlan } from '../coaching/planExchange.ts'
import { availableRuns, type PlanRun, type RunItem } from '../training/planRuns.ts'
import { visualCards } from '../coaching/visualReview.ts'
import { appliesTo, differentSituation, isSet, matchesConditions, practiceTags, recentOn } from '../feedback/context.mjs'
import { decline, noRetention, quiet } from '../feedback/intent.mjs'
import { practiceTrend } from '../feedback/practiceTrend.ts'
import { actualSituation, kinds, serveRate, session, strokes, type Block, type Training } from '../training/training.ts'
import { cameraLabels, contextLabels, strokeLabels } from '../training/visual.ts'
import { methodHistory, methodHolds } from './methodHistory.ts'
import { personalModel, validDay, type Entry } from './personal.ts'
import { coachRecall, type Recall } from './recall.ts'
import { recordShots, shotFields, withdrawn, type ArchiveShot, type ShotDetails } from './shotArchive.ts'
import { heldReferences } from './skillDecision.ts'
import { visualMemory, type VisualRecord } from './visualMemory.ts'

export type PlanContextInput = {
  cardId: string; situation: string; question: string; today: string
  profile: boolean; practice: boolean; visual: boolean; notes?: PackSettings['notes']
  represented?: ReadonlyMap<string, ReadonlySet<number>>
}
export type PlanContextSource = { entries: readonly Entry[]; visuals: readonly VisualRecord[]; owner: string }
export type PlanContext = {
  blocked: boolean
  facts: Pick<Recall['facts'], 'hand' | 'backhand' | 'frequency'>
  evidence: { kind: '训练' | '反馈' | '复核'; text: string }[]
}

// Collapse equal sets within one actual session, not across dates or players.
// In particular a sample of ten is not an additional ten serves.
function groupSummary(group: Block[]) {
  const first = group[0]
  if (first.serve) {
    const total = group.reduce((n, b) => n + b.balls, 0)
    const counted = group.reduce((n, b) => n + (b.hits === undefined ? 0 : b.balls), 0)
    const hits = group.reduce((n, b) => n + (b.hits ?? 0), 0)
    return `实发 ${total} 球${counted ? ' · 进界 ' + serveRate(hits, counted) : ''}`
  }
  const amount = `${first.balls} 球`
  if (group.length > 1) return `${group.length} 组 × ${amount}`
  return amount + (first.hits === undefined ? '，未记进球数' : `，进 ${first.hits} 球`)
}

export function withholdFromPack(text: string) {
  // “分别记下达标数” is not “别记下”. Treat an explicit opt-out as
  // stronger than a later category checkbox, including in edited drills.
  const line = text.replace(/\s+/g, '').replaceAll('分别', '各自')
  return noRetention(line) || quiet(line) || decline.test(line) ||
    /(?:仅限?|只留|只在|只给|只)(?:我|自己|本机|本地)(?:看|可见|保存)?|只留作回看|(?:不要|别|不许|禁止|请勿|不)(?:分享|上传|外发|外传|(?:给|告诉|发给|提供给)(?:任何)?(?:AI|模型|ChatGPT|Claude))/i.test(line)
}

export function shareableShot(s: Pick<ShotDetails, 'feeling' | 'coachNote'>) {
  return !withholdFromPack(s.feeling ?? '') && !withholdFromPack(s.coachNote ?? '')
}

// A training focus is narrower than the stroke. Don't attribute a slice to
// topspin or a first serve to a second serve just because the date matches.
export function fitsShot(s: Pick<ArchiveShot, 'stroke' | 'focus'>, focus: string) {
  const f = focuses.find(x => x.label === focus)
  if (!f) return false
  if (s.focus === focus) return true
  switch (f.category) {
    case '正手': return s.stroke === '底线正手' && (!s.focus || (focus !== '正手上旋' && !/切削|挑高|放小球/.test(s.focus)))
    case '反手': return s.stroke === '反手' && !/切削|放小球|挑高/.test(s.focus ?? '') &&
      !(s.focus === '单反' && focus.startsWith('双反')) && !(s.focus === '双反' && focus.startsWith('单反'))
    case '截击': return s.stroke === '截击'
    case '接发球': return s.stroke === '接发' && s.focus !== '接二发'
    case '发球': return s.stroke === '发球' && (!s.focus || `${s.focus}入区` === focus)
    case '切削': return s.stroke === '反手' && !s.focus
    case '挑高球': return s.stroke === '底线正手' && !s.focus
    case '放小球': return s.focus?.endsWith('放小球') ?? false
    default: return false
  }
}

const restricted = (s?: string) => !!s && withholdFromPack(s)
const privateSession = (s: Training) => restricted(s.text) || restricted(s.rawText) || s.blocks.some(b => restricted(b.note))
function itemNotes(plan: SavedPlan, run: PlanRun, index: number) {
  const { note, coachNote, aiNote } = run.items[index]
  return [note, coachNote, aiNote, plan.items[index].instruction]
}

function wholeRun(plan: SavedPlan, run: PlanRun) {
  return restricted(run.note) || run.items.some((item, i) => item.status !== '跳过' &&
    itemNotes(plan, run, i).some(s => s && /整场|本场|这场|这次训练|本次训练/.test(s.replace(/\s+/g, '')) && withholdFromPack(s)))
}

// Linked and generated entries use the same consent boundary for their
// counts, votes, per-item notes and any excerpts derived from the session.
export function withholdRun(session: Training, plan: SavedPlan, run: PlanRun, index: number) {
  return privateSession(session) || wholeRun(plan, run) || itemNotes(plan, run, index).some(restricted)
}

// Rebuild from live associations; a veto can arrive after a quote or image
// was selected. A date alone never identifies the session or the drill.
export function withheldSources(sessions: readonly Training[], plans: readonly SavedPlan[], today: string) {
  const whole = new Set(sessions.filter(privateSession).map(s => s.id))
  const parts = new Map<string, RunItem[]>()
  for (const plan of plans) for (const run of availableRuns(plan, sessions, today)) {
    if (wholeRun(plan, run)) whole.add(run.trainingId)
    const items = run.items.filter((item, i) => item.status !== '跳过' && itemNotes(plan, run, i).some(restricted))
    if (items.length) parts.set(run.trainingId, items)
  }
  return {
    whole,
    note: (id: string, focus: string | undefined, situation?: string) => whole.has(id) || parts.get(id)?.some(item =>
      (!situation || !item.situation || item.situation === situation) && (!focus || item.focus === focus)),
    shot: (s: Pick<ArchiveShot, 'trainingId' | 'context' | 'stroke' | 'focus'>) => whole.has(s.trainingId) ||
      parts.get(s.trainingId)?.some(item => (!item.situation || s.context === '未确定' || item.situation === s.context) &&
        fitsShot(s, item.focus)),
  }
}

// Source is the caller's current, authorized account snapshot. The question is the
// public task's description, never a transcript. Only facts and evidence can leave the device.
export function planContext(input: PlanContextInput, source?: PlanContextSource, plans: readonly SavedPlan[] = []): PlanContext {
  const { cardId, situation, question, today } = input
  const result: PlanContext = { blocked: false, facts: {}, evidence: [] }
  const card = publicCards.find(c => c.id === cardId)
  if (!source || !card || !validDay(today) || !situations.some(s => s === situation)) return result
  const rows = [...new Map(source.entries.map(row => [row.id, row])).values()]
  const sessions = rows.filter((r): r is Training => 'blocks' in r && validDay(r.date) && r.date <= today)
  // Expire positive votes before the strategy is rebuilt. Dropping a whole turn
  // would also drop its later corrections; an undated win can't reinstate a drill.
  const dated = rows.map(r =>
    'type' in r && r.type === 'coach' && r.result === '有帮助' && r.respondedOn && r.respondedOn <= today &&
    !recentOn(r.respondedOn, today) ? { ...r, respondedOn: undefined } : r)
  const model = personalModel(dated, today)
  const recall = coachRecall(input.profile ? model : { ...model, facts: undefined }, true)
  const { hand, backhand, frequency } = recall.facts
  // Goal and coach notes are free text. The user picks a public goal separately.
  if (hand) result.facts.hand = hand
  if (backhand) result.facts.backhand = backhand
  if (frequency) result.facts.frequency = frequency

  const tags = practiceTags(question)
  const trend = practiceTrend(recall, cardId, tags, today)
  const video = Object.hasOwn(visualCards, cardId) && source.visuals.length
    ? visualMemory(source.visuals, sessions, source.owner, today) : undefined
  const holds = [...heldReferences(recall), ...methodHolds(methodHistory(sessions, today)), ...(video?.holds ?? [])]
  result.blocked = trend?.kind === 'veto' || trend?.kind === 'pause' || trend?.kind === 'switch' ||
    dismissedCards(holds, question).has(cardId)

  // A private source can veto a recommendation locally, never support it
  // outside the notebook. Rebuild affected projections without those rows.
  if (result.blocked || (!input.practice && !input.visual)) return result
  const withheld = withheldSources(sessions, plans, today)
  const visible = sessions.filter(s => !withheld.whole.has(s.id))
  const allowed = new Set(visible.map(s => s.id))
  const { evidence } = result
  // Older receipts grouped public-card ratings with practice. With separate
  // source choices they need the player's permission as well as practice.
  const ratingsAllowed = !Array.isArray(input.notes) || input.notes.includes('个人感受')
  if (input.practice && ratingsAllowed && situation !== '发球机') {
    const matches = (r: Recall['ratings'][number] | Recall['hints'][number]) =>
      r.card === cardId && recentOn(r.at, today) && !r.tags.some(isSet) &&
      appliesTo(r.tags, tags) && matchesConditions(r.tags, tags)
    const focus = focuses.find(f => f.id === cardId)?.label
    const readable = dated.filter(r => !('type' in r && r.type === 'coach') ||
      !(withholdFromPack(r.text) || (r.evidence && (!allowed.has(r.evidence) || withheld.note(r.evidence, focus, situation)))))
    const filtered = readable.length === dated.length ? model : personalModel(readable, today)
    const data = filtered === model ? recall : coachRecall(input.profile ? filtered : { ...filtered, facts: undefined }, true)
    const ratings = data.ratings.filter(matches)
    const proof = trend?.kind === 'keep' && data.hints.find(h =>
      h.kind === 'helpful' && matches(h) && h.days.slice(-2).join() === trend.days.join())
    if (proof) evidence.push({ kind: '反馈', text: `${trend.days.join('、')} 两天都标「有帮助」：${proof.label}` })
    const last = ratings[0]
    const loss = ratings.find(r => r.result === '没帮助')
    for (const r of new Set([last, loss])) {
      if (!r || (r.result === '有帮助' && proof)) continue
      evidence.push({ kind: '反馈', text: `${r.at} 标「${r.result}」：${r.label}` })
    }
  }

  // The local veto uses the complete history. For external summaries, remove
  // private shots *after* selecting each latest revision, also invalidating
  // any paired review that cited them.
  const reviewed = input.visual && video && visualMemory(video.records.map(row => ({
    ...row, ...shotFields(recordShots(row).filter(s => !withdrawn(s) && shareableShot(s.episode) &&
      !withheld.shot({ trainingId: row.trainingId, stroke: strokeLabels[s.episode.stroke],
        context: contextLabels[s.episode.context], focus: s.episode.focus }))),
  })), visible, source.owner, today)
  if (reviewed) for (const h of reviewed.hypotheses) {
    const e = h.episode
    if (h.cardId !== cardId || contextLabels[e.context] !== situation || !recentOn(e.date, today) ||
        !visualCards[h.cardId].preferredCamera.includes(e.cameraAngle) || h.evidence.some(x => x.kind === 'correction')) continue
    const d = reviewed.decisions.get(e.id)
    if (d?.observation !== 'confirmed') continue
    // revise orders equal-day reports before support before counterevidence.
    const days = new Map(h.evidence.map(x => [x.at, x.kind]))
    const votes = [...days.values()]
    const summary = (['report', 'support', 'counter'] as const).flatMap(kind => {
      const n = votes.filter(v => v === kind).length
      const name = { report: '仅确认画面', support: '另标支持假设', counter: '另标反证' }[kind]
      return n ? [`${name} ${n} 天`] : []
    })
    const view = `${cameraLabels[e.cameraAngle]} · ${e.dominantHand === 'left' ? '左手' : '右手'} · ${e.mirrored ? '镜像' : '未镜像'}`
    const latest = h.evidence.filter(x => x.at === e.date).length === 1
      ? visualCards[h.cardId].findings[d.review.observation.finding] : ''
    evidence.push({ kind: '复核', text: `${situation} · ${view}：共 ${days.size} 天，${summary.join('、')}。最近 ${e.date}。${latest}` })
    if (evidence.length === 8) return result
  }

  if (input.practice) {
    const category = card.id.split('-')[0]
    const stroke = strokes[category]
    const focus = focuses.find(f => f.id === cardId)
    const service = cardId === 'sv-20' ? '二发' : cardId === 'sv-21' ? '一发' : undefined
    for (const row of visible.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))) {
      if (!recentOn(row.date, today) || !kinds.includes(row.kind)) continue
      const represented = input.represented?.get(row.id)
      const groups = new Map<string | number, { label: string; blocks: Block[]; practice?: string }>()
      for (const [index, block] of [...row.blocks, ...row.practiced ?? []].entries()) {
        if (block.category !== category || represented?.has(index)) continue
        // A plain “正手上旋两组” is still useful volume. Under the general
        // focus, keep it explicitly unclassified, never as a test of a feed.
        const context = actualSituation(row, block)
        const unspecified = !context && !block.method && row.kind !== '比赛' && (
          situation === '自练' && (row.kind === '自练' || category === 'sv' && row.kind === '发球练习') ||
          focus?.settings[0] === situation && ((block.tag && block.tag === tagFor(focus.label)) || (service && block.serve === service)))
        if (!unspecified && context !== situation) continue
        const schema = 'balls' in block ? session.shape.blocks.element : session.shape.practiced.unwrap().element
        const check = schema.safeParse(block)
        if (!check.success || ('note' in check.data && withholdFromPack(check.data.note ?? ''))) continue
        const { tag, serve } = check.data
        if (service && serve && service !== serve) continue
        if (tag && !card.tags.includes(tag) && !(service && serve === service)) continue
        if (tag === 'bh.one_handed' && question.includes('双反') || tag === 'bh.two_handed' && question.includes('单反')) continue
        if (tag && tag !== 'sv.first_second' && differentSituation(practiceTags(stroke.tags[tag]), tags)) continue
        const series = serve && serve !== '未区分' ? serve : undefined
        const item = tag === 'sv.first_second' ? series ?? '一发和二发，未区分'
          : [tag && stroke.tags[tag], series].filter(Boolean).join(' · ') || '未分项'
        const shot = `${stroke.name}（${item}）`
        const kind = context !== '比赛' && (row.kind === '上课' || row.kind === '发球练习') && row.kind
        const label = [row.date, kind, shot, context ?? '方式未记'].filter(Boolean).join(' · ')
        const actual = check.data
        if ('balls' in actual) {
          const key = serve ? `${label}:${serve}` : actual.hits === undefined ? `${label}:${actual.balls}` : groups.size
          const entry = groups.get(key) ?? { label, blocks: [] as Block[] }
          entry.blocks.push(actual)
          groups.set(key, entry)
        } else {
          groups.set(groups.size, { label, blocks: [], practice: actual.amount ? `${actual.amount} ${actual.unit}` : '练过，没数' })
        }
      }
      for (const { label, blocks, practice } of groups.values()) {
        evidence.push({ kind: '训练', text: `${label}：${practice ?? groupSummary(blocks)}` })
        if (evidence.length === 8) return result
      }
    }
  }
  return result
}
