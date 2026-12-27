import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import Check from 'lucide-react-native/icons/check'
import { canReviewVisual, visualCards, visualFrames, visualReviewGate, type VisualReview, type VisualReviewAudit } from '@afterswing/core/coaching/visualReview.ts'
import type { PublicSettings } from '@afterswing/core/coaching/api.ts'
import type { Dismissal } from '@afterswing/core/coaching/library.ts'
import type { Recall } from '@afterswing/core/memory/recall.ts'
import { heldVisualCards, type VisualAsset, type VisualMemory, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import type { TrainingContext, VisualCardId, VisualClip } from '@afterswing/core/training/visual.ts'
import type { CoachConnection } from '../coach/Settings'
import { Button, Field, Label, styles, useColors } from '../ui'
import { Row } from '../ui/Sections'
import { previewOnly } from '../ui/design'
import { ReviewFrames } from './ReviewFrames'

export type ReviewScope = {
  owner: string
  today: string
  connection: CoachConnection
  records: VisualRecord[]
  memory?: VisualMemory
  recall?: Recall
  holds: Dismissal[]
  readVisual: (record: VisualRecord) => Promise<VisualAsset>
  library: (id: string, replayHand?: 'left' | 'right') => void
  settings: () => void
}

export function blockedCards(scope: ReviewScope, context: TrainingContext) {
  return heldVisualCards(context, scope.holds, scope.recall)
}

export function CheckOption({ label, value, change, disabled }: {
  label: string; value: boolean; change: (checked: boolean) => void; disabled?: boolean
}) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }}
      disabled={disabled} onPress={() => change(!value)}
      style={[styles.row, { flexWrap: 'nowrap', minHeight: 44, opacity: disabled ? 0.55 : 1 }]}>
      <View style={{ width: 21, height: 21, borderWidth: 1, borderRadius: 6, borderColor: c.accent,
        alignItems: 'center', justifyContent: 'center', backgroundColor: value ? c.accent : 'transparent' }}>
        {value && <Check color={c.on} size={16} />}
      </View>
      <View style={{ flex: 1 }}><Label size={15}>{label}</Label></View>
    </Pressable>
  )
}

export type ReviewResponse = { review: VisualReview; model: string }
export type ReceivedReview = ReviewResponse & { config: PublicSettings; use: 'current' | 'local' | 'model' }

// Mounted for exactly one owner, connection, permission state, pair of clips and set of labels.
export function VisualRequest({ scope, clip, saved, history, cardId, blocked, receive }: {
  scope: ReviewScope
  clip: VisualClip
  saved?: VisualRecord
  history?: { record: VisualRecord; asset: VisualAsset }
  cardId: VisualCardId
  blocked: Set<string>
  receive: (result?: ReceivedReview, hold?: boolean) => void
}) {
  const { connection, readVisual, owner } = scope
  const { config, memory } = connection
  const [open, expand] = useState(false)
  const [preview, show] = useState(false)
  const [question, ask] = useState('')
  const [allow, consent] = useState(false)
  const [compare, shareHistory] = useState(false)
  const [extras, shareExtras] = useState(false)
  const [summary, shareSummary] = useState(false)
  const [message, tell] = useState('')
  const [audit, measure] = useState<VisualReviewAudit>()
  const active = useRef<AbortController | null>(null)
  const [pending, wait] = useState(false)
  useEffect(() => () => active.current?.abort(), [])
  const missing = visualReviewGate(clip, cardId)
  const historyOk = history && !visualReviewGate(history.asset.clip, cardId).length
  const past = compare && historyOk ? history?.asset.clip : undefined
  const frames = visualFrames(clip, cardId, extras)
  const earlier = historyOk && history ? visualFrames(history.asset.clip, cardId, extras) : []
  const count = frames.length + (past ? earlier.length : 0)
  function clear() {
    consent(false)
    shareSummary(false)
    shareHistory(false)
    shareExtras(false)
    show(false)
  }
  function cancel() {
    active.current?.abort()
    active.current = null
    wait(false)
    clear()
    tell('已停止接收。已发出的内容无法收回。')
  }
  async function send() {
    if (!config || !allow || active.current || missing.length || (saved && !scope.memory)) return
    const run = active.current = new AbortController()
    const selected = compare && historyOk ? history : undefined
    wait(true)
    receive(undefined, true)
    tell('')
    measure(undefined)
    consent(false)
    async function verifySources() {
      // Check the same IndexedDB revisions, not just the thumbnails left on screen.
      if (saved) await readVisual(saved)
      if (selected) await readVisual(selected.record)
    }
    try {
      await verifySources()
      if (run.signal.aborted) return
      const result = await connection.visualQuery({
        ownerScope: owner, cardId, question, current: clip, history: selected?.asset.clip,
        consent: { ownerScope: owner, connection: config, current: true, history: !!selected || !!saved, memory: summary, extraFrames: extras },
        recall: scope.recall, blocked: [...blocked],
      }, run.signal)
      if (run.signal.aborted) return
      await verifySources()
      if (run.signal.aborted) return
      measure(result.audit)
      if (result.ok) {
        receive({ review: result.review, model: config.model, config,
          use: summary ? 'model' : scope.memory ? 'local' : 'current' })
        expand(false)
      } else {
        // Provider downtime can fall back to the library. A refusal or unclear footage cannot.
        receive(undefined, !result.audit.requests || !!result.missingEvidence.length)
        tell([result.reason, ...result.missingEvidence].join(' '))
      }
    } catch {
      if (!run.signal.aborted) tell('这次复查的依据或授权已变化，请重新打开记录。')
    } finally {
      if (active.current === run) {
        active.current = null
        clear()
        wait(false)
      }
    }
  }
  if (blocked.has(cardId)) return <Label size={15}>这项判断或练法已在相同条件下被排除，先换一个观察点。</Label>
  if (missing.length) return <Label size={14} muted>还不能请教练复查：{missing.join(' ')}</Label>
  if (previewOnly) return <Label size={14} muted>临时体验仅供本机回放，刷新后清空。</Label>
  if (saved && !scope.memory)
    return <Label size={14} muted>历史画面只在这里回看。要交给教练复查，先在档案开启本机记忆，再单独允许发送。</Label>
  if (!canReviewVisual(config)) return (
    <View>
      <Label size={14} muted>{config?.enabled && !config.scope ? '请重新测试并保存连接。' :
        '视频复查需要支持多图和 JSON 的 Gemini 或自选兼容模型。也可以只在本机按技术卡练习。'}</Label>
      <Button title="设置在线模型" onPress={() => connection.show('menu')} />
    </View>
  )
  return (
    <View>
      <Row divider title="请教练看这一拍" detail={open ? undefined : `复查「${visualCards[cardId].name}」· 不自动发送`}
        expanded={open} onPress={() => { if (!pending) { clear(); expand(!open) } }} />
      {open && config && (
        <View style={{ gap: 5 }}>
          <Field label="这次想问什么" value={question} editable={!pending} multiline maxLength={2400}
            placeholder="选填，只会发送这里的问题，不附日记正文。" style={{ minHeight: 76, lineHeight: 23 }}
            onChangeText={q => { clear(); ask(q) }} />
          <Label size={15}>{config.model} · {config.base}</Label>
          <Label size={14} muted>
            默认只选这张卡需要的两帧。另发手标时刻、机位、持拍手、镜像、情境、整拍动作摘要、问题和技术卡。不发原片或骨架坐标。画面可能含人脸，服务商可能留存并按用量收费。
          </Label>
          {(clip.frames.length > 2 || (historyOk && history && history.asset.clip.frames.length > 2)) &&
            <CheckOption label="也发送前后画面（每拍合计最多 6 张）" value={extras} disabled={pending}
              change={v => { consent(false); shareExtras(v) }} />}
          {history && (historyOk ?
            <CheckOption label={`另发 ${history.record.date} 的 ${earlier.length} 张对照画面与动作摘要`}
              value={compare} disabled={pending} change={v => { consent(false); shareHistory(v) }} /> :
            <Label size={14} muted>上次画面不满足这张卡的要求，只在本机对照。</Label>)}
          {memory.shared && <CheckOption label="这次也附上已授权的训练记忆文字摘要" value={summary}
            disabled={pending} change={v => { consent(false); shareSummary(v) }} />}
          <Row title={`核对发送画面 · ${count} 张`} expanded={preview} onPress={() => show(!preview)} />
          {preview && <ReviewFrames current={{ clip: { ...clip, frames } }} past={past && { clip: { ...past, frames: earlier } }} />}
          <CheckOption label={`仅这一次允许发送${past ? '两拍共' : saved ? '这条历史记录的' : '本次的'} ${count} 张画面与上述内容`}
            value={allow} change={consent} disabled={pending} />
          {pending ? <Button title="停止复查" onPress={cancel} /> :
            <Button title="发送并复查" primary disabled={!allow || memory.busy} onPress={send} />}
        </View>
      )}
      <View accessibilityLiveRegion="polite">
        {!!message && <Label size={15}>{message}</Label>}
        {audit?.requests === 1 && <Label size={13} muted>
          本次请求 {(audit.elapsedMs / 1000).toFixed(1)} 秒 · {audit.frameCount} 张图{audit.totalTokens !== undefined ? ` · ${audit.totalTokens} tokens` : ''}
          {audit.historySent ? ' · 含对照帧' : ''} · 费用以服务商账单为准
        </Label>}
      </View>
    </View>
  )
}
