// The user, not a detector, chooses the frame in their own film.
// Both clocks advance by the same number of seconds on either side of this pair.
export function comparison(at: number, duration: number, reference: number, fraction: number) {
  if (
    ![at, duration, reference, fraction].every(Number.isFinite) ||
    duration <= 0 ||
    reference <= 0 ||
    fraction < 0 ||
    fraction > 1
  )
    return
  const anchor = Math.max(0, Math.min(duration, at))
  const offset = anchor - reference * fraction
  const start = Math.max(0, offset)
  const end = Math.min(duration, offset + reference)
  if (end <= start) return
  return {
    anchor,
    start,
    end,
    demoTime: (time: number) => Math.min(reference, Math.max(0, time - offset)),
    localTime: (phase: number) => Math.max(start, Math.min(end, offset + phase * reference)),
    available: (phase: number) =>
      offset + phase * reference >= -0.001 && offset + phase * reference <= duration + 0.001,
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
