import { chatPause, coachEmpathy, feedbackTip, lessonLimit, withoutLesson } from '../feedback/intent.mjs'
import type { Answer, Message } from './api.ts'
import type { Candidate } from './library.ts'
import { observationReply } from './questions.ts'
import { nextSet } from './nextSet.ts'
import { languageControl } from '../feedback/wording.ts'
import { conversationFact, restrictedReply } from './grounding.ts'

// Deterministic on-device advice; no diary, API key or network access.
export function localAdvice(matches: Candidate[], question: string, history: Message[] = []): Answer & { offerContext?: string } {
  const pause = restrictedReply(history, question) ?? chatPause(history, question)
  if (pause) return pause
  const fact = conversationFact(history, question)
  if (fact) return { text: fact, options: [], acknowledged: true }
  const trial = languageControl(question) ?? nextSet(history, question)
  if (trial) return { text: trial.text, options: [], acknowledged: true }
  const response = withoutLesson(lessonLimit(question), question)
  if (response) return { fallback: true, text: response, options: [] }
  const opening = coachEmpathy(question)
  const check = observationReply(history, question)
  if (check) return { fallback: true, text: opening + check.text, options: check.options }
  const card = matches[0]
  if (!card)
    return {
      fallback: true,
      text: feedbackTip(question) ?? (opening ? opening + '能说说刚才那球是怎么飞的吗？' : '还没找到合适的技术卡。可以说说是哪一拍、球飞到了哪里。'),
      options: [],
    }
  return {
    fallback: true,
    text: opening + (card.instruction ?? '下一球先试试：' + card.cue + (/[。！？]$/.test(card.cue) ? '' : '。')),
    options: [],
    cardId: card.id,
    offerContext: card.offerContext,
    hasPractice: !!card.practice,
    ...(card.backhandDemo && { backhandDemo: true }),
  }
}
