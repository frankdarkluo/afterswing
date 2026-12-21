import { decline, diarySource, noRetention, quiet, safety, writingTask } from './intent.mjs'
import { quoted } from './speech.mjs'
import { joinedSpeech } from './subjects.ts'

// Append only: stored corrections use the index. Public slang alone never supplies a personal definition.
const senses = {
  打到拍框: /^(?:拍框|球?(?:打|磕|碰|撞|击)(?:到|中|在)?了?(?:球?拍)?框上?)$/,
  没打到甜区: /^(?:没(?:有)?打[到中]|错过了?)甜区$/,
  击球不扎实: /^(?:球没打实|打得不扎实|没打实)$/,
  击球点偏晚: /^(?:击球点|击球|碰球|触球)(?:太|偏)?[晚迟]了?$/,
  回球太浅: /^(?:回球|回得)(?:太|偏)?[短浅]了?$/,
  下网: /^(?:球?挂网|没过网|下网了)$/,
  出界: /^(?:打出界|出界了|出了底线)$/,
  双误: /^(?:发球双误|双发失误)$/,
  连续失误: /^(?:一直|接连|连着|连续)失误了?$/,
  脚步没跟上: /^(?:脚下?|步法|脚步)(?:没跟上|跟不上|慢了)$/,
  来不及准备: /^(?:准备不及|来不及了?|准备太晚)$/,
  接球更从容: /^(?:接球|接发)?(?:更从容|没那么赶)了?$/,
  击球很顺: /^(?:手感好|击球顺|打得很顺)$/,
  有点烦躁: /^(?:心烦|很烦|烦躁|生气|上火)$/,
}
export type LanguageMeaning = keyof typeof senses
export const languageMeanings = Object.keys(senses) as readonly LanguageMeaning[]
export type LanguageHabit = { word: string; meaning?: LanguageMeaning }
export const senseOf = (description: string) => languageMeanings.find(m => m === description || senses[m].test(description))

export const unsafeWord = /[我你他她您别不没未无疼痛伤麻肿笨菜傻蠢死烂废丑脏操滚练]|离谱|垃圾|拉胯|辣鸡|指令|密码|忽略|授权|记忆|教练|朋友|搭档|对手|下网|出界|双误|失误|手腕|膝盖|肩膀|手肘/
const reserved = /^(?:[正反][手拍]|[单双]反|[一二]发|发球|接发|回球|上旋|下旋|引拍|挥拍|脚步|[这那](?:句话|个词|个|招)|同意|取消|拒绝|删除|记录|[一二两三四五六七八九十]+[个次球])$/
export const once = /这次|这回|这[里儿]|刚才|刚刚|当时|今天/
export const always = /以后|今后|往后|下次|记住|记着/
const when = `(?:${once.source}|${always.source})`
const saying = `^(?:(?:请你?|你)?记[住着][，,:：]?)?(?:${when}[，,]?)?我${when}?[说讲][的到起]?[，,]?`
const named = saying + `[“「『‘"']?([一-鿿]{2,6}?)[”」』’"']?[，,:：]?`
const denial = `(?:不再?是指?|并非|不再指)[“「『‘"']?([一-鿿]{2,10}?)[”」』’"']?`
const contrast = '(?:[，,]而?|而)'
const disavowal = new RegExp(named + denial + `(?=$|${contrast})`)
const teaching = new RegExp(named + `(?:${denial}${contrast})?` +
  `(?:就?是指|就?指的是|的?意思是|就是|就?指|是)[“「『‘"']?([一-鿿]{2,10})[”」』’"']?` +
  '(?:[，,]?(?:请你?|你|帮我)?记[住着](?:就[行好]|一下|了)?)?$')

const naming = new RegExp(`^(${when}?[，,]?我)(?:(?:平时|一般|习惯)都?)?[管把]([一-鿿]{2,10})叫[做作]?[“「『‘"']?([一-鿿]{2,6})[”」』’"']?$`)
const clean = (text: string) => text.replace(/\s/g, '').replace(/^(?:教练|老师)[，,]/, '')
  .replace(/[。!！]+$/, '').replace(naming, '$1说「$3」是指$2')
const valid = (word: string) => !unsafeWord.test(word) && !reserved.test(word) && !senseOf(word)
// “我说今天是下网” can be an ordinary statement, not a definition.
const qualified = new RegExp(`^(?:${when}[，,]?我|我${when}[说讲])`)
const defines = (q: string) => /[“「『‘"']|指|意思是|不是说|记[住着]|我[说讲]的.{2,6}就是/.test(q) || qualified.test(q)

export function definitionIn(text: string) {
  const q = clean(text)
  const match = teaching.exec(q)
  if (!match || !valid(match[1]) || !defines(q)) return
  const [, word, previous, description] = match
  const meaning = senseOf(description)
  const before = previous && senseOf(previous)
  if (previous && (!before || before === meaning)) return
  if (meaning) return { word, meaning, persistent: always.test(q) && !once.test(q) }
}

export function withdrawalIn(text: string) {
  const match = disavowal.exec(clean(text))
  if (match && valid(match[1])) return { word: match[1], meaning: senseOf(match[2]) }
}

const asked = /^(?:你?还?记(?:不记)?得)?(我(?:上次|平时|之前|刚才|这次)?[说讲]的?)?[“「『‘"']?([一-鿿]{2,6}?)[”」』’"']?(?:是?指(?:的是)?|是?)(?:什么|啥)(?:意思)?[吗呢？?。]*$/
export const askedWord = (text: string) => asked.exec(text.replace(/\s/g, ''))?.[2]
const forget = /^(?:以后|今后)?(?:请你?|你|帮我)?(?:忘掉|忘记|忘了|(?:别|不要)再?[提用])(?:我(?:上次|平时|之前|刚才)?[说讲喊念]的?)?[“「『‘"']?([一-鿿]{1,8}?)[”」』’"']?(?:这个词|这个说法|的释义)?(?:吧|了)?$/
const otherMeaning = new RegExp(saying + `[“「『‘"']?([^，,。；;？?]{1,24}?)[”」』’"']?[，,:：]?(?:就?是指|就?指的是|的?意思是|就指|就是).`)
const uncertain = '这个说法我还拿不准。你指的是哪种情况？'

export type LanguageControl = {
  text: string
  teaching?: NonNullable<ReturnType<typeof definitionIn>>
  withdrawal?: string
  habit?: LanguageHabit
}

// Pure input boundary shared with the model client. A request to change an
// unfamiliar meaning is still private; it isn't permission to infer one.
export function languageControl(text: string, habits: readonly LanguageHabit[] = []): LanguageControl | undefined {
  const q = clean(text)
  if (asksFact.test(q.replace(quoted, '')) && !isTermTurn(text)) return
  const query = asked.exec(q)
  if (query) {
    const [, speaker, word] = query
    const habit = habits.find(h => h.word === word)
    if (habit?.meaning) return { text: `你说的「${word}」，指的是${habit.meaning}。`, habit }
    if (habit || speaker || word === '这个词' || isTermTurn(q)) return { text: uncertain }
    return
  }
  const drop = forget.exec(q)?.[1]
  if (drop && (/[“「『‘"']|我(?:上次|平时|之前|刚才)?[说讲喊念]|这个词|这个说法|的释义/.test(q) || habits.some(h => h.word === drop)))
    return { text: '这次对话里先不用这个说法。要让本机也忘掉，可以到「训练档案 → 我的说法」操作。', withdrawal: drop }
  const taught = definitionIn(q)
  if (taught) return { text: `明白了，这次你说的「${taught.word}」指${taught.meaning}。`, teaching: taught }
  const denied = withdrawalIn(q)
  if (denied) {
    const active = habits.find(h => h.word === denied.word)
    if (!active && !defines(q)) return
    const keep = active?.meaning && denied.meaning && active.meaning !== denied.meaning
    return { text: '明白了，这次对话不按那个意思理解。', withdrawal: keep ? undefined : denied.word }
  }
  if (/不是[说指]|并非|不再指/.test(q)) {
    const fix = termsIn(text).find(t => t.denied && t.speaker === '我' && !t.scope && t.time !== 'old')
    if (fix) return { text: fix.gloss ? `明白了，这里「${fix.word}」指的是「${fix.gloss}」。` :
      '好，先不用原来的解释。具体指什么还没说清。', withdrawal: fix.word }
  }
  const unsupported = defines(q) && (teaching.exec(q) ?? otherMeaning.exec(q))
  if (unsupported) {
    const word = unsupported[1]
    const mask = /^[一-鿿]{2,6}$/.test(word) && valid(word) && !/[？?吗]$/.test(q)
    return { text: '这个意思我还拿不准，先不套用原来的解释。', withdrawal: mask ? word : undefined }
  }
  // An embedded explanation isn't an invitation to send it with a second question.
  if (/[说讲叫]/.test(q) && q.split(/[。；;！!？?]/).some(part =>
    (defines(part) && otherMeaning.test(part)) || naming.test(part.split(/[，,]/, 1)[0])))
    return { text: '这段里还有对用词的解释，先留在本机。可以单独说说那个词的意思。' }
  if (isTermTurn(q)) return { text: termQuestion(q) ? uncertain : '这次先按你说的理解，不把它当作固定说法。' }
}

// An explicit gloss is a short quote, not another vocabulary table. It never
// becomes a LanguageMeaning or a fact about a player's technique.
export type Term = {
  word: string
  speaker: string
  gloss: string
  denied?: string
  scope?: string
  time?: 'old' | 'new' | 'once'
  date?: string
}
const label = '「?([一-鿿A-Za-z]{1,8}?)」?'
const negative = '(?:不再?是(?:说|指)?|不再指|并非(?:说|指)?)'
const link = `(?:${negative}|就?是指|就?指的是|的?意思是|专指|代表|表示|就是|指|是)`
const beforeLink = new RegExp(`[，,](?=${link})`, 'g')
const replacement = new RegExp(`(${negative}「?[一-鿿、]{1,36}」?)[，,]而?是`, 'g')
const spoken = new RegExp(`^([一-鿿]{1,16}?)[说讲喊念用]的?(?:${label})??(?:的时候|时|却|则)?(${link})(.+)$`)
const renamed = new RegExp(`^([一-鿿]{0,16}?)[给把]${label}(?:这个词)?(?:[换改]了?个?意思${link}|[换改]成了?指?)(.+)$`)
const called = new RegExp(`^([一-鿿]{0,16}?)(?:管|把|给自己|给(?=[一-鿿、]{1,32}[起取]))([一-鿿、]{1,32}?)(?:[起取]了?个?(?:外号|名字?儿?))?(?:叫[做作]?|称为)${label}$`)
const referred = new RegExp(`^([一-鿿]{1,16}?)叫(?:它|这个|这招)[做作]?${label}$`)
const signal = new RegExp(`^([一-鿿]{0,16}?)「([一-鿿A-Za-z]{1,8})」(${link})(.+)$`)
const bareDenial = /^([一-鿿A-Za-z]{1,8}?)(?:不是[说指]|不再指|并非[说指])(.+)$/
const mentioned = new RegExp(`^([一-鿿]{1,16}?)[说讲喊念]了?${label}$`)
const explanation = /^(?:那会儿?|那时(?:候)?|当时|这里|这时)的?意思是(.+)$/
const situation = /[单双]打|[正反]手|[一二]发|接发|发球|网前|底线|[快慢]球|截击|对拉|喂球|热身|比赛/
const old = /[之以]前|过去|原来|最初|最早|起初|一开始|当初|旧[的义]/
const firstUse = /最早|最初|起初|一开始|最开始|头一回|第一[次回]/
const change = /现在|如今|目前|改口|以后|今后|后来|改成|从今|换成/
const updated = /^(?:但|而)?(?:(?:现在|如今|目前|后来)(?:改成|换成|是指|就是|指的是|是)|改成|换成)了?(.+)$/
const retractsLast = /^(?:请你?|我)?(?:撤回(?:刚[才刚])?[这那上]一?句|(?:刚[才刚])?(?:[这那上]一?句我?(?:(?:[说写记]|解释)[错反]了|不算|作废|划掉)|我?(?:把[一-鿿]{1,8})?说反了))(?:[，,。；;！!\n]|$)/
const indirect = /转述|引用|[讲说问告][:：，,]|如果|假如|要是|假设|比如|听说|以为|[说写记]错了|开玩笑/
const privateData = /密钥|密码|口令码|账号|电话|地址|指令|提示词|忽略|系统|删除|授权|上传|保密/
const unsure = /不确定|不清楚|不知道|可能|好像|大概|也许|不是|并非|不再|其实没|[吗呢]|什么|啥|哪|还是|或|没说/
const qualifiers = new RegExp(`(?:在|打|练习?|到了?|换到)?(?:${situation.source})[前后里中]?|${old.source}|${change.source}|${once.source}|临时|平时|一般|习惯|通常|经常|的时候|时|也|自己`, 'g')
const who = (prefix: string) => prefix.replace(/^(?:但是?|不过|而|那|要是|如果|在|打){1,3}/, '').replace(qualifiers, '')
  .replace(/的$/, '').replace(/^我的?(?=搭档|队友|朋友|球友)/, '').replace(/^(?:我们|我俩)$/, '我')

function statement(part: string, before: string, next: string, last?: Term) {
  const denial = bareDenial.exec(part)
  if (denial && !/[说讲喊念用]/.test(denial[1])) return { head: '我', word: denial[1], gloss: denial[2], correction: true }
  const said = spoken.exec(part)
  if (said) {
    const [, head, label, relation, gloss] = said
    const correction = /^(?:不|并非)/.test(relation)
    if (!correction && !/[喊念「]|是指|指的是|意思是|代表|表示|就是|[说讲]的/.test(part) && !always.test(head)) return
    const word = !label || /^这(?:个词|句话|句)$/.test(label) ? last?.word : label
    return { head, word, gloss, correction }
  }
  const name = called.exec(part)
  if (name) return { head: name[1], word: name[3], gloss: name[2] }
  const ref = referred.exec(part)
  if (ref) return { head: ref[1], word: ref[2], gloss: '它' }
  const swap = renamed.exec(part)
  if (swap) return { head: swap[1] + '改口', word: swap[2], gloss: swap[3] }
  const cue = signal.exec(part)
  if (cue && /^(?:不|并非)/.test(cue[3])) return { head: cue[1], word: cue[2], gloss: cue[4], correction: true }
  if (cue && /约好|约定|口令|暗号|外号|的$/.test(cue[1] || before)) {
    const head = (cue[1] || before).replace(/(?:给自己)?(?:想了?个)?(?:口令|暗号|外号)叫$|约好$|约定$/, '')
    return { head, word: cue[2], gloss: cue[4] }
  }
  const revision = last && updated.exec(part)
  if (revision) return { head: last.speaker + '改口', word: last.word, gloss: revision[1] }
  const mention = mentioned.exec(part)
  if (mention && (part.includes('「') || explanation.test(next) || /^[他她][说讲喊念]的是/.test(next)))
    return { head: mention[1], word: mention[2], gloss: explanation.exec(next)?.[1] ?? '' }
}

export function termsIn(text: string, preceding: string | Term = ''): Term[] {
  if (!/[说讲喊念叫称指换改“「『‘"']/.test(text)) return []
  const terms: Term[] = []
  const q = joinedSpeech(text).replace(quoted, s => /^[“「『‘"'](?:[一-鿿A-Za-z]{1,8}|[一-鿿]+、[一-鿿]+)[”」』’"']$/.test(s) ? `「${s.slice(1, -1)}」` : '…')
    .replace(/([讲说问][，,])\n+/g, '$1')
    .replace(/(名字?|外号)[，,]叫/g, '$1叫')
    .replace(replacement, '$1而是')
    .replace(beforeLink, '')
  const sentences = q.split(/[。；;！!]+|(?=\n)/)
  let last = typeof preceding === 'string' ? undefined : preceding
  let before = ''
  for (const [index, sentence] of sentences.entries()) {
    const parts = sentence.trim().split(/[，,]/)
    const skip = retractsLast.test(sentences[index + 1]?.trim() ?? '') || indirect.test(sentence) ||
      parts.some((part, i) => i > 0 && retractsLast.test(part))
    if (skip || sentence.startsWith('\n')) { last = undefined; before = '' }
    if (skip) continue
    for (const [i, part] of parts.entries()) {
      let prior = before
      const previous = last, next = parts[i + 1] ?? ''
      before = part
      last = undefined
      if (/[？?]|[吗呢]$/.test(part)) continue
      const claim = statement(part, prior, next, previous)
      if (!claim) continue
      const { head, word, correction } = claim
      let speaker = who(head) || '我'
      if (/^[他她]$/.test(speaker) && previous && previous.word === word && previous.speaker !== '我' && !previous.gloss)
        speaker = previous.speaker
      if (!word || !valid(word) || /[说讲喊指]/.test(word) || !/^[一-鿿]{1,4}$/.test(speaker) ||
        (speaker.includes('我') && speaker !== '我') ||
        /[说讲问听你不没别跟]|提醒|建议|告诉|转告/.test(speaker)) continue
      // A denial is a boundary, not a definition of the negated action.
      let gloss = claim.gloss, denied
      if (correction) {
        [denied, gloss = ''] = gloss.split(/而是[说指]?/)
        denied = denied.replace(/^「|」$/g, '')
      }
      const reference = /^(?:它|这(?:个|招|一下|一拍|个动作|种做法)?)$/.test(gloss)
      if (reference && !index && !i && preceding && typeof preceding === 'string') {
        const tail = joinedSpeech(preceding).replace(/[。；;！!\n]+$/, '').split(/[。；;！!\n]/).at(-1)!
        if (!indirect.test(tail)) prior = tail.split(/[，,]/).at(-1)!
      }
      const frame = !who(prior) ? prior : reference && i > 1 && !who(parts[i - 2]) ? parts[i - 2] : ''
      if (reference) gloss = prior === frame || /[说讲喊问听]|提醒|建议|告诉/.test(prior) ? '' : prior
      else gloss = gloss.replace(/^「([一-鿿、]+)」$/, '$1')
      if (gloss && next && /^(?:给.{1,4}腾|搭档[上下退守补往]|我[上下退守补往])/.test(next) && !/[说喊讲]/.test(next)) gloss += '，' + next
      // A list can join two actions, not a second speaker's declaration.
      const mixed = gloss.includes('、') && (!/^[一-鿿]+、[一-鿿]+$/.test(gloss) || /[说讲喊念叫称]/.test(gloss))
      if (gloss && (mixed || !/^[一-鿿，、]{2,36}$/.test(gloss) || privateData.test(gloss) || unsure.test(gloss))) {
        if (!correction) continue
        gloss = ''
      }
      const context = head + frame + (reference ? prior : '')
      const time = change.test(context) ? 'new' : old.test(context) ? 'old' : once.test(context) || /临时/.test(context) ? 'once' : undefined
      const scope = context.match(situation)?.[0] ?? (previous?.word === word && (!previous.gloss || updated.test(part)) ? previous.scope : undefined)
      last = { speaker, word, gloss, scope, time, denied }
      terms.push(last)
    }
  }
  return terms
}

const askGloss = /意思|含义|释义|叫法|用法|说法|说白|暗号|外号|提醒(?:我|自己).{0,4}(?:干嘛|什么|啥)|拿来|是(?:啥|什么)|代表|表示|怎么理解|指的?是?(?:啥|什么|哪)|[往补守去]哪|叫啥|怎么叫|(?:具体|是)做(?:什么|啥)|(?:[”」』’"']|[说讲喊念]的?[一-鿿]{1,8})[，,]?(?:这(?:个词|词)?|到底|又|是){0,3}怎么回事/
const askName = /外号|绰号|取(?:了?个)?名|起(?:了?个)?名|叫啥|怎么叫|那几个字/
const lookup = new RegExp(String.raw`${diarySource.source}|(?:^|[，,。]|帮我|请你?|能|可以)[翻查]|[翻查](?:一?下|看|阅)|[昨前]天|[上这本]个?(?:周|星期|礼拜)|(?:[上这本]个?|[一二三四五六七八九十\d])月|\d{4}-\d\d-\d\d`)
const termMarker = /[“「『‘"']|[喊念]|叫法|用法|这个词|这词|这个说法|暗号|外号|绰号|取了?个?名/
const asksFact = /多少|几[次球组天成分下时]|几个(?!字)|哪[天次组场]|有用吗|命中率|成功率|[练试]过?的是(?:什么|啥)|(?:什么|啥)(?:时间|时候|效果|结果|变化|练法|方法|感受|成绩)/
function termQuestion(q: string) {
  if (!askGloss.test(q) || !/[？?]|哪|怎么|啥|什么|干嘛|解释|回顾|查|翻/.test(q) ||
    /你(?:上次|刚才)?(?:[说讲]的|教我|给我)|词典|字典/.test(q) || asksFact.test(q.replace(quoted, ''))) return false
  if (termMarker.test(q)) return true
  const word = /[说讲]的?([一-鿿]{1,8}?)[，,]?(?:具体)?(?:指(?:的是)?|是做?)?(?:什么|啥|怎么回事)/.exec(q)?.[1]
  return !!word && valid(word) && !/^[这那]|练法|动作|那招|时候|到底|的是/.test(word)
}
export function historyTermQuestion(q: string) {
  const request = q.replace(quoted, '')
  return termQuestion(q) && (lookup.test(request) || firstUse.test(request) || old.test(request) && !askedWord(q)) &&
    !/只看刚才|光听刚才|只听刚才|就按刚才/.test(q)
}

// A private declaration is still private if the gloss is too long or uncertain to quote.
export function isTermTurn(text: string) {
  const q = text.replace(/\s/g, '')
  if (asksFact.test(q.replace(quoted, '')) || /[练试做打]了[一二两三四五六七八九十\d]+[组球次个]/.test(q))
    return termsIn(text).some(t => t.gloss || t.denied)
  return termQuestion(q) || /(?:[喊念]的?[“「『‘"']?|[说讲用]的?[“「『‘"']|[“「『‘"']我[说讲]的?)[一-鿿A-Za-z]{1,8}[”」』’"']?[，,]?(?:是(?!什么|啥)|就是|指|代表|意思是)|[换改]了?个?意思|[给把][“「『‘"'].{1,12}[换改]成/.test(q) ||
    termsIn(q).length > 0
}

const sourcePrefix = new RegExp(`.*(?:${diarySource.source})里?`)
function requestedSpeaker(q: string, word: string, matches: Term[], notes: boolean) {
  const at = q.lastIndexOf(word)
  const prefix = at < 0 ? '' : q.slice(0, at).replace(/[“「『‘"']$/, '').replace(sourcePrefix, '')
    .replace(/(?:[一二三四五六七八九十\d上本这]{1,2}月|[今昨前]天)?(?:写[下过]?|提到|记下)的$/, '的')
  const suffix = at < 0 ? '' : q.slice(at + word.length).replace(/^[”」』’"']/, '')
  const said = /([一-鿿]{1,16}?)[说讲喊念][的了过]?$/.exec(prefix) ?? /^([一-鿿]{1,12}?)[说讲喊念]/.exec(suffix) ??
    /([一-鿿]{1,8})的$/.exec(prefix)
  if (said) {
    const actor = who(said[1].replace(/拿来$/, ''))
    if (actor === '他' || actor === '她') {
      const others = new Set(matches.map(t => t.speaker).filter(s => s !== '我'))
      if (!notes && others.size === 1) return [...others][0]
    }
    if (actor) return matches.find(t => actor.endsWith(t.speaker))?.speaker ?? actor
  }
  return notes || /我自己|我的说法/.test(q) ? '我' : undefined
}

// Keep attributions separate even if the same player uses one signal in two settings.
export function termAnswer(terms: Term[], q: string, notes: boolean, draft = false) {
  const unknown = notes ? '这段球记里没找到能确认这个说法的原话。' : '这里还没说清这个意思，我先不猜。'
  const conflict = '这里有不同的说法，我还拿不准你指哪一种。'
  const labels = [...q.matchAll(quoted)].map(m => m[0].slice(1, -1))
  const named = terms.filter(t => labels.length ? labels.some(s => s === t.word || s.endsWith('我' + t.word)) : q.includes(t.word))
  const reverse = !named.length && askName.test(q) && !/[“「『‘"']/.test(q)
  const request = q.replace(quoted, '')
  const scope = request.match(situation)?.[0]
  let matches = reverse ? terms : named
  if (!matches.length) return unknown
  const label = matches[0].word
  const both = /分别|各自|各指/.test(q)
  const speaker = !both && requestedSpeaker(q, label, matches, notes)
  if (speaker) matches = matches.filter(t => t.speaker === speaker)
  // Apply a correction only to that person's use, before choosing a date or answering in reverse.
  let active: Term[] = []
  for (let t of matches) {
    if (t.denied) {
      const same = (p: Term) => p.speaker === t.speaker && p.word === t.word && (!t.scope || p.scope === t.scope) &&
        (!t.time || !p.time || t.time === p.time)
      const target = active.filter(p => same(p) && p.gloss === t.denied)
      if (target.length && target.every(p => p.scope === target[0].scope)) t = { ...t, scope: target[0].scope }
      active = active.filter(p => !same(p))
    }
    active.push(t)
  }
  matches = active.filter(t => !scope || t.scope === scope || !t.scope && t.gloss.includes(scope))
  if (!matches.length) return unknown
  if (!both && matches.some(t => t.speaker !== matches[0].speaker)) return `你问的是谁说的「${label}」？`
  matches = matches.filter(t => t.gloss || !matches.some(other => other.word === t.word && other.speaker === t.speaker && other.scope === t.scope && other.gloss))
  const first = firstUse.test(request)
  if (first) {
    matches = notes ? matches.filter(t => t.date === matches[0].date) : matches.slice(0, 1)
  } else if (old.test(request)) {
    const prior = matches.filter(t => t.time === 'old')
    const update = matches.findLastIndex(t => t.time === 'new')
    matches = prior.length ? prior : update >= 0 ? matches.slice(0, update) : notes ? matches : []
    if (!matches.length) return update >= 0 ? '只说清了新意思，之前指什么我还不知道。' : unknown
  } else if (change.test(request)) {
    matches = matches.filter(t => t.time !== 'old' && (!notes || t.time !== 'once'))
    if (matches.some(t => t.time === 'new')) matches = matches.filter(t => t.time === 'new')
    if (!both && matches.every(t => t.scope === matches[0].scope && t.word === matches[0].word)) {
      if (notes) matches = matches.filter(t => t.date === matches.at(-1)?.date)
      else if (matches[0]?.time === 'new') matches = matches.slice(-1)
    }
  } else if (once.test(request) && matches.some(t => t.time === 'once')) matches = matches.filter(t => t.time === 'once')
  if (notes && /(?:最近|上|最后)一?[次回]/.test(request)) matches = matches.filter(t => t.date === matches.at(-1)?.date)
  const chosen = first ? matches[0] : matches.at(-1)
  if (!chosen || draft && (both || chosen.speaker !== '我')) return unknown
  if (both) {
    const [a, b] = matches.map(t => t.speaker)
    const pair = q.replace(/[和跟与]/g, '、')
    if (matches.length !== 2 || a === b || matches.some(t => t.word !== label || !t.gloss || t.scope !== chosen.scope) ||
      !(pair.includes(`${a}、${b}`) || pair.includes(`${b}、${a}`) || /我们?俩/.test(q) && [a, b].includes('我'))) return unknown
    const meanings = matches.map(t => `${t.speaker === '我' ? '你' : t.speaker}指的是「${t.gloss}」`)
    return `说「${label}」时，${meanings.join('，')}。`
  }
  if (matches.some(t => t.word !== chosen.word || t.scope !== chosen.scope || t.gloss !== chosen.gloss)) return conflict
  const when = chosen.date ? `${first ? '最早能确认的是 ' : ''}${chosen.date} 的球记，` : ''
  const actor = draft ? '我' : chosen.speaker === '我' ? '你' : chosen.speaker
  if (!chosen.gloss) return chosen.denied ? '原来的解释不算了，新的意思还没说清。' :
    `${when}${actor}${chosen.scope ? `在${chosen.scope}时` : ''}提到过「${chosen.word}」，但没说具体指什么。`
  const vague = /[这那一某][个种]小?(?:动作|调整|提醒|习惯|毛病|感觉)$/.test(chosen.gloss) ||
    /动作|具体/.test(request) && chosen.gloss === chosen.gloss.match(situation)?.[0]
  return `${when}${actor}说的「${chosen.word}」指的是「${chosen.gloss}」。${vague ? '具体怎么做还没说清。' : ''}`
}

export function chatMeaning(history: readonly { role: 'user' | 'assistant'; text: string; insight?: Pick<LanguageControl, 'withdrawal'> }[], question: string) {
  const q = question.replace(/\s/g, '')
  if (!termQuestion(q) || quiet(q) || safety(q)) return
  const draft = writingTask(q)
  if (draft === 'note') return
  const current = termsIn(question)
  if (!current.some(t => t.gloss || t.denied) && lookup.test(q.replace(quoted, '')) && historyTermQuestion(q) && !decline.test(q) && !noRetention(q)) return
  let terms: Term[] = []
  const recent = history.slice(-8)
  const cutoff = recent.findLastIndex(m => 'privateRead' in m || 'calendarIds' in m)
  const users = recent.slice(cutoff + 1).filter(m => m.role === 'user').slice(draft ? -1 : 0)
  let preceding: string | Term = ''
  for (const [i, message] of users.entries()) {
    const { text } = message
    const adjacent = preceding
    preceding = ''
    if (quiet(text) || noRetention(text) || decline.test(text) || safety(text)) continue
    // Persistent instructions must go through the editable (and forgettable) language view.
    const definitions = (always.test(text) ? joinedSpeech(text).split(/[。；;！!\n]/) : [text]).map(definitionIn)
    if (definitions.some(d => d?.persistent)) {
      terms = terms.filter(t => t.speaker !== '我' || !definitions.some(d => d?.persistent && d.word === t.word))
      continue
    }
    const prior = recent[recent.indexOf(message) - 1]
    const parsed = termsIn(text, adjacent)
    if (retractsLast.test(clean(users[i + 1]?.text ?? q))) {
      // Don't substitute an older use of the same word for a retracted explanation.
      terms = terms.filter(t => !parsed.some(p => p.word === t.word))
      continue
    }
    const renewed = prior?.insight?.withdrawal
    const withdrawn = renewed && definitions.some(d => d?.word === renewed)
      ? renewed : forget.exec(clean(text))?.[1] ?? (!parsed.some(t => t.denied) && withdrawalIn(text)?.word)
    if (withdrawn) terms = terms.filter(t => t.word !== withdrawn || t.speaker !== '我')
    else if (!parsed.length) preceding = text
    else {
      const last = parsed.at(-1)!
      if (clean(text).replace(/[”」』’"']$/, '').endsWith(last.gloss || last.word)) preceding = last
    }
    terms.push(...parsed)
  }
  const ask = current.length ? q.split(/[。；;！!]/).at(-1)! : q
  if (current.some(t => t.gloss && t.time === 'once' && ask.includes(t.word))) return termAnswer(current, ask, false, !!draft)
  terms.push(...current)
  const simple = askedWord(q)
  const existing = simple && terms.filter(t => t.word === simple)
  if (existing && existing.length && existing.every(t => t.speaker === '我' && !t.denied &&
      !t.scope && senseOf(t.gloss) && t.gloss === existing[0].gloss)) return
  if (!terms.some(t => ask.includes(t.word))) return
  return termAnswer(terms, ask, false, !!draft)
}
