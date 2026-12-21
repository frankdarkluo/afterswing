import { decline, noRetention, quiet, safety, writingTask } from '../feedback/intent.mjs'
import { quoted } from '../feedback/speech.mjs'
import { historyTermQuestion, termAnswer, termsIn } from '../feedback/wording.ts'
import type { Training } from '../training/training.ts'
import { requestedWindow, visibleNotes } from './diaryWindow.ts'

// An explicit request to read the player's original explanation, never a way
// to re-enable a forgotten preference or silently bring it into coaching.
export function termRecall(sessions: readonly Training[] | undefined, today: string, question: string) {
  const q = question.replace(/\s/g, '')
  if (!historyTermQuestion(q) || decline.test(q) || noRetention(q) || quiet(q) || safety(q) || writingTask(q)) return
  if (!sessions) return '我现在不能查看那段球记，还不能确定当时的说法。'
  const window = requestedWindow(q, today, /最早|最初|起初|[一最]开始|头一回|第一[次回]|原来|以前|现在|目前|如今/.test(q.replace(quoted, '')))
  if (!window) return '我还不能准确对上这个时段，先不猜那时的意思。'
  const terms = visibleNotes(sessions, window).flatMap(({ prose, date }) => termsIn(prose).map(t => ({ ...t, date })))
  return termAnswer(terms, q, true)
}
