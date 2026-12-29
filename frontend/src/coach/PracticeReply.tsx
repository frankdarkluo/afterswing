import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import ArrowRight from 'lucide-react-native/icons/arrow-right'
import Bookmark from 'lucide-react-native/icons/bookmark'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import Check from 'lucide-react-native/icons/check'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import PencilLine from 'lucide-react-native/icons/pencil-line'
import ThumbsUp from 'lucide-react-native/icons/thumbs-up'
import ThumbsDown from 'lucide-react-native/icons/thumbs-down'
import CircleHelp from 'lucide-react-native/icons/circle-help'
import Clock from 'lucide-react-native/icons/clock'
import X from 'lucide-react-native/icons/x'
import type { Turn } from '@afterswing/core'
import { CoachVisual, PictureFrames } from '../technique/PracticeMedia'
import { pictureFor } from '../technique/teaching'
import { Button, Field, Label, font, styles, useColors, useVisibleField } from '../ui'
import { CourtText, useCourtLayout } from '../ui/Courtside'
import { Group } from '../ui/Sections'
import { practiceTap } from '../ui/practiceTap'

type Result = NonNullable<Turn['result']>
export type FeedbackEdit = Pick<Turn, 'result' | 'respondedOn' | 'reflection'> | Pick<Turn, 'rejected' | 'correctedOn'>
const outcomes = {
  有帮助: { icon: ThumbsUp, reply: '下次用相同的节奏再试一组，找找这个感觉。' },
  没帮助: { icon: ThumbsDown, reply: '那先放下这个练法，换个方向试试。' },
  还不确定: { icon: CircleHelp, reply: '不急着下结论。下次练的时候，还是只看这一点。' },
  没做: { icon: Clock, reply: '没关系，等有机会再试。' },
}

export function reason(lesson: NonNullable<Turn['lesson']>) {
  if (lesson.id === 'height')
    return '球如果总是贴着网带飞，就很难留出余地。下一组看看：球过网高一点，落点会不会更深？'
  if (lesson.id === 'bhReady')
    return '准备得稍晚一点，挥拍就容易赶。先看球落地时肩膀转过去没有，转好了就不用再催自己。'
  if (lesson.id === 'serve')
    return '怕双误时，有时会不自觉地把挥拍收住。先不管球落在哪儿，试试能不能轻松地挥完。'
  return lesson.guess
}

export function PracticeNote({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ marginVertical: 6 }}>
      <Label balance>{text}</Label>
      {children}
    </View>
  )
}

function ResultChoices({ value, choose }: { value?: Result; choose: (v: Result) => void }) {
  const c = useColors()
  return (Object.keys(outcomes) as Result[]).map((result, i) => {
    const Icon = outcomes[result].icon
    return (
      <Pressable
        key={result}
        accessibilityRole="button"
        accessibilityLabel={result}
        aria-selected={value === result}
        onPress={() => {
          practiceTap()
          choose(result)
        }}
        style={({ pressed }) => [
          styles.row,
          {
            flexWrap: 'nowrap', gap: 12, minHeight: 52, borderTopWidth: i ? 1 : 0,
            borderColor: c.line, opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <Icon size={18} color={c.muted} strokeWidth={1.7} />
        <View style={{ flex: 1 }}>
          <Label muted={result === '没做'}>{result}</Label>
        </View>
        {value === result && <Check size={18} color={c.accent} />}
      </Pressable>
    )
  })
}

export function Action({
  title, onPress, icon, primary, label, expanded, selected,
}: {
  title: string
  onPress: () => void
  icon?: ReactNode
  primary?: boolean
  label?: string
  expanded?: boolean
  selected?: boolean
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      aria-expanded={expanded}
      aria-selected={selected}
      onPress={() => {
        practiceTap()
        onPress()
      }}
      style={({ pressed }) => [
        styles.row,
        {
          flexWrap: 'nowrap', gap: 6, minHeight: 44, minWidth: 44, justifyContent: 'center',
          alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1,
          ...(primary && { backgroundColor: c.accent, paddingHorizontal: 19, borderRadius: 24 }),
        },
      ]}
    >
      {icon}
      <Text style={{ fontFamily: font(), fontSize: 15, lineHeight: 24, fontWeight: '500', color: primary ? c.on : c.accent }}>
        {title}
      </Text>
      {primary && <ArrowRight size={17} color={c.on} />}
      {expanded !== undefined && (
        <ChevronDown size={16} color={c.accent} style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }} />
      )}
    </Pressable>
  )
}

type ScrollProps = { children: ReactNode; court?: boolean; scrollRef?: RefObject<ScrollView | null> }

export function CoachScroll({ children, form = false, court, scrollRef }: ScrollProps & { form?: boolean }) {
  const local = useRef<ScrollView>(null)
  const scroll = scrollRef ?? local
  const { pad } = useCourtLayout()
  useVisibleField(scroll, form)
  return (
    <ScrollView ref={scroll}
      automaticallyAdjustKeyboardInsets={!form}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: court ? pad : 20, paddingTop: 4, paddingBottom: form ? 10 : 26,
        gap: court && form ? 0 : form ? 6 : 14 }}
    >
      {children}
    </ScrollView>
  )
}

export function CoachForm({ children, footer, court, scrollRef }: ScrollProps & { footer: ReactNode }) {
  const c = useColors()
  const { pad } = useCourtLayout()
  const [inset, setInset] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'web' || !window.visualViewport) return
    // A mobile keyboard can resize the visual viewport alone.
    const viewport = window.visualViewport
    const adjust = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)))
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
    }
  }, [])
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flexShrink: 1, marginBottom: inset }}>
      <CoachScroll form court={court} scrollRef={scrollRef}>{children}</CoachScroll>
      <View style={court ? { gap: 5, paddingHorizontal: pad, paddingTop: 12, paddingBottom: inset ? 8 : pad } :
        { gap: 5, borderTopWidth: 1, borderColor: c.line, paddingHorizontal: 20, paddingVertical: 9 }}>
        {footer}
      </View>
    </KeyboardAvoidingView>
  )
}

export function CoachSheet({ title, close, closeLabel = '收起练习', closeText, secondary, scroll = true, court, soften, menu, action, children }: {
  title: string; close: () => void; closeLabel?: string; closeText?: string; secondary?: boolean; scroll?: boolean; children: ReactNode
  court?: boolean; soften?: boolean; menu?: () => void; action?: ReactNode
}) {
  const c = useColors()
  const { pad, narrow, dark } = useCourtLayout()
  return (
    <Modal transparent animationType="none" accessibilityLabel={title} onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: court && dark ? 'rgba(0,0,0,.66)' : 'rgba(10,25,17,.32)', justifyContent: 'flex-end',
        ...(soften && Platform.OS === 'web' && { backdropFilter: 'blur(3px)' }) }}>
        <Pressable style={{ position: 'absolute', inset: 0 }} onPress={close} accessible={false} />
        <View style={[styles.sheetTop, {
          backgroundColor: c.panel,
          maxHeight: '95%', maxWidth: 490, width: '100%', alignSelf: 'center',
        }]}>
          <View style={[styles.row, court ? { paddingTop: narrow ? 8 : 13, paddingLeft: pad,
            paddingRight: pad - 10, paddingBottom: narrow ? 2 : 4, gap: 13, flexWrap: 'nowrap' } :
            { paddingTop: 10, paddingHorizontal: 20 }]}>
            <View style={{ flex: 1 }}>
              {menu ? <Pressable accessibilityRole="button" accessibilityLabel="练习选项" onPress={menu}
                style={[styles.row, { minHeight: 44, gap: 5, alignSelf: 'flex-start', flexWrap: 'nowrap' }]}>
                <CourtText size={19} style={{ fontWeight: '700' }}>{title}</CourtText>
                <ChevronDown size={16} color={c.ink} />
              </Pressable> : court ? <CourtText size={19} style={{ fontWeight: '700' }}>{title}</CourtText> :
                <Label size={secondary ? 15 : 19} muted={secondary}>{title}</Label>}
            </View>
            {action}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={close}
              style={{ minWidth: 44, minHeight: 44, alignItems: court ? 'center' : 'flex-end', justifyContent: 'center' }}
            >
              {closeText ? <CourtText strong size={14} accent={!dark}>{closeText}</CourtText> :
                <X size={court ? 19 : 21} color={court ? c.ink : c.muted} strokeWidth={court ? 1.8 : 2} />}
            </Pressable>
          </View>
          {scroll ? <CoachScroll court={court}>{children}</CoachScroll> : children}
        </View>
      </SafeAreaView>
    </Modal>
  )
}

// Model feedback only drafts a message. Notebook feedback edits the original turn.
export function FeedbackButton({ title, turn, choose }: {
  title: string
  turn?: Turn
  choose: (result: Result, note: string) => Promise<boolean> | void
}) {
  const c = useColors()
  const [open, show] = useState(false)
  const [note, edit] = useState('')
  const [failed, report] = useState(false)
  const result = turn?.result
  async function submit(choice: Result) {
    if (await choose(choice, note.trim()) === false) return report(true)
    show(false)
  }
  return (
    <>
      <Action
        title={result ?? '练后感受'}
        label={result ? '修改感受' : '练后感受'}
        icon={<PencilLine size={17} color={c.accent} />}
        onPress={() => {
          edit(turn?.reflection ?? '')
          report(false)
          show(true)
        }}
      />
      {open && (
        <CoachSheet title={title} close={() => show(false)}>
          {turn ? (
            <Field label="补一句感受（选填）" placeholder="补一句（选填）" value={note} onChangeText={edit} maxLength={500} />
          ) : (
            <Label>发送前可修改。</Label>
          )}
          {failed && <Label>没有保存成功，请保留文字后重试。</Label>}
          <Group plain>
            <ResultChoices value={result} choose={submit} />
          </Group>
          {result && note !== (turn.reflection ?? '') && (
            <Button title="保存感受" onPress={() => submit(result)} />
          )}
        </CoachSheet>
      )}
    </>
  )
}

export function PracticeFooter({ turn, reference, day, save, reveal }: {
  turn: Turn
  reference: ReactNode
  day: () => string
  save: (change: FeedbackEdit) => Promise<boolean>
  reveal: () => void
}) {
  const [why, explain] = useState(false)
  const { lesson, rejected, result, reflection } = turn
  useEffect(() => {
    if (!why) return
    const id = requestAnimationFrame(reveal)
    return () => cancelAnimationFrame(id)
  }, [why, reveal])
  if (!lesson) return null
  const correct = async () => {
    if (await save({ rejected: !rejected, correctedOn: day() })) explain(false)
  }
  if (rejected) return (
    <View>
      {result && <Label muted>上次感受：{result}{reflection ? ` · ${reflection}` : ''}</Label>}
      <Action title="撤销纠正" onPress={correct} />
    </View>
  )
  return (
    <View>
      <View style={[styles.row, { justifyContent: 'space-between', rowGap: 0 }]}>
        {reference}
        <Action title="为什么" label="为什么这样练" expanded={why} onPress={() => explain(!why)} />
        <FeedbackButton title={lesson.cue} turn={turn} choose={async (choice, note) => {
          const saved = await save({
            result: choice, reflection: note, respondedOn: choice === result ? turn.respondedOn : day(),
          })
          if (saved) requestAnimationFrame(reveal)
          return saved
        }} />
      </View>
      {!!reflection && <Label>{reflection}</Label>}
      {why && (
        <PracticeNote text={reason(lesson)}>
          <Action title="和我的情况不符" onPress={correct} />
        </PracticeNote>
      )}
    </View>
  )
}

// Both studies use the notebook's actual turn and its separate result / correction fields.
export function PracticeReply({
  turn, day, variant, active, left, pinned, pin, chooseFocus, save, next, reference, reveal,
}: {
  turn: Turn
  day: () => string
  variant: 'court' | 'note'
  active: boolean
  left: boolean
  pinned: boolean
  pin?: () => void
  chooseFocus?: () => void
  save: (change: FeedbackEdit) => Promise<boolean>
  next: () => void
  reference: ReactNode
  reveal: () => void
}) {
  const c = useColors()
  const [stage, setStage] = useState<'practice' | 'result'>()
  const [why, explain] = useState(false)
  const [note, edit] = useState(turn.reflection ?? '')
  const { lesson, result, rejected } = turn
  const court = variant === 'court'
  useEffect(() => {
    if (!why && (court || !stage)) return
    const id = requestAnimationFrame(reveal)
    return () => cancelAnimationFrame(id)
  }, [court, stage, why, reveal])
  if (!lesson) return <Label>{turn.reply}</Label>
  const picture = pictureFor(lesson.id)
  const close = () => {
    setStage(undefined)
    edit(turn.reflection ?? '')
  }
  const correction = () => {
    close()
    explain(false)
    save({ rejected: !rejected, correctedOn: day() })
  }
  const demo = picture && <CoachVisual chat hideDrill left={left} kind={picture} />
  const resultForm = (
    <View>
      <Label size={21}>这组练下来，感觉怎么样？</Label>
      <View style={{ marginVertical: 12 }}>
        <Field label="补一句感受（选填）" value={note} onChangeText={edit} maxLength={500} />
      </View>
      <ResultChoices
        value={result}
        choose={(choice) => {
          const respondedOn = choice === result ? turn.respondedOn : day()
          save({ result: choice, respondedOn, reflection: note.trim() })
          setStage(undefined)
        }}
      />
    </View>
  )
  const retry = rejected || result === '没帮助'
  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
        <View style={{ flex: 1 }}>
          <Label size={court ? 24 : 21}>{lesson.cue}</Label>
        </View>
        {pin && (active || pinned) && (
          <Action
            title={pinned ? (retry ? '取消重点' : '已记下') : '下次练'}
            icon={<Bookmark size={17} color={c.accent} fill={pinned ? c.accent : 'none'} />}
            label={pinned ? '取消下次重点' : '记作下次重点'}
            selected={pinned}
            onPress={pin}
          />
        )}
        {chooseFocus && active && (
          <Action
            title="选下次练习"
            icon={<Bookmark size={17} color={c.accent} />}
            onPress={chooseFocus}
          />
        )}
      </View>
      {rejected ? (
        <>
          <Label>知道了。再聊这件事时，我会换个方向。</Label>
          {result && <Label muted>上次感受：{result}{turn.reflection ? ` · ${turn.reflection}` : ''}</Label>}
        </>
      ) : result ? (
        <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
          <Label>{result}{turn.reflection ? ` · ${turn.reflection}` : ''}</Label>
          <Label muted>{outcomes[result]?.reply}</Label>
        </View>
      ) : active ? (
        <>
          <Label>{lesson.how}</Label>
          {court && picture ? (
            <View style={{ width: '100%', maxWidth: 300, alignSelf: 'center' }}>
              <PictureFrames kind={picture} left={left} />
            </View>
          ) : (
            <PracticeNote text={lesson.check} />
          )}
        </>
      ) : <Label muted>先放下这个练习。</Label>}
      {!court && stage === 'practice' && active && (
        <>
          {result && <Label>{lesson.how}</Label>}
          {demo}
        </>
      )}
      {!court && stage === 'result' ? (
        <>
          {resultForm}
          <Action title="取消" onPress={close} />
        </>
      ) : (
        <View style={[styles.row, { columnGap: court && !result ? 24 : 16 }]}>
          {retry && <Action primary={court} title="换个练法" onPress={next} />}
          {rejected ? (
            <Action title="撤销纠正" onPress={correction} />
          ) : (
            <>
              {active && (!result || result === '没做' || result === '还不确定') && (
                <Action
                  primary={court}
                  title={court ? '试一组' : stage === 'practice' ? '收起示范' : '看示范'}
                  icon={!court && <CirclePlay size={18} color={c.accent} />}
                  onPress={() => setStage(stage === 'practice' ? undefined : 'practice')}
                />
              )}
              {(!court || result) && (
                <Action
                  title={result ? '修改感受' : '练后感受'}
                  icon={<PencilLine size={17} color={c.accent} />}
                  onPress={() => setStage('result')}
                />
              )}
              <Action
                title={result || !court ? '为什么' : '为什么这样练'}
                label="为什么这样练"
                expanded={why}
                onPress={() => explain(!why)}
              />
            </>
          )}
        </View>
      )}
      {why && !rejected && stage !== 'result' && (
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 12 }}>
          <Label>{reason(lesson)}</Label>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {reference}
            <Action title="和我的情况不符" onPress={correction} />
          </View>
        </View>
      )}
      {court && stage && (
        <CoachSheet key={stage} title={lesson.cue} close={close} secondary={stage === 'result'}>
          {stage === 'result' ? resultForm : (
            <>
              {result && <Label>{lesson.how}</Label>}
              <Label>{lesson.check}</Label>
              {demo}
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                {reference}
                <Action title="记录感受" primary onPress={() => setStage('result')} />
              </View>
            </>
          )}
        </CoachSheet>
      )}
    </View>
  )
}
