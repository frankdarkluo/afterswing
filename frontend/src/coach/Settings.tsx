import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Modal, Platform, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import Lock from 'lucide-react-native/icons/lock-keyhole'
import Arrow from 'lucide-react-native/icons/arrow-up-right'
import Check from 'lucide-react-native/icons/check'
import X from 'lucide-react-native/icons/x'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import { Button, Field, Label, styles, useColors } from '../ui'
import { Line } from '../ui/Ledger'
import { useSheetAnimation } from '../ui/Motion'
import { coachDesign, previewOnly } from '../ui/design'
import { selectedOwner } from '../training/data/cloud'
import { CoachMark } from './CoachMark'
import { coachInput, type Recall } from '@afterswing/core/memory/recall.ts'
import type { Dismissal } from '@afterswing/core/coaching/library.ts'
import type { VisualReviewInput } from '@afterswing/core/coaching/visualReview.ts'
import { useCoachAccess } from './useCoachAccess'
import { checkedVisualConnection, queryVisual, type VisualUse } from './visualQuery'
import { localAdvice } from '@afterswing/core/coaching/localAdvice.ts'
import { launchVault } from './launch'
import { vault } from './vault'
import { checkBeta } from '@afterswing/core/coaching/beta.ts'
import {
  askModel,
  availableModels,
  betaBase,
  BetaError,
  CoachInputError,
  credential,
  google,
  defaultModel,
  localBase,
  localModel,
  leaveBeta,
  redeemInvite,
  testQuestion,
  matchesConfig,
  modelId,
  problem,
  settingsOf,
  safety,
  type Answer,
  type Connection,
  type PublicSettings,
  type Message,
} from '@afterswing/core/coaching/api.ts'

type Mode = 'menu' | 'edit' | 'remove' | 'saved' | 'launch' | 'invite' | 'retryJoin' | 'left'
const modelName = (id: string) => (id === defaultModel ? 'Gemini 3.8 Flash' : id)
const providers = [['gemini', 'Google Gemini'], ['compatible', 'OpenAI 兼容'], ['local', '本机模型']] as const
type ManualProvider = (typeof providers)[number][0]

// A different tab can replace or pause the connection while this screen is open.
class ConnectionChanged extends CoachInputError {}

export function useCoachConnection(owner: string) {
  const launch = useMemo(() => !previewOnly && Platform.OS === 'web' ? launchVault(owner) : undefined, [owner])
  const store = useMemo(() => launch ?? vault(owner), [launch, owner])
  const canInvite = !!betaBase && !previewOnly && !launch
  const read = useCallback(async () => {
    const value = await store.read()
    // A previous build's invitation must never reconnect to a retired endpoint.
    if (value?.provider === 'beta' && (!canInvite || value.base !== betaBase)) return null
    return value
  }, [store, canInvite])
  const [config, setConfig] = useState<PublicSettings | null>(null)
  const source = config?.provider === 'beta' ? '云端 Qwen' : config?.provider === 'local' ? '本机模型' : '在线模型'
  const [denied, setDenied] = useState(false)
  const needsInvite = config?.provider === 'beta' && (denied || !config.expiresAt || config.expiresAt <= Date.now())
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
    const initial = launch ? launch.connect() : read()
    initial
      .catch(() => {
        if (live) setFault(true)
        return null
      })
      .then((value) => {
        if (!live) return
        setConfig(value ? settingsOf(value) : null)
        setLoaded(true)
        if (!launch && Platform.OS === 'web') {
          const url = new URL(location.href)
          const params = url.searchParams
          // The plain invitation link starts on the notebook, not the replacement-code dialog.
          if (canInvite && params.get('invite') === '1' && params.get('coach') === '1') {
            params.delete('invite')
            window.history.replaceState(window.history.state, '', url.href)
            show('invite')
          } else if (params.get('settings') === 'coach') show(value?.provider === 'beta' ? 'menu' : 'edit')
        }
      })
    return () => {
      live = false
    }
  }, [read, launch, canInvite])

  function switchSession(value: Connection | null) {
    // Rotating a key can change the account even when the base and model stay the same.
    newSession((n) => n + 1)
    setConfig(value ? settingsOf(value) : null)
    setDenied(false)
    setFault(false)
  }
  async function update(value: Connection | null, signal?: AbortSignal) {
    if (previewOnly) return
    // Network calls can outlive another tab's logout. Lock only the final check and write.
    const shared = Platform.OS === 'web' && !launch
    async function write() {
      if (shared) await readForSettings()
      if (signal?.aborted) throw Error()
      const next = value && { ...value, scope: randomUUID() }
      if (next) await store.save(next)
      else await store.remove()
      switchSession(next)
      return next?.scope
    }
    return shared && navigator.locks ? navigator.locks.request('afterswing.coach.' + owner, write) : write()
  }
  async function readForSettings() {
    const value = fault ? null : await read()
    if ((value || config) && !matchesConfig(value, config)) {
      switchSession(value)
      throw new ConnectionChanged('另一页面已更改连接，请确认后重试。')
    }
    return value
  }
  async function current() {
    const value = await read()
    if (!matchesConfig(value, config) || !value.enabled)
      throw new CoachInputError('模型连接已更改，请重新选择。')
    return value
  }
  const memory = useCoachAccess(owner, config, async () => {
    const value = await current()
    // Older connections get an opaque binding only on the first explicit opt-in.
    const scope = value.scope || await update(value)
    if (!scope) throw Error()
    return scope
  })
  const visualAccess = {
    owner, selectedOwner, current: readForSettings, memory,
    enabled: Platform.OS === 'web' && !previewOnly && loaded && !fault && !launch,
  }
  function visualQuery(input: VisualReviewInput, signal: AbortSignal) {
    return queryVisual(input, signal, visualAccess)
  }
  async function verifyVisualAccess(selected: PublicSettings, use: VisualUse): Promise<void> {
    await checkedVisualConnection(selected, use, visualAccess)
  }
  async function query(
    history: (Message & Partial<Answer>)[],
    text: string,
    signal: AbortSignal,
    preview: (text: string) => void,
    recall?: Recall,
    dismissed?: Dismissal[],
  ) {
    const stop = safety(text)
    if (stop) return stop
    // Keep a failed exchange useful for local follow-ups, but never replay it to a model.
    const local = history.filter((m, i) => !(m.role === 'user' ? history[i + 1] : m)?.safety)
    const fallback = () => localAdvice(coachInput(memory.enabled ? recall : undefined, local, text, dismissed).cards, text, local)
    if (coachDesign === 'offline') return fallback()
    const recent = local.filter((m, i) => !(m.role === 'user' ? local[i + 1] : m)?.fallback)
    const clock = Platform.OS === 'web' ? globalThis.performance : undefined
    const started = clock?.now()
    const value = await current()
    await memory.verify()
    const streaming =
      Platform.OS === 'web' && typeof ReadableStream !== 'undefined' && typeof TextDecoder !== 'undefined'
    // Even the ranking of the public cards must not depend on an unshared profile.
    const input = coachInput(memory.shared ? recall : undefined, recent, text, dismissed)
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
      if (needsInvite) checkBeta(value, true)
      const answer = await askModel(
        value,
        recent,
        text,
        signal,
        input.cards,
        streaming
          ? (partial) => {
              if (!received) measure('firstText', sent)
              received = true
              preview(partial)
            }
          : undefined,
        input.summary,
      )
      if (answer.safety || answer.acknowledged) {
        measure('onDevice', started)
        return answer
      }
      if (!received) measure('firstText', sent)
      measure('total', started)
      const offered = input.cards.find((c) => c.id === answer.cardId)
      return offered ? { ...answer, offerContext: offered.offerContext } : answer
    } catch (error) {
      if (signal.aborted || error instanceof CoachInputError) throw error
      measure('fallback', started)
      const reply = fallback()
      if (error instanceof BetaError) {
        reply.fallbackReason = problem(error)
        reply.fallbackAction = error.action
        if (error.action === 'invite') setDenied(true)
      }
      return reply
    }
  }
  return { config, session, mode, show, update, read: readForSettings, fault, loaded, query, visualQuery, verifyVisualAccess, memory,
    source, canInvite, needsInvite, launched: !!launch }
}
export type CoachConnection = ReturnType<typeof useCoachConnection>
export function ModelButton({ connection }: { connection: CoachConnection }) {
  const { config, show, loaded } = connection
  const c = useColors()
  const name = !config?.enabled
    ? '本地'
    : connection.needsInvite
      ? '内测失效'
    : config.provider === 'local' || config.provider === 'beta'
      ? connection.source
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
      style={({ pressed }) => [styles.row, { minWidth: 44, minHeight: 44, gap: 3, flexWrap: 'nowrap', opacity: pressed ? 0.6 : 1 }]}
    >
      <Label muted>{name}</Label>
      <ChevronDown size={15} color={c.muted} />
    </Pressable>
  )
}

export function CoachSettings({ connection, guestWithSync, onChat, onProfile, onNote }: {
  connection: CoachConnection; guestWithSync: boolean; onChat: () => void; onProfile: () => void; onNote: () => void
}) {
  const { config, mode, show, fault, read, update, launched, canInvite, needsInvite } = connection
  const c = useColors()
  const animation = useSheetAnimation('slide')
  const savedBeta = config?.provider === 'beta'
  const [invite, setInvite] = useState('')
  const [provider, select] = useState<ManualProvider>(config && config.provider !== 'beta' ? config.provider : 'gemini')
  const [address, setAddress] = useState(config && !savedBeta && config.provider !== 'gemini' ? config.base : '')
  const [model, setModel] = useState(savedBeta ? defaultModel : config?.model ?? defaultModel)
  const [key, setKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [error, report] = useState('')
  const [waiting, wait] = useState('')
  const [expanded, expand] = useState(config?.provider === 'compatible')
  const [setup, setSetup] = useState(false)
  const [copyNote, setCopyNote] = useState('')
  const [privacy, explain] = useState(false)
  const [more, setMore] = useState(false)
  const active = useRef<AbortController | null>(null)
  const unsaved = useRef<Connection | null>(null)
  const scroll = useRef<ScrollView>(null)
  const googleMode = provider === 'gemini'
  const onDevice = provider === 'local'
  const savedLocal = config?.provider === 'local'
  const busy = !!waiting
  const cancellable = waiting.includes('测试') || waiting.includes('读取')
  const same =
    config?.provider === provider && (googleMode || config?.base === address.trim().replace(/\/+$/, ''))
  const needsKey = !same && !key.trim()
  const incomplete = needsKey || !model.trim() || (!googleMode && !address.trim())
  // Only the exact loopback origin accepted by coach-local.py belongs in a shell command.
  const localPage = Platform.OS === 'web' && /^https?:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}$/.test(location.origin)
  const pageOrigin = localPage ? location.origin : 'http://127.0.0.1:3200'
  const removeTitle = savedBeta ? '退出内测' : savedLocal ? '移除本机连接' : '删除密钥'
  const title =
    launched || mode === 'launch'
      ? '本机教练'
      : mode === 'menu' ? '切换模型'
      : mode === 'invite' || mode === 'retryJoin' ? '云端 Qwen 内测'
      : mode === 'left' ? '本机已退出内测'
      : mode === 'remove' ? removeTitle
      : mode === 'saved' ? '已连接教练' : '连接教练'
  useEffect(() => () => {
    active.current?.abort()
    if (unsaved.current) void leaveBeta(unsaved.current).catch(() => {})
  }, [])
  function change(next: Mode | null) {
    if (busy) return
    if (next === 'invite') setKey('')
    if (mode === 'invite') setInvite('')
    report('')
    show(next)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  function reset() {
    report('')
    setModels([])
    setMore(false)
  }
  function switchTo(next: ManualProvider) {
    if (busy || (mode === 'edit' && next === provider)) return
    reset()
    setSetup(false)
    setCopyNote('')
    select(next)
    setKey('')
    const saved = config?.provider === next ? config : null
    setAddress(saved?.base ?? (next === 'local' ? localBase : ''))
    setModel(saved?.model ?? (next === 'gemini' ? defaultModel : next === 'local' ? localModel : ''))
    if (next === 'local' && !savedLocal && (mode === 'menu' || Platform.OS === 'web')) {
      expand(false)
      change(Platform.OS === 'web' ? 'launch' : 'edit')
    }
  }
  async function run(action: 'list' | 'save' | 'toggle' | 'delete' | 'join') {
    if (active.current) return
    report('')
    const controller = new AbortController()
    active.current = controller
    const signal = controller.signal
    wait(action === 'list' ? '正在读取模型…' : action === 'save' ? '正在测试连接…'
      : action === 'join' ? '正在加入内测…' : '正在更新…')
    try {
      const previous = await read()
      if (signal.aborted) return
      if (action === 'toggle') {
        if (!previous) throw new CoachInputError('模型连接已更改，请重新选择。')
        if (launched && !previous.enabled && !(await availableModels(previous, signal)).includes(previous.model))
          throw Error()
        if (signal.aborted) return
        await update({ ...previous, enabled: !previous.enabled }, signal)
        if (mode === 'edit' || mode === 'launch') start()
        else show(null)
        return
      }
      let next: Connection | null = null
      if (action === 'join') {
        const pending = mode === 'retryJoin' ? unsaved.current : null
        if (!canInvite || (!pending && !invite.trim())) return
        next = pending ?? await redeemInvite(invite.trim(), signal)
        setInvite('')
      } else if (action !== 'delete') {
        next = credential(
          { provider, base: googleMode ? google : address, key, model, enabled: true },
          previous,
        )
        if (action === 'list') {
          const found = await availableModels(next, signal)
          if (signal.aborted) return
          setModels(found)
          setMore(false)
          return
        }
        next.model = modelId(model, provider)
        await askModel(next, [], testQuestion, signal)
      }
      if (signal.aborted) {
        if (next?.provider === 'beta') void leaveBeta(next).catch(() => {})
        return
      }
      wait('正在保存…')
      // A code is single-use: retry the local write, not the exchange.
      if (next?.provider === 'beta') unsaved.current = next
      await update(next, signal)
      unsaved.current = null
      setKey('')
      setInvite('')
      scroll.current?.scrollTo({ y: 0, animated: false })
      // Keep the old connection until its replacement is saved. Leaving also works offline.
      if (previous?.provider === 'beta' && previous.key !== next?.key) {
        show(next ? 'saved' : 'left')
        wait('正在退出原内测会话…')
        try {
          await leaveBeta(previous, signal)
        } catch {
          report('未能撤销原云端会话。它将在到期后失效。')
          return
        }
      }
      show(next ? 'saved' : null)
    } catch (e) {
      if (!signal.aborted) {
        if (action === 'join' && unsaved.current) {
          show('retryJoin')
          if (e instanceof ConnectionChanged) report('另一页面已更改连接。重试保存会改用刚兑换的内测。')
          return
        }
        if (e instanceof ConnectionChanged) show('menu')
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
    if (cancellable) active.current?.abort()
  }
  function choice(id: string) {
    setModel(id)
    reset()
    expand(false)
  }
  function start(destination = onChat) {
    if (Platform.OS === 'web') {
      const url = new URL(location.href)
      if (url.searchParams.get('settings') === 'coach') {
        url.searchParams.delete('settings')
        url.searchParams.set('coach', '1')
        window.history.replaceState(window.history.state, '', url.href)
      }
    }
    change(null)
    destination()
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
  }
  const builtIn = (
    <Button title="用内置练习，不连接模型" disabled={busy}
      onPress={() => (config?.enabled ? void run('toggle') : start())} />
  )
  const remove = (config || fault) && (
    <Button title={removeTitle} disabled={busy} onPress={() => change('remove')} />
  )
  const invitation = canInvite && (
    <Line title={savedBeta ? '更换邀请码' : '输入邀请码'} detail="云端 Qwen" onPress={() => change('invite')} />
  )
  const betaDetails = savedBeta && (
    <View style={{ gap: 3 }}>
      <Label>云端 Qwen · {needsInvite ? '需要新邀请码' : mode === 'saved' ? '已加入内测' : config.enabled ? '使用中' : '已暂停'}</Label>
      <Label muted size={14}>{config.model}</Label>
      {!needsInvite && !!config.expiresAt && (
        <Label muted size={14}>有效至 {new Date(config.expiresAt).toLocaleString('zh-CN')}</Label>
      )}
    </View>
  )
  const target = googleMode ? 'Google' : address.trim()
  function command(label: string, text: string) {
    return (
      <View style={{ backgroundColor: c.paper, padding: 10, borderRadius: 10 }}>
        <Label size={13}>{text}</Label>
        {Platform.OS === 'web' && (
          <Button
            title={'复制' + label}
            onPress={async () => {
              try {
                await navigator.clipboard.writeText(text)
                setCopyNote(label + '已复制。')
              } catch {
                setCopyNote('请选中命令，手动复制。')
              }
            }}
          />
        )}
      </View>
    )
  }
  return (
    <Modal transparent animationType={animation} visible onRequestClose={cancel}>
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
            {launched && mode !== 'remove' && (
              <>
                {config ? (
                  <>
                    <Label>{config.model} · {config.enabled ? '已连接' : '已暂停'}</Label>
                    <Label muted size={14}>仅连接本机，不改原设置。档案需单独授权。</Label>
                    <Button title={config.enabled ? '切换到内置练习' : '继续使用本机模型'}
                      disabled={busy} onPress={() => run('toggle')} />
                    <Button title="设置训练记忆" onPress={() => start(onProfile)} />
                    <Button title="断开本机教练" disabled={busy} onPress={() => change('remove')} />
                  </>
                ) : (
                  <Label>本机教练未连接。请重新运行启动器，使用它打开的页面。</Label>
                )}
                <Button title="返回对话" onPress={() => start()} />
              </>
            )}
            {mode === 'launch' && (
              <>
                <Label>{localModel}</Label>
                <Label size={15}>在 VS Code 里选择「AfterSwing · 启动本机教练」，按 F5。也可以在项目目录运行：</Label>
                {command('启动命令', 'npm run coach:local')}
                {!!copyNote && <Label muted size={14}>{copyNote}</Label>}
                <Label muted size={14}>加载后自动打开，无需访问码。远程开发时，按终端提示核对数字。</Label>
                <Button title="手动连接已有服务" onPress={() => { setCopyNote(''); change('edit') }} />
                {builtIn}
              </>
            )}
            {mode === 'saved' && config && (
              <>
                <View style={styles.row}>
                  <Check size={18} color={c.accent} />
                  <View style={{ flex: 1 }}>
                    {betaDetails || <Label>{modelName(config.model)} · 已保存</Label>}
                  </View>
                </View>
                {savedBeta && <Button primary title="记下今天的训练" disabled={busy} onPress={() => start(onNote)} />}
                <Button primary={!savedBeta} title="开始问教练" disabled={busy} onPress={() => start()} />
                <Button title="设置训练记忆" disabled={busy} onPress={() => start(onProfile)} />
              </>
            )}
            {canInvite && mode === 'invite' && (
              <>
                <Field
                  label="邀请码"
                  value={invite}
                  maxLength={64}
                  secureTextEntry
                  editable={!busy}
                  textContentType="none"
                  autoComplete="off"
                  autoCorrect={false}
                  autoCapitalize="none"
                  onChangeText={(value) => { report(''); setInvite(value) }}
                />
                <Label size={15}>
                  内测服务会把问题、最近最多 6 条消息和匹配的公开技术卡发给 Qwen。
                </Label>
                <Label muted size={14}>
                  7 天内限兑一次，当前设备和笔记身份可用 30 天。只开通对话，不备份笔记、不授权读取档案。
                </Label>
                {guestWithSync && (
                  <Label size={14}>访客兑换仅限此浏览器，登录后不能沿用。要同步笔记，请先登录。</Label>
                )}
                {config && <Label size={14}>加入成功后会替换这台设备上的模型连接，训练档案需重新授权。</Label>}
              </>
            )}
            {mode === 'retryJoin' && (
              <>
                <View accessibilityLiveRegion="polite">
                  <Label>{error || '邀请码已兑换，但连接还没保存。请检查存储权限后重试。'}关闭后需要新的邀请码。</Label>
                </View>
                <Button title="重试保存" primary disabled={busy} onPress={() => run('join')} />
              </>
            )}
            {!launched && mode === 'menu' && (
              <>
                {savedBeta ? (
                  <>
                    {betaDetails}
                    {!needsInvite && <Line
                      title={config.enabled ? '暂停云端 Qwen' : '恢复云端 Qwen'}
                      detail={config.enabled ? '改用内置练习' : '无需邀请码'}
                      onPress={() => run('toggle')}
                    />}
                  </>
                ) : <Line
                  title="本地教练"
                  detail={config?.enabled ? '切换' : '使用中'}
                  onPress={() => (config?.enabled ? void run('toggle') : change(null))}
                />}
                {config && !savedBeta && (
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
                    ? '内置练习，无需连接模型。'
                    : '模型参考本次对话和公开技术卡。共享档案需在「训练档案」单独授权。'}
                </Label>
                {invitation}
                {!savedLocal && (
                  <Line title="连接本机模型" onPress={() => switchTo('local')} />
                )}
                <Button
                  title={savedLocal ? '更换模型或访问码' : config && !savedBeta ? '更换模型或密钥' : '连接自己的 API'}
                  disabled={busy}
                  onPress={() => change('edit')}
                />
                {remove}
              </>
            )}
            {mode === 'remove' && (
              <>
                <Label>
                  {launched
                    ? '断开后改用内置练习。要重新连接，请再次运行启动器。停止模型请在终端按 Ctrl+C。'
                    : savedBeta
                    ? '退出后会移除这台设备上的内测连接，并尝试撤销云端会话。训练记录不变，再次加入需要新邀请码。'
                    : savedLocal
                    ? '从应用移除本机访问码，切回内置练习。模型服务和训练记录不受影响。'
                    : '将从这台设备移除连接，切回本地教练。训练记录不会改变，服务商那边的密钥仍然有效。'}
                </Label>
                <Button title={savedBeta ? '确认退出内测' : savedLocal ? '确认移除连接' : '确认删除密钥'}
                  primary disabled={busy} onPress={() => run('delete')} />
                <Button title="取消" onPress={() => change('menu')} />
              </>
            )}
            {!launched && mode === 'edit' && (
              <>
                {!savedBeta && invitation}
                <View style={{ gap: 6 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="选择模型"
                    aria-expanded={expanded}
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
                        {providers.map(([id, name]) => (
                          <Button key={id} title={name} active={provider === id}
                            disabled={busy} onPress={() => switchTo(id)} />
                        ))}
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
                        ? Platform.OS !== 'web' || localPage
                          ? '仅限本机，手机不能直连电脑。'
                          : location.protocol === 'file:'
                            ? '直接打开文件无法连接自带服务。请先在电脑上运行本地网页。'
                            : '自带服务只接受本机网页。请在运行模型的电脑上打开本地版。'
                        : '仅填写可信的 Chat Completions 服务。密钥和对话将发送到此地址。'}
                    </Label>
                  </View>
                )}
                {onDevice && (
                  <View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="本机模型怎么启动？"
                      aria-expanded={setup}
                      style={[split, { minHeight: 44 }]}
                      onPress={() => {
                        setCopyNote('')
                        setSetup(!setup)
                      }}
                    >
                      <Label size={15}>本机模型怎么启动？</Label>
                      <ChevronDown color={c.accent} size={16} style={{ transform: [{ rotate: setup ? '180deg' : '0deg' }] }} />
                    </Pressable>
                    {setup && (
                      <View style={{ gap: 10, padding: 12, backgroundColor: c.soft, borderRadius: 12 }}>
                        <Label size={14}>
                          网页和模型要在同一台电脑上运行。先准备好 {localModel} 权重和分词器，使用装有 PyTorch 和 Transformers 的 Python 环境。
                        </Label>
                        {!localPage && (
                          <>
                            <Label size={14}>在项目根目录启动已导出的网页，保持终端打开。</Label>
                            {command('网页命令', 'python3 -m http.server 3200 --bind 127.0.0.1 --directory frontend/dist')}
                            <Label size={14}>打开 {pageOrigin}/?coach=1，选择「本地 → 连接本机模型 → 手动连接已有服务」。</Label>
                          </>
                        )}
                        <Label size={14}>
                          在项目根目录另开终端，把引号里的示例路径换成本机权重目录，再运行：
                        </Label>
                        {command('模型命令', `python3 backend/local/coach-local.py "/path/to/${localModel}" --origin ${pageOrigin}`)}
                        {!!copyNote && <View accessibilityLiveRegion="polite"><Label size={14}>{copyNote}</Label></View>}
                        <Label size={14}>
                          --origin 要与网页的协议、主机和端口一致。localhost 和 127.0.0.1 不能混用。自定义端口或模型 ID 时，表单要与 --port、--model-id 一致。
                        </Label>
                        <Label size={14}>
                          看到 Ready 后，打开终端提示的访问码文件（默认 ~/.config/afterswing/coach.key），复制文件内容，粘贴到本机访问码框。不要发给别人。
                        </Label>
                      </View>
                    )}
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
                        disabled={busy || needsKey}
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
                    aria-expanded={privacy}
                    style={[styles.row, { gap: 5, minHeight: 44 }]}
                    onPress={() => explain(!privacy)}
                  >
                    <Lock size={14} color={c.muted} />
                    <View style={{ flex: 1 }}>
                      <Label muted size={13}>
                        {onDevice ? '不使用云端密钥' : '测试可能计费'}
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
                      连接测试不附带对话或档案。提问时，{onDevice ? '本机服务' : target || '所选服务商'}
                      会收到问题、本次对话最近至多 6 条文字和匹配的公开练习信息。
                      默认不附带档案。只有在「我的 → 训练档案」单独允许当前模型后，才会附上目标原文（最多 72 字）、习惯、相关练法和纠错摘要，不附带训练笔记原文、教练要求或感受原话。
                    </Label>
                  )}
                  {config && !same && <Label muted size={13}>
                    {savedBeta
                      ? '测试通过后将替换本机的内测连接。再次加入需要新邀请码。'
                      : '测试通过后将替换这台设备上保存的模型连接。'}
                  </Label>}
                </View>
              </>
            )}
            {fault && !launched && <Label muted>原连接无法读取，可重新配置或删除。</Label>}
            {!!error && mode !== 'retryJoin' && (
              <View accessibilityLiveRegion="polite">
                <Label>{error}</Label>
              </View>
            )}
            {canInvite && mode === 'invite' && !busy && (
              <>
                <Button primary title="加入内测" disabled={!invite.trim()} onPress={() => run('join')} />
                <Button title="取消" onPress={() => change(null)} />
              </>
            )}
            {mode === 'left' && !busy && <Button title="返回对话" onPress={() => start()} />}
            {busy ? (
              <Button
                title={cancellable ? waiting + '  取消' : waiting}
                onPress={cancel}
                disabled={!cancellable}
              />
            ) : (
              !launched && mode === 'edit' && (
                <>
                  {onDevice && incomplete && (
                    <View accessibilityLiveRegion="polite">
                      <Label size={14} muted>
                        {!address.trim() ? '请先填写本机地址。' : !model.trim() ? '请展开「模型」填写模型 ID。' : '请先启动本机模型服务，填入访问码后测试。'}
                      </Label>
                    </View>
                  )}
                  <Button
                    primary
                    title="测试并保存"
                    disabled={incomplete}
                    onPress={() => run('save')}
                  />
                  {onDevice && builtIn}
                  {remove}
                </>
              )
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  )
}
