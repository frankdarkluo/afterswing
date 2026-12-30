import { localDay, recentOn } from '@afterswing/core/feedback/context.mjs'
import { useRef, useState, type ReactNode } from 'react'
import { Keyboard, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { playFrequencies, throughDay, type PersonalModel, type Profile, type StrategyMemory, type Turn } from '@afterswing/core'
import { applyFeedback } from '@afterswing/core/coaching/notebook.mjs'
import { Group, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import { CourtButton, CourtText, spaceToggle } from '../ui/Courtside'
import { useSheetAnimation } from '../ui/Motion'
import { LanguagePreferences, type Language } from './Language'
import { practiceLabel, StrategyCard } from './Strategy'
import type { CoachConnection } from '../coach/Settings'
import { selectRecall, shareableHint, sharedGoal, type Recall } from '@afterswing/core/memory/recall.ts'
import { Button, Field, Label, font, styles, useColors, useVisibleField } from '../ui'
import { practiceTap } from '../ui/practiceTap'

type Props = {
  visible: boolean
  notice: ReactNode
  back: () => void
  clearNotice: () => void
  profile?: Profile
  model: PersonalModel
  turns: Turn[]
  recall: Recall
  language: Language
  connection: CoachConnection
  open: (strategy: StrategyMemory) => void
  save: (value: Profile | Turn) => Promise<boolean>
  chat: () => void
}

function ProfilePage({ header, notice, children, onEscape }: {
  header: ReactNode; notice: ReactNode; children: ReactNode; onEscape?: () => void
}) {
  const scroll = useRef<ScrollView>(null)
  useVisibleField(scroll, !!onEscape)
  const bar = (
    <View style={[styles.wrap, { paddingTop: 12, paddingBottom: 0 }]}>
      <PageHeader>{header}</PageHeader>
      {notice}
    </View>
  )
  // Leave the actions next in the tab order after the last field, even when pinned at the top.
  const webForm = Platform.OS === 'web' && !!onEscape
  return (
    <View style={{ flex: 1, flexDirection: webForm ? 'column-reverse' : 'column' }}
      {...(webForm && { onKeyDownCapture(e: React.KeyboardEvent) {
        if (e.key === 'Escape' && !e.repeat && !e.nativeEvent.isComposing && e.keyCode !== 229) onEscape()
      } })}>
      {!webForm && bar}
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.wrap, { paddingTop: 0 }]}>
        {children}
      </ScrollView>
      {webForm && bar}
    </View>
  )
}

function ProfileLine({ title, divider, children }: { title: string; divider?: boolean; children: ReactNode }) {
  const c = useColors()
  return <View style={[styles.row, { flexWrap: 'nowrap', justifyContent: 'space-between', gap: 6, minHeight: 46,
    borderTopColor: c.line, borderTopWidth: divider ? 1 : 0 }]}>
    <CourtText strong style={{ flexShrink: 0, maxWidth: '48%' }}>{title}</CourtText>
    {children}
  </View>
}

function Segments<T extends string>({ options, value, change }: {
  options: readonly T[]; value?: T; change: (v: T) => void
}) {
  const c = useColors()
  return <View style={{ flexDirection: 'row', width: 136, flexShrink: 1, minWidth: 88 }}>
    <View pointerEvents="none" style={{ position: 'absolute', inset: 0, marginVertical: 6, borderRadius: 10, backgroundColor: c.paper }} />
    {options.map(option => {
      const selected = value === option
      return <Pressable key={option} accessibilityRole="button" accessibilityLabel={option}
        aria-pressed={Platform.OS === 'web' ? selected : undefined}
        accessibilityState={Platform.OS === 'web' ? undefined : { selected }}
        onPress={() => { Keyboard.dismiss(); practiceTap(); change(option) }}
        style={({ pressed }) => ({ flex: 1, minWidth: 44, minHeight: 44, paddingVertical: 8, paddingHorizontal: 2,
          justifyContent: 'center', opacity: pressed ? 0.65 : 1 })}>
        <View style={{ minHeight: 28, justifyContent: 'center', borderRadius: 8,
          ...(selected && { backgroundColor: c.panel, borderWidth: 1, borderColor: c.line }) }}>
          <CourtText strong={selected} style={{ textAlign: 'center', color: selected ? c.accent : c.muted }}>{option}</CourtText>
        </View>
      </Pressable>
    })}
  </View>
}

const inline = { flex: 1, minWidth: 44, minHeight: 44, textAlign: 'right', padding: 2, borderWidth: 0, borderRadius: 6 } as const

// The first stop clears the rating. Custom values from older profiles stay editable as text.
const levels = ['', ...Array.from({ length: 13 }, (_, i) => (1 + i / 2).toFixed(1))]
function Rating({ value = '', change }: { value?: string; change: (value: string) => void }) {
  const c = useColors()
  const step = value ? levels.findIndex(level => !!level && Number(level) === Number(value)) : 0
  const last = levels.length - 1
  const percent = step * 100 / last
  return <View style={[styles.row, { flex: 1, maxWidth: 280, flexWrap: 'nowrap', justifyContent: 'flex-end', gap: 6 }]}>
    {step >= 0 && (Platform.OS === 'web' ? <>
      <style>{`
        .ntrp::-webkit-slider-thumb { appearance:none; width:16px; height:16px; border-radius:50%; background:currentColor }
        .ntrp::-moz-range-thumb { width:16px; height:16px; border:0; border-radius:50%; background:currentColor }
      `}</style>
      <input className="ntrp" type="range" aria-label="调整 NTRP" aria-valuetext={value || '未评级'} min={0} max={last} value={step}
        style={{ flex: 1, minWidth: 44, height: 44, margin: 0, padding: 0, appearance: 'none', cursor: 'ew-resize',
          color: value ? c.accent : c.muted,
          background: `linear-gradient(to right,${c.accent} ${percent}%,${c.line} ${percent}%) center/100% 4px no-repeat` }}
        onChange={e => change(levels[e.target.valueAsNumber])} />
    </> :
      <Button title="−" label="降低 NTRP" disabled={!step} onPress={() => change(levels[step - 1])} />)}
    <Field label="NTRP" keyboardType="decimal-pad" placeholder="—" style={[inline, step >= 0 && { flex: 0, width: 48 }]}
      value={value} onChangeText={change} />
    {Platform.OS !== 'web' && step >= 0 &&
      <Button title="＋" label="提高 NTRP" disabled={step === last} onPress={() => change(levels[step + 1])} />}
  </View>
}

const empty: Profile = { id: 'profile', type: 'profile', goal: '' }

function profileValues(p: Profile = empty) {
  const filled = (text?: string) => typeof text === 'string' && !text.trim() ? undefined : text
  return { ...p, goal: p.goal.trim(), ntrp: filled(p.ntrp), years: filled(p.years),
    coachNote: p.hasCoach ? filled(p.coachNote) : undefined }
}

function ProfileEditor({ profile, save, connection, close, autoFocus, notice, visible, clearNotice }: Props & {
  close: () => void; autoFocus: boolean
}) {
  const [initial] = useState(profile)
  const [draft, edit] = useState(initial ?? empty)
  const [choosing, showChoices] = useState(false)
  const frequencyButton = useRef<View>(null)
  if (!visible) return null
  const { hand, backhand, frequency, hasCoach } = draft
  const stale = JSON.stringify(initial) !== JSON.stringify(profile)
  const updated = profileValues(draft)
  const changed = JSON.stringify(updated) !== JSON.stringify(profileValues(initial))
  function closeChoices() {
    showChoices(false)
    requestAnimationFrame(() => frequencyButton.current?.focus())
  }
  function chooseCoach(yes: boolean) {
    // Don't turn a previously unset preference into an explicit “no” on a round trip.
    edit({ ...draft, hasCoach: yes === !!initial?.hasCoach ? initial?.hasCoach : yes })
  }
  function cancel() {
    clearNotice()
    close()
  }
  return (
    <ProfilePage onEscape={choosing ? closeChoices : cancel} notice={stale ? (
      <View accessibilityRole="alert" style={{ marginBottom: 10 }}><Label size={14}>档案已有更新。请先复制改动，再取消查看新版。</Label></View>
    ) : notice} header={<View style={[styles.row, { flex: 1, flexWrap: 'nowrap', gap: 0 }]}>
      <View style={{ minWidth: 64, alignItems: 'flex-start' }}><Button title="取消" onPress={cancel} /></View>
      <View style={{ flex: 1, alignItems: 'center' }}><Label pageTitle size={21} balance>训练档案</Label></View>
      <Button primary title="保存" label="保存资料" disabled={stale || !changed} onPress={async () => {
        if (await save(updated)) close()
      }} />
    </View>}>
      <Group>
        <ProfileLine title="当前目标">
          <Field label="当前目标" style={inline} placeholder="选填" autoFocus={autoFocus} value={draft.goal}
            onChangeText={goal => edit({ ...draft, goal })} />
        </ProfileLine>
        {connection.memory.shared && <View style={{ paddingBottom: 8 }}><Label muted size={13}>当前模型可参考目标前 72 字和打球习惯。请勿填写私人信息。</Label></View>}
      </Group>
      <Group contentStyle={{ marginTop: 12 }}>
        <ProfileLine title="持拍手">
          <Segments options={['左手', '右手'] as const} value={hand} change={v => edit({ ...draft, hand: hand === v ? undefined : v })} />
        </ProfileLine>
        <ProfileLine title="反拍技术" divider>
          <Segments options={['单反', '双反'] as const} value={backhand} change={v => edit({ ...draft, backhand: backhand === v ? undefined : v })} />
        </ProfileLine>
        <Row ref={frequencyButton} title="打球频率" value={frequency} expanded={choosing} divider
          onPress={() => { Keyboard.dismiss(); showChoices(!choosing) }} />
        {choosing && <View style={[styles.row, { gap: 4, alignItems: 'stretch', paddingBottom: 8 }]}>
          {playFrequencies.map(option => (
            <CourtButton key={option} title={option} active={frequency === option}
              style={{ flexGrow: 1, flexBasis: '46%', minWidth: 108 }}
              onPress={() => {
                edit({ ...draft, frequency: frequency === option ? undefined : option })
                closeChoices()
              }} />
          ))}
        </View>}
      </Group>
      <Group contentStyle={{ marginTop: 12 }}>
        <ProfileLine title="NTRP">
          <Rating value={draft.ntrp} change={ntrp => edit({ ...draft, ntrp })} />
        </ProfileLine>
        <ProfileLine title="球龄（年）" divider>
          <Field label="球龄（年）" placeholder="选填" keyboardType="decimal-pad" style={inline} value={draft.years ?? ''}
            onChangeText={years => edit({ ...draft, years })} />
        </ProfileLine>
      </Group>
      <Group contentStyle={{ marginTop: 12 }}>
        <ProfileLine title="固定教练">
          <Segments options={['有', '没有'] as const} value={hasCoach ? '有' : '没有'} change={v => chooseCoach(v === '有')} />
        </ProfileLine>
        {hasCoach && <ProfileLine title="教练要求" divider>
          <Field label="教练当前要求（可选）" placeholder="选填" style={inline} value={draft.coachNote ?? ''}
            onChangeText={coachNote => edit({ ...draft, coachNote })} />
        </ProfileLine>}
      </Group>
    </ProfilePage>
  )
}

function Permission({
  title, detail, checked, disabled, change, divider,
}: {
  title: string; detail: string; checked: boolean; disabled: boolean; change: () => void; divider?: boolean
}) {
  const c = useColors()
  return (
    <Pressable
      {...spaceToggle(change, disabled)}
      accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={detail}
      accessibilityState={{ checked, disabled }} aria-checked={checked} disabled={disabled}
      onPress={() => { practiceTap(); change() }}
      style={({ pressed }) => [styles.row, {
        flexWrap: 'nowrap', minHeight: 50, paddingVertical: 10, gap: 12, opacity: pressed ? 0.65 : 1,
        borderColor: c.line, borderTopWidth: divider ? 1 : 0,
      }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: c.ink, fontFamily: font(), fontSize: 14, fontWeight: '700' }}>{title}</Text>
        {!!detail && <Label size={13}>{detail}</Label>}
      </View>
      <View style={{
        width: 46, padding: 3, borderRadius: 18, backgroundColor: checked ? c.accent : c.line,
        alignItems: checked ? 'flex-end' : 'flex-start', opacity: disabled ? 0.5 : 1,
      }}>
        <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: checked ? c.on : c.muted }} />
      </View>
    </Pressable>
  )
}

export function NotebookMemory({ memory }: Pick<CoachConnection, 'memory'>) {
  return (
    <Permission
      title="对话中参考记忆" checked={memory.enabled} disabled={memory.busy}
      detail={memory.enabled ? '' : '开启后可查球记，不自动共享。'}
      change={() => void memory.change(memory.enabled ? 'off' : 'local')}
    />
  )
}

const labels = { helpful: '有帮助', ineffective: '没帮助', corrected: '已纠正或停用' }
function MemoryAccess({ connection, recall, language, chat }: Pick<Props, 'connection' | 'recall' | 'language' | 'chat'>) {
  const c = useColors()
  const { config, memory } = connection
  const [sheet, show] = useState<'allow' | 'view'>()
  const dismiss = useRef<View>(null)
  const animation = useSheetAnimation('fade')
  const { facts } = recall
  const hints = recall.hints.filter((h) => shareableHint(h) && (h.kind !== 'helpful' || recentOn(h.at)))
  const habits = [facts.hand, facts.backhand, facts.frequency].filter(Boolean).join('、')
  const target = config?.enabled ? connection.source : null
  const title = sheet === 'allow' ? `允许${target}参考档案？` : '共享摘要'
  return (
    <Group contentStyle={{ marginTop: 16 }}>
      <NotebookMemory memory={memory} />
      {target && config && (
        <>
          <Permission
            title="允许当前模型参考" checked={memory.shared}
            disabled={!memory.enabled || memory.busy || (connection.needsInvite && !memory.shared)}
            detail={connection.needsInvite ? '内测连接已失效，暂不发送档案。'
              : memory.enabled ? `${target} · ${config.model}` : '请先开启对话记忆。'}
            change={() => memory.shared ? void memory.change('local') : show('allow')} divider
          />
          {memory.shared && <Row title="查看共享摘要" onPress={() => show('view')} divider />}
          {sheet && (
            <Modal transparent accessibilityLabel={title} animationType={animation} onRequestClose={() => show(undefined)}
              onShow={() => dismiss.current?.focus()}>
              <SafeAreaView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,25,17,.38)' }}>
                <View style={[styles.sheetTop, {
                  maxHeight: '92%', maxWidth: 490, width: '100%', alignSelf: 'center', backgroundColor: c.paper,
                  padding: 16, gap: 10,
                }]}>
                  <Label size={19}>{title}</Label>
                  <ScrollView contentContainerStyle={{ gap: 8 }}>
                    <Label muted size={14}>{config.model}{'\n'}{config.base}</Label>
                    <Label size={15}>
                      提问时，目标原文（最多 72 字）和习惯会{config.provider === 'beta' ? '经内测服务发给云端 Qwen'
                        : config.provider === 'local' ? '发给这台设备上的模型服务' : '发给所选在线服务商'}。练法与纠错按问题选取，每类最多三条，随档案更新。
                    </Label>
                    <View style={{ backgroundColor: c.panel, padding: 12, borderRadius: 12, gap: 4 }}>
                      <Label size={15}>目标　{sharedGoal(facts.goal) || '未设置'}</Label>
                      <Label size={15} balance>习惯　{habits || '未设置'}</Label>
                      {[...new Set(hints.map((hint) => `${labels[hint.kind]}　${hint.label}`))].map((line) =>
                        <Label key={line} size={15}>{line}</Label>)}
                      {!hints.length && <Label muted size={14}>暂无可共享的练法或纠错。</Label>}
                    </View>
                    <Label muted size={14}>
                      摘要不含训练笔记原文、教练要求、感受原话、照片或视频。关闭后不再附带，已发送的内容无法收回。
                    </Label>
                  </ScrollView>
                  <Label size={14} balance>换设备、切换或重新保存模型后需重新授权。</Label>
                  <View style={[styles.row, { justifyContent: 'flex-end' }]}>
                    <Button ref={dismiss} title={sheet === 'allow' ? '取消' : '关闭'} onPress={() => show(undefined)} />
                    {sheet === 'allow' && <Button primary title="确认允许" disabled={memory.busy} onPress={() => {
                      show(undefined)
                      void memory.change('model')
                    }} />}
                  </View>
                </View>
              </SafeAreaView>
            </Modal>
          )}
        </>
      )}
      {memory.error && <View accessibilityRole="alert"><Label size={14}>{memory.error}</Label></View>}
      {memory.enabled && <LanguagePreferences {...language} />}
      <Row title="去问教练" value={target ?? '本地教练'} divider onPress={chat} />
    </Group>
  )
}

function PracticeHistory({ model, turns, open, save, recall }: Pick<Props, 'model' | 'turns' | 'open' | 'save' | 'recall'>) {
  const c = useColors()
  const [expanded, expand] = useState<'ratings' | 'corrections'>()
  const [confirm, setConfirm] = useState<string>()
  // Read inferred reactions for display only; undo must edit the original stored turn.
  const displayed: Turn[] = applyFeedback(throughDay(turns, localDay()))
  const ratings = displayed.filter((t) => t.lesson && t.result).sort((a, b) =>
    (b.respondedOn ?? '').localeCompare(a.respondedOn ?? '') || Number(b.result === '没帮助') - Number(a.result === '没帮助'))
  const revisions = model.history.map((r) => ({
    id: r.id, at: r.at, cue: practiceLabel(r.lessonId, r.cue, r.context),
    reason: r.id === r.sourceRecordId && r.status === 'rejected' ? '已纠正建议' : r.reason,
    record: r.sourceRecordId, revision: true,
  }))
  const corrections = displayed.filter((t) => t.lesson && t.rejected).map((t) => ({
    id: t.id, at: t.correctedOn ?? '', cue: t.lesson!.guess, reason: '已否定', record: t.id, revision: false,
  })).concat(revisions).sort((a, b) => b.at.localeCompare(a.at))
  const latest = displayed.findLast((t) => t.lesson && !t.source)
  const practicing = latest?.lesson && recentOn(latest.date) && !latest.rejected && !latest.revisions?.length &&
    !selectRecall(recall, [], latest.text).blocked.has(latest.lesson.card) &&
    (!latest.result || latest.result === '还不确定') ? latest : undefined
  if (!practicing && !model.strategies.length && !ratings.length && !corrections.length) return null
  return (
    <Group title="练习与纠错">
      {practicing?.lesson && <Row title="最近在练" detail={practicing.lesson.cue} />}
      {model.strategies.map((s) => <StrategyCard key={s.refs.join()} strategy={s} open={() => open(s)} />)}
      {!!ratings.length && <Row title="练后感受" value={`${ratings.length} 条`} divider={!!practicing}
        expanded={expanded === 'ratings'} onPress={() => expand(expanded === 'ratings' ? undefined : 'ratings')} />}
      {expanded === 'ratings' && ratings.map((t) => (
        <View key={t.id} style={[styles.line, { borderColor: c.line }]}>
          <Label muted size={13}>{t.respondedOn || '未记日期'} · {t.result}</Label>
          <Label size={15}>{practiceLabel(t.lesson!.id, t.lesson!.cue, t.text)}</Label>
          {!!t.reflection && <Label muted size={14}>{t.reflection}</Label>}
        </View>
      ))}
      {!!corrections.length && <Row title="纠错记录" value={`${corrections.length} 条`} divider={!!ratings.length || !!practicing}
        expanded={expanded === 'corrections'} onPress={() => expand(expanded === 'corrections' ? undefined : 'corrections')} />}
      {expanded === 'corrections' && corrections.map((item) => (
        <View key={item.id} style={[styles.line, { borderColor: c.line }]}>
          <Label muted size={13}>{item.at || '未记日期'} · {item.reason}</Label>
          <Label size={15}>{item.cue}</Label>
          <View style={styles.row}>
            {confirm === item.id && <Button title="取消" onPress={() => setConfirm(undefined)} />}
            <Button title={confirm === item.id ? '确认撤销' : '撤销纠正'} onPress={async () => {
              if (confirm !== item.id) return setConfirm(item.id)
              const source = turns.find((t) => t.id === item.record)
              if (source) {
                if (!item.revision) await save({ ...source, rejected: false, correctedOn: localDay() })
                else if (source.feedback?.paused) await save({ ...source, feedback: undefined })
                else await save({ ...source, revisions: source.revisions?.filter((r) => r.id !== item.id) })
              }
              setConfirm(undefined)
            }} />
          </View>
        </View>
      ))}
    </Group>
  )
}

export function TrainingProfile(props: Props) {
  const { profile, notice } = props
  const [editing, setEditing] = useState<'keyboard' | 'touch'>()
  const editButton = useRef<View>(null)
  const keyboard = useRef(false)
  function begin() {
    props.clearNotice()
    setEditing(keyboard.current ? 'keyboard' : 'touch')
    keyboard.current = false
  }
  // The notebook is keyed by owner. Switching tabs hides the form without losing this owner's draft.
  if (editing) return <ProfileEditor {...props}
    autoFocus={editing === 'keyboard'} close={() => {
      setEditing(undefined)
      requestAnimationFrame(() => editButton.current?.focus())
    }} />
  if (!props.visible) return null
  const { goal, hand, backhand, frequency, ntrp, years, hasCoach, coachNote } = profileValues(profile)
  const habits = [hand && `${hand}持拍`, backhand, frequency]
  const level = [ntrp && `NTRP ${ntrp}`, years && `${years} 年`]
  const rows = [
    { title: '当前目标', value: goal },
    { title: '打球习惯', value: habits.filter(Boolean).join('·') },
    { title: '水平与球龄', value: level.filter(Boolean).join(' · ') },
    { title: coachNote ? '教练要求' : '固定教练', value: hasCoach ? coachNote || '有' : undefined },
  ].filter(row => row.value)
  const editAction = (
    <View {...(Platform.OS === 'web' && {
      onKeyDownCapture: (e: React.KeyboardEvent) => { keyboard.current = e.key === 'Enter' || e.key === ' ' },
      onPointerDown: () => { keyboard.current = false },
    })}>
      {rows.length ? <Button ref={editButton} title="编辑" label="编辑资料" onPress={begin} />
        : <Row ref={editButton} title="编辑资料" value="打球习惯与目标" onPress={begin} />}
    </View>
  )
  return (
    <ProfilePage notice={notice} header={<>
      <SubpageTitle title="训练档案" back={props.back} size={22} />
      {!!rows.length && editAction}
    </>}>
      <Group>
        {rows.map((row, i) => <Row key={row.title} {...row} divider={i > 0} />)}
        {!rows.length && editAction}
      </Group>
      <MemoryAccess {...props} />
      <PracticeHistory {...props} />
    </ProfilePage>
  )
}
