import type { Training, Turn } from '@afterswing/core'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { dismissedCards, type Dismissal } from '@afterswing/core/coaching/library.ts'
import { methodCheckIn, revisit } from '@afterswing/core/coaching/revisit.ts'
import { practiceTags, recentOn } from '@afterswing/core/feedback/context.mjs'
import { beforeDrill, decline, declinesPractice, limitedPractice, noRetention, quiet, safety } from '@afterswing/core/feedback/intent.mjs'
import { diaryProse, diaryTopics, otherPlayer, reported } from '@afterswing/core/memory/diary.ts'
import { declinesRevisit, methodReply, type MethodMessage } from '@afterswing/core/memory/methodHistory.ts'
import { decidePractice, type CourtMemory } from '@afterswing/core/memory/practiceDecision.ts'
import { selectRecall } from '@afterswing/core/memory/recall.ts'
import { exercise } from '../today/drills.ts'
import { maxMethodKeys, type HomeState } from '../today/home.ts'
import { noteOnly } from '../training/note.ts'

export type CheckIn = { ask?: string; key?: string; offer?: Dismissal }
type Context = {
  court?: CourtMemory
  question: string
  today: string
  recent: readonly (MethodMessage & { calendarIds?: string[] })[]
  dismissed: Dismissal[]
}

function blocked({ court, question, dismissed }: Context) {
  const cards = dismissedCards([...dismissed, ...court?.holds ?? []], question)
  if (court) for (const id of selectRecall(court.recall, [], question).blocked) cards.add(id)
  return cards
}

function skip({ question, recent }: Context) {
  return recent.at(-1)?.calendarIds || quiet(question) || noRetention(question) || decline.test(question) || safety(question)
}

// Offer only an editable topic, not the note or a diagnosis. Send re-evaluates the live notebook.
export function returnQuestion({ court, today, dismissed, sessions, plan }: Pick<Context, 'court' | 'today' | 'dismissed'> & {
  sessions: readonly Training[]; plan: HomeState
}) {
  if (!court || plan.focus || plan.pinned || court.instruction) return
  const [last, previous] = sessions
  if (!last || last.practice || last.date === today || last.date === previous?.date || !recentOn(last.date, today)) return
  const prose = diaryProse(last.text)
  const [topic, another] = diaryTopics(prose)
  if (!topic || another || noteOnly(prose) || beforeDrill(prose) || declinesRevisit(prose) || declinesPractice(prose) ||
      reported(prose) || otherPlayer(prose)) return
  const question = `结合我上次的${topic}笔记，今天怎么练？`
  const decision = decidePractice(court, today, [], question, dismissed)
  if (decision?.recent?.id === last.id && !decision.hold && !decision.declined) return { topic, question }
}

// A pin names a card, not a diary attempt. Only an unqualified direct refusal inherits its scope.
export function pinVeto(visit: MethodMessage['checkIn'], question: string) {
  if (!visit?.offer || visit.key) return
  if (/^(?:我|请|以后|先|今后|这次)*(?:别|不要|不想)再(?:给我)?(?:推荐|练|试|用)[这那]一?(?:招|组|个练法)[了吧]?[。！!]*$/.test(question.replace(/\s/g, '')))
    return visit.offer
}

export function readMethod(input: Context) {
  const { court, question, today, recent } = input
  if (skip(input)) return
  return methodReply(court?.methods, question, today, () => {
    const cards = blocked(input)
    // A saved trial can rule out "only heard of", without counting as a diary observation.
    const tried = court?.recall.ratings.filter(r => r.at <= today && r.result !== '没做') ?? []
    for (const id of dismissedCards(tried, question)) cards.add(id)
    return cards
  }, recent)
}

// Called only by Send. A pending pin owns this turn, even if it is handled silently.
export function nextCheckIn(input: Context & {
  plan: HomeState; sessions: readonly Training[]; turns: readonly Turn[]; suspended?: boolean; temporary?: boolean
}): CheckIn | undefined {
  const { court, question, today, recent, plan, sessions, turns, suspended, temporary } = input
  if (!court || skip(input)) return
  const context = { plan, question, today, recent, turns, suspended, history: court.methods, blocked: blocked(input) }
  if (plan.focus && plan.revisitOn) {
    const drill = exercise({ topic: plan.focus, alternate: !!plan.alternate }).drill
    const next = revisit({ ...context, sessions, drill })
    if (!next?.ask) return next
    const lesson = lessons[plan.focus]
    return { ...next, offer: { card: lesson.card, tags: practiceTags(`${lesson.name} ${question}`) } }
  }
  // Don't evict an active receipt and risk asking twice when storage is unavailable or full.
  const condition = court.condition ?? ''
  if (temporary || (plan.askedMethods?.length ?? 0) >= maxMethodKeys ||
      court.instruction || safety(condition) || limitedPractice(condition)) return
  return methodCheckIn({ ...context, asked: plan.askedMethods })
}
