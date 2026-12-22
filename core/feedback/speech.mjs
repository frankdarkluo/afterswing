import { labelReturns, serveReturn, setTerm } from './context.mjs'

// Mask quotes and another player's clauses for matching only. Preserve source offsets;
// “接他的一发” is the speaker's return, not the other player's report.
const person = /搭[档子]|队友|球友|朋友|同学|孩子|儿子|女儿|对[方面手]|教练|老师|别人|人家|[哥姐弟妹他她]|(?:陪我[练打]球|[跟和]我对拉)的|(?:[小老阿](?!球|场|是|打|练|在)[一-鿿])(?=的|说|[跟对和]我说|试|练|打|接|发|正手|反手)/
const other = new RegExp(`^(?:今天|今[晚早]|[昨前]天|最近|刚才|后来|这次|但是?|不过|听|看[到见]?|我的?|那[个位]|替|帮|是|还有|换成|轮到|说的是|在|(?:比赛|练习|对拉|喂球|[单双]打)时?|抢[七十]|${setTerm.source}){0,5}(?:${person.source})`)
const reported = new RegExp(`(?:${person.source})(?:刚才|也|还|[跟对和]我|都){0,3}(?:说|建议|问|讲|告诉我|觉得|认为|报喜)|[说讲]的是?[他她]自己|[说讲][他她]自己`)
const blank = s => ' '.repeat(s.length)
export const quoted = /“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|‘[^’]*(?:’|$)|"[^"]*(?:"|$)|'[^']*(?:'|$)/g

/** @param {string} text */
export function playerWords(text) {
  if (/我(?:以后|今后|刚才|这次)?[说讲].{1,10}(?:就是指?|指的是|是指|意思是)/.test(text)) return ''
  const unquoted = text.replace(quoted, blank)
  if (!person.test(unquoted)) return unquoted
  let away = false
  return unquoted.replace(/[^，,。；;！!？?\n]+/g, (part, index) => {
    const clause = labelReturns(part.trim())
    if (/[。；;！!？?\n]/.test(unquoted[index - 1]) || /^(?:可|但是?|而|不过|现在|今天|这次|是){0,3}(?:我|听我|让我|陪我|给我)/.test(clause)) away = false
    if (reported.test(clause) || (other.test(clause) && !/^(?:(?:教练|老师)(?:你好)?$|球友群)/.test(clause))) away = true
    if (away && /我越|让我(?:觉得|有点|很|好|真|直接)/.test(clause)) away = false
    return away ? blank(part) : part
  })
}

const denied = /(?:不|没|未|别|并非|谈不上|感觉不到|避免|防止|差点|险些)(?:有|变|再|会|是|感觉|觉得|比(?:[以之]前|原来|平[时常]|上[次回]|昨天|过去|刚才|第一组)|那么|真的?|更|很|特别|太|多|一点|明显|又|有点){0,4}$/
const guess = /(?:如果|假如|假设|万一|要是|要不然|比如)[^。！？；;!?]{0,40}$|(?:担心|希望|打算|想|目标|为了|明天|下次|计划|听说|能不能|会不会|有没有|没机会|没用[上过]|没试|还没练|说不准|不确定|不可能|可能会|不是说|没说|别说|(?:不|没有?)(?:觉得|认为|感觉)|记错|写错|以为|是不是|能否|争取|听人说)[^，。！？；,;!?]{0,24}$/

// Validate the immediate scope, not the whole turn: “想更稳，后来真的更稳了”.
function stated(text, pattern, from = 0) {
  for (const hit of text.matchAll(pattern)) {
    if (hit.index < from) continue
    const lead = text.slice(Math.max(0, hit.index - 48), hit.index).replace(/没想到|一想就|越想越|想(?:跟你|和你)?(?:说|分享|报喜)/g, '')
    const rest = text.slice(hit.index + hit[0].length, hit.index + hit[0].length + 16)
    if (hit[0].startsWith('稳') && /[站握拿]$/.test(lead)) continue
    if (/(?:希望|盼着|打算|计划|争取|想(?:要|让|把|[正反]手|接发|[一二]发|试)|要是|如果|明天|下次|目标是)[^。！？!?；;]*$/.test(lead) &&
        !/[，,](?:我|这次|今天)?(?:后来|结果|实际|真的|确实|练完|刚才)/.test(lead)) continue
    if (!denied.test(lead) && !guess.test(lead) &&
        !/^(?:了|点|些)?(?:吗|没有|没[?？]|才怪|的话|就好|[？?]|(?:只是?|才)?是我?(?:想|希望|期待|的?目标)|的[一二]发|[，,](?:但|其实|实际)上?没(?:有)?觉得)/.test(rest)) return hit
  }
}

// Public vocabulary adds closed labels, never a rewrite or a diagnosis. “打铁”,
// “拉上旋” and “绝了” alone don't establish a result or a mechanism.
/** @type {[RegExp, string][]} */
const tennis = [
  [/挂网|钻网|没过网|过不了网|卡在网带/g, '下网'],
  [/飞出底线|飞长了|打出底线|出了底线/g, '出界偏长'],
  [/(?:磕|敲)(?:到|在)?拍框|老打框/g, '打到拍框'],
  [/球都到(?:了)?(?:眼前|跟前)才|根本赶不[及上]|手忙脚乱|准备不过来/g, '来不及准备'],
  [/被球顶住|球挤到身上|被挤得/g, '击球空间不足'],
  [/拍子收[小短]|拉拍[小短]一?点|引拍收[小短]/g, '缩短引拍'],
  [/没(?:有)?挥完|挥到一半就停|太早收拍|提前收[了住]?拍/g, '挥拍没完成'],
  [/脚[下底]拌蒜|脚下打结/g, '脚步乱'],
]
export const embarrassed = text => !!stated(text, /丢人|丢脸|尴尬|社死|脚趾抠地/g)
const frustrated = /红温|破大?防|心态(?:也|真|有点|直接|又|快|彻底|都){0,3}(?:崩|爆?炸)|气炸|绷不住(?!了?笑)|窝火|憋屈|烦死|烦透|真(?:的)?烦|真(?:的)?服了(?![你他她])|蚌埠住|人(?:都|直接)?麻了|emo了/gi
const poor = /(?:这[拍球把局场]|[正反]手|接发|一发|二发|发球|状态|今天|刚才)(?:我|打得|打的|也|又|真|太|好|老|直接|彻底|全|都|是|给我){0,5}(?:寄了|拉胯|崩了|稀碎|一塌糊涂|菜炸了|掉链子)/g

/** @param {string} text */
export function courtWords(text) {
  const q = playerWords(text)
  return tennis.filter(([re]) => stated(q, re)).map(([, label]) => label)
}

/** @param {string} text */
export function upset(text) {
  const q = playerWords(text)
  if (/(?:别|不用|不要|不想听).{0,4}安慰|(?:现在|已经)缓过来了/.test(q)) return false
  const mood = /晒|中暑|发烧|体温|皮肤|天气|太阳|脸|太热|发烫/.test(q) ? q.replace(/红温/g, '') : q
  return !!stated(mood, frustrated) || embarrassed(mood)
}

/** @param {string} text */
export function publicGloss(text) {
  const hints = courtWords(text)
  if (stated(playerWords(text), poor)) hints.push('自评表现不佳')
  if (upset(text)) hints.push('感到受挫')
  return hints.length ? `口语提示：${hints.slice(-2).join('、')}，不据此猜原因。` : ''
}

// Sign is the player's assessment, not a measured change. Keep timing and depth
// separate even within one clause, and don't recast a good feeling as a gain.
/** @type {[string, 1 | 0 | -1, RegExp, string][]} */
const changes = [
  ['从容', 1, /(?:没(?:有)?(?:以前|之前|原来|平时)?(?:[那这怎][么样])?|不再(?:那么)?|不[那怎]么)(?:赶(?![上到紧着])|手忙脚乱)|不赶了|没(?:有)?那么急了?/g, '没那么赶了'],
  ['从容', 1, /(?:没(?:有)?|不)(?:再|以前|之前|那么|怎么){0,2}慌/g, '没那么慌了'],
  ['从容', 1, /(?:没(?:有)?|不)(?:再|原来|以前|之前|那么|怎么){0,2}紧张[了啦]/g, '没那么紧张了'],
  ['从容', 1, /(?:更|越来越|比较)从容|从容(?:多了|了|些|一点)/g, '从容了些'],
  ['从容', 1, /心里(?:也|比以前|比原来)?(?:踏实多了|更踏实了)|(?:比以前|比原来|更)有底儿?了/g, '心里踏实了些'],
  ['从容', 1, /心里(?:也|就|能|踏实)?(?:定了|稳了)|没那么犹豫了/g, '心里定了些'],
  ['从容', 0, /(?:跟|和)?(?:前阵子|以前|之前|上回|平时)一样(?:赶|慌|紧张)/g, '还是和之前一样紧张'],
  ['专注', 1, /能回过神来|更能集中(?:注意力)?|注意力更集中/g, '注意力能收回来了'],
  ['专注', -1, /(?:反倒|反而|脑子里?)(?:更|还)?乱了?|越想越乱|反而更分心/g, '反倒更乱了'],
  ['从容', 1, /(?:终于|总算|比以前|比之前)(?:来得及|跟上了|赶上了|跟得上)|来得及了/g, '来得及了'],
  ['从容', -1, /(?:更|反倒|反而|还是|照样|依旧|越来越)(?:更)?(?:赶(?![上到紧着])|慌|手忙脚乱)/g, '打得有点赶'],
  ['从容', -1, /(?:更|反倒|反而|还是|照样|依旧|越来越)来不及|没(?:有)?赶上/g, '没来得及'],
  ['手感', 1, /(?:更|越来越)(?:顺手?|舒服|轻松|顺畅)|(?:顺手?|舒服|轻松|松快|顺畅)(?:多[啦了]|[啦了]|不少|一些|一点|些)|(?:不再|[不没](?:有|以前|之前|原来)?那么)(?:别扭|僵硬?|紧绷|绷着)|手感回来了/g, '打起来更顺了'],
  ['手感', 1, /比(?:原来|以[往前]|之前|上次|从前)更?(?:省[劲力]|轻松|自然|顺手?|舒服)|省[劲力](?:多了|不少)|没那么费[劲力]了/g, '打起来轻松了些'],
  ['手感', 1, /(?:更敢|更能放开)挥(?:拍)?|挥得更开|没那么拘着了/g, '挥拍更放得开了'],
  ['手感', -1, /球挤到身上|被球顶住|没(?:有)?地方放拍子/g, '击球时觉得挤'],
  ['手感', 1, /(?:挺|很|蛮|比较|嘎嘎)(?:顺手?|舒服|轻松|顺畅|得劲)|手感(?:又|终于|很)?在线/g, '打起来挺顺'],
  ['手感', -1, /(?:更|还是|反而|变得)(?:很|有点)?(?:别扭|费劲|不顺|不舒服|僵)|没那么顺/g, '打起来不太顺手'],
  ['稳定', 1, /(?:更|越来越|明显|总算|终于|开始|比(?:以前|之前|上次|原来|昨天))稳(?:定)?|稳(?:定)?(?:下来了|多了|了|不少|一些|一点|些)|稳住了/g, '稳了一些'],
  ['稳定', 1, /没(?:有)?(?:以前|之前|原来)?那么飘|不再飘|(?:更|比(?:以前|之前|上次|原来|昨天))好控制/g, '比之前好控制了'],
  ['稳定', -1, /(?:还是?|更|反而|越来越)不够?稳|更飘了|没(?:有)?(?:以前)?那么稳|不稳了/g, '还不够稳'],
  ['稳定', 0, /没(?:有)?(?:比(?:[以之]前|原来|平[时常]|上[次回]|昨天|过去|刚才|第一组))?(?:更|变)稳|稳定性(?:没变|没什么变化|差不多|没有?提高)/g, '没感觉更稳'],
  ['脚步', 1, /(?:总算|终于|开始|现在|也?能)(?:在球旁?边上?)?站(?:得)?住了|不再冲过头|脚[下步]跟上了/g, '脚下稳住了'],
  ['脚步', 1, /(?:脚步|脚下|起步|启动|第一步)(?:比(?:昨天|之前|以前|上次)|更)(?:轻快|灵活|快)了/g, '脚下轻快了些'],
  ['脚步', -1, /(?:脚步|脚底下|脚下|步子)(?:却|反倒|反而|还是)?(?:更乱|乱了|没跟上|跟不上)|又冲过头/g, '脚下有些乱'],
  ['回深', 1, /[回打接](?:得|球|出去的球)(?:反而|却|比以前|也)?(?:更深|深了|变深)|深度(?:上来|好了|有改善)|(?:现在|终于|更)能(?:把球)?[送回打]深|落点(?:明显|也)?更深/g, '回球更深了'],
  ['回深', -1, /[回打接](?:得|球|出去的球)(?:反倒|反而|却|比以前|也)?(?:更[浅短]|[浅短]了|变[浅短])|回浅了|深度(?:掉了|差了)|(?:反而|反倒|却|落点)更浅/g, '回球变浅了'],
  ['回深', 0, /(?:回过去|回得|回球|打出去)(?:的球)?还是(?:一堆|很多|偏|太|很)?(?:半场球|浅|短)/g, '回球还是偏浅'],
  ['双误', 1, /(?:没有?再|不再)(?:出现)?双误/g, '没再双误'],
  ['双误', 1, /(?:零|没有?)双误|(?:一个|一次)双误(?:也|都)没(?:有)?/g, '没有双误'],
  ['打框', 1, /(?:没再|不再|没怎么)(?:打框|磕到?拍框)/g, '打框少了'],
  ['过网', 1, /(?:没再|不再|终于不)(?:下网|挂网)/g, '没再下网'],
  ['发进', 1, /(?:[一二]发|发球)(?:成功率|进球率)(?:高了|提高|上升|提升)/g, '发进的比例高了'],
  ['发进', -1, /(?:[一二]发|发球)(?:成功率|进球率)(?:低了|下降|掉了)/g, '发进的比例低了'],
  ['相持', 1, /(?:现在|今天|总算|终于|越来越)(?:我|也|都|可以|能够?|比以前){0,3}(?:多[拉撑打][几两三四五六七八九十个\d]+[拍板]|[拉打]得更久)|能多来回好?几[下拍板]|回合(?:数)?(?:更多了|长了|变长了)/g, '能多打几个来回了'],
  ['变化', 1, /有(?:了|点|些)?(?:进步|改善|起色|提升)|进步了|改善了|好多了|好转了|好了?不少|好一?些了|比以前好/g, '有进步了'],
  ['变化', -1, /更糟|退步了|更差了|反而更差|效果差多了/g, '打得不如之前'],
  ['变化', 0, /没(?:有)?(?:什么|啥|太大|明显)?(?:变化|进步|改善|好转)|没变(?!稳)|和(?:之前|原来)一样/g, '没看出变化'],
]

// More deep returns and more errors have opposite meanings. A reported count
// going up or down says nothing about its denominator.
for (const [metric, pattern, name, desirable] of [
  ['回深', '回深|接深', '回深的球', true], ['发进', '发进去?', '发进的球', true],
  ['进区', '进区|进目标区', '进区的球', true], ['过网', '下网|挂网', '下网', false],
  ['接回', '接回|回进', '接回的球', true], ['出界', '出界|出底线', '出界', false],
  ['双误', '双误', '双误', false], ['失误', '失误', '失误', false], ['打框', '打框|磕到?拍框', '打框', false],
]) {
  const term = `(?:${pattern})(?:的球?|次数)?(?:明显|也|反而|反倒|倒是|确实|还真|真的?){0,2}`
  const amount = '(?:好多|不少|好几次|很多|几次)'
  changes.push([metric, desirable ? 1 : -1, new RegExp(`${term}(?:多了|更多|变多|增加)|多了${amount}(?:${pattern})`, 'g'), name + '多了'],
    [metric, desirable ? -1 : 1, new RegExp(`${term}(?:少了|少多了|更少|变少|减少)|少了${amount}(?:${pattern})`, 'g'), name + '少了'])
}

/** @param {string} text */
export function feltChanges(text, from = 0) {
  const q = playerWords(text)
  if (/手腕|脚踝|肩膀|腰|膝盖|手肘|胳膊|身体/.test(q)) return []
  const found = []
  for (const [metric, sign, pattern, description] of changes) {
    const hit = stated(q, pattern, from)
    if (metric === '变化' && hit && /(?:来球|球速|速度|天气|场地|比分|体重|心情)(?:还?是|倒是?|都|也)?$/.test(q.slice(0, hit.index))) continue
    if (!hit || found.some(c => c.metric === metric && c.sign === sign)) continue
    found.push({ metric, sign, description, start: hit.index })
  }
  return found.sort((a, b) => a.start - b.start)
}

/** @param {string} text */
export function shotName(text) {
  const receiving = serveReturn.exec(text)?.[0]
  if (receiving) return /二发/.test(receiving) ? '接二发' : /一发/.test(receiving) ? '接一发' : '接发'
  return text.match(/二发|一发|[正反]手截击|截击|[正反]手|[单双]反|抛球|发球|放小球|高压|脚步/)?.[0] ?? ''
}

// A name or relationship in the middle of a sentence can survive the clause
// mask. Exclude the opponent only when clearly the object of the player's shot.
function canPraise(q) {
  const speaker = labelReturns(q).replace(/^(?:教练|老师)[，,。！!]/, '')
    .replace(/(?:跟|和|对上|赢了?|输给)(?:我的?)?(?:[哥姐弟妹]|同学|搭[档子]|球友|朋友)(?=打|对拉|比赛|[，。！!])/g, '')
    .replace(/对[面方]的?(?=[正反]手位)/g, '')
  return !person.test(speaker) && !/(?:[大小老阿](?!球|是|打|练|在|力)[一-鿿])(?=这|今|昨|最近|原来|以前|终于|总算|已经|现在|第一|头|赢|敢|能)|同伴|我[爸妈]|师[兄姐妹弟]|同事|学员|室友|对象|队长|隔壁|有人|那个人|那位|我们|你(?:终于|总算|这次)/.test(speaker) &&
    !/梦|幻想|羡慕|要是|希望|但愿|就好了|想象|假设|许愿|说不定|将来|^(?:以后|今后|有一天)|脑子里演|并非|不是|其实还是没|没说|没试|没练|听说|记错|说错|写错|别夸|别表扬|不用夸|不舒服|疼|痛|手腕|身体|膝盖/.test(q)
}

/** @param {string} text */
export function progressLine(text) {
  const q = playerWords(text)
  if (!canPraise(q)) return
  const facts = feltChanges(q)
  if (facts.some(c => c.sign <= 0)) return
  const change = facts.find(c => c.metric !== '变化') ?? facts[0]
  const step = stated(q, /敢(?:在(?:决胜盘|抢七|第[一二三四五]盘))?(?:试试?|打)?((?:用[正反]手)?(?:放小球|挑高球|截击|上网|变[直斜]?线|挥拍|抢攻|迎上去|往前迎))了/g)
  const reached = stated(q, /(?:现在|这次|这回|今天|终于|总算|我能)(?:也|都|能|可以|开始){0,3}(追到|追上|接住|接回|跟上|打回去|拉出弧线|把球打深)(?:[几两三四五六七八九十\d]+[拍板个]像样的)?了/g)
  const first = stated(q, /(?:头一[次回]|第一次|终于|总算|开始能|现在能)(?:也|都|能|可以|在(?:比赛|实战)里?){0,3}(不再?躲球|不再缩手|打出来|用成|做到|(?:看得清|读出)(?:[他她]的?)?那?[一二]发的?(?:方向|往哪走)|找到了?(?:转肩|往上刷|挥拍|击球|发球|上旋|借力)的感觉)了/g)
  // A milestone can merit encouragement without supplying a measured outcome
  // or identifying which adjustment was responsible for it.
  const learned = stated(q, /(?:现在|这回|这次|终于|总算|可算)(?:我|也|都|真是?|是真|已经|开始){0,3}((?:弄明白|学会|掌握|开窍|能控制住|不用提醒也记得(?:转肩|引拍|回位)|不用再?追着?(?:自己)?抛的球(?:跑|满场跑)?)了|改了点儿?)(?=[呢啊哈！？!，,。；;]|$)/g)
  const endurance = /以前|过去|之前|从前/.test(q) &&
    stated(q, /(?:第[二三四五]盘|决胜盘|后半场|最后一盘)(?:也|我|都)?还(?:有劲儿?|能)(?:追|跑|冲|救|打)/g)
  const action = step ?? reached ?? first ?? learned ?? (endurance || undefined)
  if (!change && !action) return
  const where = q.slice(0, action ? action.index + action[0].length : change.start)
  const stage = where.match(/抢[七十]|决胜盘|第[一二三四五]盘|关键分|破发点|赛点|打分时?/)?.[0] ?? ''
  let outcome
  if (!action) outcome = (/从容|手感|稳定|变化/.test(change.metric) ? shotName(where) : '') + change.description
  else if (action === endurance) outcome = '还有劲儿跑动'
  else if (action === learned) outcome = learned[1]
  else outcome = `${step ? '敢' : reached ? '能' : ''}${action[1]}了`
  const fact = stage + outcome
  if (stated(q, /输(?:了|给|掉|球)/g)) return `输了确实不好受。${fact}，这点也值得肯定。`
  if (upset(q) || stated(q, /不甘心|郁闷|难受|沮丧|心烦|可惜|遗憾|没守住|没选[上我]/g)) return `听得出来你心里还有点堵。${fact}，这点也值得肯定。`
  if (/但是?|可惜|不过|反而|却|不管用|没用|下滑|更糟/.test(q.slice(action?.index ?? change.start))) return
  if (step) return `${fact}，值得开心！`
  if (/好像|感觉有点|似乎|可能/.test(q)) return `听起来${fact}，是个好迹象。`
  const excited = /哈哈|嘿嘿|太好了|真开心|终于|居然|报喜|太爽|[！!]{2}/.test(q)
  return excited ? `漂亮！${fact}。` : `不错，${fact}。`
}

// Short, synthetic examples of what someone wants from a conversation, without
// player names, shots or personal records. Match shared characters and pairs.
const examples = {
  listen: ['今天只想找你说说话', '在这儿陪我一会儿', '你能静静听我讲完吗', '能安慰我一会吗',
    '想跟你诉诉苦', '求你哄我几句', '陪着我缓一缓', '听我把这口气吐出来', '先别提解决办法',
    '让我一个人絮叨会', '想找个地方倒苦水', '啥也不用说陪着就行', '给我点安慰就好', '听听我发牢骚呗',
    '就想跟你念叨两句', '抱我一下吧', '可不可以借我个肩膀', '哄哄我不聊技术'],
  cue: ['进场前心里该念点啥', '挑个能让我提醒自己的词', '来句简短好记的', '把这个压成几个字',
    '给我一句喊得出口的话', '只要几个字能在心里念', '一声口号怎么喊', '编一句赛前自我提醒',
    '念起来顺口的那种', '送我一个短的提示', '一上场脑子里想哪句话', '来个能默念的',
    '整一句口令就够', '换边念个什么词', '能不能浓缩成俩字', '上场前对自己说句什么',
    '只给我三个字当提示', '有没有上场能喊的一句'],
  cheer: ['总算可以打进去了', '以前我都怕今天敢试了', '我这回居然成功了', '终于能照自己想的打了',
    '这次我竟然追到球了', '今天真开心报个喜', '之前全丢现在都能打到', '头一回自己能做完了',
    '这次我第一次拿下来了', '我终于赢了', '今天没再犯同样的错', '以前只能两下现在连了五下',
    '我最近比以前好多了', '这回可算做到了', '第一次试出来了太开心啦', '原先老慌现在可以稳住了',
    '以前完全不会如今能做了', '我现在已经不怕了'],
  other: ['下次给我一个训练安排', '我真的好烦', '以前可以今天还是不行', '我也希望有一天能做到',
    '怎么才能练得好', '为什么会这样', '请帮我找个解决办法', '我没进步', '今天又输了真难受',
    '这次打得不如以前', '什么地方需要改', '要是能赢就好了', '讲讲之前的练法', '我一直做不到',
    '这句话是什么意思', '现在给我一个建议', '哪次最早用过这个', '第一次试了没用'],
}

function grams(text) {
  const terms = new Set(text)
  for (let i = 1; i < text.length; i++) terms.add(text.slice(i - 1, i + 1))
  return terms
}
const labels = Object.keys(examples)
const votes = new Map()
for (const [i, texts] of Object.values(examples).entries()) {
  for (const line of texts) for (const term of grams(line)) {
    if (!votes.has(term)) votes.set(term, labels.map(() => 0))
    votes.get(term)[i]++
  }
}

// Each distinct pair has a stronger vote than a single character. Weak or split
// votes abstain. No user input is added to this table or used to trigger recall.
export function channel(text) {
  if (text.length > 160) return 'other'
  const score = labels.map(() => 0)
  for (const term of grams(text)) {
    const freq = votes.get(term)
    if (!freq) continue
    const weight = (term.length === 1 ? 0.7 : 2) / freq.reduce((a, b) => a + b)
    freq.forEach((count, i) => score[i] += weight * count)
  }
  const [first, second] = labels.map((act, i) => ({ act, sum: score[i] })).sort((a, b) => b.sum - a.sum)
  return first.sum >= 4.5 && first.sum - second.sum >= 1.25 ? first.act : 'other'
}

export function sharedJoy(text) {
  const q = text.replace(quoted, blank)
  return !reported.test(q) && !!stated(q, /(?:^|[，。！？；,;!?]|我)(?:也|真|很|挺|好|在){0,3}[替为](?:[他她]|搭[档子]|队友|球友|朋友)(?:真|也|挺|感到){0,2}(?:开心|高兴)/g)
}

// The classifier cannot assert a result. Only acknowledge a milestone when the
// player actually states one. Never feed this path into metrics or past trials.
export function cheerLine(text) {
  const q = playerWords(text)
  if (!canPraise(text.replace(quoted, blank)) || /我俩|如果|明天|下[周次场回]|计划|打算|不确定|可能|想要|说不准|才怪/.test(q)) return
  const moment = /终于|总算|可算|居然|竟然|头一|第一次|报个?喜|突破|首次|以前|之前|从前|原来|过去|前几次|平时|不再|再也不|现在/
  if (!moment.test(q)) return
  // An old ability followed by a setback is not good news. Assess the current
  // side of the comparison, whether it appears first or last.
  const now = q.replace(/(?:以前|原来|从前|之前|过去(?!了|啦)|平时)[^。！？!?；;]*?(?=现在|今天|最近|这回|这次|终于|总算|[。！？!?；;]|$)/g, '')
  if (/没敢|不敢|没能|不能|没打算|还没|其实没/.test(now)) return
  const bold = stated(now, /敢(?!说|问|肯定|保证)[^，。！？!?；;]{1,12}[了啦喽]/g)
  if (bold) {
    if (upset(now)) return '心里不好受吧。这回敢试了，也值得肯定。'
    return stated(now, /挂网|下网|没过网/g, bold.index) ? '虽然没过网，敢试这一下就很不容易。' : '这回你敢试了，替你高兴！'
  }
  if (/没效果|没有?比|没什么|没啥|不如|不够|还不|不行|还是[老没]|都难|不到|做不到|没做到|挂网|下网|出界|网里|浪费|失误|打飞|出底线|没过去|输|没进|没用|惨|难受|烦|跟不上|不及|追不上|糟/.test(now) ||
      !stated(now, /(?:能|可以)[^，。！？!?；;]{1,18}(?:[了啦喽]|下来|回去|过去)|赢|成功|突破|拿下|打出|做到|完成|保住|[打赶追接拉]到|赶上|进了|没再犯|没送|不再怕|没那么怕|没事了|过去了|报个?喜|双误是零/g)) return
  return '这一步不容易，替你高兴！'
}
