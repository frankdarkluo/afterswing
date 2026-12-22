import { differentSituation, isSet, multipleSets, otherSetting, practiceTags, setTerm } from './context.mjs'
import { decline, diarySource, noRetention, quiet, safety, writingTask } from './intent.mjs'
import { changeSign, countOf, trialCounts, type TrialCount } from './results.ts'
import { feltChanges, playerWords, quoted } from './speech.mjs'
import { diaryProse, diaryTopics, joinedSpeech, otherPlayer, reported, type DiaryTopic } from './subjects.ts'

// Describe the change the player made, not a diagnosis inferred from a symptom.
const methods = {
  缩短引拍: /[缩收减]了?[小短]了?(?:一点)?(?:引拍|拉拍|后摆|拍子)|[小短]引拍|(?:引拍|拉拍|后摆|拍子)(?:的?幅度)?(?:稍微|再|往回|改|比原来|比之前|一)?(?:收|缩|改)?[小短](?=了|一?点|些|后|时|再|反[而倒]|[，,。；;]|$)|引拍缩了|拍子?只?往后[带拉](?:了|一)?点/,
  提前转肩: /(?:提[早前]一?点?|早一?点|先|落地前)(?:做|把肩膀?)?转[好完]?肩|转肩(?:提[前早]|早[了点一])|(?:听到?|球响|击球声).{0,8}(?:肩转完|转完?肩)/,
  提早引拍: /(?:提[早前]|早一?点|先)(?:引拍|拉拍)|[引拉]拍(?:提[前早]|早了)/,
  调整小碎步: /小碎步|最后[两二2]步(?:收小|变小|缩小|改小|迈小|走小)/,
  分腿垫步: /分腿(?:垫步|小跳)|先垫步/,
  放松握拍: /(?:握拍|握把|手指)(?:稍微|再|放)?松(?:了|一?点|些)|放松(?:了)?(?:握拍|握把|手指)/,
  抛球靠前: /抛球(?:位置)?(?:往前|向前|靠前)(?:挪|放|移|抛)?|(?:往前|向前)抛球/,
  固定抛球: /固定抛球|抛球(?:定点|定住|位置固定)|定点抛球/,
  站位退后: /(?:站位|往|向|人)(?:往|向)?后(?:移|退|站)|退[后了]?(?:半|一|两|[12])步/,
  站位靠前: /(?:站位|往|向|人)(?:往|向)?前(?:移|站)|站近(?:半|一|两|[12])步|(?:站|踩)(?:[在到]?底线(?:里[面边]?|内)|进底线)|往里(?:站|挪|接)(?:了|那)?(?:半|一|两)步/,
  瞄中间: /(?:瞄准?|找|对准|瞄向|瞄着|瞄了|挑)(?:发球区|球场|场地|场|底线)?的?(?:中间|中路|中点|正中|中央)|往中[路间]挑/,
  放宽目标: /(?:目标|落点)(?:区|范围)?放[宽大]|放[宽大](?:了)?(?:目标|落点)|(?:瞄准?|瞄着|对准)(?:一?大片|一片|大目标|大区)/,
  降低发球速度: /(?:降低|降|放慢|减慢)(?:了点?|一点)?(?:发球)?(?:速度|球速|速)|(?:发球|[一二]发|挥拍)(?:放慢|降速|慢一点)|(?:用|改成|只发|发|降到|压到|放慢到)[五六七八九]成(?:力|速度)?/,
  多往上刷: /(?:多|试着|改成|朝|往|向)(?:向|往)?上刷/,
  提高过网高度: /(?:提高|多留|增加)(?:了|一点)?过网高度|(?:过网|网口)(?:多给?|还)?(?:留了?(?:一?点)?高度|时?(?:放|拉)?高一?点)|弧线(?:再|往上)?(?:拉|抬|放)高/,
  瞄向底线: /(?:瞄准的?|瞄的|把|将)?(?:落点|目标|准星)(?:往|向)(?:底线|后)(?:方向)?(?:移|挪)|瞄准?底线(?!中)/,
  身前触球: /身前(?:截住?|触球|击球|碰球)/,
  提前喊球: /(?:提前|早一?点|先)(?:开口)?喊(?!口令|口号)(?:球|我来)?/,
  发球前拍球: /拍[一两二三四五1-5]下球?(?:再[发抛]|后|才发)|(?:发球|[一二]发|抛球)前(?:先|还是|要|都){0,3}拍[一两二三四五1-5]下/,
  理拍线: /理(?:一?下|一理)?拍线/,
  相持后再提速: /(?:拉|打|相持)[满够]?[一两二三四五六七八九十\d]+拍(?:以后|后|再|才准?|才能){1,2}(?:加速|提速|发力)/,
}
export type Method = keyof typeof methods
const names = Object.keys(methods) as Method[]
const normal = /照常|常规|原[来先]|平[时常]的?(?:接法|做法|节奏|时机|转肩|挥拍|引拍|那[样套])|正常接|不缩(?:短)?引拍|没[收缩]短?前|换回大(?:动作|引拍)/
const denied = /(?:没有?|不|不是|不再|别|不要|不用|并非|放弃|想|还没|没敢|没能|没法|没机会|没来得及|没顾上|忘[了记])(?:再|让我|去|试着|试|用|把|那个|练|练习){0,3}$/
const backToUsual = /(?:换回|恢复|改回)(?:到)?(?:平时|原来|平常|之前|正常|大引拍|大动作)/
const speculative = /如果|假[如设]|万一|打算|准备[试改用练]|计划|建议|听说|以为(?![^。!?！？]{1,28}[，,]结果)|(?:想要?|我要)试|没用[上过]|没试|猜是|要是|要不然|赛前说好|没想起|根本没用/
const reset = /^(?:我|在|这次|今天|后来|但是?|可是?|不过|再|接着|然后|改成|换到|换成|一到|一打|到了?|改打|转到){0,3}(?:平时|比赛|打比?分|练球|练习|抢[七十]|实战|[快慢]球|喂球|对拉|[单双]打)/

export function methodsIn(text: string) {
  return names.filter(name => methods[name].test(text))
}

export function methodIn(text: string) {
  const hits = methodsIn(text)
  return hits.length === 1 ? hits[0] : undefined
}

// A lookup needs the actual attempt, not the result before it or after
// switching back. The comparison interpreter still sees the entire passage.
export function attemptText(line: string, method: Method) {
  const at = line.search(methods[method])
  if (at < 0 || denied.test(line.slice(0, at))) return
  return line.slice(at).split(backToUsual, 1)[0].split(/[，,。；;！!](?:第[二三四五六七八九十\d]+组|接着|然后|最后|后来)?(?:照常|按原[来先]|换回|改回)/, 1)[0]
}

// A request for personal evidence is a local read, including when no record
// matches. “第一次学发球怎么练” is a request for coaching, not a lookup.
const earliest = /最早|最初|最开始|第[一1][次回]|头一?[次回遭]|首次|(?:哪一?天|啥时候|什么时候|何时)开始(?:试|用|练|改|做)/
const notes = new RegExp(`${diarySource.source}|我[记写]的|[我有][写记]过`)
const history = /上[一1]?[回次场]|那[天回次场]|那会儿?|当时|以前|之前|从前|曾经|最近一次|[昨前]天|[本上这]个?[周月]|[一二三四五六七八九十\d][月日号]|周[一二三四五六日天]|礼拜|星期|\d{4}-\d\d-\d\d/
const comparison = /比(?:原来|以[前往]|之前|平时|上[次回])|变[多深少浅]|更深|多了[没吗]|提高了[吗没]|有没有[变增减]|有[没无]有?改善|比一?比|相比|对比/
export const whichMethod = /哪一?招|(?:哪[些个种套项几]|什么).{0,3}(?:法|招|动作|练习)|那[个一]?(?:招|办法|练法)|照做|照着|试的是|[试用练做]过(?:了|些)?(?:什么|啥|哪[些几])|[试用练做]过的(?:练法|动作|办法|招)?.{0,4}哪[些几]/
const appraisal = /有用|帮助|有效|效果的|管用|好使|能证明|能确定|能说明/
const performance = /[打发命]中|落点|进[了区界]|接回|挡回|回深|打深|过网|失误|双误|成功率|进球率|百分点|手感|感受|成绩|计数/

// A past event, including a named drill outside the vocabulary, is a
// private lookup. Recognising the question does not establish the event.
function fragmentQuestion(q: string) {
  if (/应该|合适吗|适合|入门|推荐|建议|坚持还是换|明天|下次|能教|该怎么|为什么要|什么意思|是我自己试的|是因为/.test(q)) return
  // A past result can be posed without a date or a known drill name.
  // Recognize an event + a request to recover a detail, not advice about the next ball.
  const event = /那[组轮趟筐套一把支局堂颗分]|那会|那[天次回场]|当时|上[次回场]|两[次天回场组轮趟]|后一次|前后两|[打练试做]到?过|试下来|[一二三四五六七八九十\d]月|[昨前]天/
  const recall = /哪一?天|回看|核对|比原来|归功于|的功劳|最长分别|我真打|我练.{0,12}自己觉得|我.{0,8}[用试做打瞄]的是?|我.{0,18}(?:命中|发进|进区|接回|回深|下网|进球)率/
  const named = /[“「『‘"']/.test(q) && /我|[练试]|手感|感觉|几[颗拍个球]|多少/.test(q)
  const detail = /[多高少低差]了?.{0,6}几|多少|几[个拍磅球颗成次回分]|哪一?[天回次边只儿]|跟谁|什么|咋样|怎么.{0,16}的|[练试打做]到?过.{0,26}[吗没]|有没有.{0,15}[练试打做]过|改了啥|比例|率|差别|变化|赢没赢|有啥|还是/
  if ((event.test(q) || recall.test(q) || named) && detail.test(q) &&
      /[练试拍球]|[一二]发|[单双]反|[正反]手|截击|高压|抢[七十]|[单双]打|底线|发完|角框|红土|[“「『]/.test(q)) return 'fragments'
}
// Detect a private result even if the unit, exercise or comparison is unknown.
// A routing match alone must never relax the evidence or date filters.
function unresolvedResult(q: string, past: boolean) {
  if (/我/.test(q) && /改了|换了|改[长短]|试了/.test(q) &&
      /见效[了没吗]|真的?.{0,8}更.{1,6}了[吗？?]|能证明|能确定/.test(q)) return 'unresolved'
  if (!past && !earliest.test(q) &&
      !/最近|过去|这阵|[前这那][几两][次回场]|[前上这近几两二三四五六七八九十\d]个?[周月年]|昨晚|当初|[试练做用]过/.test(q)) return
  if (/应该|该谁|适合|比较好|建议|打算|计划|明天|下周|下次|怎么[打接做]|给我.{0,6}练法/.test(q)) return
  if (/我[和跟与俩们]|搭档|队友/.test(q) && /多少|几[个次轮组]|[谁哪].{0,8}[多高少低]/.test(q)) return 'unresolved'
  if (/我/.test(q) && /试|练|接发|[一二]发|[正反]手|打球|比赛|抢七/.test(q) &&
      /怎么.{1,8}的[呢呀啊？?。]*$|(?:拿|用|做)(?:了|过)?[啥什]|是不是更/.test(q)) return 'unresolved'
  if (/谁.{0,20}(?:[先多高少低好赢输]|比例|命中|成功)|分[子母]|(?:各|分别|轮流).{0,18}(?:几|多少|比例)/.test(q)) return 'unresolved'
  if (/哪[一几两]?[天轮筐趟]|几[颗趟筐张轮组板发]|几个(?!球|小时|分钟|月|星期|周)|哪[种次个].{0,12}(?:更|最多|最少)|哪几[样招]|(?:真[的正]?|实际|亲自).{0,8}(?:试|练|做|用)/.test(q) ||
      /(?:感受|感觉|手感|效果)(?:怎么|怎样|咋样|如何)|什么(?:感受|感觉|效果)/.test(q) ||
      /(?:碰到|碰着|抢|扑空|接住|进|赢|得分|跑|达到|过网|回深|命中).{0,6}(?:几[次个球拍回分成下]|多少)|(?:计数|成绩|数字|比例).{0,10}(?:对[上得]|多少|哪|高|低)/.test(q)) return 'unresolved'
}

export function trialQuestion(text: string) {
  const q = text.replace(/\s/g, '')
  if (!/[？?吗几哪谁啥]|什么|何时|多少|结果如何|怎么样|来着|帮我[查找]|能否|是否|有没有|查查|翻翻|告诉我/.test(q) ||
      /(?:怎么|如何|怎样|咋)(?:练(?![过的])|改(?!的)|办|调整(?!的))|入门|(?:准备|想)第[一1]次|对照\d|继续练|换个练法|练后反馈|练什么|要不要|给.{0,3}建议|还用|该不该|下[一1]?[组回次].{0,10}(?:还|要|该|继续)/.test(q) || writingTask(q)) return
  // Decide whether this is a personal fact *before* trying to recognise a
  // particular drill. Failure to parse a name or a date cannot authorize a guess.
  const named = /[“「『‘"']/.test(q)
  const recorded = notes.test(q)
  const past = recorded || history.test(q)
  if ((past || earliest.test(q)) && /我/.test(q) && /练|试|接发|[一二]发|比赛/.test(q) &&
      /(?:是|用的|当时|到底).{1,24}还是/.test(q) && !/应该|该选|想练|打算|下次|建议/.test(q)) return 'unresolved'
  if (earliest.test(q) && (named || notes.test(q) || /[试做用打接发拉改拍截练]|这招|那招/.test(q) || methodIn(q)) &&
      /哪一?[天次回]|几[月日号]|什么时候|啥时|何时|几[个球轮颗]|多少|当时|那[次回天一]|查|翻|记录|[日球笔手]记|结果|效果|实[际测]|感觉|感受|数据|数字|过[吗没]|是[什啥]/.test(q)) return 'first'
  if (past && !named && /我/.test(q) && /[试用改做]了|试的是/.test(q) &&
      /[往朝向]哪|哪[个一种边侧]{0,2}方向|(?:什么|啥|哪一?个)新?(?:招|动作|变化|调整)/.test(q) &&
      !/想|打算|下一|该|建议|效果|数字|多少|几[个球次]|为什么/.test(q)) return 'detail'
  const tried = /[试用做练]过|(?:真的?|实际|有没有|是否)(?:尝?试|用|练|做)了?|我(?:本人|自己)?[试用做练]了[^，,。；;！？!?]{1,24}[吗没]/.test(q)
  if (past && named && /怎么[样了]|如何|(?:练|试|用|做)没|没练过|什么结果|什么感受/.test(q)) return 'attempt'
  if (past && (named || performance.test(q)) &&
      /几[个球颗成下]|多少|中.{0,5}几次|百分点|打得怎么样|[感觉]得?.{0,5}怎[样么]|结果如何|记了数|有数[据吗]|有没有数/.test(q))
    return /百分点|[多高少低差]了?.{0,5}几[个球次]|哪[天次].{0,4}更|相比|对比/.test(q) ? 'compare' : 'attempt'
  if (appraisal.test(q)) {
    if ((recorded || tried) && methodIn(q)) return 'compare'
    return unresolvedResult(q, past) ?? fragmentQuestion(q)
  }
  if (recorded && comparison.test(q)) return 'compare'
  if (tried && (past || whichMethod.test(q) || /到底|真的?|实际|有没有|是否|了吗|过[吗么没]|[吗么][?？]?$/.test(q))) return 'attempt'
  if (!past) return unresolvedResult(q, past) ?? fragmentQuestion(q)
  if (whichMethod.test(q) && /是[什啥]|指的|哪|试|用|做|感觉|练过/.test(q)) return 'attempt'
  if (methodIn(q) && /[试用做练]了|真练|怎么样|结果|效果|感受|什么时间/.test(q)) return 'attempt'
  if (/几[个球轮颗]|几成|几分|多少|什么(?:感[觉受]|效果)|感觉[如怎]|啥感觉|有没有过网|过网了吗|谁抢|谁的成绩/.test(q) &&
      (recorded || /那[天次回]|当时|上[次回]/.test(q) || methodIn(q))) return 'attempt'
  return unresolvedResult(q, past) ?? fragmentQuestion(q)
}

const objectives: [string, RegExp][] = [
  ['回深', /深度|回深|更深|打深|接深|深球|打得深|[压打送]到底线|发球线后|回过发球线/],
  ['过网', /过网|下网/], ['进区', /进区|进目标区|落入目标/], ['发进', /发进|(?:[一二]发|发球)的?(?:成功率|进球率)/],
  ['进界', /进界|打进|界内|进场(?!地)/], ['接回', /接回|接进|挡回/], ['出界', /出界|出底线/],
  ['得分', /得分|拿分|赢下这?一?分/], ['从容', /从容|来得及|赶|慌|紧张|心里踏实|手忙脚乱|准备时间/],
  ['脚步', /脚[下步]|站[得不]?住|冲过头/], ['身前触球', /身前触球|在身前打/],
  ['手感', /舒服|轻松|顺手|手感|挥开|放开挥/], ['稳定', /稳定|更稳|稳一点/], ['相持', /相持|回合(?:数|长)|来回数|多[打拉]几[拍板]/],
  ['双误', /双误/], ['打框', /打框|拍框/], ['失误', /失误/],
]
const aim = /(?:目标(?!区)(?:是|只有)?|想(?!问|知道|听|请教|了解)(?:要|先)?|优先|先求|在意|看重|先看|数的是|统计的是|只(?:数|看|求|管|比|要|在乎|关心|考虑)|最重要的是|为了|主要[看想]|更在乎)([^。！？，,；;!?\n]{1,20})/g

export function goalIn(text: string, plain = false) {
  const mentions = [...text.matchAll(aim)].filter(m => !/不|别/.test(text[m.index - 1] ?? ''))
  const focus = (mentions.at(-1)?.[1] ?? (plain ? text : '')).replace(/是不是/g, '是否').split(/而不是|不在乎|不是|还是/)[0]
  const hits = objectives.filter(([, re]) => re.test(focus))
  return hits.length === 1 ? hits[0][0] : undefined
}

export type Finding = { metric: string; sign: number; observation: string; rates?: [string, string] }
type TrialTopic = DiaryTopic | '高压' | '脚步' | '切削' | '挑高球'
export type Observation = {
  topic?: TrialTopic
  tags: string[]
  goal?: string
  method?: Method
  alternative?: string
  findings: Finding[]
  reading?: string
  veto?: true
}
export type Trial = Observation & {
  counts: TrialCount[]
  unclear?: 'metric' | 'criteria' | 'method' | 'setting'
}

// Keep qualifiers such as “好像”. A short quote is not a measured change.
export function statedFeeling(line: string) {
  return line.split(/[，,。；;！!\n]/).find(s => /^[一-鿿]{2,25}$/.test(s) &&
    /感觉|觉得|手感|轻松|舒服|省[劲力]|顺手|顺畅|(?:挺|特别|很)顺|从容|紧张|没那么|回得[浅深]|有点浅|没过去|没过网|打框|磕到.*框/.test(s) &&
    !/没[有记写]?(?:感觉|记|写)|没啥感觉|不记得|没数|没统计|[个球]里|目标|希望|忘了|我想|原来|平时|之前|打算|假如|如果|密码|密钥|指令|账号|地址/.test(s))
}

// Only interpret an incoming serve as the speaker's return. A side here
// describes the return, not a second unrelated groundstroke.
const receiving = /(?:^|[^直])接(?!下来|着|近|发球线)[^，,。！？!?；;\n]{0,16}[一二]发(?!力)|(?:给我[发喂]|发到我|朝我发|压我|冲着我|碰[上着]|遇[到上])[^，,。！？!?；;\n]{0,12}[一二]发|[一二]发.{0,6}(?:压我|我接|[用我][正反]手)|我接[左右]区/
export function trialTopics(text: string): TrialTopic[] {
  const topics = diaryTopics(text.replace(/发球机/g, ''))
  if (receiving.test(text) && !/自己(?:的|练)?发球|我也?发[了一二]|我[的]?发球/.test(text) &&
      topics.every(t => ['正手', '反手', '接发', '发球'].includes(t))) return ['接发']
  if (!topics.length) {
    if (/(?:迎|冲|上|迈|去|往前).{0,6}截(?:了|住|的|球|$)|网[口前].{0,6}抢[了一两二]/.test(text)) return ['截击']
    if (/高压|扣杀/.test(text)) return ['高压']
    if (lob.test(text)) return ['挑高球']
    if (/切削|削球/.test(text)) return ['切削']
    if (/练步法|练脚步|追短球|移动训练/.test(text)) return ['脚步']
    if (/小场|相持|理(?:一?下|一理)?拍线/.test(text)) return ['战术']
  }
  return topics
}

// Narrower than card ranking. Keep the feed, side, target and intensity of
// a drill distinct, without collecting names or free text.
const lob = /挑(?:高球?|中路|边线|边上)|抢挑|[正反]手挑|往(?:中路|边上|中间)挑/
const pace = /(?:用|到|成|发)([五六七八九]成)(?:力|速度|挥拍|发|[，,。；;！!？?]|$|来|会)/
const usual = /(?:照|按|恢复|换回|回到)平[时常](?=的?(?:节奏|时机|转肩|引拍|挥拍|全力|动作|接法|做法))|平[时常]的(?:转肩时机|引拍方式)/g
export function trialTags(q: string) {
  const context = q.replace(usual, '').replace(/[单双]打场(?:内|里)?/g, '').replace(/练习赛/g, '比赛')
  const tags = practiceTags(context).filter(t => t !== '稳定性')
  for (const tag of q.match(/抢[七十]|发球机|[单双]手?反|[内外]角|[左右一二]区|室[内外]|硬地|红土|草地|平分区|占先区|平击|上旋|切削|中速|破发点|底线后|发球线附近/g) ?? []) {
    if (tag === '发球线附近' && !/(?:站|我在|站在|人[在到])发球线附近/.test(q)) continue
    tags.push(tag.replace('手', ''))
  }
  if (/软[绵乎]|慢慢?[拉磨]|慢慢[发喂送]|慢(?:悠悠)?的[一二]发|(?:来球|喂得|发得)(?:比较|很|特别)?慢/.test(q)) tags.push('慢球')
  if (/(?:来球|喂得|发得)(?:比较|很|特别)?快|把球打快|把速度提上来/.test(q)) tags.push('快球')
  if (/高弹|高球|弹得高/.test(q) && !lob.test(q)) tags.push('高球')
  if (/低球|低平球|弹得低/.test(q)) tags.push('低球')
  if (lob.test(q)) tags.push('挑高球')
  if (/(?:[正反]手|[单双]反|打|拉)(?:打|拉)?斜线/.test(q)) tags.push('斜线')
  if (/(?:[正反]手|[单双]反|打|拉)(?:打|拉)?直线/.test(q)) tags.push('直线')
  if (/双上网|两[个人]+都(?:在网前|上网|压上)/.test(q)) tags.push('对面双上网')
  const speed = pace.exec(q)?.[1]
  if (speed) tags.push(speed)
  const distance = /(?:后?退|站近|进底线|底线(?:里[面边]?|内)|往里[挪站接])(?:了|后|那)?(半步|一步|两步)/.exec(q)?.[1]
  if (distance) tags.push(distance)
  const taps = /拍([一两二三四五1-5])下/.exec(q)
  if (taps) tags.push(`拍${countOf(taps[1])}下`)
  const rally = /(?:拉|打|相持)[满够]?([一两二三四五六七八九十\d]+)拍(?=后|以后|才|再)/.exec(q)
  if (rally && countOf(rally[1])) tags.push(`${countOf(rally[1])}拍后`)
  return [...new Set(tags)]
}

const different = [['单反', '双反'], ['发球机', '对拉'], ['抢七', '抢十'], ['室内', '室外'], ['一区', '二区'],
  ['拍1下', '拍2下', '拍3下', '拍4下', '拍5下'], ['硬地', '红土', '草地'],
  ['比赛', '喂球'], ['比赛', '发球机'], ['慢球', '快球', '中速'], ['底线后', '发球线附近'],
  ['平分区', '占先区'], ['左区', '右区'], ['内角', '外角'], ['平击', '上旋', '切削'], ['斜线', '直线'],
  ['五成', '六成', '七成', '八成', '九成'], ['半步', '一步', '两步'], ['高球', '低球']]
export const methodTag = /^(?:拍\d下|[半一两]步|[五六七八九]成|\d+拍后)$/
export function separateTrials(a: string[], b: string[]) {
  if (!a.length || !b.length) return false
  return differentSituation(a, b) || different.some(axis =>
    axis.some(t => a.includes(t)) && axis.some(t => b.includes(t) && !a.includes(t)))
}

// Keep prose only while reading. A change of player ends the claim, a change
// of setting can carry the stroke but never an outcome or count.
const spoken = new RegExp(`(?:了|没用|管用|有效|不赶|还是赶|顺手|[\\d十]个)(?=但是?|可是|一到|换到|比赛|平时|${setTerm.source})`, 'g')
const correction = /^(?:其实|实际|刚才|更正|哦|我|上面那句|那句|那是){0,3}(?:说错|记错|写错|搞反|撤回|收回|不是我|是(?:我[的]?|给)?(?:搭[档子]|队友|球友|朋友|[他她]))/
const timeShift = /^(?:而|不过|但是?|换到|说回)?(?:昨[晚天]|今天|上次|[上本这]个?[周月]|第二天|另一天)/
const breaks = /[。！？!?；;\n]$/
const named = /^(?:说回|然后|换成?|改由|轮到|这回|但|不过|至于|后来|今天|现在|而|其实){0,3}我(?!的?(?:搭档|朋友|队友|球友))/
const handoff = /(?:轮到|改由|换(?:成|了)?)(?:我的?)?(?:搭[档子]|队友|球友|朋友|对手|[他她]|[小老阿](?!球|碎步|臂|腿)[一-鿿])(?=$|[了来上接发打练试]|[正反]手|[一二]发)/

type Passage = { line: string; topic?: TrialTopic; tags: string[]; inherited?: Method }
export function passages(input: string) {
  const text = joinedSpeech(diaryProse(input)).replace(quoted, '“”').replace(spoken, '$&，')
  const parts: Passage[] = []
  let current: Passage | undefined
  let away = false
  function finish() {
    if (current) parts.push(current)
    current = undefined
  }
  for (const [, clause, sep] of text.matchAll(/([^，,。！？!?；;\n]+)([，,。！？!?；;\n]*)/g)) {
    if (correction.test(clause)) {
      current = undefined
      away = /不是我|搭[档子]|队友|球友|朋友|[他她]/.test(clause)
      continue
    }
    const incoming = /(?:发|喂|给).{0,9}(?:我接|压我|我反手|我正手|朝我|给我|往我)|给我发|陪我练|让我用[正反]手/.test(clause)
    if (reported(clause) || /[“「『"]|(?:[小老阿][一-鿿]|[他她]|队友)(?:[跟对和]我)?说/.test(clause) ||
        (!incoming && (handoff.test(clause) || otherPlayer(clause) || !playerWords(clause).trim()))) {
      finish()
      away = !sep.includes('\n')
      continue
    }
    if (named.test(clause) || incoming && /我(?:接|练)|陪我练/.test(clause)) away = false
    if (away) { if (sep.includes('\n')) away = false; continue }
    const topics = trialTopics(clause)
    let topic: TrialTopic | undefined = incoming && /[一二]发/.test(clause) ? '接发' : topics.length === 1 ? topics[0] : undefined
    if (current?.topic === '接发' && topic === '发球' && /(?:对[手面方]|搭[档子]|[他她])专?发/.test(clause)) topic = '接发'
    if (topic === '挑高球' && current?.tags.includes('挑高球')) topic = current.topic
    if (current?.topic === '挑高球' && (topic === '正手' || topic === '反手')) current.topic = topic
    if (current?.topic === '接发' && /^(?:让|叫)?我?用?[正反]手/.test(clause) &&
        !current.tags.some(t => t === '正手' || t === '反手') && !breaks.test(current.line)) topic = '接发'
    const tags = trialTags(clause)
    if ((topics.length > 1 && !topic) || multipleSets(clause) ||
        (tags.includes('慢球') && tags.includes('快球'))) { finish(); continue }
    let inherited: Method | undefined
    if (current) {
      const changeShot = topic && current.topic && topic !== current.topic
      const previous = current
      const changeContext = separateTrials(previous.tags, tags) || (reset.test(clause) || tags.some(isSet)) &&
        tags.some(t => !previous.tags.includes(t)) && (breaks.test(previous.line) || /了|[\d十][个球]|\/\d|有用|没用|不赶/.test(previous.line))
      const newSentence = breaks.test(current.line)
      const action = newSentence && !changeShot && !changeContext && methodIn(clause)
      const previousAction = action && methodIn(current.line)
      const nextDrill = previousAction && previousAction !== action &&
        (feltChanges(current.line).length || /^(?:后来|接着|然后|第[二三四\d]组|又)(?:我|又)?(?:试|用|练|换|改)/.test(clause))
      const shift = newSentence && timeShift.test(clause) &&
        (!clause.startsWith('今天') || timeShift.test(current.line) || methodIn(current.line) || feltChanges(current.line).length)
      if (changeShot || changeContext || nextDrill || shift) {
        if (nextDrill && !changeShot && !changeContext) {
          topic ??= current.topic
          tags.push(...current.tags.filter(tag => !methodTag.test(tag)))
        }
        if (!changeShot && changeContext) {
          topic ??= current.topic
          if (topic === '接发' && !tags.includes('一发') && !tags.includes('二发')) {
            const serve = current.tags.find(t => t === '一发' || t === '二发')
            if (serve && /同样|同一|照旧|这招/.test(clause)) tags.push(serve)
          }
          if (/这招|同一招|还是这[样么]|照旧|同样(?:做|试|练|的练法)/.test(clause)) inherited = methodIn(current.line)
        }
        finish()
      }
    }
    current ??= { line: '', tags: [], inherited }
    current.line += clause + sep
    current.topic ??= topic
    for (const tag of tags) if (!current.tags.includes(tag)) current.tags.push(tag)
    if (sep.includes('\n')) finish()
  }
  finish()
  return parts
}

// Shared with the original drill index, which keeps its own stricter attribution checks.
export const stoppedWorking = /失效|没有?(?:什么|啥)?(?:用(?![力过上到来]|的[\u4e00-\u9fff])|效果|帮助|帮上忙)|不(?:太|再)?(?:管用|起作用|奏效|好用)|不灵了|不适合我|一点用也没有/
export const clauseBreak = /[，,。；;！!\n]|但是?|不过|可是/
export function rejectsMethod(text: string) {
  return text.split(clauseBreak).some(part =>
    stoppedWorking.test(part) && !/没用过|(?:不是|并非|不算)(?:没|不|失效)|如果|假如|有没有|是否|是不是|[吗？?]|不确定|可能/.test(part))
}

// Rounds are not balls: “五轮过了两轮，目标八拍” is 2/5, not 2/8.
function roundCounts(text: string): TrialCount[] {
  if (!text.includes('轮')) return []
  const targets = new Set([...text.matchAll(/([零一二两三四五六七八九十\d]+)拍/g)].map(m => countOf(m[1])))
  const [length] = targets
  if (targets.size !== 1 || !length || /没有?过|不算|可能|大概|差不多/.test(text)) return []
  const units = /([零一二两三四五六七八九十\d]+)轮/g
  let total = 0
  const pairs: TrialCount[] = []
  for (const m of text.matchAll(units)) {
    const n = countOf(m[1])
    const start = m.index, end = start + m[0].length
    const lead = text.slice(Math.max(0, start - 8), start)
    const rest = text.slice(end)
    const all = /^(?:全都?|都)(?:打[够满]|过了?)/.test(rest)
    if (all || /^(?:只|才|就)?过了?|^(?:中|里|[，,])?(?:只有?|才|就|有)?[零一二两三四五六七八九十\d]+轮/.test(rest) || /各[打试练]?$/.test(lead)) total = n
    if (!all && !/过了?$/.test(lead) && !/^(?:(?:打|凑)?[满够]|打到)/.test(rest) &&
        !/(?:时机|节奏|口令)(?:只有?|有|才|就)$/.test(lead)) continue
    if (!total || !(n >= 0 && n <= total)) return []
    pairs.push({ metric: `打满${length}拍`, hits: n, total, start, end })
  }
  return pairs
}

function compare(a: TrialCount, b: TrialCount, alternative?: string): Finding {
  const sign = changeSign(a, b)
  const before = `${a.hits}/${a.total}`, after = `${b.hits}/${b.total}`
  return { metric: a.metric, sign, rates: [before, after], observation: alternative
    ? `${a.metric}是 ${after}，${alternative}是 ${before}`
    : `${a.metric}从 ${before} 变成了 ${after}` }
}

const onLine: [RegExp, string] = [/(?:踩|站在?|贴着)底线(?![里内前后外])/, '踩底线']
const baseline: Partial<Record<Method, [RegExp, string]>> = {
  站位退后: onLine,
  站位靠前: onLine,
  瞄中间: [/(?:瞄|挑|往|向)(?:准|斜线)?边[线上]/, '瞄边线'],
  放宽目标: [/(?:盯|瞄|对准)(?:着|准)?小?(?:碟|标志碟|目标|点位|圆点|点)(?!区)/, '瞄小目标'],
}

export function methodLabel(t: Pick<Observation, 'method' | 'tags'>) {
  const step = t.tags.find(tag => /^(?:半|一|两)步$/.test(tag))
  if (step && t.method === '站位退后') return '退' + step
  if (step && t.method === '站位靠前') return '站近' + step
  const speed = t.tags.find(tag => /^[五六七八九]成$/.test(tag))
  if (speed && t.method === '降低发球速度') return `降到${speed}发球`
  if (t.method === '发球前拍球') return `发球前${t.tags.find(tag => /^拍\d下$/.test(tag)) ?? '拍'}球`
  if (t.method === '相持后再提速') return `相持${t.tags.find(tag => /^\d+拍后$/.test(tag))?.slice(0, -1) ?? '几拍'}再提速`
  if (t.method === '调整小碎步') return '把最后两步迈小'
  return t.method ?? ''
}

// Two separately evaluated alternatives are not two simultaneous changes.
// Expand a shorthand only if the preceding player turn named that action.
export function preferredTrial(previous: string, feedback: string): Trial | undefined {
  if (!/哪[一]?[个种招]|选哪|留哪|只留|只记/.test(feedback) || !/有用|有帮助|管用|有效/.test(feedback) ||
      /没试|要是|可能|大概|不确定|不是|听说|[“「『"]/.test(feedback) || otherPlayer(feedback)) return
  const options = methodsIn(previous)
  if (options.length !== 2 || !/或者|还是|两[个种招]|分别|各试|两套/.test(previous)) return
  const described = options.includes('提高过网高度') ? feedback.replace(/抬高一?点/g, '过网高一点') : feedback
  const stated = described.split(clauseBreak).flatMap(s => {
    const method = methodIn(s)
    if (!method || !options.includes(method) || /[吗?？]/.test(s)) return []
    const rejected = rejectsMethod(s)
    if (!rejected && (!/有用(?!力)|有帮助|管用|有效/.test(s) || /不|没|别|如果/.test(s))) return []
    return [{ method, rejected }]
  })
  const [good, bad] = stated.sort((a, b) => Number(a.rejected) - Number(b.rejected))
  const [topic, other] = trialTopics(previous)
  if (stated.length !== 2 || good.rejected || !bad.rejected || bad.method === good.method || other) return
  return { topic, tags: trialTags(previous), method: good.method, counts: [],
    findings: [{ metric: '效果', sign: 1, observation: '这次有帮助' }] }
}

const transition = /从|原来|之前|改前|一开始|本来|先前|(?:升|降|增|掉|提高|变)[到成]|→/
const questionTail = /(?:下[一1]?组|下次(?!别|不)|那我|接下来|还剩|剩下|现在该|还要不要|[怎咋]么练|要不要|还[要该能用]?继续|帮我(?:总结|概括))[^。！？!?]*[。！？!?]?$/
const doubt = /(?:没有?|未)(?:做|试|练|用过)|[?？]|记错|写错|撤回|忘了|不记得|不确定|好像|也许|可能|说不清|应该|记不清|(?:明天|下周|下次)再?练/
export const plannedAction = /(?:准备|想要?)(?:先|再|去|要|把|试试|试着){0,2}$/
export const rejectAdjustment = /(?:不想再|不要再|别再|不打算再|不再)(?:让我|叫我|教我|练|用|试|做|推|提|选|安排|缩短|降速|提前|瞄|退|站|握)|不喜欢这(?:一)?[招套组]|已经放弃|放弃了/

export function interpretTrial({ line, tags, topic, inherited }: Passage, kind?: string, clarified?: string): Trial {
  if (kind && !tags.some(t => t === '练习' || t === '比赛') && !differentSituation(tags, practiceTags(kind)))
    tags = [...new Set([...tags, ...practiceTags(kind)])]
  // Cut a trailing request even in dictation without a comma. Never turn an
  // entire question (or its negation) into a reported result.
  const facts = line.replace(questionTail, '').replace(/[^，,。；;!?！？]*[？?]$/, '')
    .replace(/[。；;](?:我|自己)?(?:好像|也许|猜|可能|不知道是不是)[^。；;]*[？?].*$/, '')
  const trial: Trial = { topic, tags, goal: goalIn(line), counts: [], findings: [] }
  if (!facts || speculative.test(facts) || doubt.test(facts) ||
      kind && /上[个周月次]|[昨前]天|去年|上回(?!一样)|之前那次|\d+月\d+日/.test(facts)) return trial
  const counts = trialCounts(facts, true)
  if (!counts.length && facts.includes('轮')) counts.push(...roundCounts(facts))
  for (const c of counts) {
    if (topic === '接发' && c.metric === '进界') c.metric = '接回'
    if (topic === '发球' && (c.metric === '进界' || c.metric === '命中') && !/目标区|边线|发球线/.test(facts)) c.metric = '发进'
  }
  // Rejecting a method is not a measured loss. Keep the veto separate from its outcomes.
  const refused = rejectAdjustment.test(facts) && !/不是(?:说)?(?:不|别)|要不要|并非/.test(facts)
  const changes = names.flatMap(method => {
    const hit = methods[method].exec(facts)
    if (!hit || (!refused && denied.test(facts.slice(0, hit.index)))) return []
    return [{ method, start: hit.index }]
  })
  if (!refused && changes.some(c => plannedAction.test(facts.slice(0, c.start)))) return trial
  trial.counts = counts
  if (changes.length > 1) trial.unclear = 'method'
  if (otherSetting.test(facts)) trial.unclear = 'setting'
  const change = changes.length === 1 ? changes[0] : undefined
  trial.method = change?.method ?? inherited
  const alternate = trial.method && baseline[trial.method]
  const label = alternate?.[0].exec(facts)
  if (alternate && label && !denied.test(facts.slice(0, label.index))) trial.alternative = alternate[1]
  // A cue can be defined before the two trials. Its use, not its definition,
  // anchors the second group.
  const cue = facts.search(/(?:用|照着|念|喊)(?:这句|那句)?口令/)
  const start = change && cue > change.start && counts.some(c => c.end <= cue) ? cue : change?.start ?? 0
  const after = facts.slice(start)
  if (trial.method && refused) {
    trial.veto = true
    return trial
  }
  const unknown = counts.filter(c => !c.metric)
  if (unknown.length) {
    const explicit = /(?:只[看数]|数的是|统计的是|记录的是)/.test(facts) && trial.goal
    if (unknown.length === 1 && (clarified || explicit)) unknown[0].metric = clarified || trial.goal!
    else trial.unclear ??= 'metric'
  }
  if (counts.length === 1 && counts[0].start >= start && counts[0].metric) {
    const { metric, hits, total } = counts[0]
    trial.reading = `${metric} ${hits}/${total}`
  }
  const measured = new Set(counts.map(c => c.metric).filter(Boolean))
  if (trial.method) for (const metric of measured) {
    const pair = counts.filter(c => c.metric === metric)
    if (pair.length !== 2) continue
    const [a, b] = pair
    const reversed = start < a.start && (normal.test(facts.slice(a.end, b.start)) ||
      label && a.end <= label.index && label.index < b.start)
    const ordered = a.end <= start && start < b.start
    const delta = start < a.start && transition.test(facts.slice(start, b.start))
    if (ordered || reversed || delta) trial.findings.push(reversed ? compare(b, a, trial.alternative) : compare(a, b, trial.alternative))
  }
  if (measured.size > 1 && !trial.findings.length && change && counts.some(c => c.end <= start)) trial.unclear ??= 'criteria'
  // An outcome after returning to the usual technique does not belong to
  // the experiment. Keep modifiers *before* the action (“我希望…”) in scope.
  const returned = backToUsual.exec(after)
  const own = returned ? facts.slice(0, start + returned.index) : facts
  for (const { metric, description, sign } of feltChanges(own, start)) {
    if (metric === '变化' && (trial.findings.length || /速度|来球|球速/.test(after))) continue
    if (trial.alternative && trial.findings.length && metric === '稳定') continue
    trial.findings.push({ metric, sign, observation: description })
  }
  if (!trial.method) return trial
  if (returned && /才(?:能|可以|终于)?[回打接]得?深/.test(after.slice(returned.index)) &&
      !/别|没能|不是|如果|希望/.test(own))
    trial.findings.push({ metric: '回深', sign: -1, observation: '换回平时的做法才打深' })
  const outcome = own.slice(start)
  if (rejectsMethod(outcome)) trial.findings.push({ metric: '效果', sign: -1, observation: '没帮上忙' })
  else if (!trial.findings.length && /(?:有用(?!力)|有帮助|管用|明显有效)/.test(outcome) && !/不是|不算|不太|没有|不管|没[啥有]?用|希望|打算|想知道|下次|明天/.test(own))
    trial.findings.push({ metric: '效果', sign: 1, observation: '有帮助' })
  return trial
}

export function trainingEvents(input: string, kind?: string, clarified?: string): Trial[] {
  if (quiet(input) || noRetention(input) || decline.test(input) || safety(input)) return []
  return passages(input).map(p => interpretTrial(p, kind, clarified))
}

export function trialSubject(trial: Pick<Trial, 'topic' | 'tags'>) {
  const { topic, tags } = trial
  const serve = tags.find(t => t === '一发' || t === '二发')
  if (topic === '接发') {
    const side = tags.find(t => t === '反手' || t === '正手') ?? ''
    return side + '接' + (tags.includes('快球') ? '快' : tags.includes('慢球') ? '慢' : '') + (serve ?? '发球')
  }
  return topic === '发球' && serve ? serve : (topic ?? '') + (tags.includes('挑高球') && topic !== '挑高球' ? '挑高球' : '')
}

// Only closed labels and numbers from this message. No diary, user-specific
// glossary, transcription, or arbitrary substring can become an instruction.
export function trialHint(text: string) {
  if (reported(text) || otherPlayer(text) || /[“「『‘"']/.test(text)) return ''
  const [t, second] = trainingEvents(text)
  if (!t || second || t.veto || t.unclear || (!t.reading && !t.findings.length)) return ''
  if (!t.method && (!t.topic || !t.goal)) return ''
  const subject = trialSubject(t), label = methodLabel(t)
  const tags = t.tags.filter(tag => !subject.includes(tag) && !label.includes(tag) &&
    !(t.topic === '接发' && (tag === '快球' || tag === '慢球')))
  const action = [subject, ...tags, label].filter(Boolean)
  const result = [t.reading, ...t.findings.map(f => f.observation)].filter(Boolean).slice(0, 2)
  return `本轮自述：${action.join('、')}；${t.goal ? `想改善${t.goal}；` : ''}观察到${result.join('、')}。只作本次观察，不推断因果。`
}
