import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, View } from 'react-native'
import type { Entry } from '@afterswing/core'
import {
  languageHabits, languageMeanings, languageView, type LanguageHabit, type LanguageMeaning,
} from '@afterswing/core/memory/language.ts'
import { storage } from '../training/data/storage'
import { Button, Choices, Label, styles } from '../ui'
import { previewOnly } from '../ui/design'
import { Row } from '../ui/Sections'

const empty: LanguageHabit[] = []

export function useLanguage(owner: string, entries: readonly Entry[], today: string, enabled: boolean) {
  const learned = useMemo(() => enabled && !previewOnly ? languageHabits(entries, today) : [], [entries, today, enabled])
  const key = learned.length ? 'afterswing.language.v1.' + owner : undefined
  const [saved, set] = useState<{ key: string; raw?: string | null; error?: string }>()
  const [busy, wait] = useState(false)
  const writing = useRef(false)
  useEffect(() => {
    if (!key) return set(undefined)
    let pending = true
    storage.getItem(key).then(
      raw => { if (pending) set({ key, raw }) },
      () => { if (pending) set({ key, error: '无法读取本机用词设置，暂不沿用你的说法。' }) },
    )
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      pending = false
      set({ key, raw: event.newValue })
    }
    if (Platform.OS === 'web') window.addEventListener('storage', sync)
    return () => {
      pending = false
      if (Platform.OS === 'web') window.removeEventListener('storage', sync)
    }
  }, [key])
  // Until this owner's edits are known, don't reuse a term they might have forgotten.
  const current = saved?.key === key ? saved : undefined
  const view = useMemo(() => {
    if (current?.raw === undefined) return
    try { return languageView(learned, current.raw) } catch { return null }
  }, [learned, current])
  async function change(item: LanguageHabit, meaning: LanguageMeaning | null) {
    if (!view || !key || writing.current) return
    writing.current = true
    wait(true)
    try {
      const raw = view.change(item, meaning)
      await storage.setItem(key, raw)
      set({ key, raw })
    } catch {
      set({ key, error: '更改未保存。本次暂不沿用你的说法，请检查本机存储后重试。' })
    } finally {
      wait(false)
      writing.current = false
    }
  }
  const error = view === null ? '本机用词设置无法识别，暂不沿用你的说法。' : current?.error
  return { habits: view?.habits ?? empty, busy, error, change }
}

export type Language = ReturnType<typeof useLanguage>

export function LanguagePreferences({ habits, error, busy, change }: Language) {
  const [open, show] = useState(false)
  const [editing, edit] = useState<string>()
  const [choice, select] = useState<LanguageMeaning | null>()
  if (error) return <View accessibilityRole="alert"><Label size={14}>{error}</Label></View>
  if (!habits.length) return null
  return (
    <>
      <Row title="我的说法" value={`${habits.length} 条`} divider expanded={open}
        onPress={() => { show(!open); edit(undefined) }} />
      {open && (
        <View style={{ paddingBottom: 12 }}>
          <Label muted size={13}>从保存的记录里熟悉你的用词，只在本机使用，不加入模型摘要。点开可纠正或忘掉，不会改动原文。</Label>
          {habits.map(item => (
            <View key={item.word}>
              <Row title={item.word} detail={item.meaning ?? '只沿用说法，不猜词义'} expanded={editing === item.word}
                onPress={() => { edit(editing === item.word ? undefined : item.word); select(item.meaning) }} />
              {editing === item.word && (
                <View style={styles.stack}>
                  {choice === null ? <Label size={14}>在这台设备上忘掉「{item.word}」？</Label>
                    : <Choices options={languageMeanings} value={choice} onChange={select} />}
                  <View style={styles.row}>
                    {choice !== null && <Button title="忘掉" destructive disabled={busy} onPress={() => select(null)} />}
                    <Button title="取消" disabled={busy} onPress={() => edit(undefined)} />
                    <Button title={choice === null ? '确认忘掉' : '保存释义'} destructive={choice === null}
                      disabled={busy || choice === item.meaning} onPress={() => {
                        if (choice !== undefined) void change(item, choice).then(() => edit(undefined))
                      }} />
                  </View>
                </View>
              )}
            </View>
          ))}
        </View>
      )}
    </>
  )
}
