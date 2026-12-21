import wiki from '../../content/wiki/wiki.json' with { type: 'json' }
import { appliesTo, coversSet, differentSituation, practiceTags, isSide, serveReturn } from '../feedback/context.mjs'
import { bothSides, chatPause, decline, declinesPractice, lessonLimit, ownRequest, playerBoundary, practiceFeedback, quiet, rejectsLatePrep, safety } from '../feedback/intent.mjs'
import { dropSignals, netShot, observationReply, starterCard, tactics, tacticSignals, volleyIssue, volleySignals } from './questions.ts'
import { courtWords } from '../feedback/speech.mjs'
import { nextSet } from './nextSet.ts'
import { topics, lessons, mirrorCue } from './homeLessons.ts'
import type { Message } from './api.ts'
export { practiceFeedback }

type Card = {
  id: string
  name: string
  cue: string
  tags: string[]
  sections: { 表现: string; 怎么改?: string }
  closeup?: { caption: string } | null
}

const topicByCard = new Map(topics.map((topic) => [lessons[topic].card, topic]))
export const lessonFor = (id: string) => topicByCard.get(id)
export const publicCards = Object.values(wiki.categories).flat()

// A card already has a separate display cue. Don't read it back as another instruction.
export const direction = (text: string) => text.replace(/\n场上口令[：:].*$/s, '').trim()

// A public exercise needs both steps and a check. Keep home lessons' existing feedback identities.
export function courtTrial(id: string) {
  if (!/^(vo|dr|tc)-/.test(id) || lessonFor(id)) return
  const card = publicCards.find((item) => item.id === id)
  if (!card || (!card.anim && !clips[card.id]?.sequence?.length)) return
  const [steps, check] = card.sections.体感小练习.split('怎么知道做对了：')
  if (!steps.trim() || !check?.trim()) return
  const tag = card.tags.length === 1 ? card.tags[0] : undefined
  return { tag, how: steps.replace(/^\d+\.\s*/gm, '').trim().replaceAll('\n', ''), check: check.trim() }
}

const subjects: Record<string, RegExp> = {
  bh: /双反|单反|反手|反拍|backhand/i,
  fh: /正手|正拍|forehand/i,
  sv: /发球|一发|二发|双误|抛球|serve/i,
  rt: new RegExp(`${serveReturn.source}|return`, 'i'),
  fw: /步法|脚步|垫步|碎步|回位|启动|交叉步|移动|回到哪里|最后两步/,
  vo: /截击|截球|截完|截一拍|网前|volley/i,
  sl: /切削|削球|slice/i,
  dr: /放小球|放短|小球|drop shot/i,
  lb: /挑高|挑球|lob/i,
  oh: /高压|扣杀|smash/i,
  ft: /热身|体能|耐力|训练量|负荷/,
  mt: /心态|紧张|关键分|连续失误|连丢|怕输|心理/,
  tc: /双打|进攻|防守|短球/,
}

// A comparison of two different drills is not a backhand version of the same drill.
export const clips: Record<string, {
  video: boolean
  flatId?: string
  alternate?: { id: string; phases: string[]; seconds: number[]; cue: string; video: boolean }
  sequence?: { asset: string; label: string; cue: string }[]
}> = wiki.media
export function pairedFilm(id: string) {
  const other = clips[id]?.alternate
  return other?.id === 'dr.backhand' || other?.id === 'vo.backhand' ? other : undefined
}

export function backhandDemoFor(id: string, text: string) {
  if (subjects.bh.test(text) && !subjects.fh.test(text)) return pairedFilm(id)
}

// Keep a card shortcut and a conversational switch of side worded the same way.
export function questionForCard(category: string, name: string, side = '') {
  const subject = name.startsWith(category) ? side + name
    : name.includes(category) ? name : side + category + '，' + name
  return `${subject}，怎么练？`
}

// Short, explicit questions about the open card need no inference. In particular
// "为什么这样练" asks about the exercise, not the cause of the player's mistake.
export function readExercise(id: string, question: string, backhand: boolean, left: boolean) {
  const card = publicCards.find((item) => item.id === id)
  if (!card || !/^(dr|vo|tc|sv)-/.test(id)) return
  const q = question.trim().replace(/^那[，,]?\s*/, '').replace(/[？?。]+$/, '')
  const topic = lessonFor(id)
  const lesson = topic && lessons[topic]
  const trial = courtTrial(id)
  let answer: string | undefined
  if (/^(?:这组|这个练习|刚才那组)?(?:具体怎么练|具体怎么做|怎么练|练几组|练几球|练多少球)$/.test(q))
    answer = lesson ? `${lesson.drill} · ${lesson.count}\n${lesson.instruction}` : trial?.how
  else if (/^(?:这组|练完)?(?:怎么看效果|怎么知道(?:做|练|打)对了|观察什么|看什么变化)$/.test(q))
    answer = lesson ? lesson.instruction : trial?.check
  else if (/^(?:慢放|示范|视频|图解|战术图)(?:里|时)?(?:要|应该|重点)?看(?:哪(?:里|一帧)?|什么)$/.test(q))
    answer = (backhand && pairedFilm(id)?.cue) || card.closeup?.caption || clips[id]?.sequence?.map(s => s.cue).join('')
  else if (/^(?:我|自己|我自己)?(?:怎么拍|从哪(?:里|个角度)拍)(?:视频|自己)?$/.test(q))
    answer = card.sections.视频里看哪
  else if (/^为什么(?:要)?这样(?:练|做)$/.test(q)) answer = card.sections.为什么
  if (answer) return left ? mirrorCue(answer) : answer
}

// A new observation is not another vote on the previous drill. It has no card or feedback target.
export function anotherLook(id: string) {
  if (id.startsWith('tc-') || id === 'dr-05') {
    const opening = clips[id]?.sequence?.[0]
    if (opening) return `回想刚才那一分，先停在出手前。图里的起点是：${opening.cue}你当时看到的有什么不同？`
  }
  if (id === 'vo-06' || id.startsWith('dr-'))
    return '先不追求短。请搭档轻喂 3 球，每次说出碰球时是在身前还是身旁。哪一次最容易控制第一跳？'
  if (id === 'vo-07')
    return '请搭档轻喂 3 球，先不挥拍。球一落地就说「到」，只看第一跳落在脚边还是身前。'
  if (id === 'vo-08')
    return '慢慢空挥 3 次，停在触球位置。先不要求手臂摆到哪里，只看自己能不能轻松站稳。'
  if (id.startsWith('vo-'))
    return '请搭档朝同一侧轻喂 3 球。每一球结束后停一下，看看哪一球最容易接着打下一拍。'
}

const signals: Record<string, RegExp> = {
  'bh-05': /引拍.{0,5}(大|长|绕|高)|大引拍|绕圈|缩短引拍/,
  'fh-04': /引拍.{0,5}(大|长|绕)|大引拍|缩短引拍/,
  'bh-02': /赶|慢半拍|晚|深球|来不及|双反的?准备/,
  'fh-05': /赶|慢半拍|晚|来不及/,
  'bh-03': /击球点|挤|贴身|站得?太近/,
  'fh-03': /击球点|挤|贴身|站得?太近|打短/,
  'sv-01': /抛球|抛不准/,
  'sv-15': /下网|挂网|不过网/,
  'sv-18': /上旋|往上刷|刷不|不转|没旋转/,
  'sv-19': /上旋.{0,6}(侧旋|拐)/,
  'sv-20': /二发.{0,6}(怕|不敢|双误)|双误/,
  'fh-17': /上旋|下网/,
  'rt-01': /赶|引拍|快球|来不及/,
  'fw-05': /回位|还原/,
  ...volleySignals,
  ...dropSignals,
  'dr-05': /位置|站位|时机|什么时候|站前|站在?网前|靠前|该不该|适合/,
  'mt-01': /连丢|连续失误/,
  'mt-02': /关键分|紧张|怕输/,
  'mt-04': /上一分|上[一个]?[拍球].{0,4}失误|走不出来/,
  ...tacticSignals,
  'ft-01': /热身/,
}

export function groups(text: string) {
  const linked = starterCard(text)
  if (linked) return [linked.split('-')[0]]
  if (netShot(text)) return ['vo']
  const keys = Object.keys(subjects).filter((k) => subjects[k].test(text) || (k === 'tc' && tactics.test(text)))
  const specialty = keys.includes('rt') || keys.includes('lb') || keys.includes('dr') || keys.includes('vo') || tactics.test(text)
  return keys.filter((k) => {
    if (specialty && (k === 'bh' || k === 'fh')) return false
    if (k === 'fw' && /截[击球完]/.test(text) && /脚步|回位|还原|恢复|第二[拍球]/.test(text)) return false
    if (k === 'vo' && (keys.includes('lb') || keys.includes('dr'))) return false
    if (k === 'tc' && keys.includes('dr') && !/战术|双打/.test(text)) return false
    return k !== 'sv' || !keys.includes('rt')
  })
}

// A short “那我呢？” must not inherit a friend's stroke, grip or playing conditions.
function practiceThread(history: Message[]) {
  const recent = history.slice(-6)
  const boundary = recent.findLastIndex(m => m.role === 'user' && (playerBoundary(m.text) || decline.test(m.text)))
  return boundary < 0 ? recent : recent.slice(boundary + 1)
}

// Skip earlier side switches when looking for the anchor: "那反手呢？→ 那正手呢？".
export const changeSide = /^(?:那|换成|如果是)?([正反]手)(?:呢|的话呢|怎么[打练])[？?。]*$/
export function shotQuestion(history: Message[], question: string) {
  const change = changeSide.exec(question.trim())?.[1]
  if (!change && (groups(question).length || question.length > 24 ||
      !/怎么[打练做]|怎样[打练做]|[击触碰]球|手腕|拍面|握拍|落点|慢放|上一拍|上步|扶拍|后摆|引拍|打框|太深|太高|下网|过网|身旁/.test(question))) return question
  let side = change
  for (const m of practiceThread(history).reverse()) {
    if (m.role !== 'user') continue
    const previousSide = changeSide.exec(m.text.trim())?.[1]
    if (previousSide) {
      side ||= previousSide
      continue
    }
    const prior = groups(m.text)
    if (!prior.length) continue
    const hand = side || (subjects.bh.test(m.text) ? '反手' : subjects.fh.test(m.text) ? '正手' : '')
    const net = netShot(m.text)
    const family = prior.includes('dr') ? '放小球' : prior.includes('lb') ? '挑高'
      : prior.includes('vo') ? net === 'vo-07' ? '半截击' : net === 'vo-06' ? '截击放小球' : '截击' : ''
    if (!family) break
    // Switching hands doesn't turn a slow feed into a generic trial. A new
    // explicit condition replaces the old one on that axis only.
    const tags = practiceTags(question)
    const keep = practiceTags(m.text).filter((t) => !isSide(t) && !tags.includes(t) && !differentSituation([t], tags))
    const along = (q: string) => [q, ...keep].join(' · ')
    if (!change) return along(hand + family + '，' + question)
    // Retain a symptom only when both sides have a real demonstration for it.
    const issue = prior.includes('vo') ? volleyIssue(m.text) : undefined
    const pair = publicCards.find((c) => c.id.startsWith(prior[0] + '-') && pairedFilm(c.id) &&
      (issue ? c.id === issue : signals[c.id]?.test(m.text)))
    if (pair && net !== 'vo-06' && net !== 'vo-07') return along(questionForCard(family, pair.name, hand))
    return along(hand + family + '，怎么练？')
  }
  return question
}

const trainingPlan = (text: string) => !groups(text).length &&
  /练(?:点|些)?(?:什么|啥|哪)|(?:怎么|怎样|如何)练|下一步|接着练|继续练|按我的目标|安排.*训练/.test(text)

// Expand only for ranking and rebuilding public cues. The original conversation stays unchanged.
export function planQuestion(history: Message[], question: string, goal?: string, lookup = false) {
  const previous = practiceThread(history).findLast((m) => m.role === 'user' && groups(m.text).length)
  const generic = !lookup && trainingPlan(question)
  const continueShot = /接着|继续|下一步|刚才|(?:怎么|怎样|如何)练/.test(question) && !/目标/.test(question)
  const target = continueShot && previous ? previous.text : goal
  const shot = shotQuestion(history, question)
  const search = shot === question && generic && target && groups(target).length ? question + ' · ' + target : shot
  return { previous, generic, search }
}

export function expandPlans(history: Message[], resolve: (before: Message[], text: string) => string) {
  return history.map((m, i) => m.role === 'user' && trainingPlan(m.text)
    ? { ...m, text: resolve(history.slice(Math.max(0, i - 6), i), m.text) } : m)
}

// The invitation service receives raw questions and, only with consent, a bounded goal.
// The app has already resolved those questions against the player's local evidence.
export function cardContext(history: Message[], question: string, backhand?: string, goal?: string) {
  const recent = practiceThread(history)
  const resolve = (before: Message[], text: string) => planQuestion(before, text, goal).search
  const thread = goal ? expandPlans(recent, resolve) : recent
  const shot = goal ? resolve(thread, question) : shotQuestion(thread, question)
  const turns = [shot, ...thread.filter((m) => m.role === 'user').reverse().map((m) => m.text)]
  const topic = turns.find((s) => groups(s).length)
  const input = topic ? turns.slice(0, turns.indexOf(topic) + 1).join(' ') : question
  const technique = turns.find((s) => /[单双]手?反/.test(s)) ?? backhand ?? ''
  const labels = courtWords(input)
  return { topic, input: [input, ...labels].join(' '), single: /单手?反/.test(technique), double: /双手?反/.test(technique) }
}

// Rank the public catalog on device. A short choice inherits the previous user
// topic. An explicit change of stroke starts a new search, even mid-dialogue.
type Preferences = {
  blocked: Set<string>
  dismissed?: Dismissal[]
  preferred?: string
  backhand?: '单反' | '双反'
  hand?: '左手' | '右手'
}
export function shortlist(
  cards: Card[], history: Message[], question: string, preferences?: Preferences,
) {
  return rankCards(cards, history, question, preferences).cards
}

export type Dismissal = { card: string; tags: string[]; ineffective?: boolean }

// Re-use the explicit conditions of the question, not the wording of the reply or the side of its film.
function offerQuestion(history: Message[], question: string) {
  const shot = shotQuestion(history, question)
  if (groups(shot).length) return shot
  const prior = practiceThread(history).findLast((m) => m.role === 'user' && groups(m.text).length)
  return prior ? `${prior.text} · ${question}` : question
}

export function feedbackTags(question: string, feedback: string) {
  const tags = practiceTags(question)
  return declinesPractice(feedback) && bothSides(feedback) ? ['两侧', ...tags.filter((t) => !isSide(t))] : tags
}

export function dismissedCards(dismissals: Dismissal[], question: string) {
  const tags = practiceTags(question)
  return new Set(dismissals.filter((d) => appliesTo(d.tags, tags) &&
    (!d.ineffective || coversSet(d.tags, tags))).map((d) => d.card))
}

type ConversationRow = Message & { exerciseQuestion?: string; offerContext?: string }
export function originalQuestion(rows: ConversationRow[], index: number) {
  const answer = rows[index]
  if (typeof answer.offerContext === 'string') return answer.offerContext
  return answer.exerciseQuestion ?? offerQuestion(rows.slice(Math.max(0, index - 7), index - 1), rows[index - 1].text)
}

// The UI has already validated the actual offers. For a raw transcript, check
// each declined ID against its own bounded prefix, without recursive ranking.
export function declinedOffers(
  history: ConversationRow[], question: string, verify?: { cards: Card[]; preferences?: Preferences },
) {
  const dismissed: Dismissal[] = []
  for (let i = 2; i <= history.length; i++) {
    const answer = history[i - 1]
    if (answer.role !== 'assistant' || !answer.cardId) continue
    const original = history[i - 2], feedback = history[i] ?? { role: 'user', text: question }
    if (original.role !== 'user' || feedback.role !== 'user') continue
    if (!declinesPractice(feedback.text) &&
        !(['fh-05', 'bh-02'].includes(answer.cardId) && rejectsLatePrep(feedback.text) && !safety(feedback.text) && !quiet(feedback.text))) continue
    const before = history.slice(Math.max(0, i - 8), i - 2)
    const source = verify ? offerQuestion(before, original.text) : originalQuestion(history, i - 1)
    if (verify) {
      const offered = candidates(verify.cards, before, original.text, dismissedCards(dismissed, source), verify.preferences)
      if (!offered.some((card) => card.id === answer.cardId)) continue
    }
    dismissed.push({ card: answer.cardId, tags: feedbackTags(source, feedback.text) })
  }
  return dismissed
}

export function rankCards(cards: Card[], history: Message[], question: string, preferences?: Preferences) {
  const dismissed = preferences?.dismissed ?? declinedOffers(history, question, { cards, preferences })
  const excluded = dismissedCards(dismissed, offerQuestion(history, question))
  return { cards: candidates(cards, history, question, excluded, preferences), excluded }
}

function candidates(
  cards: Card[], history: Message[], question: string, excluded: Set<string>, preferences?: Preferences,
) {
  if (quiet(question) || chatPause(history, question) || decline.test(question) || lessonLimit(question) || nextSet(history, question) ||
      observationReply(history, question) || practiceFeedback(question, !!history.at(-1)?.cardId) ||
      /天气|订场|球场价格|换个话题|谢谢|先不练/.test(question))
    return []
  question = ownRequest(question)
  const onTime = rejectsLatePrep(question)
  const { topic, input, single, double } = cardContext(history, question, preferences?.backhand)
  if (!topic) return []
  const active = groups(topic)
  const linked = starterCard(topic)
  const net = netShot(input)
  // “上步太迟” is about the feet, not a late backswing. Use the same priority as the starter.
  const volley = active.includes('vo') && !net && (volleyIssue(input) ?? 'vo-01')
  // "二发总..." shares "发总" with "一发总发不进". Match the symptom
  // separately from the type of serve. A bare result can have no good card yet.
  const serving = active.includes('sv')
  const first = /一发/.test(input)
  const second = /二发|双误/.test(input)
  const detail = serving ? input.replace(/一发|二发|发球/g, ' ') : input
  const pairs = new Set(Array.from(detail.matchAll(/(?=([\u4e00-\u9fff]{2}))/g), (m) => m[1]))
  const backhand = subjects.bh.test(input)
  const forehand = subjects.fh.test(input)
  return cards
    .flatMap((card) => {
      const group = card.id.split('-')[0]
      if (!active.includes(group) || excluded.has(card.id) || preferences?.blocked.has(card.id)) return []
      if (onTime && (card.id === 'fh-05' || card.id === 'bh-02')) return []
      // A half-volley has a bounce; offering a standard volley alongside it teaches the wrong timing.
      if (group === 'vo' && (net ? card.id !== net : /^vo-0[678]$/.test(card.id))) return []
      if (
        group === 'lb' &&
        backhand !== forehand &&
        !card.tags.includes(backhand ? 'lb.backhand' : 'lb.forehand')
      )
        return []
      if (
        group === 'bh' &&
        ((single && !card.tags.includes('bh.one_handed')) || (double && !card.tags.includes('bh.two_handed')))
      )
        return []
      const { id, name, cue } = card
      // The serve-and-volley cards teach the approach, not the second serve.
      if ((id === 'sv-22' || id === 'sv-23') && !/发上|上网|网前|截击|截球|随球跟进/.test(input)) return []
      if (group === 'sv' && first !== second && name.includes(first ? '二发' : '一发')) return []
      if (id === 'tc-05' && input.includes('单打') && !input.includes('双打')) return []
      const symptom = card.sections.表现
      let score = input.includes(name) ? 60 : 0
      if (id === net) score += 50
      if (id === volley) score += 12
      if (id === 'dr-02') score += 8
      if (id === preferences?.preferred) score += 20
      if (id === linked) score += question === topic ? 80 : 10
      if (signals[id]?.test(question)) score += 30
      else if (signals[id]?.test(input)) score += 12
      for (const term of pairs)
        score += name.includes(term) ? 5 : cue.includes(term) ? 3 : symptom.includes(term) ? 1 : 0
      return score >= 3 ? [{ score, card }] : []
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ card }) => publicCandidate(card, input, preferences?.hand, single))
}

// The invitation service reconstructs the same public descriptions from IDs, never client prose.
export function publicCandidate(
  { id, name, cue, sections, closeup }: Card, input: string, hand: Preferences['hand'], single: boolean,
) {
  const orient = (text: string) => hand === '左手' ? mirrorCue(text) : text
  const topicId = single && id.startsWith('bh-') ? undefined : lessonFor(id)
  const lesson = topicId && lessons[topicId]
  const trial = lesson ? undefined : courtTrial(id)
  const practice = lesson ? lesson.count + ' · ' + lesson.drill : trial?.how
  const other = backhandDemoFor(id, input)
  const localCue = other?.cue ?? closeup?.caption
  // The contact cue is specific to the requested side. The full card describes both.
  const action = id === 'dr-01' || id === 'dr-02' ? localCue : sections.怎么改 && direction(sections.怎么改)
  return {
    id,
    name,
    // A device-only snapshot of the actual offer, including a goal used for
    // a generic question. The provider projection in api.ts omits this field.
    offerContext: practiceTags(input).join(' · '),
    cue: orient(cue),
    symptom: orient(sections.表现.slice(0, 30)),
    practice: practice && orient(practice),
    instruction: trial && action ? orient(`${action}试完看一看：${trial.check}`) : undefined,
    localCue: localCue && orient(localCue),
    backhandDemo: !!other,
  }
}
export type Candidate = ReturnType<typeof shortlist>[number]
