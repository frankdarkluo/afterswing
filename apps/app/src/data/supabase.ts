import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Entry } from './types'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

export const cloudConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient | undefined =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : undefined

export type PushChange = {
  change_id: string
  record_id: string
  base_version: number
  data: Entry | null
}

export type PushReceipt = {
  change_id: string
  record_id: string
  server_version: number
}

export type PulledRecord = {
  id: string
  data: Entry | null
  server_version: number
}

export async function pushChanges(changes: PushChange[]): Promise<PushReceipt[]> {
  if (!supabase || !changes.length) return []
  const { data, error } = await supabase.rpc('push_changes', { changes })
  if (error) throw error
  return (data ?? []) as PushReceipt[]
}

export async function pullChanges(cursor: number, limit = 100) {
  if (!supabase) return { records: [] as PulledRecord[], cursor, hasMore: false }
  const { data, error } = await supabase.rpc('pull_changes', {
    after_version: cursor,
    page_size: limit,
  })
  if (error) throw error
  const records = (data ?? []) as PulledRecord[]
  return {
    records,
    cursor: records.reduce((max, row) => Math.max(max, row.server_version), cursor),
    hasMore: records.length === limit,
  }
}
