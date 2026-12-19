import { chatPause } from '../feedback/intent.mjs'
import { feedbackTip, unclearSecondServe, type Answer, type Message } from './api.ts'
import type { Candidate } from './library.ts'

const landingChecks = [
  ['过了发球线', '把目标往发球区中间移一点。轻松发 5 球，数数还有几球发长。'],
  ['偏出侧线', '先别追边线，瞄准发球区中间发 5 球，看看偏出同一侧的还有几球。'],
  ['还不确定', '先不改动作。发 5 个二发，请球友帮你分清哪些发长了，哪些偏出了侧线。'],
]

// Deterministic on-device advice; no diary, API key or network access.
export function localAdvice(matches: Candidate[], question: string, history: Message[] = []): Answer & { offerContext?: string } {
  const pause = chatPause(history, question)
  if (pause) return pause
  if (unclearSecondServe(question))
    return {
      fallback: true,
      text: '二发出界时，球通常落在哪里？',
      options: landingChecks.map(([label]) => label),
    }
  const previous = history.slice(-2).reverse().find((m) => m.role === 'user')
  if (previous && unclearSecondServe(previous.text)) {
    const check = landingChecks.find(([label]) => question.trim() === label)
    if (check) return { fallback: true, text: check[1], options: [] }
  }
  const card = matches[0]
  if (!card)
    return {
      fallback: true,
      text: feedbackTip(question) ?? '还没找到合适的技术卡。可以说说是哪一拍、球飞到了哪里。',
      options: [],
    }
  return {
    fallback: true,
    text: card.instruction ?? '下一球先试试：' + card.cue + (/[。！？]$/.test(card.cue) ? '' : '。'),
    options: [],
    cardId: card.id,
    offerContext: card.offerContext,
    hasPractice: !!card.practice,
    ...(card.backhandDemo && { backhandDemo: true }),
  }
}
