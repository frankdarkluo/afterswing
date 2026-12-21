import { differentSituation, localDay, practiceTags } from '../feedback/context.mjs'
import { practiceFeedback, quiet, safety } from '../feedback/intent.mjs'
import type { Message } from '../coaching/api.ts'
import { groups } from '../coaching/library.ts'
import { netShot, supportingHand } from '../coaching/questions.ts'
import { skillFromId } from '../coaching/skillChecks.ts'
import { feedbackWindow, periodWindow } from '../training/dates.ts'

type Scope = {
  subjects: string[]
  volley?: ReturnType<typeof netShot> | 'standard' | 'backhand'
  sharedSide: boolean
}
export type Review = Scope & {
  kind: 'helpful' | 'ineffective' | 'corrected' | 'latest' | 'decline' | 'compare' | 'skipped'
  tags: string[]
  window?: ReturnType<typeof feedbackWindow>
  detail?: 'evidence' | 'steps' | 'later'
}
type Facts = { kind: 'facts'; goal: boolean; coach?: boolean; habit?: 'all' | 'hand' | 'backhand' | 'frequency' }
export type Lookup = Facts | Review

const ask = /[？?]|什么|啥|哪|多少|多久|几[天回次场]|吗|呢|来着|还是[单双左右]|是不是|有没有|记得|记不记得|看看|回顾|说说|列出|提醒我|告诉我/
const past = /之前|以前|过去|上[一个]?[次回周]|最近|曾经?|当时|档案|记录|反馈|记得|记不记得|[试练做说]过|(?:纠正|否定|停用)[过了的]/
const advice = /应该|建议我|有(?:什么|啥)建议|要不要|比较好|值得|需要|定个|帮我定|制定|接着练|继续练|照着|按(?:照)?我的|根据|下一步|换个|目标是[^，,。?？]+[，,。].+/
const negative = /没(?:有|太|什么|啥)?(?:帮助|效|用(?!力|过)|帮到)|无效|不(?:太|再)?(?:管用|奏效|好用|起作用|有效|有用|有帮助)/
const positive = /有(?:帮助|效|用(?!力))|帮到|帮过|管用|好用|奏效|见效/
const period = /[今昨前]天|(?:[这本上前]|过去|最?近)[一两二三四五六七八九十\d]*个?(?:周|星期|礼拜|月|年|天)|(?:最近|上|最后)一?[次回]/
const switchSide = /^(?:那|还有)?([正反]手)的?呢[？?]*$/

// A general "截击" review covers the family. A specific shot needs its own evidence.
export function recallScope(text: string, prior?: Scope): Scope {
  const change = prior && switchSide.exec(text)
  if (change && prior.subjects.length === 1) {
    if (prior.subjects[0] === 'dr' || prior.volley === 'vo-06' || prior.volley === 'vo-07')
      return { subjects: prior.subjects, volley: prior.volley, sharedSide: true }
    if (prior.subjects[0] === 'vo') text = change[1] + '截击'
  }
  const subjects = groups(text)
  const side = /[正反][手拍]/.test(text)
  const motion = netShot(text)
  // A general backhand review is not limited to the dedicated supporting-hand demonstration.
  const volley = motion === 'vo-08' && !supportingHand(text)
    ? 'backhand' : motion ?? (subjects.includes('vo') && (side || /普通截击|常规截击/.test(text)) ? 'standard' : undefined)
  return { subjects, volley, sharedSide: side && (subjects.includes('dr') || (!!volley && volley !== 'vo-08')) }
}

export function matchesMotion(card: string, { subjects, volley }: Scope) {
  // Match a saved observation to its stroke, not to the public drill's vote count.
  if (volley && card.startsWith('vo-watch-')) card = skillFromId(card)?.reference ?? card
  if (volley === 'backhand') return card.startsWith('vo-') && !/^vo-0[67]$/.test(card)
  if (volley === 'standard') return card.startsWith('vo-') && !/^vo-0[678]$/.test(card)
  if (volley) return card === volley
  return !subjects.length || subjects.includes(card.split('-')[0])
}

function followUp(q: string, prior?: Review): Review['detail'] {
  if (!prior) return
  if (/^(?:那)?(?:后来|之后|现在)(?:呢|怎么样了?|还(?:有效|有用|管用|有帮助)吗)[？?]*$/.test(q)) return 'later'
  if (prior.kind !== 'helpful' || negative.test(q) || q.length > 24) return
  if (/^(?:那)?为什么[？?]*$|为什么.*(?:有用|有效|帮助|这么说)|怎么知道|凭什么|依据|哪[一两几]?天|记了几次|什么时候/.test(q)) return 'evidence'
  if (/^(?:[这那]一?(?:组|招|个|条|个练法|个练习)?|它)?(?:具体)?(?:怎么|如何|怎样)(?:做|练)|具体步骤/.test(q)) return 'steps'
}

function lookup(text: string, previous?: Lookup): Lookup | undefined {
  if (quiet(text) || safety(text) || practiceFeedback(text)) return
  const q = text.replace(/\s/g, '')
  if (/^(?:我(?:的)?|档案里(?:的)?)?(?:真人)?教练(?:现在|当前|这次|最近)?(?:的?要求是(?:什么|啥)|让(?:我)?(?:先|重点)?(?:练|注意|改)(?:什么|哪一拍|啥))(?:来着)?[？?。]*$/.test(q))
    return { kind: 'facts', goal: false, coach: true }
  // A plan (“明天练什么”) is not a request for ratings. Keep completed actions (“今天练了什么”) distinct.
  if (advice.test(q) || /(?:现在|[今明后]天|[这本下]个?(?:周|星期|礼拜|月)|周末|下[次回]|接下来|该|要).{0,6}[练做试][点些]?(?:什么|哪|啥)/.test(q)) return
  // A week's actual sessions belong to the training log, not the self-reported frequency.
  if (period.test(q) && /多久|多少|多长|哪一?天|什么时候|几(?:[次天回场球组局]|小时|分钟)/.test(q) && !/反馈|帮助|纠正/.test(q)) return
  const prior = previous?.kind !== 'facts' ? previous : undefined
  const lastRating = prior && /^(?:那)?(?:上次呢|上回呢|(?:我之前试的)?(?:有没(?:有)?帮助|有帮助|有用|有效|管用)吗?)[？?]*$/.test(q)
  const compare = /上次[和与跟比]这次|这次[和与跟比]上次|最近两次/.test(q) && (!!prior || /反馈|练法|效果|感受/.test(q))
  const follow = previous && (lastRating || compare || /^(?:那|这|它|还有|刚才|上面)|呢[？?]*$/.test(q))
  const scope = recallScope(q, prior)
  const { subjects } = scope
  const detail = !subjects.length ? followUp(q, prior) : undefined
  // A report ("上次练了，没用") is feedback; a request for a new drill isn't a history search either.
  if (!detail && /如何|怎样|怎么(?!样)|为什么/.test(q)) return
  if (!detail && !ask.test(q.replace(/没(?:什么|啥)/g, '')) && !/^我的(?:训练)?(?:目标|(?:打球)?习惯|持拍手|频率)$/.test(q)) return

  if (!detail && (/我|自己|档案|记得|记不记得/.test(q) || (follow && previous.kind === 'facts'))) {
    const goal = /目标(?!区|位置|点|线)/.test(q)
    const habit = /习惯|基本资料/.test(q) ? 'all'
      : /惯用手|持拍手|哪[一只边个]*手|什么手|[左右]手.*还是.*[左右]手|[左右]撇子|[左右]手(?:持拍|打球)吗/.test(q) ? 'hand'
      : /反[手拍].*(?:单手|双手|哪种|类型|技术)|[单双]手?反.*还是.*[单双]手?反|[单双]反吗|(?:哪种|什么)反[手拍]/.test(q) ? 'backhand'
      : /频率|(?:每|一)个?(?:周|星期|礼拜).{0,9}(?:几[次天回场]|多少次)|多久打一次/.test(q) ? 'frequency'
      : undefined
    if (goal || habit) return { kind: 'facts', goal, habit }
  }
  const personal = /对我|我的|我说|我标|我有|被我/.test(q) && /哪|什么|啥/.test(q)
  const skipped = /没(?:有)?[试做练]/.test(q) && /哪|什么练|啥练|列出|回顾/.test(q)
  // In “以前没用，现在有效了？” the negative describes the baseline, not the change.
  const change = /(?:以前|之前|原来|过去|曾经)(.*)(?:现在|后来|最近|这次)(.*)/.exec(q)
  const decline = !/有没有/.test(q) && (change ? negative.test(change[2]) : /不再/.test(q) && negative.test(q))
  // “以前有效，现在呢？” needs the earlier evidence, even when the method is no longer recommended.
  const baseline = change && !decline && !negative.test(change[1]) && positive.test(change[1])
  const window = feedbackWindow(q) ?? (baseline ? periodWindow('累计', localDay()) : undefined)
  if (!detail && !past.test(q) && !(prior && follow) && !personal && !skipped && !decline && !compare && !window) return
  // “有没有帮助” asks for a rating. “没有帮助” is negative despite containing “有帮助”.
  const kind = detail ? prior?.kind
    : /纠正|纠错|否定|停用|不准确|不符|不适用|判断错|猜错|说错/.test(q) ? 'corrected'
    : skipped ? 'skipped'
    : decline ? 'decline'
    : compare ? 'compare'
    : baseline ? 'helpful'
    : lastRating || (/有没(?:有)?(?:帮助|效果|用)|是否有效|效果怎么样|(?:上次|上回|最近).*(?:有帮助|有效|有用|管用)吗/.test(q) && !/哪|什么|啥/.test(q)) ? 'latest'
    : negative.test(q) ? 'ineffective'
    : positive.test(q) ? 'helpful'
    : (window && /反馈/.test(q)) || /[试做练](?:了|过|的|什么|啥)|练后反馈|(?:上次|上回|最近).*反馈/.test(q) ? 'latest'
    : follow && prior && q.length <= 12 && (window || subjects.length || practiceTags(q).length) ? prior.kind
    : undefined
  if (!kind) return
  // “哪些练习” names the drill; “那练习呢？” switches from a match to practice.
  const setting = follow && /^(?:那|换成)?(?:训练|练习)呢?[？?]*$/.test(q)
  const tags = practiceTags(setting ? q : q.replace(/(?:练习|训练)(?!时|中|课|里)/g, ''))
  const inherit = (follow || detail) && prior && !/所有|全部/.test(q)
  const sameShot = inherit && (!subjects.length || (subjects.length === 1 && prior.subjects.length === 1 &&
    subjects[0] === prior.subjects[0] && (scope.volley === prior.volley || switchSide.test(q))))
  // A pace change keeps the feed, but a switch to match play doesn't imply
  // the drill was still fed or played as a rally (and vice versa).
  const changedSetting = sameShot && (prior.tags.includes('练习') && tags.includes('比赛') ||
    prior.tags.includes('比赛') && tags.includes('练习'))
  const keep = sameShot ? prior.tags.filter(t => !tags.includes(t) && !differentSituation([t], tags) &&
    !(changedSetting && (t === '喂球' || t === '对拉'))) : []
  return { ...(sameShot && !subjects.length ? prior : scope), kind, tags: [...keep, ...tags], detail,
    window: window ?? (inherit ? prior.window : undefined) }
}

// Reconstruct the intent, never the answer. Changing/deleting evidence applies even within a follow-up.
export function personalQuestion(history: Message[], question: string) {
  let previous: Lookup | undefined
  for (const m of history.slice(-12))
    if (m.role === 'user') previous = lookup(m.text, previous)
  return lookup(question, previous)
}
