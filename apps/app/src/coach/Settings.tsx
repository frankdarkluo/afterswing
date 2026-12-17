import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Modal, Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Lock from 'lucide-react-native/icons/lock-keyhole'
import Arrow from 'lucide-react-native/icons/arrow-up-right'
import Check from 'lucide-react-native/icons/check'
import X from 'lucide-react-native/icons/x'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import { Button, Field, Label, styles, useColors } from '../ui'
import { Line } from '../Ledger'
import { coachDesign, previewOnly } from '../design'
import { CoachMark } from './CoachMark'
import { publicCards as cards, shortlist } from './library'
import { localAdvice } from './localAdvice'
import { vault } from './vault'
import {
  askModel,
  availableModels,
  CoachInputError,
  credential,
  google,
  defaultModel,
  localBase,
  localModel,
  testQuestion,
  modelId,
  problem,
  settingsOf,
  type Answer,
  type Connection,
  type PublicSettings,
  type Message,
} from './api'

type Mode = 'menu' | 'edit' | 'remove' | 'saved'
const modelName = (id: string) => (id === defaultModel ? 'Gemini 3.8 Flash' : id)
export function useCoachConnection(owner: string) {
  const store = useMemo(() => vault(owner), [owner])
  const [config, setConfig] = useState<PublicSettings | null>(null)
  const [fault, setFault] = useState(false)
  const [mode, show] = useState<Mode | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [session, newSession] = useState(0)
  useEffect(() => {
    let live = true
    if (previewOnly) {
      setLoaded(true)
      return
    }
    store
      .read()
      .then((value) => {
        if (live) setConfig(value ? settingsOf(value) : null)
      })
      .catch(() => {
        if (live) setFault(true)
      })
      .finally(() => {
        if (!live) return
        setLoaded(true)
        if (Platform.OS === 'web' && new URLSearchParams(location.search).get('settings') === 'coach')
          show('edit')
      })
    return () => {
      live = false
    }
  }, [store])

  async function update(value: Connection | null) {
    if (previewOnly) return
    if (value) await store.save(value)
    else await store.remove()
    // Rotating a key can change the account even when the base and model stay the same.
    newSession((n) => n + 1)
    setConfig(value ? settingsOf(value) : null)
    setFault(false)
  }
  async function query(
    history: (Message & Partial<Answer>)[],
    text: string,
    signal: AbortSignal,
    preview: (text: string) => void,
  ) {
    // Keep a failed exchange useful for local follow-ups, but never replay it to a model.
    const local = history.filter((m, i) => !(m.role === 'user' ? history[i + 1] : m)?.safety)
    const fallback = () => localAdvice(shortlist(cards, local, text), text, local)
    if (coachDesign === 'offline') return fallback()
    const recent = local.filter((m, i) => !(m.role === 'user' ? local[i + 1] : m)?.fallback)
    const clock = Platform.OS === 'web' ? globalThis.performance : undefined
    const started = clock?.now()
    const value = await store.read()
    if (
      !value?.enabled ||
      value.model !== config?.model ||
      value.base !== config.base ||
      value.provider !== config.provider
    )
      throw new CoachInputError('模型连接已更改，请重新选择。')
    const streaming =
      Platform.OS === 'web' && typeof ReadableStream !== 'undefined' && typeof TextDecoder !== 'undefined'
    const matches = shortlist(cards, recent, text)
    const sent = clock?.now()
    // Local DevTools timings only. Never log credentials, questions or answers.
    function measure(name: string, start?: number) {
      if (start === undefined || !clock?.measure) return
      try {
        clock.measure('afterswing.coach.' + name, { start, end: clock.now() })
      } catch {
        /* Older browsers. */
      }
    }
    measure('prepare', started)
    let received = false
    try {
      const answer = await askModel(
        value,
        recent,
        text,
        signal,
        matches,
        streaming
          ? (partial) => {
              if (!received) measure('firstText', sent)
              received = true
              preview(partial)
            }
          : undefined,
      )
      if (answer.safety || answer.acknowledged) {
        measure('onDevice', started)
        return answer
      }
      if (!received) measure('firstText', sent)
      measure('total', started)
      return answer
    } catch (error) {
      if (signal.aborted || error instanceof CoachInputError) throw error
      measure('fallback', started)
      return fallback()
    }
  }
  return { config, session, mode, show, update, read: store.read, fault, loaded, query }
}
export type CoachConnection = ReturnType<typeof useCoachConnection>
export function ModelButton({ connection }: { connection: CoachConnection }) {
  const { config, show, loaded } = connection
  const c = useColors()
  const name = !config?.enabled
    ? '本地'
    : config.provider === 'local'
      ? '本机模型'
      : config.provider === 'gemini'
        ? config.model === defaultModel
          ? '3.8 Flash'
          : 'Gemini'
        : '自定义'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="切换模型"
      accessibilityValue={{ text: name }}
      disabled={!loaded}
      onPress={() => show('menu')}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <View
        style={[
          styles.row,
          { gap: 3, borderRadius: 20, backgroundColor: c.soft, paddingHorizontal: 10, paddingVertical: 5 },
        ]}
      >
        <Label>{name}</Label>
        <ChevronDown size={15} color={c.ink} />
      </View>
    </Pressable>
  )
}

export function CoachSettings({ connection, onChat }: { connection: CoachConnection; onChat: () => void }) {
  const { config, mode, show, fault, read, update } = connection
  const c = useColors()
  const [provider, select] = useState<Connection['provider']>(config?.provider ?? 'gemini')
  const [address, setAddress] = useState(config && config.provider !== 'gemini' ? config.base : '')
  const [model, setModel] = useState(config?.model ?? defaultModel)
  const [key, setKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [error, report] = useState('')
  const [waiting, wait] = useState('')
  const [expanded, expand] = useState(!!config && config.provider !== 'gemini')
  const [privacy, explain] = useState(false)
  const [more, setMore] = useState(false)
  const active = useRef<AbortController | null>(null)
  const scroll = useRef<ScrollView>(null)
  const googleMode = provider === 'gemini'
  const onDevice = provider === 'local'
  const savedLocal = config?.provider === 'local'
  const busy = !!waiting
  const same =
    config?.provider === provider && (googleMode || config?.base === address.trim().replace(/\/+$/, ''))
  const title =
    mode === 'menu'
      ? '切换模型'
      : mode === 'remove'
        ? (savedLocal ? '移除本机连接' : '删除密钥')
        : mode === 'saved'
          ? '已连接教练'
          : '连接教练'
  useEffect(() => () => active.current?.abort(), [])
  function change(next: Mode | null) {
    if (busy) return
    report('')
    show(next)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  function reset() {
    report('')
    setModels([])
    setMore(false)
  }
  function switchTo(next: Connection['provider']) {
    reset()
    select(next)
    setKey('')
    const saved = config?.provider === next ? config : null
    setAddress(saved?.base ?? (next === 'local' ? localBase : ''))
    setModel(saved?.model ?? (next === 'gemini' ? defaultModel : next === 'local' ? localModel : ''))
  }
  async function run(action: 'list' | 'save' | 'toggle' | 'delete') {
    if (active.current) return
    report('')
    const controller = new AbortController()
    active.current = controller
    const signal = controller.signal
    wait(action === 'list' ? '正在读取模型…' : action === 'save' ? '正在测试连接…' : '正在更新…')
    try {
      if (action === 'delete') {
        await update(null)
        show(null)
        return
      }
      const previous = fault ? null : await read()
      if (signal.aborted) return
      if (action === 'toggle') {
        if (
          !previous ||
          previous.base !== config?.base ||
          previous.model !== config.model ||
          previous.provider !== config.provider ||
          previous.enabled !== config.enabled
        )
          throw Error()
        await update({ ...previous, enabled: !config.enabled })
        show(null)
        return
      }
      const draft = credential(
        { provider, base: googleMode ? google : address, key, model, enabled: true },
        previous,
      )
      if (action === 'list') {
        const found = await availableModels(draft, signal)
        if (signal.aborted) return
        setModels(found)
        setMore(false)
        return
      }
      draft.model = modelId(model, provider)
      await askModel(draft, [], testQuestion, signal)
      if (signal.aborted) return
      wait('正在保存…')
      await update(draft)
      setKey('')
      scroll.current?.scrollTo({ y: 0, animated: false })
      show('saved')
    } catch (e) {
      if (!signal.aborted) {
        report(problem(e))
        if (action === 'list' || action === 'save') expand(true)
      }
    } finally {
      active.current = null
      wait('')
    }
  }
  function cancel() {
    if (!busy) return change(null)
    if (waiting.includes('测试') || waiting.includes('读取')) active.current?.abort()
  }
  function choice(id: string) {
    setModel(id)
    reset()
    expand(false)
  }
  function start() {
    if (Platform.OS === 'web') {
      const url = new URL(location.href)
      if (url.searchParams.get('settings') === 'coach') {
        url.searchParams.delete('settings')
        url.searchParams.set('coach', '1')
        window.history.replaceState(window.history.state, '', url.href)
      }
    }
    change(null)
    onChat()
  }
  const link = 'https://aistudio.google.com/apikey'
  const split = { ...styles.row, flexWrap: 'nowrap' as const, justifyContent: 'space-between' as const }
  const field = {
    ...split,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.panel,
    paddingHorizontal: 13,
    minHeight: 46,
    flexWrap: 'nowrap' as const,
  }
  const target = googleMode ? 'Google' : address.trim()
  return (
    <Modal transparent animationType="slide" visible onRequestClose={cancel}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(10,25,17,.36)', justifyContent: 'flex-end' }}>
        <Pressable
          onPress={cancel}
          accessibilityLabel="收起设置"
          style={{ position: 'absolute', inset: 0 }}
        />
        <View
          style={{
            maxHeight: '95%',
            width: '100%',
            alignSelf: 'center',
            maxWidth: 412,
            backgroundColor: c.paper,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 38,
              height: 4,
              borderRadius: 4,
              marginTop: 10,
              backgroundColor: c.line,
            }}
          />
          <View style={[styles.row, { marginHorizontal: 20, paddingTop: 6 }]}>
            <CoachMark size={28} active={busy} />
            <Label size={22}>{title}</Label>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭设置"
              onPress={cancel}
              style={{
                marginLeft: 'auto',
                minHeight: 44,
                minWidth: 44,
                alignItems: 'flex-end',
                justifyContent: 'center',
              }}
            >
              <X color={c.muted} size={21} />
            </Pressable>
          </View>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20, gap: 10 }}
          >
            {mode === 'saved' && config && (
              <>
                <View style={styles.row}>
                  <Check size={18} color={c.accent} />
                  <View style={{ flex: 1 }}>
                    <Label>{modelName(config.model)} · 已保存在本机</Label>
                  </View>
                </View>
                <Button primary title="开始问教练" onPress={start} />
              </>
            )}
            {mode === 'menu' && (
              <>
                <Line
                  title="本地教练"
                  detail={config?.enabled ? '切换' : '使用中'}
                  onPress={() => (config?.enabled ? void run('toggle') : change(null))}
                />
                {config && (
                  <View style={{ gap: 5 }}>
                    <Label muted size={14}>
                      {savedLocal ? '本机模型' : config.provider === 'gemini' ? 'Google Gemini' : new URL(config.base).hostname}
                    </Label>
                    <Line
                      title={modelName(config.model)}
                      detail={config.enabled ? '使用中' : '切换'}
                      onPress={() => (config.enabled ? change('edit') : void run('toggle'))}
                    />
                  </View>
                )}
                <Label muted size={14}>
                  {!config?.enabled
                    ? '本地教练使用内置练习，不需要连接模型。'
                    : savedLocal
                      ? '只连接这台设备上的模型，不附带训练笔记。'
                      : '只发送问题、本次对话最近 6 条文字和匹配的公开技术卡摘要。'}
                </Label>
                {!savedLocal && (
                  <Line
                    title="连接本机模型"
                    detail="Qwen 等"
                    onPress={() => {
                      switchTo('local')
                      expand(false)
                      change('edit')
                    }}
                  />
                )}
                <Button
                  title={savedLocal ? '更换模型或访问码' : config ? '更换模型或密钥' : '连接自己的 API'}
                  disabled={busy}
                  onPress={() => change('edit')}
                />
                {(config || fault) && (
                  <Button title={savedLocal ? '移除本机连接' : '删除密钥'} disabled={busy} onPress={() => change('remove')} />
                )}
              </>
            )}
            {mode === 'remove' && (
              <>
                <Label>
                  {savedLocal
                    ? '从应用移除本机访问码，切回内置练习。模型服务和训练记录不受影响。'
                    : '将从这台设备移除连接，切回本地教练。训练记录不会改变，服务商那边的密钥仍然有效。'}
                </Label>
                <Button title={savedLocal ? '确认移除连接' : '确认删除密钥'} primary disabled={busy} onPress={() => run('delete')} />
                <Button title="取消" onPress={() => change('menu')} />
              </>
            )}
            {mode === 'edit' && (
              <>
                <View style={{ gap: 6 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="选择模型"
                    accessibilityState={{ expanded }}
                    disabled={busy}
                    style={({ pressed }) => [field, { opacity: pressed ? 0.6 : 1 }]}
                    onPress={() => expand(!expanded)}
                  >
                    <Label size={14} muted>
                      模型
                    </Label>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      <Label>
                        {googleMode ? modelName(model) || '选择 Gemini 模型' : model || (onDevice ? '本机模型' : 'OpenAI 兼容接口')}
                      </Label>
                    </View>
                    <ChevronDown
                      color={c.muted}
                      size={18}
                      style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
                    />
                  </Pressable>
                  {expanded && (
                    <View style={{ gap: 8, paddingTop: 4 }}>
                      <View style={[styles.row, { gap: 0 }]}>
                        <Button
                          title="Google Gemini"
                          active={googleMode}
                          disabled={busy}
                          onPress={() => {
                            if (!googleMode) switchTo('gemini')
                          }}
                        />
                        <Button
                          title="OpenAI 兼容"
                          active={provider === 'compatible'}
                          disabled={busy}
                          onPress={() => {
                            if (provider !== 'compatible') switchTo('compatible')
                          }}
                        />
                        <Button
                          title="本机模型"
                          active={onDevice}
                          disabled={busy}
                          onPress={() => {
                            if (!onDevice) switchTo('local')
                          }}
                        />
                      </View>
                      {googleMode && model !== defaultModel && (
                        <Button
                          title="Gemini 3.8 Flash"
                          disabled={busy}
                          onPress={() => choice(defaultModel)}
                        />
                      )}
                      <Label size={14} muted>
                        模型 ID
                      </Label>
                      <Field
                        label={onDevice ? '本机模型 ID' : '服务商提供的模型 ID'}
                        autoCapitalize="none"
                        autoCorrect={false}
                        value={model}
                        editable={!busy}
                        onChangeText={(v) => {
                          report('')
                          setModel(v)
                        }}
                      />
                    </View>
                  )}
                </View>
                {!googleMode && (
                  <View style={{ gap: 6 }}>
                    <Label size={14} muted>
                      {onDevice ? '本机地址' : '接口地址'}
                    </Label>
                    <Field
                      label={onDevice ? localBase : 'https://example.com/v1'}
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={address}
                      editable={!busy}
                      onChangeText={(v) => {
                        reset()
                        setAddress(v)
                        setKey('')
                      }}
                    />
                    <Label muted size={13}>
                      {onDevice
                        ? '先在这台设备上启动模型服务。只连接本机回环地址，不能填另一台电脑的地址。'
                        : '仅填写可信的 Chat Completions 服务。密钥和对话将发送到此地址。'}
                    </Label>
                  </View>
                )}
                <View>
                  <View style={split}>
                    <Label size={14} muted>
                      {onDevice ? '本机访问码' : 'API 密钥'}
                    </Label>
                    {googleMode && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="获取密钥"
                        style={[styles.row, { minHeight: 38, flexWrap: 'nowrap', gap: 2 }]}
                        onPress={() =>
                          void Linking.openURL(link).catch(() => report('请在浏览器打开 Google AI Studio。'))
                        }
                      >
                        <Label size={14}>获取密钥</Label>
                        <Arrow size={15} color={c.accent} />
                      </Pressable>
                    )}
                  </View>
                  <Field
                    label={onDevice
                      ? same ? '已保存，留空保留原访问码' : '粘贴本机服务的访问码'
                      : same ? '已保存，留空保留原密钥' : '粘贴 API 密钥'}
                    secureTextEntry
                    value={key}
                    editable={!busy}
                    textContentType="none"
                    autoComplete="off"
                    autoCorrect={false}
                    autoCapitalize="none"
                    onChangeText={(v) => {
                      reset()
                      setKey(v)
                    }}
                  />
                </View>
                {expanded && (
                  <View>
                    {!models.length ? (
                      <Button
                        disabled={busy || (!key.trim() && !same)}
                        title="读取可用模型"
                        onPress={() => run('list')}
                      />
                    ) : (
                      <>
                        {(more ? models : models.slice(0, 4)).map((id) => (
                          <Button
                            key={id}
                            title={modelName(id)}
                            active={id === model}
                            disabled={busy}
                            onPress={() => choice(id)}
                          />
                        ))}
                        {models.length > 4 && (
                          <Button
                            disabled={busy}
                            title={more ? '收起列表' : '更多模型'}
                            onPress={() => setMore(!more)}
                          />
                        )}
                      </>
                    )}
                  </View>
                )}
                <View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="密钥和隐私"
                    accessibilityState={{ expanded: privacy }}
                    style={[styles.row, { gap: 5, minHeight: 34 }]}
                    onPress={() => explain(!privacy)}
                  >
                    <Lock size={14} color={c.muted} />
                    <View style={{ flex: 1 }}>
                      <Label muted size={13}>
                        {onDevice ? '访问码仅存本机，不使用云端密钥' : '密钥仅存本机，测试可能计费'}
                      </Label>
                    </View>
                    <ChevronDown
                      size={15}
                      color={c.muted}
                      style={{ transform: [{ rotate: privacy ? '180deg' : '0deg' }] }}
                    />
                  </Pressable>
                  {privacy && (
                    <Label muted size={13}>
                      {Platform.OS === 'web'
                        ? '连接信息在此浏览器加密保存，请只在可信设备和站点使用。'
                        : '连接信息保存在系统安全存储中。'}
                      测试只发固定短句。提问时，{onDevice ? '本机服务' : target || '所选服务商'}
                      会收到问题、本次对话最近 6 条文字和匹配的公开练习信息，不附带训练档案。
                    </Label>
                  )}
                  {config && !same && <Label muted size={13}>测试通过后将替换这台设备上保存的模型连接。</Label>}
                </View>
              </>
            )}
            {fault && <Label muted>原连接无法读取，可重新配置或删除。</Label>}
            {!!error && (
              <View accessibilityLiveRegion="polite">
                <Label>{error}</Label>
              </View>
            )}
            {busy ? (
              <Button
                title={waiting + '  取消'}
                onPress={cancel}
                disabled={!waiting.includes('测试') && !waiting.includes('读取')}
              />
            ) : (
              mode === 'edit' && (
                <>
                  <Button
                    primary
                    title="测试并保存"
                    disabled={(!same && !key.trim()) || !model.trim() || (!googleMode && !address.trim())}
                    onPress={() => run('save')}
                  />
                  {(config || fault) && <Button title={savedLocal ? '移除本机连接' : '删除密钥'} onPress={() => change('remove')} />}
                </>
              )
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  )
}
