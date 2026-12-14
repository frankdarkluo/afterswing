import { retryDelay } from '@afterswing/core'
import {
  acknowledge,
  applyRemotePage,
  cursor,
  defer,
  pendingChanges,
} from './store'
import {
  cloudConfigured,
  pullChanges,
  pushChanges,
  supabase,
} from './supabase'

export async function syncNow() {
  if (!cloudConfigured || !supabase) return

  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) return

  const pending = await pendingChanges()
  if (pending.length) {
    try {
      const receipts = await pushChanges(
        pending.map((change) => ({
          change_id: change.changeId,
          record_id: change.id,
          base_version: change.baseVersion,
          data: change.data,
        })),
      )
      for (const receipt of receipts) {
        await acknowledge(receipt.change_id, receipt.record_id, receipt.server_version)
      }
    } catch (error) {
      const now = Date.now()
      for (const change of pending) {
        const attempts = change.attempts + 1
        await defer(
          change.changeId,
          change.id,
          attempts,
          now + retryDelay(attempts),
        )
      }
      throw error
    }
  }

  let current = await cursor()
  for (;;) {
    const page = await pullChanges(current)
    await applyRemotePage(
      page.records.map((record) => ({
        id: record.id,
        data: record.data,
        serverVersion: record.server_version,
      })),
      page.cursor,
    )
    current = page.cursor
    if (!page.hasMore) return
  }
}
