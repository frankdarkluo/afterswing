import { exchangeState, type ExchangeState } from '@afterswing/core/coaching/planExchange.ts'

// These rows never enter the notebook, its sync queue or its training backup.
export type ExchangeStore = {
  read: (owner: string) => Promise<string | undefined>
  replace: (owner: string, expected: string | undefined, value: string) => Promise<boolean>
}
export type ExchangeSnapshot = { owner: string; raw?: string; state: ExchangeState }
export class ExchangeChanged extends Error {
  constructor() {
    super('本机计划已更新，请核对后重试。')
  }
}

export async function readExchange(db: ExchangeStore, owner: string): Promise<ExchangeSnapshot> {
  const raw = await db.read(owner)
  try {
    return { owner, raw, state: raw === undefined ? { plans: [] } : exchangeState.parse(JSON.parse(raw)) }
  } catch {
    // An unreadable row must never turn into an editable empty board.
    throw Error('无法识别本机保存的计划。')
  }
}

export async function saveExchange(db: ExchangeStore, before: ExchangeSnapshot, next: ExchangeState): Promise<ExchangeSnapshot> {
  const result = exchangeState.safeParse(next)
  if (!result.success) throw Error('请重新核对计划内容。')
  const raw = JSON.stringify(result.data)
  if (!await db.replace(before.owner, before.raw, raw)) throw new ExchangeChanged()
  return { owner: before.owner, raw, state: result.data }
}
