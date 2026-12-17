import type { PersonalModel } from '@afterswing/core'
import type { Topic } from '../home.ts'
import { lessons } from '../homeLessons.ts'

// Suggestions are written locally. Even when a note contains names or locations,
// only these editable, public questions can make it into the composer.
export const prompts: Record<Topic, string> = {
  rally: '正手对拉怎么打得又深又稳？',
  serve: '二发紧张时，怎么减少双误？',
  recover: '打完一拍，怎么判断该回到哪里？',
  backhand: '遇到深球，双反怎么提前准备？',
  volley: '网前截击，怎样缩短引拍？',
  adjust: '快到球跟前，最后两步怎么调？',
  toss: '发球抛球不稳，可以怎么练？',
  return: '接一发来不及，怎么借力挡回去？',
  drop: '放小球时，怎么让球落得更近？',
  smash: '打高压时，怎么找准击球点？',
  slice: '怎么让反手切削低一点？',
  grip: '正手握拍，怎样才算够放松？',
  spin: '正手怎么打出有弧线的上旋？',
  around: '侧身打正手，怎么留出挥拍空间？',
  loop: '双反引拍怎么做得更紧凑？',
  high: '遇到反手高球，怎样站稳打回去？',
  lob: '正手挑高总落得浅，怎么把球送到对手身后？',
  brush: '二发怎样刷出上旋？',
  balance: '发球落地后，怎样保持平衡？',
  block: '截击时，怎么让拍面更稳定？',
  start: '分腿垫步后，怎样更快迈出第一步？',
  cross: '离球很远，什么时候用交叉步？',
  low: '正手遇到低球，怎样避免下网？',
  reset: '截击后，怎么准备下一拍？',
}

// Keep the source lesson discoverable even when a conversational question
// uses different words from its technical title. Edits use normal retrieval.
export function starterCard(text: string) {
  const topic = (Object.keys(prompts) as Topic[]).find((t) => prompts[t] === text)
  return topic && lessons[topic].card
}

const rules: [RegExp, Topic][] = [
  [/切削/, 'slice'],
  [/接发|接一发|接二发/, 'return'],
  [/抛球/, 'toss'],
  [/发球.{0,6}落地/, 'balance'],
  [/(发球|二发).{0,6}上旋/, 'brush'],
  [/二发|双误/, 'serve'],
  [/发球|一发/, 'toss'],
  [/(双反|反手).{0,8}(引拍|绕圈|紧凑)/, 'loop'],
  [/(双反|反手).{0,6}高球/, 'high'],
  [/反手|双反|单反/, 'backhand'],
  [/握拍/, 'grip'],
  [/侧身.{0,3}正手|正手让位/, 'around'],
  [/上旋/, 'spin'],
  [/低球/, 'low'],
  [/正手/, 'rally'],
  [/回位/, 'recover'],
  [/交叉步/, 'cross'],
  [/碎步|调步/, 'adjust'],
  [/垫步|启动|脚步|步法/, 'start'],
  [/高压/, 'smash'],
  [/截击|网前/, 'volley'],
  [/放小球|放短球/, 'drop'],
  [/挑高/, 'lob'],
]
const methods: Record<string, Topic> = {
  early: 'rally',
  height: 'spin',
  space: 'rally',
  bhReady: 'backhand',
  turn: 'loop',
  back: 'backhand',
  toss: 'toss',
  serve: 'serve',
}
for (const t of Object.keys(lessons) as Topic[]) {
  methods['practice:' + lessons[t].card] = t
  methods['card:' + lessons[t].card] = t
}
const related: Partial<Record<Topic, Topic[]>> = {
  loop: ['backhand', 'adjust'],
  backhand: ['loop', 'adjust'],
  high: ['backhand', 'adjust'],
  serve: ['toss', 'brush'],
  toss: ['balance', 'serve'],
  brush: ['serve', 'toss'],
  rally: ['grip', 'spin'],
  spin: ['rally', 'low'],
  grip: ['rally', 'spin'],
  volley: ['block', 'reset'],
  return: ['start', 'recover'],
  recover: ['start', 'adjust'],
}
const followUps: Record<string, string> = {
  early: '正手遇快球，怎么做到落地前架好拍？',
  height: '正手提速时，怎么保留过网高度？',
  space: '正手跑动时，怎么在身前迎球？',
  bhReady: '反手提前转肩后，怎么接上挥拍？',
  back: '反手怎么给手臂留出空间？',
  turn: '双反怎么让肩膀带着双手转？',
  toss: '发球抛球稳定后，怎么接上挥拍？',
  serve: '二发怎么在关键分也敢挥到底？',
}
export type Starter = { topic: Topic; question: string }
export function starters(model: PersonalModel, focus?: Topic): Starter[] {
  const single = model.facts?.backhand === '单反'
  const chosen = new Map<Topic, string>()
  const suppressed = new Set<Topic>()
  function add(topic?: Topic, question?: string) {
    if (!topic || chosen.has(topic) || chosen.size >= 3) return
    if (single && topic === 'loop') return
    if (topic !== focus && suppressed.has(topic)) return
    const prompt = single && topic === 'backhand' ? '单反遇到深球，怎么提前准备？' : prompts[topic]
    chosen.set(topic, question ?? prompt)
  }
  function match(text?: string) {
    if (!text || /受伤|疼|痛/.test(text)) return
    // A backhand lob is not a high ball coming to the backhand.
    const shot = text.match(/(正手|反手|单反)(挑高|放小球|放短球)/)
    if (shot) {
      const forehand = shot[1] === '正手'
      if (shot[2] === '挑高') return add('lob', forehand ? undefined : '反手挑高，单手怎样把球送深？')
      return add('drop', forehand ? undefined : '反手放小球时，怎样稳住拍面？')
    }
    if (/正手.{0,8}(快球|晚|慢半拍|来不及)/.test(text)) return add('rally', followUps.early)
    if (/正手.{0,6}下网/.test(text)) return add('spin', '正手总下网，怎么留出过网高度？')
    for (const [pattern, topic] of rules)
      if (pattern.test(text)) {
        add(topic)
        break
      }
  }
  // A later positive result may replace older negative feedback. Do not resurface
  // a retired method just because its original observation is still in the diary.
  const active = new Set(model.strategies.map((s) => s.lessonId))
  const seen = new Set<string>()
  for (const row of [...model.responses].sort((a, b) => b.at.localeCompare(a.at))) {
    if (seen.has(row.lessonId) || row.result === '未知') continue
    seen.add(row.lessonId)
    if (row.result === '没帮助' && !active.has(row.lessonId)) suppressed.add(methods[row.lessonId])
  }
  for (const row of [...model.history, ...model.hypotheses]) {
    if (row.status !== 'supported' && row.status !== 'open' && !active.has(row.lessonId))
      suppressed.add(methods[row.lessonId])
  }
  add(focus)
  if (model.facts?.hasCoach) match(model.facts.coachNote)
  match(model.facts?.goal)
  for (const strategy of model.strategies)
    if (Object.hasOwn(methods, strategy.lessonId))
      add(methods[strategy.lessonId], followUps[strategy.lessonId])
  const recent = model.observations
    .filter((o) => o.source === 'training')
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5)
  for (const o of recent) if (typeof o.detail === 'string') match(o.detail)
  const first = chosen.keys().next().value
  if (first) for (const t of related[first] ?? []) add(t)
  if (first && chosen.size < 3) add('adjust', '练' + lessons[first].name + '时，怎么调整脚步？')
  for (const t of ['backhand', 'rally', 'serve', 'start', 'recover', 'volley'] as const) add(t)
  return [...chosen].map(([topic, question]) => ({ topic, question }))
}
