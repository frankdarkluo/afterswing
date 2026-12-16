// The user, not a detector, chooses the frame in their own film.
// Both clocks advance by the same number of seconds on either side of this pair.
// Lesson fractions use the authored clock. The encoded film can end a partial frame later.
export function comparison(
  at: number, duration: number, reference: number, fraction: number, motionSeconds = reference,
) {
  if (
    ![at, duration, reference, fraction, motionSeconds].every(Number.isFinite) ||
    duration <= 0 ||
    reference <= 0 ||
    motionSeconds <= 0 ||
    fraction < 0 ||
    fraction > 1
  )
    return
  const anchor = Math.max(0, Math.min(duration, at))
  const offset = anchor - motionSeconds * fraction
  const local = (phase: number) => offset + phase * motionSeconds
  const start = Math.max(0, offset)
  const end = Math.min(duration, offset + reference)
  if (end <= start) return
  return {
    anchor,
    start,
    end,
    // Remove cancellation noise before Android truncates the seek to milliseconds.
    demoTime: (time: number) => Math.min(reference, Math.max(0, Math.round((time - offset) * 1e9) / 1e9)),
    localTime: (phase: number) => Math.max(start, Math.min(end, local(phase))),
    available: (phase: number) => local(phase) >= start - 0.001 && local(phase) <= end + 0.001,
  }
}

export const comparisons = {
  rally: ['正手上旋', 1],
  high: ['双手反拍', 2],
  balance: ['平击发球', 0],
  toss: ['发球抛球', 1],
  serve: ['上旋发球', 1],
  slice: ['反手切削', 1],
  volley: ['正手截击', 2],
  return: ['接发球', 2],
  smash: ['高压球', 2],
  adjust: ['调整步', 1],
  recover: ['回位', 1],
  start: ['启动', 0],
} as const
export type Shot = keyof typeof comparisons
