// Shared by the standalone journal, Expo and the invitation server. No storage or network.
export const quiet = (text) => /只(想|要|是)?(记录|记|保存)|别分析|不用分析|不要分析/.test(text)

const movementQuestion = '只在打这一拍时会这样，还是平时做这个动作也受限或不舒服？先别勉强。'
const checkMovement = '先别勉强。平时做这个动作也受限或不舒服吗？'
const checkFace = '先别把这句话套到每一拍上。教练说的是引拍时的拍面，还是碰球那一刻？'
const listen = '嗯，我在听。先不谈技术，想说多少都行。'
const askIntent = '听起来不太顺。想先聊聊刚才的感受，还是一起看看怎么练？'
const shortYes = /^(?:嗯+|是的?|对的?|有点?|会的?|也会|都有|有一点)$/
export const notebookStop = '先停下让你不舒服的动作。持续不适请找专业医护人员评估。'
const stopText = '先暂停让你不舒服的动作，别带痛试打。如果不适持续、加重或影响活动，请找医生或运动康复专业人员评估。'
const stopPractice = () => ({ text: stopText, options: [], safety: /** @type {const} */ (true) })

/**
 * @param {string} text
 * @returns {{ text: string, options: string[], safety: true } | null}
 */
export function safety(text) {
  if (!text) return null
  // Ignore only a whole, clearly negative clause. “腰不痛，但膝盖疼” must still stop.
  text = text.replace(/(?:^|[，。；,;\s])(?:我|我的|现在|今天|目前|已经|身体|腰部?|膝盖?|手腕|肩膀?|肘|脚踝){0,5}(?:不[疼痛]|没(?:有)?(?:疼痛|[疼痛]|不适|不舒服))了?(?=[，。；！,;!\s]|$)/g, '')
  const symptom = /疼|痛(?!快(?:[了啊呀，。！？,!?\s]|$))|受伤|扭伤|肿胀|不适(?!合|用|应|宜)|麻木|拉伤|伤了/
  const body = /(?:[手腕肘肩背腰膝腿脚踝臂]|胳膊|身体|关节)[^，。；！？,;!?]{0,5}(?:不[太大]?舒[服坦]|发麻|肿了|麻(?=了|得|[，。；！？,;!?\s]|$))/
  const unwell = /(?:^|[，。；！？,;!?\s])(?:我|今天|现在|感觉|有点|有些|很){0,4}不[太大]?舒[服坦]/
  const english = /\b(?:pains?|painful|hurts?|hurting|sore|soreness|injur(?:y|ies|ed)|ach(?:es?|ed|ing)|swollen|numb(?:ness)?)\b/i
  return symptom.test(text) || body.test(text) || unwell.test(text) || english.test(text) ? stopPractice() : null
}

const noAdvice = /(?:别|不要|不用|不必|不需要)你?(?:再|急着)?(?:教我|指导我|告诉我怎么练|(?:给我?)?(?:安排|布置|提)?(?:建议|练习|训练)|(?:跟我)?讲(?:技术|动作))|(?:不想|先不)练习?了?(?:[，。；！？,;!?]|$)/
const vent = /(?:只|就)是?想先?(?:吐槽|倾诉|抱怨|发泄|发发?牢骚)|听我说(?:说)?就好/
const justTalk = /(?:只|就)是?想先?(?:说说|聊聊)|^(?:还是)?我?想?先?聊(?:聊|一下)(?:吧|就好)?[。！!]*$/
const limitedMovement = /(?:弯不下|弯不了|直不起)腰|蹲不下去|(?:没法|不能|无法)(?:弯腰|屈膝|下蹲)|(?:弯腰|屈膝|下蹲)(?:好|很|有点|特别)?(?:困难|费劲|受限)|(?:腰|膝盖?|胳膊|手臂|肩膀?|肘|腿)(?:怎么也|都|总是|好像|有点)?(?:弯不下|弯不了|转不动|伸不直|抬不起来|动不了)/
const discouraged = /打[得的](?:好|很|太|这么|超级|特别|真|稀)?(?:烂|糟|差(?!不多))|(?:又|总是|老是)输(?:了|给|球)|沮丧|泄气|挫败|气馁|心态崩/
const asksForHelp = /(?:怎么|咋|如何|怎样)(?!会|又|总|这么|那么|打得这么)|(?:想|要|继续)练|练什么|教教?我|帮我(?:分析|看看|复盘)|给我?.{0,8}(?:练法|练习|建议)|来一组|有什么建议/

/**
 * A pause belongs to this utterance or an adjacent clarification, never to the profile.
 * A request to be heard is not a note, a rating, or a report of injury.
 * @param {string} text
 * @param {string} [previous]
 * @returns {{text: string, options: string[], safety?: true, acknowledged?: true} | null}
 */
export function beforeDrill(text, previous) {
  const stop = safety(text)
  if (stop || !text || quiet(text)) return stop
  const q = text.replace(/\s/g, '')
  const answer = q.replace(/[，。！？,!?]+$/, '')
  const vague = shortYes.test(answer) || /^(?:好[啊吧的]?|可能吧?|还?不确定|说不清|不太清楚|不知道)$/.test(answer)
  let reply
  const stopped = previous === stopText || previous === notebookStop
  if (stopped || previous === movementQuestion || previous === checkMovement) {
    const restricted = /^(?:(?:平时|平常|日常|不打球时?|走路时?)(?:也|还|都)?(?:会|有点|受限|是这样|是一样|一样|这样|费劲|困难)|(?:两个|两种|两边)?都(?:受限|有|会|很难|一样))/.test(answer)
    if (restricted || (previous === checkMovement && shortYes.test(answer))) return stopPractice()
    if (vague || /^(?:那|我|现在|还|接下来|该|能|要|应该|可以|继续){0,6}(?:怎么练|怎么办|练吗|练什么)$/.test(answer))
      return stopped ? stopPractice() : { text: checkMovement, options: [], acknowledged: true }
    if (!asksForHelp.test(q) && /^(?:平时|平常|现在|日常|身体|腰|已经|我){0,4}(?:没事|没问题|没有|不会|不受限|不疼|不痛|活动正常|只在)/.test(answer))
      return { text: '知道了。想继续聊技术的话，告诉我是哪一拍。', options: [], acknowledged: true }
  }
  if (noAdvice.test(q.replace(/要不要|用不用|需不需要/g, '')) || vent.test(q) || (justTalk.test(q) && !asksForHelp.test(q)))
    reply = listen
  else if (limitedMovement.test(q))
    reply = movementQuestion
  else if (!/日记|笔记|记录/.test(q) && /(?:教练|老师).{0,10}(?:说|让我|提醒|强调|建议)/.test(q) &&
    /拍面|压拍/.test(q) && /可能|好像|是不是|没听清|理解反|什么意思|每一拍/.test(q))
    reply = checkFace
  else if (previous === checkFace && (vague || /没听清|不记得|忘了/.test(q)))
    reply = '下次可以请教练在那一刻停一下，指给你看。先不猜是哪一步。'
  else if ((previous === askIntent || previous === listen) && (vague || (!asksForHelp.test(q) && /难受|难过|委屈|郁闷|心烦|堵心/.test(q))))
    reply = listen
  else if (discouraged.test(q) && !asksForHelp.test(q))
    reply = askIntent
  return reply ? { text: reply, options: [], acknowledged: true } : null
}

// Check the actual previous bubble, including on-device asides that never enter model history.
export function chatPause(history, text, index = history.length) {
  const previous = history[index - 1]
  return beforeDrill(text, previous?.role === 'assistant' ? previous.text : undefined)
}

const sides = /^(?:两边|两侧|正反手|正手[和与、跟]?反手|反手[和与、跟]?正手)(?:都|均)/
const correction = /^(?:不太对|(?:本来就)?不对|错了|你?(?:猜|判断|说)错了?|(?:猜想|判断)不对|不是这样|[和跟]我的情况不符|不符合我的情况|不准确|不适用|不适合我?|不合适)$/
const ineffective = /^(?:没(?:有)?(?:什么)?(?:帮助|效果)|无效|不管用|没用)了?$/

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
  else if (ineffective.test(word)) value = '没帮助'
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
    case '还不确定': return '不用急着下结论。下次只观察同一个变化。'
    case '没做': return '没关系，等有机会试过再聊感受。'
    case '暂时停用': return pauseTip
    case '纠正': return '先放下刚才的建议。能说说你实际看到的情况吗？'
  }
}

export function declinesPractice(text) {
  const value = reaction(text)?.value
  return value === '纠正' || value === '暂时停用' || value === '没帮助'
}

export const bothSides = (text) => reaction(text, true)?.both === true

export function rejectsLatePrep(text) {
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
