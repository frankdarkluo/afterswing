import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Share, Text, View } from 'react-native'
import ClipboardPaste from 'lucide-react-native/icons/clipboard-paste'
import Shuffle from 'lucide-react-native/icons/shuffle'
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto'
import { localDay } from '@afterswing/core/feedback/context.mjs'
import {
  focusFor, inTime, maxSavedMemories, readProposal, savePlan, settingsOf, targetsOf, usesMemory, type PackSettings, type PendingPack, type Proposal, type Target,
} from '@afterswing/core/coaching/planExchange.ts'
import { alternateFor, focusByName } from '@afterswing/core/coaching/planCatalog.ts'
import { HeldDrill, localBasis, matchReceipt, packText, planPack, prepareReceipt, type PlanPack } from '@afterswing/core/coaching/planPack.ts'
import { planContext, type PlanContextSource } from '@afterswing/core/memory/planContext.ts'
import { confirmMemory, journalNotes, matchingShots, memorySuggestion, usableShots, type SavedMemory } from '@afterswing/core/memory/planNotes.ts'
import { isRetired } from '@afterswing/core/memory/planHistory.ts'
import type { Training } from '@afterswing/core'
import { Field, Label, styles, useColors } from '../ui'
import { CheckOption, CourtActions, CourtButton, CourtFlow, CourtText, courtDate, useCourtLayout } from '../ui/Courtside'
import { Group, Row } from '../ui/Sections'
import { previewOnly } from '../ui/design'
import type { useExchange } from '../training/data/useExchange'
import type { CoachConnection } from './Settings'
import { CoachForm, CoachSheet } from './PracticeReply'
import { ExerciseCard, FocusPicker, MemoryPreview, memoryScope, PlanConditions, ReviewPlan } from './PlanDraft'
import { PlanBench, PlanDemo } from './PlanBench'
import { PlanShare } from './PlanShare'
import { attachments, AttachmentPreview, frameSheet, type Attachment, type ReadShot } from './PlanAttachments'
import { MemoryShelf } from './PlanMemory'
import { PlanLog, type LogView } from './PlanLog'

const headings = {
  draft: '下次训练', menu: '练习选项', demo: '动作示范', focus: '训练重点', conditions: '情境与时间', memory: '分享内容',
  send: '分享内容', paste: '粘回草稿', review: '核对草稿', history: '我的计划', shelf: '我的记忆',
}
type Step = keyof typeof headings
export type PlanStart = 'draft' | 'history' | 'shelf' | { focus?: string }
type Review = { settings: PackSettings; pack: PlanPack; proposal?: Proposal }
type Preview = { pack: PlanPack; requestId: string; day: string; files: Attachment[] }
type Props = {
  start: PlanStart
  close: () => void
  exchange: ReturnType<typeof useExchange>
  memory: CoachConnection['memory']
  source?: PlanContextSource
  readSource: () => Promise<PlanContextSource>
  readShot: ReadShot
  left: boolean
  addShot?: (row: Training) => void
  sessions: Training[]
  write: (id: string, row: Training, expected?: Training) => Promise<void>
}
const noMemory: Pick<PackSettings, 'profile' | 'practice' | 'visual' | 'notes' | 'images'> = {
  profile: false, practice: false, visual: false, notes: [],
}
function targetSettings([main, ...more]: Target[], minutes: PackSettings['minutes']): PackSettings {
  return { ...main, minutes, ...noMemory, ...(more.length && { more }) }
}
const emptyMemories: SavedMemory[] = []
const hash = (text: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, text)
const web = Platform.OS === 'web'
const changed = '依据或授权已变化，请重新核对。'
const stale = '当前训练包已更换或已采纳，请重新核对。'
const describe = (s: PackSettings) => `${targetsOf(s).map(t => focusFor(t.cardId).label).join('、')} · ${s.minutes} 分钟`

function download(href: string, filename: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.referrerPolicy = 'no-referrer'
  document.body.appendChild(link)
  try { link.click() } finally { link.remove() }
}

function downloadFile(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  try { download(url, filename) } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
}

// No provider is contacted. The player controls pasting and attaching any image.
async function handOff(text: string, file: boolean) {
  if (!web) {
    const result = await Share.share({ message: text })
    return result.action === Share.dismissedAction ? '已取消分享。' : '请在自己的 AI 对话中继续。'
  }
  if (file) {
    downloadFile(new Blob([text], { type: 'text/markdown;charset=utf-8' }), 'AfterSwing-plan.md')
    return '请在下载列表查看训练包。'
  }
  await navigator.clipboard.writeText(text)
  return '训练包已复制，请粘到 AI 对话里。'
}

export function PlanHandoff(props: Props) {
  const [target, choose] = useState<PackSettings>(() => {
    const preset = typeof props.start === 'object' && props.start.focus ? focusByName(props.start.focus) : focusFor('fh-17')
    return { cardId: preset.id, situation: preset.settings[0], minutes: 20, ...noMemory }
  })
  const [start, open] = useState<Step>(typeof props.start === 'string' ? props.start : props.start.focus ? 'conditions' : 'focus')
  // A permission change must discard copies, previews and unsaved private selections.
  return <CourtFlow key={props.memory.generation}>
    <Panel {...props} first={start} target={target} choose={choose}
      enable={() => { open('memory'); void props.memory.change('local') }} />
  </CourtFlow>
}

function Panel({ close, exchange, memory, source, readSource, target, choose, first, enable, readShot, sessions, write, left, addShot }: Props & {
  target: PackSettings; choose: (s: PackSettings) => void; first: Step; enable: () => void
}) {
  const [step, setStep] = useState(first)
  const [fromLesson, promptSituation] = useState(first === 'conditions' || first === 'focus')
  const [shownItem, showItem] = useState(0)
  const [standardOnly, forceStandard] = useState(false)
  const [logView, setLogView] = useState<LogView>('list')
  const [scope, setScope] = useState(noMemory)
  const [preview, setPreview] = useState<Preview>()
  const [review, setReview] = useState<Review>()
  const [ticket, setTicket] = useState<PendingPack>()
  const [raw, edit] = useState('')
  const [show, expand] = useState(false)
  const [approved, approve] = useState(false)
  const [manual, fallback] = useState('')
  const [notice, say] = useState('')
  const [busy, wait] = useState(false)
  const active = useRef(true)
  const working = useRef(false)
  const runClose = useRef<(() => void) | null>(null)
  const copyPreview = useRef<View>(null)
  const c = useColors()
  const { dark, pad } = useCourtLayout()
  const icon = { size: 17, color: dark ? c.ink : c.accent, strokeWidth: 1.8 }
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    if (!web || step !== 'send' || !show) return
    const tick = requestAnimationFrame(() =>
      (copyPreview.current as unknown as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(tick)
  }, [step, show])
  const today = localDay()
  const { plans, pending, memories = emptyMemories } = exchange.state
  const loading = busy || memory.busy || exchange.busy
  const settings = useMemo(() => ({ ...target, ...scope }), [target, scope])
  const checking = step === 'review' && review ? review.settings : step === 'paste' && ticket ? ticket : settings
  const shots = useMemo(() => step === 'review' ? usableShots(source, today, plans) :
    step === 'shelf' ? usableShots(source, today, plans, true) : [], [source, today, plans, step])
  const originals = useMemo(() => step === 'shelf' ? journalNotes(source, plans, today, true) : [], [source, plans, today, step])
  const options = useMemo(() => step === 'memory' && web ? matchingShots(settings, source, today, plans) : [],
    [settings, source, today, plans, step])
  // Sharing starts from the public tasks, not from the personalized on-court preview.
  const audience = !standardOnly && (step === 'draft' || step === 'conditions' || (step === 'review' && !review?.proposal))
    ? 'player' : 'share'
  const current = useMemo(() => {
    if (!['draft', 'conditions', 'send', 'memory', 'review', 'paste'].includes(step)) return
    try {
      return { pack: planPack(settingsOf(checking), today, source, plans, memories, audience) }
    } catch (error) {
      return { error: message(error), held: error instanceof HeldDrill ? error.index : undefined }
    }
  }, [checking, today, source, plans, memories, step, audience])

  function switchTo(next: Step) {
    say(''); expand(false); approve(false); fallback('')
    if (next === 'draft') setScope(noMemory)
    if (next !== 'history') setLogView('list')
    if (next !== 'send' && next !== 'paste') setPreview(undefined)
    if (next !== 'review') setReview(undefined)
    if (next !== 'paste' && next !== 'review') edit('')
    setStep(next)
  }
  function resetTarget(items: Target[], minutes = settings.minutes, index = 0) {
    choose(targetSettings(items, minutes))
    showItem(index)
    forceStandard(false)
    setScope(noMemory)
  }
  function message(error: unknown) {
    return error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message) ? error.message : '未能核对本机记录，请稍后重试。'
  }
  async function run(task: () => Promise<void>) {
    if (!exchange.ready || loading || working.current) return false
    working.current = true
    wait(true)
    say('')
    try {
      await task()
      return true
    } catch (error) {
      if (active.current) say(message(error))
      return false
    } finally {
      working.current = false
      if (active.current) wait(false)
    }
  }
  async function guard() {
    if (!previewOnly) await memory.verify(memory.enabled ? 'local' : 'current')
    if (!active.current) throw Error(changed)
  }
  async function freshSource() {
    await exchange.verify()
    await guard()
    const input = memory.enabled ? await readSource().catch(() => { throw Error('请先检查笔记的更新或冲突，再重新准备。') }) : undefined
    await guard()
    return input
  }
  async function check(s: PackSettings, p?: PendingPack) {
    if (p && pending?.requestId !== p.requestId) throw Error(stale)
    const input = await freshSource()
    const pack = planPack(settingsOf(s), localDay(), input, plans, memories, audience)
    if (p) await matchReceipt(p, pack, localDay(), hash)
    await guard()
    return { pack, input }
  }
  function paste(p: PendingPack) {
    setTicket(p); edit(''); switchTo('paste')
  }
  function prepare(pack: PlanPack) {
    void run(async () => {
      const files = settings.images?.length ? await attachments(settings, matchingShots(settings, source, today, plans), readShot) : []
      if (files.length && JSON.stringify((await check(settings)).pack) !== JSON.stringify(pack)) throw Error(changed)
      setPreview({ pack, files, day: today, requestId: randomUUID() })
      switchTo('send')
    })
  }
  function send(file: boolean) {
    if (!preview || (preview.files.length && !approved)) return
    void run(async () => {
      const { pack, requestId, day, files } = preview
      const receipt = await prepareReceipt(settings, pack, requestId, day, hash)
      const sheet = files.length ? await frameSheet(files) : undefined
      await matchReceipt(receipt, (await check(settings)).pack, localDay(), hash)
      await guard()
      await exchange.save({ ...exchange.state, pending: receipt })
      await guard()
      paste(receipt)
      const content = packText(pack, requestId, day)
      if (sheet) downloadFile(sheet, 'AfterSwing-frames.jpg')
      try {
        const result = await handOff(content, file)
        say(sheet ? '文字已复制，请一并附上下载的配图。' : result)
      } catch {
        fallback(content)
        say('无法自动复制或分享，请手动复制下面的训练包。' + (sheet ? '请另附下载的配图。' : ''))
      }
    })
  }
  function readBack(p: PendingPack) {
    void run(async () => {
      const { pack } = await check(p, p)
      const proposal = readProposal(raw, p)
      setReview({ settings: settingsOf(p), pack, proposal })
      switchTo('review')
    })
  }
  const available = exchange.ready && !exchange.failed
  const draft = current?.pack
  const targets = targetsOf(settings)
  const index = current?.held ?? Math.min(shownItem, targets.length - 1)
  const basis = useMemo(() => step === 'draft' && available && memory.enabled && (current?.pack || current?.held !== undefined)
    ? localBasis(settings, today, source, plans, memories, index, current.pack?.local) : undefined,
  [step, available, memory.enabled, current, settings, today, source, plans, memories, index])
  const original = preview && draft && JSON.stringify(draft) === JSON.stringify(preview.pack)
  const liveReview = review && draft && JSON.stringify(draft) === JSON.stringify(review.pack) &&
    (!review.proposal || (ticket && pending?.requestId === ticket.requestId && inTime(ticket, today)))
  const innerScroll = available && (['draft', 'focus', 'conditions', 'history', 'memory', 'send'].includes(step) ||
    (step === 'review' && !!liveReview))
  const back = <CourtButton title="返回初稿" disabled={loading} onPress={() => switchTo('draft')} />
  const status = !!notice && <View accessibilityLiveRegion="polite"><CourtText>{notice}</CourtText></View>
  const logDate = typeof logView === 'object' ? logView.date : undefined
  const showBack = step === 'shelf' || (step === 'history' && logView === 'list') ||
    (step === 'review' && liveReview && !review?.proposal)
  const title = logDate ? '写球记' : logView === 'link' ? '关联球记' : step === 'review' && !review?.proposal ? '这次练习' :
    step === 'send' && original ? `${settings.minutes} 分钟` :
    step === 'conditions' && !fromLesson ? '建议练量' : step === 'demo' ? `${focusFor(targets[index].cardId).label} · 示范` : headings[step]
  const returnToDraft = step === 'memory' || step === 'demo' || step === 'menu' || (step === 'conditions' && !fromLesson)
  function dismiss() {
    if (working.current || exchange.busy) return
    if (returnToDraft) return switchTo('draft')
    if (step === 'send') return switchTo('memory')
    const exit = runClose.current ?? close
    exit()
  }
  function swap() {
    const { cardId, situation, alternate } = targets[index]
    const reusedAlternate = draft?.local === 'retry' &&
      draft.draft.exercises[index].instruction === alternateFor(cardId, situation)
    const next = targets.map((t, i): Target => i === index ? { ...t, alternate: alternate || reusedAlternate ? undefined : true } : t)
    // A different target may itself need an alternative. Never cycle back to a held drill.
    try {
      planPack(targetSettings(next, settings.minutes), today, source, plans, memories)
    } catch (e) {
      if (!(e instanceof HeldDrill)) return say(message(e))
      if (e.index === index) return say('另一种练法已放下，请换个训练重点。')
    }
    resetTarget(next, settings.minutes, index)
    forceStandard(!!alternate || reusedAlternate)
    say('')
  }
  const pasteAction = pending && <CourtButton title="粘回草稿" icon={<ClipboardPaste {...icon} />}
    disabled={loading} onPress={() => paste(pending)} />
  const originalAction = show ? '收起原文' : '查看原文'
  return (
    <CoachSheet key={step} court soften={step === 'memory' || step === 'send'} title={title} scroll={!innerScroll} close={dismiss}
      closeLabel={returnToDraft ? '返回初稿' : step === 'send' ? '修改分享内容' : '关闭训练计划'}
      closeText={step === 'send' ? '修改' : returnToDraft ? '返回' : undefined}
      menu={step === 'draft' && available && !loading ? () => switchTo('menu') : undefined}
      action={step === 'draft' && available ? <CourtButton title="分享给 AI" label="手动分享给 AI" disabled={loading}
        onPress={() => switchTo('memory')} />
        : showBack ? back
        : logDate && <CourtText size={14} style={{ fontWeight: '500' }}>{courtDate(logDate)}</CourtText>}>
      {previewOnly && <View style={innerScroll && { paddingHorizontal: pad }}><CourtText size={14}>临时体验 · 刷新后清空</CourtText></View>}
      {!available ? <Label>{exchange.failed ? '暂时读不到本机计划，请重新打开或检查存储。' : '正在读取计划…'}</Label> : <>
        {step === 'draft' && <CoachForm court footer={<>
          {status}
          {draft ? <CourtActions secondary={<CourtButton title="换个练法" icon={<Shuffle {...icon} />} disabled={loading} onPress={swap} />}>
            <CourtButton title="开始练习" primary disabled={loading}
              onPress={() => { setReview({ settings, pack: draft }); switchTo('review') }} />
          </CourtActions> : current?.held !== undefined ?
            <CourtActions secondary={<CourtButton title="换训练重点" disabled={loading} onPress={() => switchTo('focus')} />}>
              <CourtButton title="换个练法" primary disabled={loading} onPress={swap} />
            </CourtActions> : <CourtButton title="换训练重点" primary disabled={loading} onPress={() => switchTo('focus')} />}
        </>}>
          <PlanBench pack={draft} targets={targets} index={index}
            read={readShot} basis={basis} left={left} select={showItem} error={current?.held === undefined ? current?.error : undefined}
            pick={() => switchTo('focus')} modify={() => switchTo('conditions')} demo={() => switchTo('demo')} />
          {pending && <Row title="粘回 AI 计划" value={inTime(pending, today) ? '待核对' : '已过期'}
            divider onPress={() => paste(pending)} />}
        </CoachForm>}
        {step === 'demo' && <PlanDemo id={targets[index].cardId} left={left} />}
        {step === 'menu' && <Group plain>
          <Row title="训练重点" value={targets.length > 1 ? `${targets.length} 项` : focusFor(settings.cardId).label}
            onPress={() => switchTo('focus')} />
          <Row title="情境与时间" value={`${targets.length > 1 ? '分项设置' : settings.situation} · ${settings.minutes} 分钟`}
            divider onPress={() => switchTo('conditions')} />
          <Row title="我的计划" value={plans.length ? `${plans.length} 份` : undefined} divider onPress={() => switchTo('history')} />
          {(memory.enabled || !!memories.length) && <Row title="我的记忆" divider onPress={() => switchTo('shelf')} />}
        </Group>}
        {step === 'focus' && <FocusPicker target={target} empty={fromLesson}
          choose={items => { resetTarget(items); switchTo(fromLesson ? 'conditions' : 'draft') }}
          back={() => fromLesson ? close() : switchTo('draft')} />}
        {step === 'conditions' && <PlanConditions target={target} pack={draft} index={index} requireChoice={fromLesson}
          done={(items, minutes) => {
            resetTarget(items, minutes, index)
            if (standardOnly && items[index].situation === targets[index].situation) forceStandard(true)
            promptSituation(false)
            switchTo('draft')
          }} />}
        {step === 'memory' && <CoachForm court footer={<>
          {status}
          <CourtActions secondary={pasteAction}>
            <CourtButton title="预览" label="预览训练包" primary disabled={!draft || loading} onPress={() => draft && prepare(draft)} />
          </CourtActions>
        </>}>
          <PlanShare settings={settings} pack={draft} enabled={memory.enabled} disabled={loading}
            hasProfile={source?.entries.some(e => 'type' in e && e.type === 'profile' && !!(e.hand || e.frequency || e.backhand))}
            shots={options} read={readShot} change={scope => { setScope(scope); say('') }} />
          {!memory.enabled && (previewOnly ? <CourtText>临时体验不读取记录。</CourtText> :
            <View style={{ borderTopColor: c.line, borderTopWidth: 1 }}>
              <CourtButton title="开启本机记忆" style={{ justifyContent: 'flex-start' }} commit disabled={loading} onPress={enable} />
              <CourtText size={14}>开启后可查档案和球记，勾选才分享。</CourtText>
            </View>)}
          {!draft && <CourtText>{current?.error}</CourtText>}
          {!!memory.error && <CourtText>{memory.error}</CourtText>}
        </CoachForm>}
        {step === 'send' && preview && <CoachForm court footer={<>
          {status}
          {original && <>
            <View accessibilityLiveRegion="polite">
              <Row title={originalAction} label={originalAction} divider expanded={show} onPress={() => expand(!show)}
                value={memoryScope(preview.pack, preview.files.length, usesMemory(settings))} />
            </View>
            {preview.files.length > 0 && <CheckOption divider label={`已核对，允许本次导出 ${preview.files.length} 张图`}
              value={approved} change={approve} disabled={loading} />}
            {pending && <CourtText size={14}>将替换上次待回填的训练包。</CourtText>}
            <CourtActions secondary={pasteAction}>
              <CourtButton primary commit title={!web ? '分享训练包' : preview.files.length ? '复制文字并下载配图' : '复制文字'}
                label={web && !preview.files.length ? '复制训练包' : undefined}
                disabled={loading || (!!preview.files.length && !approved)} onPress={() => send(false)} />
            </CourtActions>
          </>}
        </>}>
          {!original ? <CourtText>{changed}</CourtText> : <View style={{ gap: 8 }}>
            {preview.pack.draft.exercises.map((item, i) => <ExerciseCard preview key={i} item={item} divider={!!i}
              situation={preview.pack.task[i].situation} />)}
            <MemoryPreview preview pack={preview.pack} />
            {preview.files.length > 0 && <AttachmentPreview files={preview.files} />}
            {show && <View ref={copyPreview} style={{ gap: 8 }}>
              <Field label="训练包全文" editable={false} multiline style={{ height: 210 }}
                value={packText(preview.pack, preview.requestId, preview.day)} />
              {web && <View style={[styles.row, { justifyContent: 'space-around' }]}>
                {!preview.files.length && <CourtButton title="下载训练包" commit disabled={loading} onPress={() => send(true)} />}
                <CourtButton title="单独下载 Skill" commit disabled={loading} onPress={() =>
                  download('./core/coaching/skills/afterswing-plan/SKILL.md', 'SKILL.md')} />
              </View>}
            </View>}
          </View>}
        </CoachForm>}
        {step === 'paste' && ticket && <>
          <Label size={18}>{describe(ticket)}</Label>
          {pending?.requestId !== ticket.requestId ? <Label>{stale}</Label> : <>
            {!inTime(ticket, today) ? <Label>这份训练包已过期，请按最近的记录重新准备。</Label>
            : usesMemory(ticket) && !memory.enabled ? <Label>本机记忆已关闭。重新开启后可核对，放弃回填则作废。</Label>
            : manual && !original ? <Label>{changed}</Label> : <>
              {status}
              {!!manual && (web ?
                <Field label="手动复制训练包" selectTextOnFocus editable={false} multiline value={manual} style={{ height: 170 }} />
                : <Text selectable><Label>{manual}</Label></Text>)}
              <CourtText>生成后 7 天内粘回 JSON。</CourtText>
              <Field label="粘贴 AI 计划" placeholder={'{ … }'} value={raw} multiline editable={!loading}
                onChangeText={text => { edit(text); say(''); expand(false) }} autoCapitalize="none" autoCorrect={false} style={{ height: 157 }} />
              <CourtButton title="预览" label="预览计划" primary disabled={loading || !raw.trim()} onPress={() => readBack(ticket)} />
            </>}
          </>}
          {pending?.requestId !== ticket.requestId ? back : <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {show ? <>
              <CourtButton title="取消" disabled={loading} onPress={() => expand(false)} />
              <CourtButton title="确认放弃本次回填" destructive commit disabled={loading} onPress={() =>
                void run(async () => { await exchange.save({ plans, memories }); setTicket(undefined); switchTo('draft') })} />
            </> : <>
              <CourtButton title="放弃本次回填" disabled={loading} onPress={() => expand(true)} />
              {back}
            </>}
          </View>}
        </>}
        {step === 'review' && review && (!liveReview ? <><Label>{changed}</Label>{back}</> :
          <ReviewPlan {...review} left={left} shots={shots} read={readShot} busy={loading} message={notice}
            back={() => review.proposal ? switchTo('paste') : switchTo('draft')}
            accept={(items, picks) => void run(async () => {
              const { settings: picked, proposal } = review
              if (proposal && !ticket) throw Error(stale)
              const { pack, input } = await check(picked, proposal ? ticket : undefined)
              if (JSON.stringify(pack) !== JSON.stringify(review.pack)) throw Error(changed)
              const day = localDay()
              if (input) {
                const rows = input.entries.filter((e): e is Training => 'blocks' in e)
                for (const item of items) {
                  const focus = focusByName(item.focus)
                  const question = `${focus.category} · ${item.focus} · ${item.situation}，怎么练？`
                  const ctx = planContext({ ...noMemory, question, cardId: focus.id, situation: item.situation, today: day }, input)
                  if (ctx.blocked || isRetired(item, plans, day, rows)) throw Error(`「${item.focus}」已被放下，请改练法或移除。`)
                }
              }
              const live = usableShots(input, day, plans)
              const added = picks.map(p => confirmMemory(p, live, day, randomUUID()))
              const state = savePlan(exchange.state, picked, day, randomUUID(), items,
                proposal && { requestId: ticket!.requestId, memories: added })
              await exchange.save(state)
              setScope(noMemory); setTicket(undefined)
              switchTo(items.length ? 'history' : 'shelf')
              if (added.length && !items.length) say(`已保存 ${added.length} 条记忆。`)
            })} />)}
        {step === 'history' && <>
          {!!status && <View style={{ paddingHorizontal: 20 }}>{status}</View>}
          <PlanLog plans={plans} busy={loading} sessions={sessions} write={write} verify={exchange.verify} runClose={runClose}
            onView={setLogView} addShot={addShot}
            save={next => exchange.save({ ...exchange.state, plans: next })}
            again={p => {
              resetTarget(p.items.map(i => ({ cardId: focusByName(i.focus).id, situation: i.situation })), p.minutes)
              switchTo('draft')
            }} />
        </>}
        {step === 'shelf' && <>
          {status}
          <MemoryShelf notes={memories} busy={loading} shots={shots} read={readShot} enabled={memory.enabled}
            originals={originals} today={today} add={picks => run(async () => {
              if (memories.length + picks.length > maxSavedMemories) throw Error('本机记忆已满，请先移除不需要的记忆。')
              const input = await freshSource()
              const live = journalNotes(input, plans, localDay())
              const available = usableShots(input, localDay(), plans)
              const added = picks.map(({ origin, choice }) => {
                const original = live.find(o => o.origin === origin)
                if (!original || memories.some(m => m.origin === origin)) throw Error(changed)
                return confirmMemory(choice, available, original.date, randomUUID(), original)
              })
              await exchange.save({ ...exchange.state, memories: [...added, ...memories] })
              say(`已保存 ${added.length} 条记忆。`)
            })}
            save={(before, choice) => run(async () => {
              const next = memories.filter(m => m.id !== before.id)
              if (choice) {
                const { shot, ...fields } = choice
                if (!memorySuggestion.safeParse(fields).success) throw Error('请核对这条记忆。')
                const input = shot || before.origin ? await freshSource() : undefined
                const original = before.origin ? journalNotes(input, plans, today, true).find(o => o.origin === before.origin) : undefined
                if (before.origin && !original) throw Error(changed)
                next.unshift(confirmMemory(choice, usableShots(input, today, plans, true), before.date, before.id, original))
              }
              await exchange.save({ ...exchange.state, memories: next })
            })} />
        </>}
      </>}
    </CoachSheet>
  )
}
