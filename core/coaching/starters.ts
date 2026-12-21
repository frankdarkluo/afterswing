import { withdrawnMethods, type PersonalModel } from '../memory/personal.ts'
import { appliesTo, isSide, localDay, practiceTags, recentOn, serveReturn } from '../feedback/context.mjs'
import { safety } from '../feedback/intent.mjs'
import { lessons, type Topic } from './homeLessons.ts'
import { courtQuestions, dropSignals, netShot, prompts, starterCard, volleyIssue } from './questions.ts'

const rules: [RegExp, Topic][] = [
  [/切削/, 'slice'],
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
export function starters(model: PersonalModel, focus?: Topic, today = localDay()): Starter[] {
  const single = model.facts?.backhand === '单反'
  const chosen = new Map<Topic, string>()
  const retired = withdrawnMethods(model).map(({ method }) => ({
    topic: methods[method.lessonId], card: method.lessonId.split(':')[1],
    tags: practiceTags([method.topic, method.context].join(' · ')),
  }))
  function add(topic?: Topic, question?: string, card?: string) {
    if (!topic || chosen.has(topic) || chosen.size >= 3) return
    if (single && topic === 'loop') return
    const prompt = question ?? (single && topic === 'backhand' ? '单反遇到深球，怎么提前准备？' : prompts[topic])
    const tags = practiceTags(prompt)
    const id = card ?? starterCard(prompt)
    if (topic !== focus && retired.some((r) => (r.card ? r.card === id : r.topic === topic) &&
      appliesTo(r.tags, tags))) return
    chosen.set(topic, prompt)
  }
  function match(text?: string) {
    if (!text || safety(text)) return
    const side = practiceTags(text).find(isSide) ?? ''
    const net = netShot(text)
    if (net) return add('volley', (net === 'vo-08' ? '' : side) + courtQuestions[net], net)
    if (/放小球|放短/.test(text)) {
      const issue = Object.entries(dropSignals).find(([, pattern]) => pattern.test(text))?.[0] ?? 'dr-02'
      add('drop', side + (courtQuestions[issue] ?? prompts.drop), issue)
      return
    }
    if (/截击|截球/.test(text)) {
      const issue = volleyIssue(text) ?? 'vo-01'
      const topic = issue === 'vo-05' ? 'reset' : issue === 'vo-03' ? 'block' : 'volley'
      const prompt = courtQuestions[issue] ?? prompts[topic]
      add(topic, side ? prompt.replace(/(?:网前)?截击/, side + '截击') : prompt, issue)
      return
    }
    // A backhand lob is not a high ball coming to the backhand.
    const shot = text.match(/(正手|反手|单反)挑高/)
    if (shot) return add('lob', shot[1] === '正手' ? undefined : '反手挑高，单手怎样把球送深？')
    if (serveReturn.test(text)) return add('return')
    if (/正手.{0,8}(快球|晚|慢半拍|来不及)/.test(text)) return add('rally', followUps.early)
    if (/正手.{0,6}下网/.test(text)) return add('spin', '正手总下网，怎么留出过网高度？')
    for (const [pattern, topic] of rules)
      if (pattern.test(text)) {
        add(topic)
        break
      }
  }
  add(focus)
  if (model.facts?.hasCoach) match(model.facts.coachNote)
  match(model.facts?.goal)
  for (const strategy of model.strategies) {
    if (!recentOn(strategy.updatedAt, today)) continue
    const id = strategy.lessonId.startsWith('practice:') ? strategy.lessonId.slice(9) : ''
    const side = practiceTags(strategy.context ?? '').find(isSide) ?? ''
    if (id && Object.hasOwn(courtQuestions, id))
      add(id.startsWith('dr-') ? 'drop' : 'volley', (id === 'vo-08' ? '' : side) + courtQuestions[id], id)
    else if (Object.hasOwn(methods, strategy.lessonId)) {
      const topic = methods[strategy.lessonId]
      const prompt = side && /^(?:vo|dr)-/.test(id) ? side + prompts[topic] : followUps[strategy.lessonId]
      add(topic, prompt, id || undefined)
    }
  }
  const recent = model.observations
    .filter((o) => o.source === 'training' && recentOn(o.at, today))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5)
  for (const o of recent) if (typeof o.detail === 'string') match(o.detail)
  const first = chosen.keys().next().value
  if (first) for (const t of related[first] ?? []) add(t)
  if (first && chosen.size < 3) add('adjust', '练' + lessons[first].name + '时，怎么调整脚步？')
  for (const t of ['backhand', 'rally', 'serve', 'start', 'recover', 'volley'] as const) add(t)
  return [...chosen].map(([topic, question]) => ({ topic, question }))
}
