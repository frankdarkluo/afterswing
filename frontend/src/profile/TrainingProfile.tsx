import { localDay, recentOn } from '@afterswing/core/feedback/context.mjs'
import { useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Target from 'lucide-react-native/icons/target'
import TennisBall from 'lucide-react-native/icons/tennis-ball'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { playFrequencies, throughDay, type PersonalModel, type Profile, type StrategyMemory, type Turn } from '@afterswing/core'
import { applyFeedback } from '@afterswing/core/coaching/notebook.mjs'
import { Group, Row } from '../ui/Sections'
import { LanguagePreferences, type Language } from './Language'
import { practiceLabel, StrategyCard } from './Strategy'
import type { CoachConnection } from '../coach/Settings'
import { selectRecall, shareableHint, sharedGoal, type Recall } from '@afterswing/core/memory/recall.ts'
import { Button, Choices, Field, Label, font, styles, useColors } from '../ui'
import { practiceTap } from '../ui/practiceTap'
import { previewOnly } from '../ui/design'

type Props = {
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

function ProfileEditor({ profile, save, connection, close }: Pick<Props, 'profile' | 'save' | 'connection'> & { close: () => void }) {
  const [initial] = useState(profile)
  const [draft, edit] = useState<Profile>(profile ?? { id: 'profile', type: 'profile', goal: '' })
  const stale = JSON.stringify(initial) !== JSON.stringify(profile)
  const { hand, backhand, frequency } = draft
  return (
    <View style={styles.stack}>
      <Label>当前目标</Label>
      <Field label="当前目标" value={draft.goal} onChangeText={(goal) => edit({ ...draft, goal })} />
      {connection.memory.shared && <Label muted size={13}>已允许当前模型参考目标前 72 字和打球习惯。请勿填写私人信息。</Label>}
      <Label>持拍手</Label>
      <Choices options={['左手', '右手'] as const} value={hand}
        onChange={(v) => edit({ ...draft, hand: hand === v ? undefined : v })} />
      <Label>反拍技术</Label>
      <Choices options={['单反', '双反'] as const} value={backhand}
        onChange={(v) => edit({ ...draft, backhand: backhand === v ? undefined : v })} />
      <Label>打球频率</Label>
      <Choices options={playFrequencies} value={frequency}
        onChange={(v) => edit({ ...draft, frequency: frequency === v ? undefined : v })} />
      <Label muted size={13}>再点一次可取消选择。</Label>
      <View style={[styles.row, { flexWrap: 'nowrap' }]}>
        <View style={{ flex: 1 }}>
          <Field label="NTRP" value={draft.ntrp ?? ''} onChangeText={(ntrp) => edit({ ...draft, ntrp })} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="球龄（年）" value={draft.years ?? ''} onChangeText={(years) => edit({ ...draft, years })} />
        </View>
      </View>
      <Label>是否有固定教练</Label>
      <Choices options={['有', '没有'] as const} value={draft.hasCoach ? '有' : '没有'}
        onChange={(v) => edit({ ...draft, hasCoach: v === '有' })} />
      {draft.hasCoach && <Field label="教练当前要求（可选）" value={draft.coachNote ?? ''}
        onChangeText={(coachNote) => edit({ ...draft, coachNote })} />}
      {stale && <Label muted size={14}>档案已有更新。请先复制要保留的内容，收起编辑后查看新版本。</Label>}
      <View style={styles.row}>
        <Button title="收起编辑" onPress={close} />
        <View style={{ flex: 1 }}>
          <Button primary title="保存资料" disabled={stale} onPress={async () => {
            const saved = await save({
              ...draft, goal: draft.goal.trim(), ntrp: draft.ntrp || undefined, years: draft.years || undefined,
              coachNote: draft.hasCoach && draft.coachNote ? draft.coachNote : undefined,
            })
            if (saved) close()
          }} />
        </View>
      </View>
    </View>
  )
}

function Permission({
  title, detail, checked, disabled, change, divider,
}: {
  title: string; detail: string; checked: boolean; disabled: boolean; change: () => void; divider?: boolean
}) {
  const c = useColors()
  // Pressable on web only handles Space for role=button, not role=switch.
  const keyboard = Platform.OS === 'web' ? {
    onKeyDown(event: React.KeyboardEvent) {
      if (event.key !== ' ' || disabled) return
      event.preventDefault()
      if (!event.repeat) change()
    },
  } : {}
  return (
    <Pressable
      {...keyboard}
      accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={detail}
      accessibilityState={{ checked, disabled }} aria-checked={checked} disabled={disabled}
      onPress={() => { practiceTap(); change() }}
      style={({ pressed }) => [styles.row, {
        flexWrap: 'nowrap', paddingVertical: 14, gap: 14, opacity: pressed ? 0.65 : 1,
        borderColor: c.line, borderTopWidth: divider ? 1 : 0,
      }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: c.ink, fontFamily: font(), fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Label muted size={13}>{detail}</Label>
      </View>
      <View style={{
        width: 46, padding: 3, borderRadius: 18, backgroundColor: checked ? c.accent : c.line,
        alignItems: checked ? 'flex-end' : 'flex-start', opacity: disabled ? 0.5 : 1,
      }}>
        <View style={{ width: 21, height: 21, borderRadius: 11, backgroundColor: checked ? c.on : c.panel }} />
      </View>
    </Pressable>
  )
}

export function NotebookMemory({ memory }: Pick<CoachConnection, 'memory'>) {
  return (
    <Permission
      title="对话中参考记忆" checked={memory.enabled} disabled={memory.busy}
      detail={memory.enabled ? '内置教练和断线时的本地建议会参考档案。' : '开启后可在本机查球记，向模型共享摘要需单独授权。'}
      change={() => void memory.change(memory.enabled ? 'off' : 'local')}
    />
  )
}

const labels = { helpful: '有帮助', ineffective: '没帮助', corrected: '已纠正或停用' }
function MemoryAccess({ connection, recall, language, chat }: Pick<Props, 'connection' | 'recall' | 'language' | 'chat'>) {
  const c = useColors()
  const { config, memory } = connection
  const [sheet, show] = useState<'allow' | 'view'>()
  const { facts } = recall
  const hints = recall.hints.filter((h) => shareableHint(h) && (h.kind !== 'helpful' || recentOn(h.at)))
  const habits = [facts.hand, facts.backhand, facts.frequency].filter(Boolean).join(' · ')
  const target = config?.enabled ? connection.source : null
  return (
    <Group title="记忆使用">
      <NotebookMemory memory={memory} />
      {target && config && (
        <>
          <Permission
            title="允许当前模型参考" checked={memory.shared}
            disabled={!memory.enabled || memory.busy || (connection.needsInvite && !memory.shared)}
            detail={connection.needsInvite ? '内测连接已失效，暂不发送档案。'
              : memory.enabled ? `${target} · ${config.model}` : '先开启对话记忆，再单独允许模型参考。'}
            change={() => memory.shared ? void memory.change('local') : show('allow')} divider
          />
          {memory.shared && <Row title="查看共享摘要" onPress={() => show('view')} divider />}
          {sheet && (
            <Modal transparent animationType="fade" onRequestClose={() => show(undefined)}>
              <SafeAreaView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,25,17,.38)' }}>
                <View style={{
                  maxHeight: '92%', maxWidth: 490, width: '100%', alignSelf: 'center', backgroundColor: c.paper,
                  padding: 20, gap: 14, borderTopLeftRadius: 24, borderTopRightRadius: 24,
                }}>
                  <Label size={22}>{sheet === 'allow' ? `允许${target}参考档案？` : '共享摘要'}</Label>
                  <ScrollView contentContainerStyle={{ gap: 12 }}>
                    <Label muted size={14}>{config.model}{'\n'}{config.base}</Label>
                    <Label size={15}>
                      提问时，目标原文（最多 72 字）和习惯会{config.provider === 'beta' ? '经内测服务发给云端 Qwen'
                        : config.provider === 'local' ? '发给这台设备上的模型服务' : '发给所选在线服务商'}。练法与纠错按问题选取，每类最多三条，随档案更新。
                    </Label>
                    <View style={{ backgroundColor: c.panel, padding: 14, borderRadius: 14, gap: 8 }}>
                      <Label size={15}>目标　{sharedGoal(facts.goal) || '未设置'}</Label>
                      <Label size={15}>习惯　{habits || '未设置'}</Label>
                      {[...new Set(hints.map((hint) => `${labels[hint.kind]}　${hint.label}`))].map((line) =>
                        <Label key={line} size={15}>{line}</Label>)}
                      {!hints.length && <Label muted size={14}>还没有符合条件的练法或纠错。</Label>}
                    </View>
                    <Label muted size={14}>
                      摘要不含训练笔记原文、教练要求、感受原话、照片或视频。关闭后不再附带，已发送的内容无法收回。
                    </Label>
                  </ScrollView>
                  <View style={[styles.row, { justifyContent: 'flex-end' }]}>
                    <Button title={sheet === 'allow' ? '取消' : '关闭'} onPress={() => show(undefined)} />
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
      <Row title="去问教练" value={target ?? '本地教练'} divider
        icon={<MessageCircle color={c.accent} size={19} />} onPress={chat} />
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
  return (
    <Group title="练习与纠错">
      {practicing?.lesson && <Row title="最近在练" detail={practicing.lesson.cue} />}
      {model.strategies.map((s) => <StrategyCard key={s.refs.join()} strategy={s} open={() => open(s)} />)}
      {!ratings.length && !corrections.length && (
        <View style={{ paddingVertical: 14 }}>
          <Label muted size={14}>同一练法有两天帮到你，就会出现在「对你有帮助」里。</Label>
        </View>
      )}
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
  const { profile, save } = props
  const [editing, setEditing] = useState(false)
  const c = useColors()
  const icon = { size: 20, color: c.accent, strokeWidth: 1.8 }
  const metadata = [
    profile?.hand && `${profile.hand}持拍`, profile?.backhand, profile?.frequency,
    profile?.ntrp && `NTRP ${profile.ntrp}`, profile?.years && `球龄 ${profile.years} 年`,
  ].filter(Boolean).join(' · ')
  if (editing) return <ProfileEditor profile={profile} save={save} connection={props.connection} close={() => setEditing(false)} />
  return (
    <>
      <Group>
        <Row title="打球习惯" detail={metadata || '基础资料待补充'} icon={<TennisBall {...icon} />} />
        <Row title="当前目标" detail={profile?.goal || '还没有设置目标'} icon={<Target {...icon} />} divider />
        {profile?.hasCoach && !!profile.coachNote && <Row title="固定教练" detail={profile.coachNote} divider />}
        <View style={{ borderTopWidth: 1, borderColor: c.line }}>
          <Button title="编辑资料" onPress={() => setEditing(true)} />
        </View>
      </Group>
      <MemoryAccess {...props} />
      <PracticeHistory {...props} />
      {!previewOnly && props.connection.config?.enabled && <View style={{ marginTop: 14 }}>
        <Label muted size={13}>仅在本机生效。切换或重新保存模型后需重新授权。</Label>
      </View>}
    </>
  )
}
