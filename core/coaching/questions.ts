import { lessons, type Topic } from './homeLessons.ts'
import type { CoachMemory, Message } from './api.ts'
import { isSide, practiceTags, serveReturn } from '../feedback/context.mjs'

// The same checks are used for buttons, spoken answers and a failed connection.
const landingChecks = [
  ['过了发球线', '按平时的节奏发 5 个二发，只数还有几球发长。'],
  ['偏出侧线', '先别追边线。按平时的节奏发 5 个二发，看看偏出同一侧的还有几球。'],
  ['还不确定', '先不改动作。发 5 个二发，分清哪些发长了，哪些偏出了侧线。'],
]

// A short request about the current offer. Naming a new stroke must start a new turn.
export function cueFollowUp(text: string) {
  const ask = text.replace(/\s/g, '').replace(/[？?。！!]+$/, '')
    .replace(/^(?:那|我|这组|刚才那组|今天|上场[前了]?|在?场上|比赛时|[，,]){0,5}/, '')
    .replace(/^(?:[只就]想?|该|要)?记住?[一1]?(?:句(?:话|口令)?|个(?:口令|提示|提醒|重点))[，,]?/, '')
  return /^(?:(?:该|要)?记住?(?:什么|啥|哪一?句)|给我一句(?:口令|提醒|提示)|提醒我一句)(?:呢|呀|啊)?$/.test(ask)
}

// Spoken equivalents of tapping an option. Bind only to the immediately preceding
// choice; “第二个球” is a ball, not the second answer.
export function chosenOption(last: Message | undefined, question: string) {
  if (last?.role !== 'assistant' || !last.options?.length) return
  const { options } = last
  const q = question.replace(/\s/g, '')
  if (/到底|如果|假[如设]|要是|不确定|拿不准|分不清|没想好|没决定|说不准|也行|或|(?:第|打|发|接|喂)了?[一二两三四五六七八九十\d][个颗]球/.test(q)) return
  let picked: string | undefined
  for (let part of q.split(/[，,。；;！!？?…]/)) {
    // A reported selection counts only if the coach explicitly asked what someone else meant.
    if (/(?:[他她]|搭档|队友|球友).{0,5}(?:说|指|选)/.test(last.text))
      part = part.replace(/^(?:刚才?|又|再)?(?:问|核实|确认)[了过](?:一?下)?(?:[他她]|搭档|队友|球友)(?:说|指|选)的?是/, '确定是')
    if (/^[啊呃]?不$|不对|不是|算了|说错|选错|换成|改成|改选|想想还是|^确定是/.test(part)) picked = undefined
    const tapped = options.find(label => part && label.replace(/\s/g, '') === part)
    const role = /^(?:想想还是|改成|改选|我选)?(我(?:来|先)?(?:发球|接发球?))$/.exec(part)?.[1]
    const word = part.replace(/^(?:那|我说|我|就|是|选|应该是|确定是|改成|改选|换成|想想还是|还是){0,3}/, '').replace(/[吧了的]$/, '')
    const ordinal = /^(?:第([一二三123])[种个项条]|([ABC]))$/i.exec(word)
    const position = /^(最[上下][面边头]?|[上下]面|底下|中间|最后)的?[那这]?[一1]?[个条项种]$/.exec(word)?.[1]
    let selected = tapped ?? (role && options.includes(role) ? role : undefined)
    if (!selected && ordinal) selected = options['一二三123ABC'.indexOf(ordinal[1] || ordinal[2].toUpperCase()) % 3]
    if (!selected && position) {
      if (position === '中间' && options.length !== 3) return
      selected = position === '中间' ? options[1] : position.includes('上') ? options[0] : options.at(-1)
    }
    if (selected) {
      if (picked && picked !== selected) return
      picked = selected
    } else if (ordinal || /换|不选|没选|不算|不要|不行|还是第/.test(part)) return
  }
  return picked
}

// Only a request to feed *me* can use my goal. Reduce free text to a single
// public stroke tag; a backhand style alone never establishes a training goal.
function feedingWing(q: string, goal?: string) {
  if (!q.includes('喂') || !/喂给?我|给我(?:多|固定)?喂|[往朝向]我的?(?:哪一?[边侧]|[左右])|[让叫请](?:朋友|搭档|球友)往哪一?[边侧]喂/.test(q) ||
      !/哪一?[边侧][喂送]|[喂送]给?我?的?哪一?[边侧]|([左右])手?[边侧]?[喂送]?[，,]?还是(?:[喂送]给?|[往朝向])?我?的?(?!\1)[左右]/.test(q)) return
  const uncertain = /教练|老师|对手|对方|(?:朋友|球友|搭档|队友|[他她])(?:的|想|要|练|说)|并非|假设|(?:^|[，,])要是|可能|不确定|不[想练要用按打]|别[练按]|放弃|忽略/
  if (uncertain.test(q)) return
  if (/[正反][手拍]|[单双]反|forehand|backhand/i.test(q)) return practiceTags(q).find(isSide)
  if (!/目标(?!区|点|线)|档案|(?:一直|总是?|老是?|之前|平时|最近|反复).{0,6}(?:提|说|念叨|练|补|定|加强).{0,6}那一?[边侧拍项]/.test(q)) return
  if (typeof goal !== 'string' || uncertain.test(goal) || /不是|如果|假如|绕|切削|截击|上网|朋友|球友|搭档|队友/.test(goal)) return 'ask'
  return practiceTags(goal).find(isSide) ?? 'ask'
}

// Map a ball on the player's own side, never a service box or the camera's left/right.
export function receivingSide(question: string, memory?: Pick<CoachMemory, 'hand' | 'backhand' | 'goal'>, allowDrill = true): string | undefined {
  if (!/[左右喂]/.test(question)) return
  const q = question.replace(/\s/g, '').replace(/不绕(?:着打|正手)/g, '').replace(/我的?身体(?=[左右][边侧])/g, '我')
  if (tactics.test(q) || /镜头|镜像|视频|画面|屏幕|录像|视角|背[对朝]|绕|侧身|换手|双打|切削|截击|上网|[直斜]线/.test(q) ||
      /(?:^|我(?:总是?|想|要|该)?)[把将]球|[我不没][朝向往]我|从我|不是|如果|假如/.test(q) ||
      /(?:搭档|球友|队友|对方|对手|[他她])(?:该|应该|要|得|用|的|来){0,3}(?:练|接|[正反]手)/.test(q) ||
      /只能|半场|场地|在家|别再|别让|没用|没帮助|不管用|不舒服|疼|痛/.test(q)) return
  const side = /(?:[往朝向到]|[球落]在|球来|[打发喂]给?)我的?([左右])手?[边侧]/.exec(q)?.[1] ??
    /我的?([左右])手?[边侧](?:的来?球|来的?球)/.exec(q)?.[1]
  const incoming = side && q.match(/[左右]手?[边侧]/g)?.length === 1
  const feed = !incoming && feedingWing(q, memory?.goal)
  if (feed === 'ask') return '你想补的是正手还是反手？'
  if (!feed && (!incoming || !/(?:练习?|喂给?我)哪一?[边侧]|[正反][手拍][位侧]?还是[正反][手拍]|[算是](?:我的?)?[正反][手拍][位侧]?[吗么？?]/.test(q))) return

  // “我是右撇子，不过现在用左手打” describes two different things.
  const reports = q.matchAll(/(?:^|[，。；,;])(?:但是?|不过|其实)?(?:我(?:现在|今天|这次|平时|刚)?|(?:现在|今天|这次)我?)(?:是|用|改用|换成|惯用|用的是|的?持拍手是)?([左右])(?:撇子|手(?:[持握拿]拍|打球?|了?(?=[，。；,;]|$)))/g)
  const current = Array.from(reports).at(-1)?.[1] ?? /^([左右])手[持握拿]拍[，。；,;]/.exec(q)?.[1]
  if (!current && /我[^，。；,;]{0,6}[左右](?:手(?![边侧])|撇子)/.test(q)) return
  const hand = current ?? (memory?.hand === '左手' ? '左' : memory?.hand === '右手' ? '右' : undefined)
  if (feed) {
    const left = feed === '正手' ? '左' : '右'
    const right = feed === '正手' ? '右' : '左'
    const lane = hand ? `你用${hand}手持拍，${feed}在你面向球网时的${hand === '左' ? left : right}边。`
      : `面对球网，${feed}位这样找：左手持拍在${left}边，右手持拍在${right}边。`
    return lane + (allowDrill && /挤|贴身/.test(q) && !/别|不用|不练/.test(q)
      ? '先用小步调一下距离，给手臂留出挥拍空间。' : '')
  }
  const stroke = hand === side ? '正手' : '反手'
  const answer = hand ? `你用${hand}手持拍，${side}边来球通常在${stroke}位。`
    : `面对球网，${side}边来球，${side}手持拍是正手位，${side === '左' ? '右' : '左'}手持拍是反手位。`
  if (!allowDrill || /别|不练|不要|不想|先不|不用/.test(q)) return answer
  if (!/(?:怎么|如何|怎样|咋)练|(?:来|给我)(?:个|一[组个])?练[习法]/.test(q))
    return answer + (hand && /喂给?我/.test(q) ? `让球友多喂你的${stroke}。` : '')

  const style = hand && stroke === '反手' && !/[单双]手?反/.test(q) && (!current || memory?.hand === `${current}手`) &&
    (memory?.backhand === '单反' || memory?.backhand === '双反') ? memory.backhand : ''
  if (serveReturn.test(q))
    return answer + `接 3 个同侧的${q.includes('外角') ? '外角' : ''}发球，${style}引拍短一点，看看有几球能挡回中路。`
  return answer + `接 3 个同侧的球，看看${style}有几球能打回中路。`
}

export function observationReply(history: Message[], question: string) {
  const last = history.at(-1)
  const asked = last?.role === 'assistant' ? last.text : ''
  const q = question.replace(/\s/g, '')
  if (/调整脚步.*站稳/.test(asked) && /已经站稳|已站稳|早就站稳/.test(q) &&
      !/不是|不确定|如果|(?:发球|截击|放小球|引拍|上旋)/.test(q))
    return { text: '既然已经站稳，下一组三球只留意触球时的距离，看看哪一球手臂最舒展。', options: [] }

  const miss = /二发.*出界/
  const prior = history.at(-2)
  const follow = prior?.role === 'user' && miss.test(prior.text) && !serveReturn.test(prior.text) && /落在哪里|落点|侧线|发球线/.test(asked)
  if (!miss.test(q) && !follow) return
  if (serveReturn.test(q) || /一发|截击|[正反]手|[单双]反|上旋|刷|抛球|下网|双误|放小球|挑高|高压|步法|战术|双打|换个?话题|先不聊/.test(q)) return
  const selection = follow && chosenOption(last, q)
  const picked = selection && landingChecks.find(([label]) => label === selection)
  if (picked) return { text: picked[1], options: [], answeredLanding: true }
  // Use the same vocabulary for denials and observations: “不是出侧线，是长了” is a long serve.
  const direction = /(?:不是|没有|没|并非)?(过了?发球线|发球线[后外]面?|发长|飞长|长了|(?:偏[出到]?|出了?)(?:[左右]|同一侧的?)?[侧边]线)/g
  const observations = Array.from(q.matchAll(direction)).filter(m => m[0] === m[1])
  const long = observations.some(m => !/[侧边]线/.test(m[1]))
  const wide = observations.some(m => /[侧边]线/.test(m[1]))
  // “发长了，不知道怎么练” states a direction. It's the next step that's unknown.
  const unclear = q.split(/[，。！？,!?；;]/).some(part =>
    /不确定|没看清|说不准|不知道|分不清/.test(part) &&
    (/落[点在到哪]|方向|长|偏|侧线|发球线|出界/.test(part) ||
     /^(?:我|还|也|真|有点|不太|这个|实在|就|没|看){0,4}(?:不确定|没看清|说不准|不知道|分不清)[了啊呢吧]?$/.test(part)))
  if (unclear || long || wide) {
    const answer = unclear || long && wide ? 2 : long ? 0 : 1
    return { text: landingChecks[answer][1], options: [], answeredLanding: true }
  }
  if (miss.test(q))
    return { text: '二发出界时，球通常落在哪里？', options: landingChecks.map(([label]) => label) }
}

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

// These are different strokes, not just alternative wordings of a standard volley.
export const courtQuestions: Record<string, string> = {
  'dr-01': '放小球总被看穿，怎么准备？',
  'dr-02': '放小球时，怎样稳住拍面？',
  'dr-03': '放小球的击球点太靠后，怎么调整？',
  'vo-02': '截击的击球点太靠后，怎么调整？',
  'vo-04': '截击时脚停住等球，怎么上步？',
  'vo-06': '截击放小球总是太深，怎么控制落点？',
  'vo-07': '半截击时，怎样接住刚弹起的球？',
  'vo-08': '反手截击时，扶拍的手什么时候放开？',
}
export const volleySignals = {
  'vo-05': /还原|恢复|回位|第二[拍球]|下一?[拍球]|愣在/,
  'vo-04': /站着等|脚停|脚步|上步|迎上|跨步/,
  'vo-03': /拍面|手腕|翻腕|乱飞|球总飘|拍子不稳|握拍/,
  'vo-02': /击球点|触球点|[击触]球时机|靠后|被挤|挤到/,
  'vo-01': /引拍|后摆|挥.{0,3}大|大挥拍|准备|太快|太晚|太迟|来不及/,
}
export const dropSignals = {
  'dr-01': /暴露|被看穿|看出来|猜到|伪装|提前.{0,3}(?:跑|冲)|隐蔽/,
  'dr-02': /拍面|手腕|翻腕|手感|挂网|下网|忽上忽下/,
  'dr-03': /击球点|太靠后|被挤|够不到|先到位/,
  'dr-04': /落点|过网|太[远长深高]|放[远长深]|弹.{0,3}高|飘|更近/,
}
export const volleyIssue = (text: string) => Object.entries(volleySignals).find(([, pattern]) => pattern.test(text))?.[0]

// “比赛” alone is a setting, not a tactical problem.
export const tacticSignals = {
  'tc-01': /防守位|(?:被动|防守|拉出场外).{0,8}(?:强攻|硬[抢打攻]|抢攻)/,
  'tc-02': /变直?线/,
  'tc-03': /中性球|相持.{0,6}只[能会是]?.{0,3}(?:打回去|回球|回过去)/,
  'tc-04': /短球.{0,8}(?:跟进|上网)/,
  'tc-05': /双打.{0,8}中[间路]/,
}
export const tactics = new RegExp(['战术|比赛策略', ...Object.values(tacticSignals).map(re => re.source)].join('|'))

export const opponentAtNet = /(?:对手|对方).{0,5}(?:站在?|站得|在)(?:网前|前面|靠前|前场|底线内)/g

export const supportingHand = (text: string) => /两[只个]?手|双手|双臂|两臂|扶拍|另一只手|空手|拍喉|非持拍|分开/.test(text)

export function netShot(text: string) {
  if (/半截[击球]|半凌空|落地截击|脚[下边]球.{0,6}(?:弹|接|打)|half[ -]?volley/i.test(text)) return 'vo-07'
  text = text.replace(opponentAtNet, '')
  if (/放小球|放短/.test(text) && /(?:落地后|弹起后|底线)[^，。？,?]{0,8}放/.test(text)) return
  if (/(?:截[击球]|网前|上网后?)[^，。？,?]{0,6}(?:放小球|放短|卸力)|截放[小短]?|截短球|放[小短]球式截击|drop[ -]?volley/i.test(text)) return 'vo-06'
  if (/反[手拍].{0,5}(?:截击|截球)|(?:网前|截击).{0,5}反[手拍]|backhand volley/i.test(text)) {
    if (supportingHand(text)) return 'vo-08'
    if (!volleyIssue(text)) return 'vo-08'
  }
}

// Keep the source lesson discoverable even when a conversational question
// uses different words from its technical title. Edits use normal retrieval.
export function starterCard(text: string) {
  const topic = (Object.keys(prompts) as Topic[]).find((t) => prompts[t] === text)
  return topic ? lessons[topic].card : Object.keys(courtQuestions).find((id) => courtQuestions[id] === text)
}
