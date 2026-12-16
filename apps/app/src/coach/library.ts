import { starterCard } from './starters.ts'
import { topics } from '../home.ts'
import { lessons } from '../homeLessons.ts'
import type { Message } from './api.ts'

type Card = { id: string; name: string; cue: string; tags: string[]; sections: { 表现: string } }

const topicByCard = new Map(topics.map((topic) => [lessons[topic].card, topic]))
export const lessonFor = (id: string) => topicByCard.get(id)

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

function groups(text: string) {
  const linked = starterCard(text)
  if (linked) return [linked.split('-')[0]]
  const keys = Object.keys(subjects).filter((k) => subjects[k].test(text))
  return keys.filter((k) => !(k === 'sv' && keys.includes('rt')))
}

// Rank the public catalog on device. A short choice inherits the previous user
// topic. An explicit change of stroke starts a new search, even mid-dialogue.
export function shortlist(cards: Card[], history: Message[], question: string) {
  if (/天气|订场|球场价格|换个话题|谢谢|先不练/.test(question)) return []
  const turns = [
    question,
    ...history
      .slice(-6)
      .reverse()
      .filter((m) => m.role === 'user')
      .map((m) => m.text),
  ]
  const topic = turns.find((s) => groups(s).length)
  if (!topic) return []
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
  const single = /单反|单手反/.test(topic)
  const double = /双反|双手反/.test(topic)
  return cards
    .flatMap((card) => {
      const group = card.id.split('-')[0]
      if (!active.includes(group)) return []
      if (
        group === 'bh' &&
        ((single && !card.tags.includes('bh.one_handed')) || (double && !card.tags.includes('bh.two_handed')))
      )
        return []
      const { id, name, cue } = card
      if (group === 'sv' && first !== second && name.includes(first ? '二发' : '一发')) return []
      const symptom = card.sections.表现
      let score = input.includes(name) ? 60 : 0
      if (id === linked) score += question === topic ? 80 : 10
      if (signals[id]?.test(question)) score += 30
      else if (signals[id]?.test(input)) score += 12
      for (const term of pairs)
        score += name.includes(term) ? 5 : cue.includes(term) ? 3 : symptom.includes(term) ? 1 : 0
      return score >= 3 ? [{ score, card }] : []
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ card: { id, name, cue, sections } }) => {
      const topicId = single && id.startsWith('bh-') ? undefined : lessonFor(id)
      const lesson = topicId && lessons[topicId]
      const practice = lesson ? lesson.count + ' · ' + lesson.drill : undefined
      return { id, name, cue, symptom: sections.表现.slice(0, 30), practice }
    })
}
export type Candidate = ReturnType<typeof shortlist>[number]
