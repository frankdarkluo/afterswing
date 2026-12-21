import { dropSignals, netShot, opponentAtNet, starterCard, supportingHand, tactics, volleySignals } from '../coaching/questions.ts'
import { serveReturn } from '../feedback/context.mjs'
import { secondBall } from '../feedback/intent.mjs'
import { diaryProse, otherPlayer, reported } from './diary.ts'

export type Family = 'sv' | 'vo' | 'dr' | 'tc'
type Evidence = { family: Family; card?: string; observed?: string; avoid?: string[]; ambiguous?: boolean; serveOrder?: boolean }

const deep = /[太偏过][长远深]|放[远长深]|深了/
const unstable = /拍面.{0,4}(?:不[够太]?稳|乱[动翻晃]|忽上忽下|总变)/
const contact = /[击触碰]球点?.{0,4}(?:靠后|偏后|太[晚迟]|过[晚迟])|身旁才碰/
const hesitant = /不敢(?:放开|正常)?[挥发打]|怕挥|只敢推|缩手/

// A search keyword alone ("手腕", "上旋") is not an observation. Only describe
// the stated outcome, never the suspected cause or the effectiveness of a drill.
const observations: Record<Family, [string, RegExp, string][]> = {
  sv: [
    ['sv-01', /(?:抛球|球抛).{0,5}(?:飘|漂|总是?[偏歪]|不[够太]?稳|不准|忽前忽后|乱跑)|抛不准/, '抛球不稳'],
    ['sv-03', /抛(?:歪|偏|坏).{0,6}(?:硬[打发挥]|照[打发]|继续[打发])/, '抛偏后还接着发'],
    ['sv-10', /(?:落地|发完球?).{0,5}(?:站不稳|没站稳|失去平衡|失衡|踉跄|往后倒|歪)/, '发完球没站稳'],
    ['sv-18', /(?:上旋|二发).{0,6}(?:刷不[起出]|不[太够]?转|没[有啥]?旋转)|发不出上旋/, '发球没能刷出上旋'],
    ['sv-20', hesitant, '二发不敢放开挥'],
    ['sv-20', /双误/, '出现了双误'],
    ['sv-21', /一发.{0,6}(?:不进|进不去|率.{0,2}低|进得[太很]少)/, '一发难进区'],
  ],
  vo: [
    ['vo-01', /(?:引拍|后摆|挥拍).{0,4}(?:大|太长|过长)|大[引挥]拍/, '截击挥拍幅度大'],
    ['vo-02', contact, '截击触球晚'],
    ['vo-02', /被(?:球)?挤|挤到身体/, '截击时被挤住'],
    ['vo-03', unstable, '截击拍面不稳'],
    ['vo-03', /手腕.{0,4}(?:不[够太]?稳|乱[动翻晃])|翻腕/, '截击时手腕不稳'],
    ['vo-04', /脚步?.{0,3}(?:停住|不动|没动|没跟上)|站着等|没(?:有)?上步|上步.{0,3}(?:太[慢迟晚]|跟不上)/, '截击时脚没及时迎上去'],
    ['vo-05', /没(?:有)?(?:及时)?(?:还原|回位|恢复)|(?:还原|回位|恢复).{0,3}(?:慢|晚|跟不上|来不及)/, '截击后没及时还原'],
    ['vo-05', /(?:第二|下一?)[拍球板].{0,5}(?:跟不上|来不及|赶不上|没回得来|没回去)/, '截击后下一拍来不及'],
    ['vo-06', deep, '截放落点偏深'],
    ['vo-07', /[打碰磕撞](?:到了?|在)?拍?框/, '半截击碰到了拍框'],
    ['vo-08', /(?:两[只个]?手|双手|两臂|双臂).{0,4}挤|(?:扶拍手|另一只手|空手).{0,4}(?:往前挤|没放开|放不开|放晚)/, '反手截击两手没及时分开'],
  ],
  dr: [
    ['dr-01', /被.{0,4}(?:看穿|看出来|猜到)|太早暴露|对手.{0,3}(?:看穿|猜到)/, '放小球被看穿'],
    ['dr-02', unstable, '放小球时拍面不稳'],
    ['dr-02', /挂网|下网|不过网/, '放小球没过网'],
    ['dr-03', contact, '放小球触球晚'],
    ['dr-04', deep, '放小球落点偏深'],
    ['dr-04', /(?:弹|蹦|跳).{0,7}(?:发球线外|出了发球区)/, '放小球弹出了发球区'],
    ['dr-04', /太高|过网.{0,3}高|弹[得太]高/, '放小球偏高'],
    ['dr-05', /(?:对手|对方).{0,7}(?:网前|前面|靠前|前场|底线内).{0,6}(?:还|仍|硬).{0,4}放/, '对手站位靠前时仍然放短'],
  ],
  tc: [
    ['tc-01', /(?:被动|防守|拉出场外).{0,8}(?:强攻|硬[抢攻打]|抢攻)/, '被动时还在抢攻'],
    ['tc-02', /(?:太早|过早|急[着于]|一上来就).{0,4}变直?线|变直?线.{0,3}(?:太早|过早|太急)/, '变线过早'],
    ['tc-03', /(?:中性球|相持).{0,6}只[能会是]?.{0,3}(?:打回去|回球|回过去)/, '相持时只顾把球打回去'],
    ['tc-03', /(?:中性球|相持).{0,6}没(?:有)?.{0,4}优势/, '相持时没能建立优势'],
    ['tc-04', /短球.{0,8}(?:没(?:有)?跟[进上]|不跟进|还[在留].{0,2}底线|没上网)/, '打完短球没有跟进'],
    ['tc-05', /中[间路].{0,6}(?:都抢|抢到一起)|都抢.{0,4}中[间路]/, '双打中路两人都去抢球'],
    ['tc-05', /中[间路].{0,6}都让|都让.{0,4}中[间路]/, '双打中路两人都让了球'],
    ['tc-05', /中[间路].{0,6}没人接|谁(?:都|也)(?:没|不)(?:接|伸拍|去接)/, '双打中路球没人接'],
  ],
}

// Weaker public search signals can narrow a question or identify a veto, never make a fact.
const aspects: Record<Family, Record<string, RegExp>> = {
  sv: { 'sv-01': /抛球/, 'sv-03': /抛[偏歪]/, 'sv-10': /落地|平衡/, 'sv-18': /上旋/, 'sv-20': /双误|敢挥/, 'sv-21': /一发.{0,4}率/ },
  vo: volleySignals,
  dr: { ...dropSignals, 'dr-05': /站位|时机|该不该/ },
  tc: { 'tc-01': /被动|防守/, 'tc-02': /变直?线/, 'tc-03': /中性球/, 'tc-04': /短球/, 'tc-05': /中路|中间/ },
}

function subject(text: string, net?: string): Family | undefined {
  if (serveReturn.test(text) || /挑高|高压|切削|削球|正反手/.test(text)) return
  if (!tactics.test(text) && /[正反][手拍]|[单双]反/.test(text.replace(/(?:[正反][手拍]|[单双]反)的?(?=网前|半?截|放短|放小球)|(?:网前|截击)[正反][手拍]/g, ''))) return
  const serve = /发球(?![线区])|发完球|[一二]发(?!力)|抛球|球抛|双误/.test(text)
  const drop = /放小球|放短/.test(text)
  const volley = !!net || /截[击球完]|截放/.test(text) || (!drop && /网前/.test(text))
  const strategy = tactics.test(text) || /被动|防守|拉出场外|相持|(?:^|[^截放])短球/.test(text) ||
    (/双打/.test(text) && /中[间路]/.test(text))
  if (volley && drop && (net !== 'vo-06' || /截[击球](?:和|与|或|、)放/.test(text))) return
  if ([serve, volley || drop, strategy].filter(Boolean).length !== 1) return
  return serve ? 'sv' : volley ? 'vo' : drop ? 'dr' : 'tc'
}

const unsure = /不确定|不知道|没记清|是不是|是否|有没有|也许|可能|好像|大概|似乎|如果|假如|假设|万一|我猜|说不清/
const negation = /不是|并非|不在于|不再|再也?没|没有?再|并没|并不(?!敢|[太够]?稳)|[零0]双误|双误[都也]没|(?:没有?|不会?)(?:那么|太|算|容易)?(?:[大深晚高飘歪]|靠后|被)|不对|不用练|别再练/
// Bare 不 must modify the miss directly: in “不敢挥” and “不稳” it is part of the issue.
const absent = /(?:(?:没有?|不会|不曾|从未).{0,4}|不(?:太|容易|急[着于])?)(?:双误|不稳|被|乱[动翻晃]|翻腕|[下挂]网|[打碰].{0,3}框|硬[打抢攻]|引拍|靠后|[强抢]攻|变直?线|抢到一起)/
const resolved = /[很挺更]稳|已经稳定|(?:^|[^不太够])稳定?多?了|(?:^|[^不])敢挥了|(?:本来就|一直都?|已经|现在)敢(?:放开)?挥|少了|好转|改善|好多了|没有?了|没(?:有|啥|什么)?(?:问题|毛病)|解决|改掉|好了/
const former = /以前|之前|原来|曾经|过去|上个?月|上周/
const current = /最近|现在|目前|这次|这周|今天|后来|终于|已经/
const withdrawal = /撤回|收回|记错|写错|说错|搞错/
const askOnly = /怎么|怎样|如何|哪[个种]|该不该|为什么|减少|避免|预防|防止|担心|害怕|怕.{0,3}双误|下次|提醒自己|希望|想练|[想要](?:改掉|解决)|打算|计划|[吗呢？?]/
const other = /(?:球友|队友|朋友|同伴|搭档|对手|他|她|教练|老师)(?:[：:]|.{0,4}(?:说|告诉|建议|提醒|认为|判断|觉得)|(?:的|也|又|最近|今天|总是)?(?:发球|抛球|[一二]发|双误|半?截击|放小球|放短))/
const opponentPlay = /(?:人家|[他她][们俩]|对面|对方|对手)[^我，,。；;！？!?\n]{0,8}(?:双误|[一二]发|发球(?![线区])|截[击球放]|放小球|放短|中[间路]|变直?线)/
const untried = /(?:未|没有?)(?:练习?|做|试)过?[呢啊]?(.*)$/
const newDrill = /(?:(?:改|转|换)(?:成|到|了)?|后来|[然之]后)(?:练|接|打)|另一?[个组项]练习/

function ruledOut(part: string) {
  return negation.test(part) || (!askOnly.test(part) && (absent.test(part) || resolved.test(part)))
}

// “中路的球，都让了” is one observation. “不再放深了，都是挂网” is two.
function claims(text: string) {
  // “还没改掉双误” negates the recovery, not the miss. “不怎么双误了” isn't a question.
  text = text.replace(/并?(?:没有?|未)能?(?:完全)?(?:改善|好转|解决|改掉)/g, '').replace(/不怎么/g, '不')
  const parts: string[] = []
  for (const sentence of text.split(/[。；;！!\n]|而是|但是?/)) {
    const clauses = sentence.split(/[，,]/)
    for (const [i, part] of clauses.entries()) {
      if (i && /^我?(?:还|仍|却|只|总|都|没有?跟进)/.test(part) && !ruledOut(clauses[i - 1])) parts[parts.length - 1] += part
      else parts.push(part)
    }
  }
  return parts
}

// The caller attaches tags to the whole entry. Don't attribute one clause to
// another stroke, serve or player simply because it came first in the text.
function mixedScope(text: string, family: Family, net?: string) {
  if ((text.includes('单打') && text.includes('双打')) || (/正[手拍]/.test(text) && /反[手拍]/.test(text))) return true
  if (family === 'sv') return /一二发/.test(text) || (/一发(?!力)/.test(text) && /二发|双误|敢挥/.test(text))
  if (family === 'tc') return /中[间路]/.test(text) && !text.includes('双打')
  if (net === 'vo-06' || net === 'vo-07')
    return text.split(/[、，,。；;和与或]/).some(p => /截[击球放]|半凌空|放小球|放短/.test(p) && netShot(p) !== net)
  return false
}

export function shotEvidence(text: string, input: 'note' | 'question'): Evidence | undefined {
  const compact = diaryProse(text).replace(/[^\S\r\n]/g, '')
    .replace(/放(?:了?一?个|了)([小短])球/g, '放$1球').replace(/搓[小短]球/g, '放小球').replace(/(落地|弹起)[以之]后/g, '$1后')
  const body = input === 'question' ? compact.replace(/是不是(?=还?(?:要|应该|该)?(?:继续|坚持|换练法))/, '') : compact
  // An opponent standing at the net is not the player hitting a drop volley.
  const own = body.replace(opponentAtNet, '').replace(/被(?:对手|对方)(?=看|猜)/g, '')
  if (reported(body) || otherPlayer(own) || other.test(own) || opponentPlay.test(own) || /[“「『《"]/.test(body)) return
  const net = netShot(own)
  const family = subject(own, net)
  // “第二个球” could be a second serve or just the next ball in a basket.
  // Keep a question, not a second-serve tag, diagnosis or vote.
  if (input === 'note' && (!family || family === 'sv') && secondBall.test(own) &&
      !serveReturn.test(own) && !/[一二]发|双误|[正反]手|[？?]|练了第|一筐|一篮/.test(own) && hesitant.test(own) &&
      ![negation, unsure, untried, withdrawal, resolved].some(re => re.test(own)))
    return { family: 'sv', ambiguous: true, serveOrder: true }
  if (!family) return
  const starter = input === 'question' && starterCard(body)
  if (starter) return { family, card: starter }
  const unclear = { family, ambiguous: true }
  if (unsure.test(body) || withdrawal.test(body) || mixedScope(own, family, net) || (input === 'note' && /[？?]/.test(body))) return unclear
  const special = net && (net !== 'vo-08' || supportingHand(body)) ? net : undefined
  const facts = new Map<string, string>()
  const avoid = new Set<string>()
  const candidates = (part: string) => special ? [special] :
    Object.keys(aspects[family]).filter(id => aspects[family][id].test(part))
  const statement = input === 'question' ? body.replace(/(?:怎么练|怎样练|如何练|继续练(?:还是换练法)?)[吗呀呢啊吧？?]*$/, '') : body
  const parts = claims(statement)
  const now = parts.findIndex(p => current.test(p) && !former.test(p) && !askOnly.test(p) && p !== '今天')
  const contrast = now > 0 && parts.slice(0, now).some(p => former.test(p))
  // A bare “下网” only describes a drop shot if we've already started that
  // drill. Don't backfill a preceding exercise from the next topic.
  const namesShot = (p: string) => subject(p, netShot(p)) === family || (family === 'tc' && /双打|中[间路]/.test(p))
  let active = false, secondServe = false, detached = false
  for (const [i, part] of parts.entries()) {
    if (!part) continue
    if (newDrill.test(part)) active = secondServe = false
    active ||= namesShot(part)
    secondServe ||= part.includes('二发')
    if (contrast && i < now) continue
    // “没练放小球” rules out that observation; “没做你说的练习” needn't erase a real miss.
    const skipped = untried.exec(part)?.[1]
    if (skipped !== undefined && (skipped ? namesShot(skipped) : active && (!facts.size || namesShot(part)))) return unclear
    const matches = observations[family].filter(([id, re]) => re.test(part) &&
      (id !== 'tc-05' || (/中[间路]/.test(body) && body.includes('双打'))) &&
      (special ? id === special : !/^vo-0[678]$/.test(id)))
    if (!active || (family === 'sv' && !secondServe && !part.includes('双误') && hesitant.test(part))) {
      detached ||= matches.length > 0
      continue
    }
    if (ruledOut(part)) {
      const ids = matches.length ? matches.map(([id]) => id) : candidates(part)
      if (!ids.length) return unclear
      for (const id of ids) avoid.add(id)
    } else if (!askOnly.test(part)) {
      for (const [id, , description] of matches) facts.set(id, description)
    }
  }
  if (facts.size > 1 || [...avoid].some(id => facts.has(id))) return unclear
  const result: Evidence = { family }
  if (avoid.size) result.avoid = [...avoid]
  const first = facts.entries().next().value
  if (first) return { ...result, card: first[0], observed: first[1] }
  if (contrast || detached || (family === 'vo' && !special && (deep.test(body) || /下网|挂网|出界|打到?拍?框/.test(body)))) return unclear
  // Other serve outcomes have distinct public lessons; don't substitute an old
  // double-fault cue merely because the question also says "二发".
  if (family === 'sv' && /下网|挂网|出界|架拍|侧旋|拍面朝天|发球上网/.test(body)) return unclear
  if (input === 'question' && !avoid.size) {
    const ids = candidates(body.replace(/准备(?=练|学|试|开始|怎么|如何|怎样)/g, ''))
    if (ids.length > 1) return unclear
    if (ids.length === 1) result.card = ids[0]
  }
  return result
}
