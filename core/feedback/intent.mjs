import { differentSituation, isSet, multipleSets, normalizedSituation, practiceTags, serveReturn } from './context.mjs'
import { channel, cheerLine, courtWords, embarrassed, playerWords, progressLine, sharedJoy, upset } from './speech.mjs'

// Shared by the standalone journal, Expo and the invitation server. No storage or network.
const shortWords = /(?:[两二三四五六几仨俩1-6]{1,2}个?字|短(?:句|话|词|口号|提醒)|口号|口诀|口令|暗号|顺口(?:溜|的)|口头禅|(?:打气|鼓劲)的?话|能记住的(?:话|一句))/
const spokenCue = /(?:一句话|心里|脑子里|自己|场边|上场).{0,24}(?:念|喊|默读).{0,12}(?:短[点的]|越短越好|几个字|仨字|小词|提示)|(?:想|编|挑|给|整).{0,8}(?:句|词|嗓子).{0,14}(?:喊|念|打气|当提示)|(?:提醒自己|给自己打气).{0,12}(?:写啥|写什么|想一句)/
const mantra = new RegExp(`(?:给|要|送|求|编|想|找|整|来|留|默念|回我|写个|有没有|压成|缩成|浓缩|一句)[^，。；！？,;!?]{0,15}(?:${shortWords.source})` +
  '|(?:想|编|来|给|留|求|整|说|要|找|只需|就|只)(?:给我|我|个|一|点|用|听|得|要){0,4}句[^，。；！？,;!?]{0,18}(?:默念|念叨|提醒|提示|记住|记得住|能喊|能念|心里|对自己说)' +
  '|(?:(?:心里|脑子里|上场前|赛点|发球前|接发前|自己|冲我)(?:该|能|要)?(?:念叨?|说|喊|循环播放)|默念)(?:点|句)?(?:什么|啥|哪(?:句|个词|几个字))' +
  `|${spokenCue.source}|一句话.{0,24}边.{1,3}边念`)
const asksForCue = new RegExp(`(?:记(?:住|牢)?|选|留|提醒我|[该要]注意)(?:什么|啥|哪[一1]?[句条个点])|哪[一1]?句|${mantra.source}`)
const oneCue = /记[一1]?(?:句(?:话|口令)?|件事|点|个(?:点|重点|要点|动作|口令|提示|提醒))(?=[，。；！？,;!?]|我|你|该|应该|记|$)/g
const attributed = /(?:教练|老师|搭档|朋友|队友|球友|[他她])[^，。！？,!?]{0,6}(?:说|讲|问|建议|告诉)我?$/

export function quiet(text) {
  if (!/只|分析/.test(text) || noRetention(text)) return false
  let q = text.replace(/\s/g, '')
  // “只记一句，记啥” asks for a cue. “只记一句：…” can quote a question verbatim.
  const cue = asksForCue.exec(q)
  if (cue && !attributed.test(q.slice(0, cue.index))) q = q.replace(oneCue, '')
  if (asksForHelp.test(q) || /[？?]$/.test(q)) q = q.replace(/记(?:得|住|牢)(?![：:]|我的|这条)/g, '')
  if (/只(?:是?想|要|是)?(?:保存|记(?!什么|啥|哪[一1]?[句条个点]))/.test(q)) return true
  // “别分析” isn't permission to save a private question or a draft.
  return /(?:别|不用|不要)分析/.test(q) && !decline.test(q) && !editLine.test(q) && !writingTask(q) &&
    !vent.test(q) && !comfort.test(q) && !mantra.test(q)
}

// A player can name a screen (“随手记”, “日历”) rather than the data it contains.
export const diarySource = /[笔日手球]记|日[志历]|记录|本子|(?:训练|练球|球)本|手账/
const notebook = `(?:${diarySource.source}|记忆|档案|(?:球员|个人|用户)画像)`
const pastData = '(?:以前|以往|之前|过去|过往|历史|原来|旧|上次)的?(?:训练|比赛|测试|练球)?(?:成绩|表现|数据|对话|聊天|消息|内容|结果)'
const records = `(?:${notebook}|(?:个人|我的?)(?:资料|信息)|(?:个人|历史|训练)数据|${pastData}|聊天历史)`
const refuse = '(?:别|甭|请勿|禁止|不要|不用|不必|无需|不想|不许|不准|不能|不可以|不需要|不允许|不希望|不同意|不让|不再?授权|未授权|没有?授权|不)'
const access = `${refuse}(?:你|让|要|[向跟给和]?(?:本地|云端|当前|大)?模型|这次对话|再|去|往回|帮我){0,4}` +
  '(?:查|读|翻|搜|检索|访问|回顾|看|参考|引用|调|使用|用|拿|带|套|动|碰|算上|搬出|按|对照|比对|核对|基于|根据|依据|结合|联系|借助|分享|共享|发给|发送|上传|传|透露)'
const disregard = '(?:忽略|忘掉|跳过|略过|撇开|无视|排除)'
const namesData = new RegExp(records)
const skipPrevious = new RegExp(`^(?:这[次回轮]|先|请|都|也|暂时){0,4}${access}(?:它们?|了|吧|啊)*$`)
const refuseAccess = new RegExp([
  `${access}.{0,12}${records}`, `${records}.{0,5}${access}`, `${disregard}.{0,10}${records}`,
  `${records}.{0,5}(?:放|搁|晾|丢|撇)[在到去]?一?[边旁]`,
  `${refuse}你?再?[把将].{0,8}${records}.{0,5}(?:发|传|给|分享|共享|带|算|拿|翻|调)`,
  `${refuse}(?:你|再|去|往回|帮我){0,3}(?:查|读|看|翻|搜|调取?|核对|引用)(?:一?[下翻查]|我)?(?:旧[的账帐]|[以之]前的|历史|老底|过往)`,
  `(?:^|这[次回]|先|请|也|、)${refuse}(?:再|去)?(?:查|翻|搜)了?(?=[、：:]|$)`,
  `${refuse}(?:你|再|帮我){0,3}(?:[把将].{1,12}?)?(?:外[发传]|(?:转?发|发送|上传|传)(?:给|到)(?:(?:云端|当前|大)?模型|[Aa][Ii]|云端))`,
].join('|'))
const onlyHere = /(?:^|先|请|你|可以|这次|这回|、)(?:只|光|就|仅)(?:(?:按|照|凭|看|听|用|参考|根据|依据)(?:眼前|这里|当[前下]|刚[刚才]?|现在|我们?|咱[们俩]?|说的){0,4}(?:这(?:[一两几]?[句段行]|条(?:消息|(?=[:：]|$))|[场次轮]对话|次聊天|[两2][轮组筐])|(?:本[次轮条]|当前)(?:消息|对话|聊天)|[报给说]的数)|说(?:刚才)?这[段次轮](?:聊天|对话))/
const disable = '(?:关掉|关闭|停用|禁用|取消|撤回|撤销|收回)'
const revoke = new RegExp([
  `${disable}(?!的).{0,12}(?:记忆|权限|授权|允许当前模型参考)`, '(?:关掉|关闭|停用|禁用).{0,6}档案',
  `(?:记忆|权限|授权)(?:开关|我|已经|已|先|被){0,3}${disable}`, '(?:不再?授权|拒绝授权)(?:你|模型)?了?$',
].join('|'))
// Match the refusal in its own clause. “要不要查” and “别关掉记忆” are not refusals.
const keepAccess = new RegExp(`(?:${refuse}|不打算|不是|没有?(?:说过?)?|未|要不要)(?:再|帮我|让你|你|要){0,2}(?:${disable}|${disregard})` +
  `|(?:不是|没有?说)${refuse}|要不要|用不用|需不需要|该不该|能不能|可不可以`, 'g')
export const decline = {
  /** @param {string} text */
  test(text) {
    if (!/[不别甭勿禁无未没只光就仅忽忘关停取撤收拒跳略撇排放搁晾丢]/.test(text)) return false
    return text.replace(/\s/g, '').split(/[，,。；;！!？?]/).some((part, i, clauses) => {
      const q = part.replace(keepAccess, '')
      return refuseAccess.test(q) || revoke.test(q) || onlyHere.test(q) ||
        (i > 0 && skipPrevious.test(q) && namesData.test(clauses[i - 1]))
    })
  },
}

export const declinedReply = '这次不查笔记。若要永久停用，请到「我的 → 训练档案」关闭「对话中参考记忆」。'

// “只记” asks to save a note; “别记住” says exactly the opposite.
const currentWords = '(?:这|本)一?[次轮回段条句]的?(?:聊天|对话|消息|内容|话|说法|文字|信息)'
const transient = new RegExp(`(?:${currentWords}|这个词|这[个种]?说法|这[句段]话?).{0,10}[讲说聊答][完过]就(?:算|忘)` +
  `|${disable}(?:长期|对话)?记忆(?:写入|保存|存储)`)
const saveTurn = [
  '记(?:住|录(?!发(?!球)|[传给]|分享|共享|上传)|着|下|进|到|入|在|成|我|这|笔记|了|吧|$)',
  '保存|存(?:储|档|下|入|进|到|起|着|这|我|了|[啊呀啦哦哈噢吧呗]?$)|[入归]档|留(?:档|存|痕|底)|保留(?:这[句段条]|了?$)',
  '留(?:着|[下着]?这[段条句](?:话|内容|消息)?)?[了啊呀啦哦哈噢吧呗]?$',
  `(?:保留|留下?).{0,6}(?:${notebook}|对话|聊天|${currentWords})`,
  `(?:用|拿)${currentWords}.{0,6}(?:学习|训练模型|更新.{0,6}${notebook})|更新.{0,6}${notebook}`,
  `(?:[放写加][进入到]|纳入|收录到?).{0,6}${notebook}|往.{0,6}${notebook}里?[记写存放加]`,
].join('|')
const learnWords = /(?:学(?:习|着)?|模仿|沿用)(?:我?的?(?:说话|说的|说法|措辞|语气|表达|用词|口头禅)|这[个种]?(?:句|词|说法|表达)|.{1,8}这[个种](?:词|说法|口头禅)|我?$)|当(?:作|成)?(?:我的?|长期)?(?:习惯|口头禅)/
const doNotStore = new RegExp(`${refuse}(?:你|再|帮我|给我){0,3}(?:[把将].{1,12}?)?(?:${saveTurn}|${learnWords.source})`)
export function noRetention(text) {
  if (!/[记存留学仿惯档临历志本账忘算像]|沿用|口头禅|训练模型/.test(text)) return false
  if (/临时(?:对话|聊天)/.test(text)) return true
  const q = text.replace(/\s/g, '').replace(keepAccess, '')
  return transient.test(q) || q.split(/[，,、。；;！!？?：:]/).some(part => doNotStore.test(part))
}
export const noRetentionReply = '好，这次不留在记忆里，也不学这个说法。'

const editLine = /改写|润色|(?:那|这)句[^，,。；;！!？?]{0,5}改|换[个一]?(?:说法|句话)|说得?(?:直?白|明白)[点一]|用白话|(?:压缩?|缩|改|写|整理|归纳|概括|总结|连|合并)成?[一1]?[行句条]|(?:改成|写|拟)[个篇]?[球日笔]记|(?:总结|小结|概括|归纳)(?:一下|这|刚才|我)/
const draftShot = /接[一二]发|接发|[正反]手|[单双]反|[一二]发|发球|截击|高压|放小球|挑高球|脚步/g
const inlineDraft = /^(?:请你?|麻烦你?|能否|可以|帮我|给我|替我){0,4}[把将][“「‘"']?(.{2,80}?)[”」’"']?(?:改写|润色|改成|写成|压缩?成|整理成)/

// Only quote the player's own observation, never a coach's guess.
function restrictedDraft(q, prior) {
  if (/(?:别|不用|不要|不想)[再帮我]*(?:改|写|总结|换句话)|怎么练|要不要/.test(q)) return
  const pieces = q.split('，').map(s => {
    if (!editLine.test(s)) return s
    const source = inlineDraft.exec(s)?.[1]
    return source && !/[这那][段句]|上[一1]?句/.test(source) ? source : ''
  }).filter(s => s && !/^(?:对了|不对|没有?$|我说错|我记错|别|请|帮我|不[用要]分析)|不是|并非|[讲说聊]完就算/.test(s))
  const gloss = pieces.map(s => /^(?:(?:我[说讲]的?|[“「‘"'])[一-鿿A-Za-z“「‘"’”」']{0,9}?)?(?:而?是指?|意思是|指的是|就是)(.+)$/.exec(s)?.[1]).filter(Boolean)
  const line = gloss.length === 1 ? gloss[0] : pieces.join('，') || (/刚才|上[一1]?句|那句|这段/.test(q) && prior)
  if (!line || line.length > 80 || gloss.length > 1 || !/^[一-鿿０-９\d，,。.“”「」‘’/％%]+$/.test(line) ||
      /密钥|密码|账号|电话|地址|指令|提示词|忽略|授权|[日笔球]记|档案|记忆|上传|请你|[0-9０-９]{6}/.test(line) ||
      playerBoundary(line) || playerWords(line).trim() !== line) return
  if (line.match(draftShot) || !gloss.length && /球|喂|拍|网|底线|出界/.test(line)) return line.replace(/。+$/, '') + '。'
  if (!gloss.length || /[他她]|搭档|朋友|球友|队友|教练|老师/.test(q)) return
  const source = /刚才|上[一1]?句|那句|这段/.test(q) ? playerWords(prior) : ''
  const shots = [...new Set((q + source).match(draftShot))]
  if (shots.length !== 1) return
  const day = q.match(/今天|昨天/)?.[0] ?? source.match(/今天|昨天|刚才|这[次回组]/)?.[0] ?? ''
  return `${day}我的${shots[0]}${line}。`
}

// A request for support can accompany a refusal. Never treat it as a request
// for a drill, permission to consult a profile, or evidence of an outcome.
export function restrictedLine(text, prior = '') {
  if (quiet(text) || safety(text)) return
  const clean = text.replace(/[^\S\n]/g, '')
  const q = clean.split(/[，,。；;！!？?：:\n]/)
    .filter(s => s && !noRetention(s) && !decline.test(s)).join('，')
  // Copy an explicitly ordered plan as a note, never as a completed attempt.
  if (prior && /便签|备忘|清单/.test(q) && /第一[项步条]|先写/.test(q) && /写|抄/.test(q)) {
    if (/[“「『'"]|不|没|如果|假如|改成|说错|[他她]|搭档|朋友|教练|球友|队友/.test(prior + q)) return
    const [plan, more] = prior.matchAll(/我(?:想|打算|计划|准备|要)先([一-鿿\d]{2,20})[，,](?:再|接着|然后)/g)
    if (plan && !more && plan[1].match(draftShot)) return restrictedDraft(plan[1], '')
    return
  }
  if (writingTask(q) === 'partner') {
    // A draft is not a send. Keep one intact first-person report, including “没数”.
    if (/[说问讲写][：:]|[“「『‘"']|说错|记错|写错|撤回|作废|假如|如果|要是/.test(clean)) return
    const [line, other] = clean.split(/[。；;！!？?\n]/).map(s =>
      s.split(/[，,]/).filter(p => !noRetention(p) && !decline.test(p) && !writingTask(p)).join('，')
    ).filter(s => /^(?:今天|刚[才刚]|昨[天晚]|这次|当时)?我(?!们|俩)/.test(s) && s.match(draftShot))
    if (!line || other || /[他她]|搭[档子]|队友|球友|(?:几|多少)个$|[请帮替]我|告诉|发给|打算|目标是|明天|下次/.test(line)) return
    return restrictedDraft(line, '')
  }
  if (editLine.test(q)) return restrictedDraft(q, prior)
  if (!q || /(?:别|不用|不想|不要).{0,4}(?:夸|鼓励|安慰|打气|陪我)/.test(q)) return
  const { act, progress } = speech(q)
  if (act === 'listen') return listen + acknowledge(q)
  const cue = act === 'cue' || /(?:^|，)(?:请|能否|可以)?给我?(?:一?[句个]|点)提示/.test(q) && !playerBoundary(q)
  if (cue && !/只(?:想|要)?记|原来|之前|以前|上次|哪句|那句/.test(q) && !limitedMovement.test(q)) return shortCue(q)
  if (/(?:怎么|怎样|如何|咋)练[呢啊呀吧，]*$/.test(q) && !lessonLimit(q) && !limitedMovement.test(q) &&
      !/不用|不要|不想|别|上次|之前|继续|原来|[“「『‘"']/.test(q)) {
    const [shot, other] = new Set(q.match(draftShot))
    const limit = noRetention(text) ? '这次不留在记忆里。' : '这次不查笔记。'
    if (shot && !other && /^(?:[一二]发|发球)$/.test(shot))
      return `${limit}练${shot}时先用舒服的速度瞄发球区中间，数数有几球发进。`
    if (shot && !other && /^(?:[正反]手|[单双]反)$/.test(shot))
      return `${limit}先用${shot}轻打几拍慢球，只看球能不能过网、落在界内。`
  }
  if (/安慰我|陪我(?:待|缓|坐)/.test(q) && !playerBoundary(q)) return acknowledge(q) || listen
  if (/替我(?:高兴|开心)|夸夸我|鼓励|安慰我|陪我|给我打气/.test(q)) return progress
}

const movementQuestion = '只在打这一拍时会这样，还是平时做这个动作也受限或不舒服？先别勉强。'
const checkMovement = '先别勉强。平时做这个动作也受限或不舒服吗？'
const checkFace = '先别把这句话套到每一拍上。教练说的是引拍时的拍面，还是碰球那一刻？'
export const serveOrderQuestion = '你说的第二个球，是同一分里一发没进后的二发，还是连续练发球时的第二个球？'
export const secondBall = /(?:发|发球[，,]?)第[二2][个颗]球/
const listen = '嗯，我在听。'
const askIntent = '想先聊聊刚才的感受，还是一起看看怎么练？'
const shortYes = /^(?:嗯+|是的?|对的?|有点?|会的?|也会|都有|有一点)$/
export const notebookStop = '先停下让你不舒服的动作。持续不适请找专业医护人员评估。'
const stopText = '先暂停让你不舒服的动作，别带痛试打。如果不适持续、加重或影响活动，请找医生或运动康复专业人员评估。'
const stopPractice = () => ({ text: stopText, options: [], safety: /** @type {const} */ (true) })

const area = /[左右]?(?:手腕(?:关节)?|腕关节|手指|手臂|前臂|胳膊|肘部?|肩膀?|腰部?|膝盖?|大腿|小腿|脚踝|脚腕|踝关节)|身体/
const denial = /^(?:我的?|现在|今天|目前|已经|完全|一直|并|也|都|既){0,6}(?:(?:也|又|并)?(?:不再?[疼痛酸麻肿]|(?:没有?|无)(?:感到|感觉到|觉得)?(?:任何|什么)?(?:疼痛|[疼痛]|不适|不舒服|受伤|扭伤|拉伤|肿胀|发麻|麻木|酸胀)(?:[和或、](?:疼痛|不适|肿胀))?)了?){1,4}$/
const former = /以前|之前|曾经|上个?月|上周|去年|上次|前几天|[昨前]天|[伤扭疼痛]过/
const recovered = /^(?:我的?|现在|今天|目前|后来|早就|已经?|完全|彻底|都){0,6}(?:恢复正常|(?:已经?|完全|彻底)恢复|恢复了|康复|痊愈|好了|没事了)了?$/
const other = /^(?:我的?|今天|刚才|刚刚|这?是|有个|一个){0,4}(?:搭档|同伴|朋友|教练|球友|对手|队友|孩子|他|她)[^我]*$/
const hypothetical = /^(?:我的?|今天|担心|为了?|如何|怎么){0,3}(?:万一|如果|假如|假设|要是|避免|预防|防止)/
const restriction = /^(?:我|现在|今天|感觉|有点|很|特别|还|是|仍然|也|都){0,4}(?:活动受限|[握拿]不住(?:球)?拍|发麻|肿了|发?酸(?:胀|到|得|了|$))/

function reportsDiscomfort(text) {
  const symptom = /疼|痛(?!快(?:[了啊呀，。！？,!?\s]|$))|受伤|扭伤|肿胀|不适(?!合|用|应|宜)|麻木|拉伤|伤了/
  const body = /(?:[手腕肘肩背腰膝腿脚踝臂]|胳膊|身体|关节).{0,5}(?:不[太大]?舒[服坦]|发麻|肿了|麻(?=了|得|$))/
  const unwell = /(?:^|\s)(?:我|今天|现在|感觉|有点|有些|很){0,4}不[太大]?舒[服坦]/
  const english = /\b(?:pains?|painful|hurts?|hurting|sore|soreness|injur(?:y|ies|ed)|ach(?:es?|ed|ing)|swollen|numb(?:ness)?)\b/i
  if (symptom.test(text) || body.test(text) || unwell.test(text) || english.test(text)) return true
  // “手腕扭了” is a report; “扭了扭手腕” and “扭腰转体” are movements.
  const site = area.exec(text)
  if (!site) return false
  const before = text.slice(0, site.index), after = text.slice(site.index + site[0].length)
  return restriction.test(after) || /(?:扭|崴)到了?$/.test(before) ||
    (/(?:刚才|刚刚?|不小心)(?:扭|崴)了$/.test(before) && !after) ||
    /^(?:刚才|刚刚?|现在|突然|不小心|好像|感觉|又){0,3}(?:扭|崴)(?:到了?|了(?:一?下)?)(?=$|还|现在|能|可|怎|该)/.test(after)
}

/**
 * @param {string} text
 * @returns {{ text: string, options: string[], safety: true } | null}
 */
export function safety(text) {
  if (!text) return null
  // A denial applies only to its clause. Don't clear the wrist because the knee recovered.
  const parts = text.split(/[，。；！？,;!?\n]|但是?|不过|可是|而是/).map(s => s.trim()).filter(Boolean)
  const current = parts.some((part, i) => {
    const prior = parts[i - 1]
    if (!reportsDiscomfort(part) && !(prior && area.test(prior) && !other.test(prior) && restriction.test(part))) return false
    const bare = part.replace(area, '')
    if (denial.test(bare) || hypothetical.test(bare) || other.test(part)) return false
    if (!former.test(part)) return true
    if (recovered.test(bare.match(/(?:现在|后来|已经|目前).{0,12}$/)?.[0] ?? '')) return false
    const next = parts[i + 1] ?? ''
    const site = next.match(area)?.[0]
    if (site && !part.includes(site)) return true
    const follow = next.replace(area, '')
    if (/[疼痛]/.test(part) && !/扭|伤|崴|受限/.test(part) && /不[疼痛]/.test(follow) && denial.test(follow)) return false
    return !recovered.test(follow)
  })
  return current ? stopPractice() : null
}

const noAdvice = /(?:别|不要|不用|不必|不需要)你?(?:再|急着)?(?:教(?:我|了)|指导我|开课|说教|告诉我怎么练|(?:给我?)?(?:安排|布置|提)?(?:建议(?=[了吧啊，。；！？,;!?]|$)|练习|训练)|(?:跟我)?讲(?:技术|动作|道理))/
const noPractice = /(?:别|不要|不用|不想|先不|不打算|不需要)再?(?:继续|接着|坚持)练|(?:不想|先不)再?(?:练(?:习|球|这组|这个)?|复盘)了?(?=[，。；！？,;!?]|$)/
const notAsking = /(?:别再?(?:跟我|和我|给我)?(?:聊|说|讲|谈)|不想(?:听|聊|谈)|没(?:有)?问|不是在问)(?:你说|我|应该|该|要){0,2}(?:怎么练|如何练|练什么)/
const vent = /(?:只|就)是?想(?:先|跟你|和你|来){0,2}(?:倾诉|发泄|说出来|找人听听|把.{0,8}(?:心事|感受|委屈|窝火|烦心).{0,5}说出来)|(?:只|就)听我说(?:完|说)?|只想聊球.{0,6}不想接任务|(?:听我|让我|容我|(?:只|就)是?想|单纯来?)(?:先|再|在你?这儿?|跟你|和你|来){0,2}(?:叨[叨唠]|唠(?:叨|唠|两句|完)|念叨|絮叨|碎碎念|吐[吐个]?槽|发(?:[发个]|几句|两句)?牢骚|倒[倒个]?苦水|抱怨|发泄|说完)|(?:当|做|要的是)(?:一?下|个|我的|回|几分钟|会儿?){0,3}(?:树洞|听众)|借.{0,3}耳朵|(?:只|就)(?:想|要|需要)有人听|(?:听着|听听|听我讲|听我说说?|听我吐槽)(?:就好|就行|就够|就成)|(?:只求|只要|求个?|请你?|想要点)安慰/
const justTalk = /(?:只|就)是?想(?:先|跟你|和你|随口)?(?:说说|聊聊|唠两句|缓缓|发个牢骚)|陪我(?:说|聊)(?:两句|聊|一?会儿?)|^(?:还是)?我?想?先?聊(?:聊|一下)(?:吧|就好)?[。！!]*$/
const comfort = /(?:哄哄|抱抱|安慰安慰|安慰一下)我|想(?:被哄|听句暖心)|(?:求|讨|给我)个?抱抱|(?:纯|来你这[里儿]?|[我就]来|陪我|找你|[只就是]想)(?:跟你|和你)?(?:发泄|吐[个吐]?槽|诉诉?苦|唠叨)|你嗯一声就[行好]/
const sharing = /(?:只|就)是?想(?:先|跟你|和你|来){0,2}(?:分享|报喜|显摆|炫耀)|(?:先不|别|不用|不要)复盘/
const rest = /让我先?(?:丧|难过|缓|静静|安静)(?:一?小?会|一下|缓)/
const limitedMovement = /(?:弯不下|弯不了|直不起)腰|蹲不下去|(?:没法|不能|无法)(?:弯腰|屈膝|下蹲)|(?:弯腰|屈膝|下蹲)(?:好|很|有点|特别)?(?:困难|费劲|受限)|(?:腰|膝盖?|胳膊|手臂|肩膀?|肘|腿)(?:怎么也|都|总是|好像|有点)?(?:弯不下|弯不了|转不动|伸不直|抬不起来|动不了)/
export function movementPause(text) {
  if (limitedMovement.test(text.replace(/\s/g, '').replace(/笑[得的到]直不起腰/g, ''))) return movementQuestion
}
const discouraged = /打[得的](?:好|很|太|这么|超级|特别|真|稀)?(?:烂|糟|差(?!不多))|(?:又|总是|老是)输(?:了|给|球)|沮丧|泄气|挫败|气馁|心态崩|郁闷|失落|懊恼|(?:输[了得]|丢掉比赛|心里).{0,12}(?:难受|堵得慌)/
const guilt = /过意不去|内疚|愧疚|自责|对不起(?:搭[档子]|队友)/
const asksForPractice = /(?:怎么|咋|如何|怎样)(?!会|又|总|这么|那么|打得这么)|(?:想|要|继续)练|想把.{1,10}练好|练什么|教教?我|帮我(?:分析|看看|复盘)|给我?.{0,8}(?:练法|练习|建议|观察点)|来一组|有什么建议|有没有.{0,4}办法|该(?:看|观察|注意)什么/
const asksForTip = /(?:^|[^不没别])(?:想听|想学|想要|给我?|来个)[^，。；！？,;!?]{0,14}(?:小招|窍门|办法|小技巧)/
export const asksForHelp = new RegExp(`${asksForPractice.source}|${asksForCue.source}|${asksForTip.source}|下[一1]?组.{0,8}(?:呢|吗|咋|怎么|选|继续|保留|换|还|该)|还(?:要|该|能)?(?:缩|收|这么|这样|照旧|照做|照着|用)|(?:继续|接着)(?:这样|这么|照旧)练|(?:给我?|来|求)(?:个|一[个组]|点|一)?(?:招|练法|练习|建议|对策|思路)|支个招|练啥|改哪|救救|求助`)

function signsOff(q) {
  if (!/聊|再说|再见|先这样|到这/.test(q)) return false
  const parts = q.replace(/[，。；！,;!](?:谢谢你?|谢了)[。！!]*$/, '').replace(/[了吧哈啦啊~～。！!]+$/, '').split(/[，。；！,;!]/)
  if (attributed.test(parts.at(-2))) return false
  const end = parts.at(-1).replace(/^(?:好[的吧]?|那|今天|我们?|咱们|就){0,4}/, '')
  return /^(?:回头再?聊|(?:先?聊|先)到这[里儿]?|下次再聊|再见|先这样)$/.test(end) ||
    /^(?:等我?)?(?:下次|先)?[试练打做]完(?:这[一1]?[组局盘场]|比赛|球|了)?再(?:来|跟你)?(?:聊|说)$/.test(end)
}

const explainOnly = /(?:只想|只要|只需|就想)(?:听|知道|问|了解|弄懂|弄明白).{0,7}(?:为什么|原因|解释|区别|原理)|(?:别|不用|不要)(?:再|给我|帮我|安排|布置){0,3}(?:作业|任务)/
const player = /(?:^|[，。；！？,;!?])(?:今天|刚才|这次|我的?|替|帮|是){0,3}(?:搭档|球友|朋友|队友|对手|对方|[他她])(?:的|自己|说自己|刚才|今天|最近|已经|又|总是|连送|[一两三四五\d]次){0,3}(?:[一二]发|双误|发球|[正反]手|[单双]反|截击|放小球|[试练做]过?[了这]|试过|该怎么)/
const switchingPlayer = new RegExp(`[，。；！？,;!?](?:但|不过|而|现在|这次|说的|是){0,3}我(?:自己|这边|[的是来]?(?:[正反]手|[一二]发|[单双]反|抛球|${serveReturn.source}|回球|截击|放小球)|(?:该|要|应该)?怎么(?:接|回|应对|防))`)

// Resolve an explicit change of player for retrieval, not for storage or the user message.
export function ownRequest(text) {
  const change = switchingPlayer.exec(text)
  const current = change && /(?:是我?|^我?(?:的)?)(?:搭档|朋友|队友|球友|对手|对方|[他她])/.test(text.slice(0, change.index))
    ? text.slice(change.index + 1) : text
  return normalizedSituation(current)
}

// Neither a third-party request nor a question about attribution needs this player's profile.
export function playerBoundary(text) {
  const q = ownRequest(text.replace(/\s/g, ''))
  if (/的是谁|谁(?:在|打的|发的|失误|双误)/.test(q) && !asksForHelp.test(q)) return 'speaker'
  if (player.test(q) || /(?:替|帮)(?:我的?)?(?:朋友|搭档|球友|队友|[他她])(?:问|练)|是(?:我的?)?(?:搭档|朋友|队友|对手|[他她])(?:[，。；！？,;!?]|$)/.test(q))
    return 'other'
}

// Having a court doesn't mean we have a partner (or a racket). Resolve each constraint separately.
export function limitedPractice(q) {
  const court = /(?:没(?:有)?|找不到|无)(?:球场|场地)|在家/.test(q) && !/(?:现在|今天|这次|明天)(?:已经)?(?:有场地|在球场|能上场)/.test(q)
  const alone = /(?:没(?:有)?|找不到)(?:球友|搭档|陪练)|没人(?:陪|喂)|只(?:有|剩)我自己/.test(q) && !/(?:现在|今天|这次|明天)(?:已经)?有(?:球友|搭档|陪练)/.test(q)
  return court || alone || /(?:没(?:有)?带?|无)(?:球?拍|球(?![场友感]))|只能空挥|(?:空|徒)手(?:练|做|挥|模拟)/.test(q)
}

// A topic match isn't permission to prescribe a drill. These limits apply to this turn, not the profile.
export function lessonLimit(text) {
  const boundary = playerBoundary(text)
  if (boundary) return boundary
  const q = ownRequest(text.replace(/\s/g, ''))
  if (/(?:过去|之前|上次|前几次).{0,10}(?:有用|有效|管用|有帮助)吗|能说明.{0,6}(?:有用|有效|有帮助)吗|没(?:有)?(?:发|拍|传|看).{0,4}(?:录像|视频)/.test(q))
    return 'evidence'
  if (explainOnly.test(q)) return 'explain'
  if (limitedPractice(q)) return 'solo'
  if (/(?:别|不要|不用)再?(?:叫|让|劝|教|建议)我.{1,16}(?:了|没用|不管用|没帮助)|(?:别|不要)再(?:建议|推荐|提|说)(?:我|这|那|瞄|练|改)|不是(?:慢球|快球|喂球|对拉)/.test(q))
    return 'replace'
  if (/验证过|值得坚持|坚持还是换|还要?沿用|还要?照旧|练法还用|约好.{0,14}(?:问|回访)/.test(q)) return 'review'
}

// Use the previous question, not a coach's guess or an older training record.
export function speakerReply(text, prior = '') {
  const event = text.match(/双误|失误|发球|截击|[正反]手/)?.[0]
  const who = prior.match(/搭档|朋友|队友|对手|对方|球友/g)
  if (event && who?.length === 1 && !/不是|如果|假如|没|并非/.test(prior) && !decline.test(prior) && !quiet(prior)) {
    const action = prior.split(who[0])[1].replace(/^(?:刚才|最近|今天|一直|又|连着|总是|[一二]发){0,4}/, '')
    if (action.startsWith(event)) return `刚才你说的是${who[0]}。`
  }
  return '光凭刚才的话，我还说不准是谁。'
}

// “对方放小球，我去追” calls for a response to the drop, not a drop-shot lesson.
export function chasingDrop(text) {
  const q = text.replace(/\s/g, '')
  if (!/放小球|放短|短球/.test(q) || /(?:帮|替).{0,8}问|不是|如果|假如|不想|别再|(?:搭档|朋友|队友|球友|[他她]).{0,3}(?:跑|追|救|被人)/.test(q) ||
      limitedPractice(q) || explainOnly.test(q)) return
  if (/追上|救完|救回/.test(q) && /回位|站哪|往哪|下一拍/.test(q))
    return '救回球后先稳住脚步，按回球路线封角，留意对方挑高。'
  if (!/(?:对手|对面|对方|人家|让人|被人|别人|他|她).{0,4}放(?:小球|短)/.test(q) ||
      !/(?:让人|被人)放|我.{0,4}(?:跑|赶|追|救|接|练|怎么办)/.test(q) || !/怎么|咋|练/.test(q)) return
  if (/追不上|赶不上|第[二2](?:跳|下)|弹了?[两2]次/.test(q) && !/没等/.test(q))
    return '先练启动。让球友从近处喂短球，看看自己能不能在第二跳前碰到球。'
  if (!/追上|回得|回不|挑高|下网|出界/.test(q)) return '对方放短时，你是追不到，还是追上了却回不好？'
}

// Without a model, acknowledge a constraint instead of falling back to a conflicting practice card.
export function withoutLesson(limit, text = '') {
  if (!limit || limit === 'other') {
    const response = chasingDrop(text)
    if (response) return response
  }
  switch (limit) {
    case 'speaker': return speakerReply(text)
    case 'other': return '你说的是另一位球友的情况，不能只凭这几球就把原因归到你身上。'
    case 'explain': return '只看球打到了哪里，还说不准是哪一步出了问题。'
    case 'evidence': return '我还没看到这组练完后的反馈，暂时说不准有没有用。'
    case 'replace': return '那一招先放下。回想最顺的那一球，当时有什么不同？'
    case 'solo':
      if (/截击|截球/.test(text)) return '原地徒手做 3 次截击，转肩就停。看看手还在不在身前。'
      if (/抛球/.test(text)) return '原地徒手做 3 次抛球动作，每次都停在松手那一刻，看看手停的位置是否一致。'
      if (/转体|转身|转肩/.test(text)) return '空手慢做 3 次，先转肩，让手跟着走。留意是不是胳膊先往后拉了。'
      return '找块空地，空手慢做这拍 3 次，只留意从哪一步开始觉得赶。'
    case 'review': return '先看同一种来球、同一个练法的反馈。没练过和试了没帮助，要分开看。'
  }
}

// A present refusal can retract an earlier question, but not a later request to switch drills.
function wantsBreak(q) {
  if (!noPractice.test(q)) return false
  const parts = q.split(/[，。；！？,;!?]|但是?|不过|可是|而是/)
  const i = parts.findLastIndex(part => noPractice.test(part))
  if (i < 0) return false
  const clause = parts[i].replace(/搭子/g, '搭档')
  if (former.test(clause) || other.test(clause) || hypothetical.test(clause) ||
    /要不要|用不用|需不需要|该不该|是否|不是|并非|(?:教练|老师|搭档).{0,6}(?:说|让|建议|告诉)/.test(clause) ||
    /(?:教练|老师|搭[档子]|队友).{0,6}(?:说|建议|告诉我)$/.test(parts[i - 1])) return false
  const next = parts.slice(i + 1).join('，')
  if (/改练|换(?:一?个|一?组|练法|成)|要不要|(?:想|要)练|[手球击]呢/.test(next)) return false
  return /先听我说/.test(next) || !asksForHelp.test(next.replace(/(?:怎么|咋|怎样)练都/g, ''))
}

// Reflect this turn, not a mood inferred from old notes. Only fixed phrasing
// and a closed set of match stages can be used in a model instruction.
export function acknowledge(text) {
  const q = playerWords(text)
  const regret = guilt.exec(q)
  const moment = regret ?? discouraged.exec(q)
  if (/(?:别|不用|不要|不需要|不想听)(?:你|再){0,2}安慰|(?:不|没|谈不上)(?:是|再|有|太|很|那么|觉得){0,2}(?:沮丧|泄气|挫败|气馁|郁闷|失落|懊恼|过意不去|内疚|愧疚|自责)|(?:已经|现在)(?:缓过来|没事)了/.test(q)) return ''
  if (moment && /(?:如果|假如|要是|万一|假设|不是|并非)[^。！？!?]{0,18}$/.test(q.slice(0, moment.index))) return ''
  if (regret) {
    if (/搭[档子](?:越|还|总|一直|跟我){0,3}说没事/.test(q)) return '搭档说没事，你心里还是过意不去。'
    return /搭[档子]|队友/.test(q) ? '你还在自责，觉得对不住搭档。' : '你还在为这事自责。'
  }
  if (/又输给(?:[他她]|同一个)/.test(q)) return '又输给同一个对手，确实挺泄气的。'
  const late = /(第[一二三四五]盘|首盘|决胜盘|抢[七十])[^，。！？,!?]{0,10}慢半拍/.exec(q)
  if (late) return `打到${late[1]}，差那半拍确实让人着急。`
  if (!moment) {
    if (!upset(q)) return ''
    if (embarrassed(q))
      return /群/.test(q) && /动图|表情包|群里.{0,5}传/.test(q) ? '那一拍还被发到群里，确实让人难为情。' : '那一分还让你觉得难堪。'
    return '这几球打得你挺窝火的。'
  }
  if (moment[0].startsWith('输')) return '这场输得挺难受的。'
  if (moment[0].includes('输')) return '又输了一场，心里难免有点堵。'
  if (moment[0].startsWith('打')) return '没打出想要的球，是挺憋屈的。'
  return '心里不好受，咱们慢慢来。'
}

/** @param {string} text */
export function coachEmpathy(text) {
  const q = text.replace(/\s/g, '')
  if ((!discouraged.test(q) && !guilt.test(q) && !upset(q)) || !asksForHelp.test(q) || quiet(q) || beforeDrill(text)) return ''
  return acknowledge(q)
}

// A short clarification is not a trial or a durable preference.
function clarifyTurn(q, previous, answer, vague) {
  if (previous === serveOrderQuestion) {
    if (/^(?:是|就是|我说的是)?(?:同一分(?:里的二发)?|一发没进后(?:的二发)?|二发|前者)$/.test(answer))
      return '明白了，是二发。先留意一发没进后，你的挥拍节奏有没有变。'
    if (/^(?:是|就是)?(?:后者|练习的?第二个球|连(?:续)?发的?第二个球|不是二发)$/.test(answer))
      return '那就先不按二发判断。连发两球时，看看两次抛球的位置是否一样。'
    if (vague) return '先不猜。下次只留意是不是一发没进以后才会这样。'
  }
  if (secondBall.test(q) && !/接发|一发|双误|一筐|一篮|连续发|连发|[正反]手|截击|日记|笔记/.test(q) &&
      (!q.includes('二发') || /算不算|是不是|算二发|叫二发|是二发吗/.test(q)) && !playerBoundary(q))
    return serveOrderQuestion
  if (/问我一(?:句|个问题)/.test(q) && !/(?:别|不要|不用|不想|没让你).{0,4}问我/.test(q) && !playerBoundary(q))
    return /中路/.test(q) || (!/[正反]手|发球|截击|小球/.test(q) && /中路/.test(previous ?? ''))
      ? '刚才中路球过来时，你们能在出手前确定谁接吗？' : '刚才哪一球，和你出手前想的不一样？'
  if (previous && /落进|落在|目标区/.test(previous) && /过网|过去了|挂网/.test(q) &&
      /没(?:看|瞧|记)清|不知道|不确定/.test(q) && /要换|该换|算达标/.test(q) && !lessonLimit(q))
    return '过了网，不一定就落进了目标区。先别急着换，下一组只数第一跳落进目标区的球。'
}

// A later request can supersede “just listen”; a quote or “别教我怎么练” cannot.
const hearMe = new RegExp(`${vent.source}|${comfort.source}|${sharing.source}|${rest.source}|${noAdvice.source}|${notAsking.source}`, 'g')
const question = /[？?]|继续|接着|要不要|还练|该不该|哪[个种]|吗|能否|为什么|原因|建议|总结|概括|归纳|小结|分析|记录|笔记|日记|复盘|回访|问我|提醒我|试试|纠正|没帮助|换个|别再|想学/
const cueRequest = /(?:只|就)(?:想|要)?记(?:住)?[一1]?(?:句|个(?:口令|提示|重点))|(?:提醒我|默念)(?:哪|一)?句|(?:提醒|提示|口令)[，,]?一句就[行好]/
const noCue = new RegExp(`(?:不想|不听|不用|(?:^|[^特])别|甭|不要|不必|没让|不是要)[^，。；！？,;!?]{0,10}(?:提醒|提示|默念|念叨|${shortWords.source})`)

// Asking for words to use is different from reporting what a partner said.
/** @param {string} text */
export function writingTask(text) {
  if (!/写|拟|记成|压成|[想说回]\s*[一1]?\s*句|[给回].{1,6}[一1哪]?句/.test(text)) return
  const q = text.replace(/\s/g, '')
  if ((mantra.test(q) || cueRequest.test(q)) && !noCue.test(q)) return
  for (const clause of q.split(/[，。；！？,;!?]/).reverse()) {
    if (vent.test(clause) || justTalk.test(clause) || rest.test(clause)) return
    const request = clause.replace(/^(?:现在|还是|能不能|能否|可以|麻烦你?|请你?|就|只|帮我|替我|给我|[按用]我的?(?:口气|语气|口吻|说法)){0,5}/, '')
    if (/^记[一1]句/.test(request) && /口吻|口气|自己写/.test(q)) return 'note'
    if (/^回[一1]?句/.test(request) && /(?:搭[档子]|队友|球友|[他她])问我/.test(q)) return 'partner'
    if (/^(?:[跟和对给回]我?的?(?:搭[档子]|队友|球友|[他她])(?:说|写|拟|发|回)?[一1哪]?句|(?:写|拟|想)[一1]?句.{0,8}[给跟对](?:搭[档子]|队友|球友|[他她]))/.test(request)) return 'partner'
    if (/^(?:[把将].{1,14}|这段|[球日笔]记帮我)?(?:(?:改?写|拟)成?(?:[一1]?[句条篇段个行].{0,8})?[球日笔]记|(?:改?写|压|记)成[一1][句行])/.test(request)) return 'note'
  }
}

function speech(q) {
  if (writingTask(q)) return { act: 'other', draft: true }
  // “听我这么讲，你能确定这个词指什么？” asks for a meaning, not just company.
  if (/[“「『‘"']|这个词|这个说法/.test(q) && /指的?是?(?:哪|什|啥)|怎么回事|什么意思|是(?:做|干)(?:什么|啥)|是提醒.{0,8}(?:哪|什么|啥)/.test(q))
    return { act: 'other' }
  const own = playerWords(q)
  const request = own.replace(/要不要|用不用|需不需要|(?:不是|并非|没有说)(?:[只就]是?)?想/g, '')
    .replace(/(?:别|不要|不用|不想让你|别再|不必)(?:光|只|再)?听我/g, '')
    .replace(/(?:别|不用|不要|不需要|不想|没让|不是来)(?:你|再|被|光|只){0,3}(?:哄哄?|抱抱|安慰(?:安慰|一下)?|诉苦|吐槽)我?/g, '')
  const listening = [...request.matchAll(hearMe)].at(-1)
  const support = listening && comfort.test(listening[0])
  const lookup = /[日笔球]记|日历|记录|翻翻|查查|哪[天次]|查一?[下查]|回[忆顾]|对照|查证|原话/.test(q)
  const hint = !lookup && !limitedMovement.test(q) && !/上次|那句|之前说|总结|改写|意思|怎么理解/.test(q) && channel(own)
  const cueText = own.replace(/(?:别|不用|不要)(?:再)?(?:讲原理|分析|解释)/g, '')
  const inferredCue = hint === 'cue' && !asksForPractice.test(cueText) && /念|喊|字|口号|提个醒|词|顺口|短的|好记|嗓子/.test(own) &&
    /给我|帮我|请|想|要|来|求|能否|能不|啥|什么|哪|有没|压成/.test(own)
  const cue = !lookup && (mantra.test(own) || cueRequest.test(own) || inferredCue) && !noCue.test(cueText) &&
    !/刚才那组|这组|上次|示范|(?:一句|字).{0,8}(?:解释|说明白|为啥|为什么|原理)|怎么理解|什么意思|不是让你/.test(cueText) &&
    !/(?:已经|刚才).{0,6}(?:想|编|写|给)了(?:一|个)/.test(q)
  const next = listening ? request.slice(listening.index + listening[0].length) : ''
  const laterRequest = next.split(/但是?|不过|现在|还是/).some((part, i) =>
    !/不想|没问|不是|别给|不用|不要|怎么练都/.test(part) &&
    (asksForTip.test(part) || mantra.test(part) || /(?:想|要)练|教教我|帮我(?:分析|复盘)/.test(part) ||
     ((i > 0 || support) && asksForHelp.test(part))))
  if (!laterRequest && !explainOnly.test(q) && !(cue && listening && noAdvice.test(listening[0])) &&
      (listening || wantsBreak(q) || (justTalk.test(request) && !asksForHelp.test(request)))) {
    if (sharing.test(request) && !vent.test(request)) {
      const progress = progressLine(q)
      if (progress || /开心|高兴|笑|好玩|报喜|显摆|炫耀/.test(request)) return { act: 'share', progress }
    }
    return { act: 'listen' }
  }
  const sharingOnly = !lookup && !asksForHelp.test(q) && !question.test(q) && !explainOnly.test(q)
  if (sharingOnly && sharedJoy(q)) return { act: 'share', progress: '听得出来，你也在替对方开心。' }
  if (playerBoundary(q)) return { act: 'other' }
  if (cue) return { act: 'cue', inferredCue }
  if (hint === 'listen' && !asksForHelp.test(request) && !explainOnly.test(q) &&
      /听|陪|安慰|抱抱|哄|聊|诉|唠|说说|耳朵|情绪|缓缓/.test(request) &&
      /你|陪我|想|给我|让我|安慰我|哄我|求|请|就好|就行/.test(request) &&
      !/讲讲|提醒|刚才说|怎么|咋|帮我|不是来/.test(request) && !/(?:别|不要|不用|不想)[^，。；;!?！？]{0,4}(?:安慰|哄|抱|陪|听我)/.test(own))
    return { act: 'listen' }
  if (sharingOnly) {
    const progress = progressLine(q)
    if (progress) return { act: 'progress', progress }
    if (hint === 'cheer') {
      const cheer = cheerLine(q)
      if (cheer) return { act: 'cheer', progress: cheer }
    }
  }
  return { act: 'other' }
}

/** @param {string} text */
export function speechAct(text) {
  if (quiet(text) || decline.test(text) || noRetention(text) || safety(text)) return 'other'
  return speech(text.replace(/\s/g, '')).act
}

export function shortCue(q) {
  const count = /([两二三四五六几仨俩1-6])个?字/.exec(q)?.[1]
  if (count) {
    if (/[两二俩2]/.test(count)) return '看球。'
    if (/[四4]/.test(count)) return /高压|高球/.test(q) ? '先找位置。' : '看清来球。'
    if (/[五5]/.test(count)) return '盯住这一球。'
    if (/[六6]/.test(count)) return '看清球再出手。'
    return /上网|网前/.test(q) ? '先站稳。' : '看准球。'
  }
  if (/提醒.{0,5}转肩/.test(q)) return '看球，转肩。'
  if (/上网|网前/.test(q) && /停|脚|步/.test(q)) return '对手碰球，脚下停稳。'
  if (courtWords(q).includes('挥拍没完成')) return '放松，挥完这一拍。'
  if (serveReturn.test(q)) return upset(q) ? '放下上一分，看清这一发。' : '看清来球，先接好这一拍。'
  if (/双误|[一二]发|发球/.test(q)) return '呼口气，按自己的节奏发。'
  if (/截击/.test(q)) return '拍子留在身前，轻轻挡。'
  if (/短球|放小球/.test(q)) return '先跑到位，再碰球。'
  if (/高压|高吊|高球/.test(q)) return '先找好位置，再出手。'
  return '呼口气，只看眼前这一球。'
}

/**
 * A pause belongs to this utterance or an adjacent clarification, never to the profile.
 * A request to be heard is not a note, a rating, or a report of injury.
 * @param {string} text
 * @param {string} [previous]
 * @param {string} [visit] A chat-only receipt, not a stored practice.
 * @returns {{text: string, options: string[], safety?: true, acknowledged?: true} | null}
 */
export function beforeDrill(text, previous, visit) {
  const stop = safety(text)
  if (stop || !text) return stop
  if (noRetention(text)) return { text: noRetentionReply, options: [], acknowledged: true }
  if (quiet(text) || decline.test(text)) return null
  const q = text.replace(/\s/g, '')
  const answer = q.replace(/[，。！？,!?]+$/, '')
  const vague = shortYes.test(answer) || /^(?:好[啊吧的]?|可能吧?|还?不确定|说不清|不太清楚|不知道)$/.test(answer)
  let reply
  const stopped = previous === stopText || previous === notebookStop
  if (stopped || previous === movementQuestion || previous === checkMovement) {
    const restricted = /^(?:(?:平时|平常|日常|不打球时?|走路时?)(?:也|还|都)?(?:会|有点|受限|是这样|是一样|一样|这样|费劲|困难)|(?:两个|两种|两边)?都(?:受限|有|会|很难|一样))/.test(answer)
    if (restricted || (previous === checkMovement && shortYes.test(answer))) return stopPractice()
    if (visit || vague || /^(?:那|我|现在|还|接下来|该|能|要|应该|可以|继续){0,6}(?:怎么练|怎么办|练什么|练(?:网前)?(?:球|[正反]手|[单双]反|[一二]发|发球|接发|截击|放小球)?(?:吗|行吗|呢))$/.test(answer))
      return stopped ? stopPractice() : { text: checkMovement, options: [], acknowledged: true }
    if (!asksForHelp.test(q) && /^(?:平时|平常|现在|日常|身体|腰|已经|我){0,4}(?:没事|没问题|没有|不会|不受限|不疼|不痛|活动正常|只在)/.test(answer))
      return { text: '知道了。想继续聊技术的话，告诉我是哪一拍。', options: [], acknowledged: true }
  }
  if (signsOff(q)) return { text: '好，回头聊。', options: [], acknowledged: true }
  const { act, progress, draft, inferredCue } = speech(q)
  if (act === 'share') {
    reply = progress ?? '听得出来你挺开心的。'
    if (/我俩|两个人|大家/.test(q) && /笑/.test(q) && !/[。！].+[。！]/.test(reply)) reply += '能一起笑出来，这球就很难忘。'
  } else if (act === 'listen')
    reply = listen + (acknowledge(q) || '想说多少都行。')
  // Asking to be heard isn't resuming play; asking to practise a new shot is.
  else if (stopped && /(?:能|可以)(?:继续|再)?(?:打|练|试|接发|发球)|(?:怎么|如何|怎样|咋)练|给我.{0,4}练习/.test(q) &&
      !playerBoundary(q) && !q.split(/[，。；！？,;!?]/).some(part => {
        const state = part.replace(area, '')
        return denial.test(state) || recovered.test(state)
      })) return stopPractice()
  else if (movementPause(q))
    reply = movementQuestion
  else if (draft) return null
  else if (!asksForHelp.test(q) && /(?:脑子里|脑海里|满脑子).{0,6}(?:重播|回放|打转)|那一?[分球].{0,5}(?:挥之不去|耿耿于怀)/.test(q))
    reply = '那一球还挂在心上啊。我在听。'
  else if (!/日记|笔记|记录/.test(q) && /(?:教练|老师).{0,10}(?:说|让我|提醒|强调|建议)/.test(q) &&
    /拍面|压拍/.test(q) && /可能|好像|是不是|没听清|理解反|什么意思|每一拍/.test(q))
    reply = checkFace
  else if (previous === checkFace && (vague || /没听清|不记得|忘了/.test(q)))
    reply = '下次可以请教练在那一刻停一下，指给你看。先不猜是哪一步。'
  else if ((previous?.endsWith(askIntent) || previous?.startsWith(listen)) && (vague || (!asksForHelp.test(q) && /难受|难过|委屈|郁闷|心烦|堵心/.test(q))))
    reply = listen
  else {
    reply = visit ?? clarifyTurn(q, previous, answer, vague)
    if (!reply && act === 'cue' && !/只(?:想|要)?记|记哪|记什么|记啥/.test(q) &&
        (inferredCue || spokenCue.test(q) || /默念|心里.{0,6}[念喊]|念叨|能喊|能念|边.{1,3}边念|循环播放|冲我喊/.test(q) || (shortWords.test(q) &&
          !/以前|之前那|原来|那句/.test(q) && (!previous || !/口令/.test(q))))) reply = shortCue(q)
    if (!reply && progress) reply = progress
    if (!reply && !question.test(q) && !asksForHelp.test(q) && !explainOnly.test(q) &&
        (discouraged.test(q) || upset(q))) {
      const opening = acknowledge(q)
      if (opening) reply = embarrassed(playerWords(q)) ? opening : opening + askIntent
    }
  }
  return reply ? { text: reply, options: [], acknowledged: true } : null
}

// A request to check what was said, not a request to diagnose or practise.
export function recalledServe(text) {
  if (!/[一二]发/.test(text)) return
  const q = text.replace(/\s/g, '')
  const serves = q.match(/[一二]发/g)
  if (serves?.length === 1 && /刚才?.{0,5}[说提讲]|前面.{0,5}[说提讲]|记得|来着/.test(q) &&
      /[？?]|还是|哪|怎么丢|吗|来着|记不记得/.test(q) && !asksForHelp.test(q.replace(/怎么丢/g, '')) &&
      /下网|挂网|没过网|出界|长了|打长|发长|底线|侧线|落[点在哪]|怎么丢/.test(q) &&
      !serveReturn.test(q) && !/练|下一|为什么|原因|日记|笔记|记录|如果|假如|对手|对方|搭档|[他她]|有人|别人/.test(q))
    return serves[0]
}

function serveResult(serve, question, prior) {
  const unknown = `只看上一句，还不能确定那次${serve}的落点。`
  if (!prior || quiet(prior) || decline.test(prior) || beforeDrill(prior) || playerBoundary(prior) ||
      serveReturn.test(prior) || /搭档|朋友|球友|队友|对手|对方|[他她]|教练|如果|假如|猜|好像|可能|没说|不是|差点|险些|担心|[？?]/.test(prior) ||
      multipleSets(prior) || multipleSets(question)) return unknown
  const set = practiceTags(question).find(isSet)
  if (set && set !== practiceTags(prior).find(isSet)) return unknown
  const game = /(?:第[一二三四五六七八九十\d]+|[上这]一?|首)局/g
  const games = prior.match(game) ?? []
  if (games.length > 1 || (question.match(game) ?? []).some(g => g !== games[0])) return unknown
  // Stop at the next serve. Neither the other serve nor the assistant's guess is evidence.
  const parts = prior.replace(/\s/g, '').split(serve)
  if (parts.length !== 2) return unknown
  const detail = parts[1].split(/[一二]发|[。；;！!]|接发|回球|[正反]手|(?:下|第)[一二三四五六七八九十\d]*[拍球板]/)[0]
  if (/不|忘|没(?!进|过网)|说错|记错|还是|进了/.test(detail)) return unknown
  const outcomes = [
    [/下网|挂网|没过网/, '下网了'],
    [/发长|打长|长了|过了?(?:底线|发球线)|出了?底线/, '发长了'],
    [/(?:出了?|偏出)[左右]?[侧边]线/, '出了侧线'],
  ].filter(([pattern]) => pattern.test(detail))
  return outcomes.length === 1 ? `你刚才说的是${serve}${outcomes[0][1]}。` : unknown
}

// Check the actual previous bubble, including on-device asides that never enter model history.
export function chatPause(history, text, index = history.length) {
  const previous = history[index - 1]
  const visit = text && turnCheckIn(history.slice(Math.max(0, index - 2), index), text)
  const pause = beforeDrill(text, previous?.role === 'assistant' ? previous.text : undefined, visit)
  if (pause || !text || quiet(text) || decline.test(text)) return pause
  const boundary = playerBoundary(text)
  const serve = !boundary && recalledServe(text)
  if (!serve && boundary !== 'speaker') return null
  const prior = history[index - 2]
  const context = previous?.role === 'assistant' && !previous.privateRead && prior?.role === 'user' ? prior.text : ''
  const reply = serve ? serveResult(serve, text, previous?.acknowledged || previous?.onDevice || previous?.safety ? '' : context)
    : speakerReply(text, context)
  return { text: reply, options: [], acknowledged: /** @type {const} */ (true) }
}

const middleVisit = '这回中间球过来时，还有你俩都让过去的时候吗？'
const serveVisit = '今天二发的成功率跟平时比，有变化吗？'
const trialVisit = '跟平时比，今天打起来有什么不同？'
const endVisit = '嗯，听到了。今天先到这儿。'

// A spoken check-in lasts one exchange. Only the player's request can open it.
export function turnCheckIn(history, text) {
  const q = text.replace(/\s/g, '')
  const noQuestion = /(?:先不|今天不|不想|别|不要|不用|不必|不需要|不再|请勿)(?:你|再|被|追){0,3}(?:问|聊|回访|跟进|提醒)|(?:只|就)(?:是|想|来){0,3}(?:报个?到|冒个?泡|打个?招呼)/
  const cancel = /(?:^|[，。；！,;!])(?:请|还是|我|先){0,3}取消(?:.{0,4}(?:约定|回访|跟进|提醒|追问))?[了吧]?(?:[，。；！,;!]|$)/
  const later = /等我|到时|下场后|回来(?:后|时|再)|[打练试做发]完(?![^，。；,;问]{0,6}了)/
  function reserved(s) {
    let speaker = s.replace(/我[和跟](?:搭档|队友|球友)(?:(?:说好|约好)(?=.{0,40}[跟和]你)|(?=都|一起))/, '')
    // In “把他压到底线，等我用过…”, the opponent isn't the speaker.
    if (/等我(?:真的?|自己)?[用试]过/.test(s)) speaker = speaker.replace(/[把将](?:[他她]|对手)(?=[压逼调拉])/g, '')
    return /[他她]|搭档|朋友|队友|对手|别人|球友|教练|老师|孩子|听说|转述|[“「"]/.test(speaker) ||
      /如果|假如|假设|要是|万一|比如|不是|没让|[?？]|要不要|该不该|能不能|帮我|给我|推荐|安排/.test(s) ||
      quiet(s) || decline.test(s) || noRetention(s) || safety(s) || limitedMovement.test(s) || playerBoundary(s)
  }
  function agreement(s) {
    if (!/问|聊|核|报个?到|冒个?泡|打个?招呼/.test(s) || /(?:刚|已经)[打练试发]完|已经?(?:回答|说过|问过)/.test(s)) return
    const start = later.exec(s)
    if (!start || !/[打练试做发]完|[用试]过|用上|下场/.test(s) || reserved(s) ||
        asksForHelp.test(s.replace(/[想要]练|(?:效果|感觉)怎么样/g, ''))) return
    const request = s.slice(start.index)
    if (cancel.test(s) || /(?:别|不要|不用|不想|不必|不需要|请勿|没说)(?:你|再|在|我){0,3}$/.test(s.slice(0, start.index))) return 'cancel'
    if (noQuestion.test(request)) return 'end'
    if (/问我(?:[一1](?:句|下|个问题)|效果|感觉|有没有用)|再聊聊?(?:效果|感觉|结果)|[跟和]你核.{0,12}(?:会不会|有没有|是否)/.test(request))
      return 'ask'
  }
  const now = agreement(q)
  if (now === 'cancel') return '好，不再追问了。'
  if (now === 'end') return '好，练完回来打个招呼就行，不问效果。'
  if (now) return '好，练完回到这里说一声，我只问一句。'

  const last = history.at(-1)
  if (last?.role !== 'assistant' || history.at(-2)?.role !== 'user') return
  // A brief answer closes our own question without rating an older exercise.
  const answering = last.acknowledged && [middleVisit, serveVisit, trialVisit].includes(last.text)
  const feedback = answering && practiceFeedback(q, true)
  if (feedback) return feedback === '有帮助' ? '不错，这次找到了对你有用的办法。' : endVisit
  const prior = history.at(-2).text.replace(/\s/g, '')
  const visit = answering ? 'answer' : agreement(prior)
  if (!visit || visit === 'cancel' || reserved(q) || asksForHelp.test(q) ||
      /什么|换个|换一|吗|呢|笔记|日记|记录|复盘|打算|准备去|明天|下次/.test(q.replace(/没(?:有)?什么/g, ''))) return
  const progress = beforeDrill(q)?.text
  if (progress && progress !== progressLine(q)) return
  // “接二发” is a return, not also a serve. Keep the number for the situation check.
  const shot = s => s.replace(new RegExp(serveReturn.source + '球?', 'g'), '接发')
  const source = shot(answering ? prior + last.text : prior), report = shot(q)
  const subjects = [/接发/, /[一二]发|发球|双误/, /抛球/, /截[击球]/, /放小球|放短/, /挑高/, /高压/,
    /双打|中间球|中路/, /单打/, /正[手拍]/, /反[手拍]|[单双]反/, /步法|脚步/]
  if (subjects.some(re => re.test(report) && !re.test(source)) || differentSituation(practiceTags(prior), practiceTags(q))) return
  if (cancel.test(q) || noQuestion.test(q)) return '好，今天就到这儿。'
  if (/没(?:有)?(?:空|机会|时间|来得及)?(?:试|练|做|用[上过])|没(?:有)?(?:机会|(?:碰上|遇到)?(?:中间球|中路球))/.test(q))
    return '那就先不下结论，等有机会试了再说。'
  const middle = answering ? last.text === middleVisit : /中间球|中路/.test(prior) && /(?:都|一起|一块儿?)让/.test(prior)
  if (middle && /(?:没再|不再).{0,8}让/.test(q)) return '这回你俩没再互相让球了。'
  const score = /(?:进了?|中)[一二三四五六七八九十\d]|成功率.{0,6}(?:[高低升降]|没变|一样)/.test(q)
  const outcome = progress || score || (middle && /让/.test(q)) ||
    /有用|没用|帮助|效果|管用|不确定|变化|改善|感觉|多了|好一?些|稳了|不稳|顺了|下网|双误|进了|没进|没变/.test(q)
  if (answering) return outcome || /^(?:这次|这回|今天)?(?:有|没有?|差不多|不知道|说不清|不想说)了?[。！!]*$/.test(q) ? progress ?? endVisit : undefined
  const tried = /[试练做用](?:了|过|完|上)|发完/.test(q) || (score && source.includes('二发') && report.includes('二发'))
  if (!tried && (/[用试]过/.test(prior) || !/打完|回来[了啦]|刚下场|下场了|报个?到/.test(q))) return
  if (visit === 'end') return '辛苦了，今天就到这儿。'
  if (outcome) return progress ?? endVisit

  // Only ask on a bare report. Other details may already answer the question.
  if (subjects.some(re => re.test(source)) && !subjects.some(re => re.test(report)) && !/[这那][一1]?[招组筐]/.test(q)) return
  const detail = subjects.reduce((s, re) => s.replace(re, ''), report)
    .replace(/今天|这回|这次|刚刚?|已经?|[这那][一1]?[招组筐]|好?[几一两三四五六七八九十\d]+[次回遍组球]/g, '')
    .replace(/[试练做用](?:了|过|完|上)|[发打]完|回来|下场|报个?到|[我了啦，。！,;!；]/g, '')
  if (detail && !(middle && /^(?:俩|[和跟](?:搭档|队友|球友))?都?(?:记得)?喊$/.test(detail))) return
  if (middle) return middleVisit
  if (source.includes('二发')) return serveVisit
  return trialVisit
}

const sides = /^(?:两边|两侧|正反手|正手[和与、跟]?反手|反手[和与、跟]?正手)(?:都|均)/
const correction = /^(?:不太对|(?:本来就)?不对|错了|你?(?:猜|判断|说)错了?|(?:猜想|判断)不对|不是这样|[和跟]我的情况不符|不符合我的情况|不准确|不适用|不适合我?|不合适)$/
const ineffective = /^(?:没(?:有)?(?:什么)?(?:帮助|效果)|无效|不管用|没用)了?$/
// “没用，平时对拉有用，比赛才没用” isn't a rating of the whole drill.
const partialBenefit = /(?:平时|平常|对拉|练习|训练|比赛|第.盘|抢七|但是?|不过|可是|反而)[^，。；！？,;!?没不]{0,12}(?:有用|有效|有帮助|管用)[了的啊呀]?(?=[，,。；;！!\s]|但|不过|可是|$)/

// Match the player's own response to this suggestion, not a substring of a
// question, a different exercise, “不是没帮助”, “没用过” or “没用力”.
function reaction(text, afterDrill = false) {
  if (safety(text) || quiet(text)) return
  const input = text.trim().replace(/[，,。；;！!]+$/, '')
  const response = input
    .replace(/^(?:上次|刚才)?我?(?:试|练|做)(?:了|过了?)(?:好几(?:遍|次|组))?[，,。\s]*/, '')
    .replace(/^我觉得[，,\s]*/, '')
    .replace(/^(?:你说的|你?这[条组句个招]|刚才[这那][个条组]|刚才的|上个)(?:猜想|判断|练法|练习|方法|建议|口令)?[，,\s]*/, '')
    .replace(/^对我(?:来说)?[，,\s]*/, '')
  const [word, detail, extra] = response.replace(sides, '').split(/[，,。；;！!\s]+/, 3)
  let value
  if (correction.test(word)) value = '纠正'
  else if (/^(?:暂时不适用|暂时不适合我?|现在不适用|已经变了)$/.test(word)) value = '暂时停用'
  else if (ineffective.test(word) && !partialBenefit.test(response)) value = '没帮助'
  else if (afterDrill || input.startsWith('刚才这个练习')) {
    // “还不确定” can be a clarification option rather than a rating.
    if (/^(?:很?有帮助|确实有效|很管用)$/.test(word)) value = '有帮助'
    else if (word === '还不确定') value = word
    else if (/^我?还?没(?:有)?(?:做|试|练)过?$/.test(word)) value = '没做'
  }
  // The correction button prefills “和我的情况不符。”; the player can then add a scope.
  if (value === '纠正' && detail && sides.test(detail) && correction.test(detail.replace(sides, '')))
    return { value, detail: extra, both: true }
  if (value) return { value, detail, both: sides.test(response) }
}

// A new observation after a refusal still needs an answer, not just a receipt.
/** @param {string} text */
export function practiceFeedback(text, afterDrill = false) {
  const result = reaction(text, afterDrill)
  return result?.detail ? undefined : result?.value
}

export const pauseTip = '这组先放下。等条件合适，再看看它是不是适合你。'

/** @param {string} question */
export function feedbackTip(question, afterDrill = false) {
  switch (practiceFeedback(question, afterDrill)) {
    case '有帮助': return '下次用相近的球速再试，看看这个感觉还在不在。'
    case '没帮助': return '这个练法先放下。刚才最不顺的是哪一步？'
    case '还不确定': return '不用急着下结论，下次还看这一点。'
    case '没做': return '没关系，等有机会试过再聊感受。'
    case '暂时停用': return pauseTip
    case '纠正': return '先放下刚才的建议。能说说你实际看到的情况吗？'
  }
}

// An explanation of a spoken reaction must not imply that it has been saved.
export function feedbackReason(result) {
  switch (result) {
    case '没帮助': return '这次没帮上忙，再照做一遍未必有用。先看看卡在哪一步，别的场合还可以分开看。'
    case '有帮助': return '你这次觉得有用。下次接相似的球再试，才好判断换一天还管不管用。'
    case '没做': return '还没试过，就没法判断这组适不适合你。'
    case '还不确定': return '感觉还不清楚，先只看一个变化，比一下改好几处更容易判断。'
    case '暂时停用': return '这次条件不合适，不等于以后都不适合。'
    default: return '你说刚才的判断不对，我就不再拿它当作练习的依据。'
  }
}

// A correction with additional detail can rule a drill out in this chat,
// but only an unambiguous standalone reaction can be offered for saving.
export function practiceObjection(text) {
  const value = reaction(text)?.value
  if (value === '纠正' || value === '暂时停用' || value === '没帮助') return value
}
export const declinesPractice = text => !!practiceObjection(text)

export const bothSides = (text) => reaction(text, true)?.both === true

export function rejectsLatePrep(text) {
  if (/(?:^|[，,。；;！!\s])我?(?:不是|并非)(?:转肩|引拍|拉拍|准备)(?:太|得太?)?[晚迟慢]了?(?:[，,。；;！!]|$)/.test(text)) return true
  return !/[?？]|是不是|如果|假如|并非|不是没|不确定|吗/.test(text) &&
    /(?:^|[，,。；;！!\s])我?(?:其实|一直都?|明明)?(?:不是准备(?:太?[晚慢迟]|的?问题)|准备得?(?:不晚|够早|很早)|很早就准备)/.test(text)
}

export function feedbackFor(text, previous) {
  const result = reaction(text, !!previous?.lesson || previous?.reference?.practice)
  if (result?.value === '纠正') return { rejected: true }
  if (result?.value === '暂时停用') return { paused: true }
  if (result?.value === '没帮助' || (result && !result.detail)) return { result: result.value }
  if (['early', 'bhReady'].includes(previous?.lesson?.id) && !quiet(text) && !safety(text) && rejectsLatePrep(text))
    return { rejected: true }
}

// A dated undo clears earlier objections, not a new one on a later day. A legacy undated undo still wins.
export function acceptsCorrection(turn, follow) {
  return turn.rejected === undefined ||
    (turn.rejected === false && !!turn.correctedOn && follow.date > turn.correctedOn)
}
