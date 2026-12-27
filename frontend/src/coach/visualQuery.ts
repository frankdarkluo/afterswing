import { CoachInputError, matchesConfig, type Connection, type PublicSettings } from '@afterswing/core/coaching/api.ts'
import { askVisualReview, canReviewVisual, type VisualReviewInput, type VisualReviewResult } from '@afterswing/core/coaching/visualReview.ts'
import type { useCoachAccess } from './useCoachAccess.ts'

type Access = {
  owner: string
  enabled: boolean
  selectedOwner: () => Promise<string>
  current: () => Promise<Connection | null>
  memory: Pick<ReturnType<typeof useCoachAccess>, 'busy' | 'enabled' | 'shared' | 'verify'>
}

export type VisualUse = 'current' | 'local' | 'model'

// The editor can stay open under an old owner while the active account changes.
// Use the same checks before sending, accepting a response and saving a review.
export async function checkedVisualConnection(config: PublicSettings, use: VisualUse, access: Access): Promise<Connection> {
  const { owner, selectedOwner, current, memory } = access
  const changed = new CoachInputError('账号、连接或授权已更改，请重新核对。')
  try {
    if (!access.enabled || memory.busy || !canReviewVisual(config) ||
        (use === 'model' && !memory.shared) || (use !== 'current' && !memory.enabled) ||
        await selectedOwner() !== owner) throw changed
    const value = await current()
    if (!matchesConfig(value, config)) throw changed
    await memory.verify(use)
    if (await selectedOwner() !== owner) throw changed
    return value
  } catch {
    // Storage, native and auth errors can contain account details. Never relay them.
    throw changed
  }
}

export async function queryVisual(input: VisualReviewInput, signal: AbortSignal, access: Access): Promise<VisualReviewResult> {
  const { owner } = access
  const { consent } = input
  let result: VisualReviewResult | undefined
  function stop(reason = '账号、连接或授权已更改，请重新核对。'): VisualReviewResult {
    return {
      ok: false, reason: signal.aborted ? '已取消画面复查。' : reason, missingEvidence: [],
      audit: result?.audit ?? { requests: 0, elapsedMs: 0, historySent: false },
    }
  }
  if (signal.aborted || owner !== input.ownerScope ||
      owner !== consent?.ownerScope || consent.current !== true) return stop()
  if (!consent.connection?.scope) return stop('请先重新测试并保存在线模型连接，再确认画面授权。')
  if (!canReviewVisual(consent.connection)) return stop('请选择支持多张图片和 JSON 的在线模型。')
  const share = consent.memory === true, history = consent.history === true, extras = consent.extraFrames === true
  const use = share ? 'model' : history || input.recall || input.blocked?.length ? 'local' : 'current'
  async function check() {
    if (signal.aborted) return
    const value = await checkedVisualConnection(consent.connection, use, access)
    if (signal.aborted || input.consent !== consent || consent.current !== true || (consent.history === true) !== history ||
        (consent.memory === true) !== share || (consent.extraFrames === true) !== extras) return
    return value
  }
  try {
    const before = await check()
    if (!before) return stop()
    result = await askVisualReview(before, input, signal)
    if (result.audit.requests && (await check())?.key !== before.key) return stop()
    return result
  } catch {
    return stop()
  }
}
