// Shared by the standalone journal, Expo and the invitation server. No storage or network.
export const quiet = (text) => /只(想|要|是)?(记录|记|保存)|别分析|不用分析|不要分析/.test(text)

/**
 * @param {string} text
 * @returns {{ text: string, options: string[], safety: true } | null}
 */
export function safety(text) {
  if (!text) return null
  const symptom = /疼|痛(?!快(?:[了啊呀，。！？,!?\s]|$))|受伤|扭伤|肿胀|不适(?!合|用|应|宜)|麻木|拉伤|伤了/
  const body = /(?:[手腕肘肩背腰膝腿脚踝臂]|胳膊|身体|关节)[^，。；！？,;!?]{0,5}(?:不舒服|发麻|肿了|麻(?=了|得|[，。；！？,;!?\s]|$))/
  const unwell = /(?:^|[，。；！？,;!?\s])(?:我|今天|现在|感觉|有点|有些|很){0,4}不舒服/
  const english = /\b(?:pains?|painful|hurts?|hurting|sore|soreness|injur(?:y|ies|ed)|ach(?:es?|ed|ing)|swollen|numb(?:ness)?)\b/i
  if (!symptom.test(text) && !body.test(text) && !unwell.test(text) && !english.test(text)) return null
  return {
    text: '先暂停让你不舒服的动作，别带痛试打。如果不适持续、加重或影响活动，请找医生或运动康复专业人员评估。',
    options: [],
    safety: true,
  }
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
