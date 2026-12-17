import wiki from '../../../../content/wiki.json' with { type: 'json' }
import { starterCard } from './starters.ts'
import { topics } from '../home.ts'
import { lessons } from '../homeLessons.ts'
import { mirrorCue } from '../teaching.ts'
import type { Message } from './api.ts'

type Card = {
  id: string
  name: string
  cue: string
  tags: string[]
  sections: { 表现: string }
  closeup?: { caption: string } | null
}

const topicByCard = new Map(topics.map((topic) => [lessons[topic].card, topic]))
export const lessonFor = (id: string) => topicByCard.get(id)
export const publicCards = Object.values(wiki.categories).flat()

const subjects: Record<string, RegExp> = {
  bh: /双反|单反|反手|反拍|backhand/i,
  fh: /正手|正拍|forehand/i,
  sv: /发球|一发|二发|双误|抛球|serve/i,
  rt: /接发|接一发|接二发|return/i,
  fw: /步法|脚步|垫步|碎步|回位|启动|交叉步|移动|回到哪里|最后两步/,
  vo: /截击|截球|网前|volley/i,
  sl: /切削|削球|slice/i,
  dr: /放小球|放短|小球|drop shot/i,
  lb: /挑高|挑球|lob/i,
  oh: /高压|扣杀|smash/i,
  ft: /热身|体能|耐力|训练量|负荷/,
  mt: /心态|紧张|关键分|连续失误|连丢|怕输|心理/,
  tc: /战术|双打|进攻|防守|变线|中性球|短球/,
}

// The same card covers both sides. Select the matching film and its own caption together.
export function backhandDropFor(id: string, text: string) {
  if ((id === 'dr-01' || id === 'dr-02') && subjects.bh.test(text) && !subjects.fh.test(text))
    return wiki.media[id].alternate
}

const signals: Record<string, RegExp> = {
  'bh-05': /引拍.{0,5}(大|长|绕|高)|大引拍|绕圈|缩短引拍/,
  'fh-04': /引拍.{0,5}(大|长|绕)|大引拍|缩短引拍/,
  'bh-02': /赶|慢半拍|晚|深球|来不及/,
  'fh-05': /赶|慢半拍|晚|来不及/,
  'bh-03': /击球点|挤|贴身/,
  'fh-03': /击球点|挤|贴身|打短/,
  'sv-01': /抛球|抛不准/,
  'sv-15': /下网|挂网|不过网/,
  'sv-18': /上旋|往上刷|刷不|不转|没旋转/,
  'sv-19': /上旋.{0,6}(侧旋|拐)/,
  'sv-20': /二发.{0,6}(怕|不敢|双误)|双误/,
  'fh-17': /上旋|下网/,
  'rt-01': /赶|引拍|快球|来不及/,
  'fw-05': /回位|还原/,
  'vo-01': /引拍|大挥拍/,
}

export function groups(text: string) {
  const linked = starterCard(text)
  if (linked) return [linked.split('-')[0]]
  const keys = Object.keys(subjects).filter((k) => subjects[k].test(text))
  const specialty = keys.includes('lb') || keys.includes('dr')
  return keys.filter((k) => {
    if (specialty && (k === 'bh' || k === 'fh')) return false
    return k !== 'sv' || !keys.includes('rt')
  })
}

// Only a direct response to an offer retires it. "没做", "还不确定" and
// "不是没帮助" are not evidence against a cue.
const decline = /^(?:我?试(?:了|过了?)[，,。\s]*)?(?:(?:你说的|这条|(?:刚才)?这个|刚才的|上个)(?:猜想|判断|练法|练习|方法|建议|口令)?[，,\s]*)?(?:不对|不太对|猜错了|不是这样|和我的情况不符|没(?:有)?帮助|没(?:有)?效果|不管用|没用)(?:[，,。；;！!\s]+|$)/

export function practiceFeedback(text: string) {
  const input = text.trim()
  const choice = /^刚才这个练习(?:[，,]\s*(有帮助|没帮助|还不确定)|我还(没做))[。！!]?$/.exec(input)
  if (choice) return choice[1] || choice[2]
  if (decline.exec(input)?.[0] === input)
    return /没(?:有)?(?:帮助|效果)|不管用|没用/.test(input) ? '没帮助' : '纠正'
}

// Rank the public catalog on device. A short choice inherits the previous user
// topic. An explicit change of stroke starts a new search, even mid-dialogue.
type Preferences = { blocked: Set<string>; preferred?: string; backhand?: '单反' | '双反'; hand?: '左手' | '右手' }
export function shortlist(
  cards: Card[], history: Message[], question: string, preferences?: Preferences,
) {
  return rankCards(cards, history, question, preferences).cards
}

export function rankCards(
  cards: Card[], history: Message[], question: string, preferences?: Preferences,
) {
  const excluded = new Set<string>()
  if (practiceFeedback(question) || /天气|订场|球场价格|换个话题|谢谢|先不练/.test(question))
    return { cards: [], excluded }
  const recent = history.slice(-6)
  const orient = (text: string) => preferences?.hand === '左手' ? mirrorCue(text) : text
  const turns = [question, ...recent.filter((m) => m.role === 'user').reverse().map((m) => m.text)]
  const topic = turns.find((s) => groups(s).length)
  if (!topic) return { cards: [], excluded }
  const active = groups(topic)
  const linked = starterCard(topic)
  const input = turns.slice(0, turns.indexOf(topic) + 1).join(' ')
  // "二发总..." shares "发总" with "一发总发不进". Match the symptom
  // separately from the type of serve. A bare result can have no good card yet.
  const serving = active.includes('sv')
  const first = /一发/.test(input)
  const second = /二发|双误/.test(input)
  const detail = serving ? input.replace(/一发|二发|发球/g, ' ') : input
  const pairs = new Set(Array.from(detail.matchAll(/(?=([\u4e00-\u9fff]{2}))/g), (m) => m[1]))
  const technique = /[单双]手?反/.test(topic) ? topic : preferences?.backhand ?? ''
  const single = /单反|单手反/.test(technique)
  const double = /双反|双手反/.test(technique)
  const backhand = subjects.bh.test(input)
  const forehand = subjects.fh.test(input)
  const differentShot = (s: string) => {
    const other = groups(s)
    return (other.length > 0 && !other.some((key) => active.includes(key))) ||
      (single && /双反|双手反/.test(s)) || (double && /单反|单手反/.test(s)) ||
      (serving && first !== second && (first ? /二发|双误/ : /一发/).test(s))
  }
  // Recheck the offer against its own strictly shorter history, at most three
  // pairs. A client-supplied cardId alone is not a reason to block a card.
  for (let i = recent.length; i >= 2; i--) {
    const feedback = recent[i] ?? { role: 'user', text: question }
    if (feedback.role !== 'user') continue
    if (i !== recent.length && differentShot(feedback.text)) break
    const answer = recent[i - 1], original = recent[i - 2]
    if (answer.role !== 'assistant' || !answer.cardId || original.role !== 'user') continue
    if (differentShot(original.text)) break
    if (!decline.test(feedback.text.trim())) continue
    const offered = shortlist(cards, recent.slice(0, i - 2), original.text, preferences)
    if (!offered.some((card) => card.id === answer.cardId)) continue
    excluded.add(answer.cardId)
  }
  const ranked = cards
    .flatMap((card) => {
      const group = card.id.split('-')[0]
      if (!active.includes(group) || excluded.has(card.id) || preferences?.blocked.has(card.id)) return []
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
      if (group === 'sv' && first !== second && name.includes(first ? '二发' : '一发')) return []
      const symptom = card.sections.表现
      let score = input.includes(name) ? 60 : 0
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
    .map(({ card: { id, name, cue, sections, closeup } }) => {
      const topicId = single && id.startsWith('bh-') ? undefined : lessonFor(id)
      const lesson = topicId && lessons[topicId]
      const practice = lesson ? lesson.count + ' · ' + lesson.drill : undefined
      const other = backhandDropFor(id, input)
      const localCue = other?.cue ?? closeup?.caption
      return {
        id,
        name,
        cue: orient(cue),
        symptom: orient(sections.表现.slice(0, 30)),
        practice,
        localCue: localCue && orient(localCue),
        backhandDrop: !!other,
      }
    })
  return { cards: ranked, excluded }
}
export type Candidate = ReturnType<typeof shortlist>[number]
