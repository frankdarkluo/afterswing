import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { canReviewVisual, visualCards, visualFrames, visualReviewGate, type VisualReview, type VisualReviewAudit } from '@afterswing/core/coaching/visualReview.ts'
import type { PublicSettings } from '@afterswing/core/coaching/api.ts'
import type { Dismissal } from '@afterswing/core/coaching/library.ts'
import type { Recall } from '@afterswing/core/memory/recall.ts'
import { heldVisualCards, type VisualAsset, type VisualMemory, type VisualRecord } from '@afterswing/core/memory/visualMemory.ts'
import type { TrainingContext, VisualCardId, VisualClip } from '@afterswing/core/training/visual.ts'
import type { CoachConnection } from '../coach/Settings'
import type { CardEntry } from '../technique/demo'
import { Button, Field, Label } from '../ui'
import { CheckOption, courtDate } from '../ui/Courtside'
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
  library: (id: string, replay?: CardEntry['replay']) => void
  settings: () => void
}

export function blockedCards(scope: ReviewScope, context: TrainingContext) {
  return heldVisualCards(context, scope.holds, scope.recall)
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
  if (blocked.has(cardId)) return <Label>这项判断或练法已在相同条件下被排除，先换一个观察点。</Label>
  if (missing.length) return <Label>还不能请教练复查：{missing.join(' ')}</Label>
  if (previewOnly) return <Label>临时体验，刷新后清空。</Label>
  if (saved && !scope.memory)
    return <Label>复查历史画面需先开启记忆，再单独授权发送。</Label>
  if (!canReviewVisual(config)) return (
    <View>
      <Label>{config?.enabled && !config.scope ? '请重新测试并保存连接。' :
        '复查需连接支持多图和 JSON 的模型。'}</Label>
      <Button title="设置在线模型" onPress={() => connection.show('menu')} />
    </View>
  )
  return (
    <View>
      <Row divider title="请教练看这一拍" value={visualCards[cardId].name}
        expanded={open} onPress={() => { if (!pending) { clear(); expand(!open) } }} />
      {open && config && (
        <View style={{ gap: 5 }}>
          <Field label="这次想问什么" value={question} editable={!pending} multiline maxLength={2400}
            placeholder="想问什么？（选填）" style={{ minHeight: 76, lineHeight: 23 }}
            onChangeText={q => { clear(); ask(q) }} />
          {(clip.frames.length > 2 || (historyOk && history && history.asset.clip.frames.length > 2)) &&
            <CheckOption label="也发送前后画面（每拍最多 6 张）" value={extras} disabled={pending}
              change={v => { consent(false); shareExtras(v) }} />}
          {history && (historyOk ?
            <CheckOption label={`另发 ${courtDate(history.record.date)} 对照图 ${earlier.length} 张及摘要`}
              value={compare} disabled={pending} change={v => { consent(false); shareHistory(v) }} /> :
            <Label>上次画面不符合要求，不发送。</Label>)}
          {memory.shared && <CheckOption label="附上训练记忆摘要" value={summary}
            disabled={pending} change={v => { consent(false); shareSummary(v) }} />}
          <Row title="预览" value={`${count} 张图`} label={`预览发送画面 · ${count} 张`} divider
            expanded={preview} onPress={() => show(!preview)} />
          {preview && <ReviewFrames current={{ clip: { ...clip, frames } }} past={past && { clip: { ...past, frames: earlier } }} />}
          <Label size={15}>{config.model}</Label>
          <Label size={14}>{config.base}</Label>
          <Label size={14}>随图发送：问题、技术卡、手标时刻、机位、持拍手、镜像、情境和整拍摘要。</Label>
          <Label size={14}>不含原片、骨架和球记正文。图片可能含人脸，服务商可能留存并收费。</Label>
          <CheckOption label={`允许本次发送${past ? '两拍共' : saved ? '历史记录的' : ''} ${count} 张图和上述资料`}
            value={allow} change={consent} disabled={pending} />
          {pending ? <Button title="停止复查" onPress={cancel} /> :
            <Button title="发送并复查" primary disabled={!allow || memory.busy} onPress={send} />}
        </View>
      )}
      <View accessibilityLiveRegion="polite">
        {!!message && <Label>{message}</Label>}
        {audit?.requests === 1 && <Label size={14}>
          {(audit.elapsedMs / 1000).toFixed(1)} 秒 · {audit.frameCount} 张图{audit.totalTokens !== undefined ? ` · ${audit.totalTokens} tokens` : ''}
          {audit.historySent ? ' · 含对照帧' : ''} · 费用以服务商账单为准
        </Label>}
      </View>
    </View>
  )
}
