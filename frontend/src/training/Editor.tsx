import { useEffect, useRef, useState } from 'react'
import { randomUUID } from 'expo-crypto'
import { linked } from '../calendar/review'
import { exercise } from '../today/drills'
import { Dictation } from '../ui/Dictation'
import { Keyboard, Platform, Pressable, ScrollView, Text, View, type TextInput, type TextInputProps } from 'react-native'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import { copyBlock, kinds, methods, practiceName, serveTypes, strokes, session, tagChoices, type Block, type Training } from '@afterswing/core'
import { localDay } from '@afterswing/core/feedback/context.mjs'
import { dateText, durationText } from '@afterswing/core/training/time.mjs'
import { ChooseVideo, Clip } from './VideoInput'
import { ShotChoiceError, TrainingReview, type FreshShot, type ReviewForm } from './TrainingReview'
import type { ReviewScope } from './VisualRequest'
import { VisualEditError, type VisualEdit } from './data/visualJournal'
import { noteFields, noteTopics } from './note'
import { NoteCapture } from './NoteCapture'
import { Button, Choices, Field, font, Label, styles, useColors, usePageSize, useVisibleField } from '../ui'
import { Group, PageHeader, Row } from '../ui/Sections'
import { ChoicePicker, DatePicker, DurationPicker } from '../ui/TimePicker'

const inline = { borderWidth: 0, padding: 0, minWidth: 0 }

function DetailField({ label, placeholder = '选填', ...props }: TextInputProps & { label: string }) {
  const c = useColors()
  return (
    <View style={[styles.row, { flexWrap: 'nowrap', borderTopWidth: 1, borderColor: c.line }]}>
      <Label>{label}</Label>
      <Field label={label} placeholder={placeholder} style={{ ...inline, flex: 1, textAlign: 'right' }} {...props} />
    </View>
  )
}

function PickerField({ id, label, value, open, first }: {
  id: string; label: string; value: string; open: () => void; first?: boolean
}) {
  const c = useColors()
  return (
    <Pressable nativeID={id} accessibilityRole="button" accessibilityLabel={label}
      accessibilityValue={{ text: value || '选填' }}
      {...(Platform.OS === 'web' && { 'aria-haspopup': 'dialog', 'aria-describedby': id + '-value' })}
      onPress={() => { Keyboard.dismiss(); open() }}
      style={({ pressed }) => [styles.row, { minHeight: 48, flexWrap: 'nowrap', borderTopWidth: first ? 0 : 1,
        borderColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
      <Label>{label}</Label>
      <Text nativeID={id + '-value'} style={{ flex: 1, textAlign: 'right', fontFamily: font(),
        fontSize: 15, color: value ? c.accent : c.muted }}>{value || '选填'}</Text>
      <ChevronRight size={16} color={c.muted} />
    </Pressable>
  )
}

function Counter({ id, group, label, value, change }: {
  id: string; group: string; label: string; value?: number; change: (v?: number) => void
}) {
  const c = useColors()
  return (
    <View style={[styles.row, { flexWrap: 'nowrap', gap: 2, borderTopWidth: 1, borderColor: c.line }]}>
      <View style={{ flex: 1 }}><Label>{label}</Label></View>
      <Button title="−" label={`减少${group}${label}`} disabled={!value} onPress={() => change(Math.max(0, (value ?? 0) - 1))} />
      <Field
        nativeID={id}
        label={label}
        accessibilityHint={group}
        placeholder={label === '进界' ? '未记' : '—'}
        style={{ ...inline, width: 52, textAlign: 'center' }}
        keyboardType="number-pad"
        maxLength={4}
        value={value?.toString() ?? ''}
        onChangeText={(s) => {
          if (/^\d*$/.test(s)) change(s ? Number(s) : undefined)
        }}
      />
      <Button title="＋" label={`增加${group}${label}`} disabled={value === 9999} onPress={() => change(Math.min(9999, (value ?? 0) + 1))} />
    </View>
  )
}

function PracticeBlock({
  block,
  update,
  remove,
  index,
}: {
  block: Block
  update: (b: Partial<Block>) => void
  remove: () => void
  index: number
}) {
  const [options, showOptions] = useState(false)
  const [expanded, expand] = useState(false)
  const category = strokes[block.category]
  const group = `第 ${index + 1} 组`
  const detail = [block.serve === '未区分' ? '实发' : block.serve, block.tag && category.tags[block.tag],
    block.match ? '比赛' : block.method].filter(Boolean).join(' · ')
  return (
    <Group contentStyle={{ marginTop: 14 }}>
      <View style={[styles.row, { flexWrap: 'nowrap' }]}>
        <View style={{ flex: 1 }}>
          <Row title={`${group} · ${category.name}`} hint="选择技术类别" expanded={options} onPress={() => showOptions(!options)} />
        </View>
        <Button title="移除" label={`移除${group}`} onPress={remove} />
      </View>
      {options && (
        <View style={styles.row}>
          {Object.entries(strokes).map(([id, s]) => (
            <Button
              key={id}
              title={s.name}
              active={id === block.category}
              onPress={() => {
                if (id !== block.category) update({ category: id, tag: undefined, serve: undefined })
                showOptions(false)
              }}
            />
          ))}
        </View>
      )}
      <Counter
        id={`training-blocks-${index}-balls`}
        group={group}
        label="球数"
        value={block.balls || undefined}
        change={(balls) => update({ balls: balls ?? 0 })}
      />
      <Counter id={`training-blocks-${index}-hits`} group={group} label={block.serve ? '进界' : '进球'}
        value={block.hits} change={(hits) => update({ hits })} />
      <Row title="这组详情" value={expanded ? undefined : detail} hint={`${group}的技术、练法、感受和备注`}
        expanded={expanded} divider onPress={() => expand(!expanded)} />
      {expanded && (
        <>
          <View style={styles.row}>
            {tagChoices(block).map(([id, t]) => (
              <Button
                key={id}
                title={t}
                active={block.tag === id}
                onPress={() => update({ tag: block.tag === id ? undefined : id, ...(id === 'sv.toss' && { serve: undefined }) })}
              />
            ))}
          </View>
          {block.category === 'sv' && block.tag !== 'sv.toss' && <View style={{ gap: 5 }}>
            <Label size={15} muted>实发（选填）· 只计对应发球区</Label>
            <Choices options={serveTypes} value={block.serve}
              onChange={serve => update({ serve: block.serve === serve ? undefined : serve })} />
          </View>}
          <View style={{ paddingVertical: 8 }}>
            <Choices
              options={[...methods, '比赛'] as const}
              value={block.match ? '比赛' : block.method}
              onChange={method => update(method === '比赛'
                ? { match: block.match ? undefined : true, method: undefined }
                : { match: undefined, method: block.method === method ? undefined : method })}
            />
          </View>
          <DetailField
            nativeID={`training-blocks-${index}-feel`}
            label="这组感受（1–5）"
            keyboardType="number-pad"
            value={block.feel?.toString() ?? ''}
            onChangeText={(s) => update({ feel: s ? Number(s) : undefined })}
          />
          <DetailField label="这组备注" value={block.note ?? ''} onChangeText={(note) => update({ note })} />
        </>
      )}
    </Group>
  )
}

export function Editor({
  initial,
  editing,
  onSave,
  cancel,
  notice,
  children,
  switching,
  clip,
  setClip,
  visible,
  left,
  review,
  run,
  detach,
}: {
  left: boolean
  switching: boolean
  clip?: string
  setClip: (uri?: string) => void
  visible: boolean
  initial: Training
  editing: boolean
  cancel: () => void
  notice: React.ReactNode
  children: React.ReactNode
  onSave: (entry: Training, visual?: VisualEdit) => void
  review?: ReviewScope
  run?: string
  detach: () => void
}) {
  const c = useColors()
  const { phone } = usePageSize()
  const [row, set] = useState(initial)
  const [file, setFile] = useState<File>()
  const [shot, setShot] = useState<FreshShot>()
  const [shotNotice, warnShot] = useState('')
  const nextShot = useRef<() => void>(null)
  const reviewForm = useRef<ReviewForm>(null)
  function updateShot(next?: FreshShot) {
    setShot(next)
    // Clear only the pending selection hint, never a save or permission error.
    warnShot('')
  }
  useEffect(() => {
    if (!switching) return
    setFile(undefined)
    updateShot()
  }, [switching])
  function choose(uri?: string, video?: File) {
    setFile(video)
    updateShot()
    setClip(uri)
  }
  const scroll = useRef<ScrollView>(null)
  useVisibleField(scroll, visible)
  const note = useRef<TextInput>(null)
  const [writing, setWriting] = useState(false)
  const [voiceNotice, notify] = useState('')
  const [error, fail] = useState('')
  const [more, toggle] = useState(initial.blocks.length > 0 || !!initial.practiced?.length)
  const [picker, setPicker] = useState<'kind' | 'date' | 'minutes'>()
  const manual = useRef(
    new Set<string>(editing || initial.rawText !== undefined ? ['kind', 'minutes', 'score', 'rival'] : []),
  )
  function edit(patch: Partial<Training>) {
    Object.keys(patch).forEach((k) => manual.current.add(k))
    set((prev) => ({ ...prev, ...patch }))
  }
  function parse(text: string) {
    notify('')
    const info = noteFields(text)
    set((prev) => ({
      ...prev,
      text,
      ...(!manual.current.has('minutes') && { minutes: info.minutes ?? undefined }),
      ...(!manual.current.has('kind') && { kind: info.kind }),
      ...(!manual.current.has('score') && { score: info.score }),
      ...(!manual.current.has('rival') && { rival: info.rival }),
    }))
  }
  async function save() {
    const result = session.safeParse(
      row.kind === '比赛' ? row : { ...row, score: undefined, rival: undefined },
    )
    if (result.success) {
      try {
        const form = reviewForm.current
        const visual = form?.collect()
        if (visual?.decision || visual?.shots?.some(s => s.decision) || (visual?.plan && visual.plan.evidenceRefs.length > 1)) {
          await form!.verify()
          if (form !== reviewForm.current) return fail('复盘已变化，请核对后重新保存。')
        }
        // A plan-created entry may not have rawText. Keep the exact original
        // (including its field order) when only the local review changed.
        const unchanged = editing && (row === initial ||
          JSON.stringify(session.safeParse(initial).data) === JSON.stringify(result.data))
        return onSave(unchanged ? initial : { ...result.data, rawText: initial.rawText ?? result.data.text }, visual)
      } catch (e) {
        if (e instanceof ShotChoiceError) return warnShot(e.message)
        return fail(e instanceof VisualEditError ? e.message : '请核对本机复盘信息。')
      }
    }
    if (result.error.issues[0].path.length) toggle(true)
    const { path, message, code } = result.error.issues[0]
    const label = path.at(-1)
    if (Platform.OS === 'web') {
      // The hits-vs-balls check belongs to the whole block, not an individual field.
      const field = path[0] === 'blocks' && path.length === 2 ? [...path, 'hits'] : path
      requestAnimationFrame(() => document.getElementById('training-' + (field.join('-') || 'text'))?.focus({ preventScroll: true }))
    }
    fail(
      code === 'custom'
        ? message
        : label === 'date'
          ? '请选择有效的训练日期'
          : label === 'minutes'
            ? '训练时长请选 1 分钟到 24 小时'
            : label === 'feel'
              ? '感受请填 1–5'
              : '请填写每组球数（1–9999）与有效的进球数',
    )
  }
  const pick = linked(row)
  const last = row.blocks.at(-1)
  const today = localDay()
  const showDate = editing || row.date !== today
  const showSummary = !more && (showDate || row.text.trim() || row.minutes || row.kind !== '自练')
  const summary = showSummary
    ? [
        showDate && row.date,
        row.kind === '比赛' ? row.score || '比分和对手' : row.kind,
        durationText(row.minutes),
        ...(phone ? [] : noteTopics(row.text).filter((t) => !row.kind.includes(t))),
      ].filter(Boolean).join(' · ')
    : undefined
  return (
    <View style={{ display: visible ? 'flex' : 'none', flex: 1 }}>
      <View style={[styles.wrap, { paddingBottom: 0 }]}>
        <PageHeader>
          <Label pageTitle size={30}>{editing ? '编辑记录' : '随手记'}</Label>
          <View style={styles.row}>
            <Button title={phone ? '取消' : '取消编辑'} label="取消编辑" onPress={cancel} />
            <View style={{ minWidth: 72 }}><Button primary title="保存" onPress={save} /></View>
          </View>
        </PageHeader>
        {notice}
        {!!error && <View accessibilityRole="alert" style={{ marginBottom: 12 }}><Label>{error}</Label></View>}
        {!!shotNotice && <View accessibilityRole="alert" style={{ marginBottom: 8 }}><Label size={15}>{shotNotice}</Label></View>}
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.wrap, { paddingTop: 0 }]}>
        <Group contentStyle={{ paddingTop: 6, paddingBottom: 4, borderColor: writing ? c.accent : c.line }}>
          {pick && (
            <View style={[styles.row, { borderBottomWidth: 1, borderColor: c.line, minHeight: 50 }]}>
              <View style={{ flex: 1 }}><Label>练习 · {exercise(pick).drill}</Label></View>
              <Button title="取消关联" onPress={() => edit({ practice: undefined })} />
            </View>
          )}
          <Field
            ref={note}
            nativeID="training-text"
            multiline
            label="今天打得怎么样？"
            placeholder={showDate ? '这次打得怎么样？' : phone ? '记下印象最深的一拍…' : '今天打得怎么样？'}
            style={{
              ...inline, paddingHorizontal: 4, marginVertical: 10, height: 100, minHeight: 100, lineHeight: 25,
              ...(Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0 }),
            }}
            onFocus={() => setWriting(true)}
            onBlur={() => setWriting(false)}
            value={row.text}
            onChangeText={parse}
          />
          <View style={[styles.row, { flexWrap: 'nowrap', marginRight: -6 }]}>
            <View style={{ flex: 1 }}>
              {!switching && <ChooseVideo select={choose} replacing={!!clip}
                pending={shot?.keep ? () => warnShot('这拍还没保存。请先留好这拍，或取消留帧后再换视频。') : undefined} />}
            </View>
            {visible && (
              <Dictation compact append={(text) => parse(row.text + text)}
                focusKeyboard={() => note.current?.focus()} onNotice={notify} />
            )}
          </View>
          {!!voiceNotice && (
            <View accessibilityLiveRegion="polite" style={{ paddingBottom: 8 }}>
              <Label>{voiceNotice}</Label>
            </View>
          )}
        </Group>
        {!switching && !run && <NoteCapture row={row} apply={patch => { edit(patch); toggle(true) }} />}
        {clip && (
          <View style={[styles.stack, { marginTop: 14 }]}>
            <Clip
              key={clip}
              uri={clip}
              file={file}
              nextShot={nextShot}
              fresh={shot}
              updateFresh={updateShot}
              onPose={draft => updateShot(draft ? { id: randomUUID(), draft } : undefined)}
              left={left}
              visible={visible}
              close={() => choose()}
              mark={(time, description = '') => {
                const stamp = `视频 · ${time} 秒${description ? '　' + description : ''}`
                const marked = row.text.split('\n').some(line =>
                  line === stamp || (!description && Number(/^视频 · ([\d.]+) 秒/.exec(line)?.[1]) === Number(time)))
                if (!marked) edit({ text: [row.text, stamp].filter(Boolean).join('\n') })
              }}
            />
          </View>
        )}
        {review && <TrainingReview ref={reviewForm} scope={review} row={row} visible={visible} updateFresh={updateShot}
          fresh={shot} nextShot={() => nextShot.current?.()} run={run} detach={() => {
            if (run && row.text === initial.text) edit({ text: '', ...(!manual.current.has('kind') && { kind: '自练' }) })
            detach()
          }}
          addStamp={stamp => {
            const added = stamp.split('\n').filter(line => !row.text.split('\n').includes(line))
            if (added.length) edit({ text: [row.text, ...added].filter(Boolean).join('\n') })
          }} />}
        {!!initial.rawText && initial.rawText !== row.text && (
          <View style={{ paddingTop: 10 }}><Label>原文 · {initial.rawText}</Label></View>
        )}
        <View style={{ marginHorizontal: 4, marginTop: 6 }}>
          <Row
            title={row.kind === '比赛' ? '比赛详情' : '更多信息'}
            value={phone ? summary : undefined}
            detail={phone ? undefined : summary}
            expanded={more}
            onPress={() => toggle(!more)}
          />
        </View>
        {more && (
          <>
            <Group>
              <PickerField first id="training-kind" label="训练类型" value={row.kind} open={() => setPicker('kind')} />
              <PickerField id="training-date" label="日期" value={dateText(row.date)} open={() => setPicker('date')} />
              <PickerField id="training-minutes" label="时长" value={durationText(row.minutes)} open={() => setPicker('minutes')} />
              {row.kind === '比赛' && (
                <>
                  <DetailField label="比分" value={row.score ?? ''} onChangeText={(score) => edit({ score })} />
                  <DetailField label="对手" value={row.rival ?? ''} onChangeText={(rival) => edit({ rival })} />
                </>
              )}
              <DetailField label="场地" value={row.place ?? ''} onChangeText={(place) => edit({ place })} />
              <DetailField label="陪练或教练" value={row.partner ?? ''} onChangeText={(partner) => edit({ partner })} />
            </Group>
            {!!row.practiced?.length && <Group title="练过的项目">
              {row.practiced.map((item, i) => (
                <Row key={i} divider={i > 0} title={practiceName(item)} accessory={
                  <Button title="移除" label={`移除${practiceName(item)}`} onPress={() => {
                    const kept = row.practiced!.filter((_, j) => i !== j)
                    edit({ practiced: kept.length ? kept : undefined })
                  }} />
                } />
              ))}
            </Group>}
            {row.blocks.map((block, i) => (
              <PracticeBlock
                key={i}
                index={i}
                block={block}
                update={(fields) =>
                  edit({ blocks: row.blocks.map((b, j) => (j === i ? { ...b, ...fields } : b)) })
                }
                remove={() => edit({ blocks: row.blocks.filter((_, j) => i !== j) })}
              />
            ))}
            <View style={[styles.row, { marginTop: 10, justifyContent: 'space-between' }]}>
              <Button
                title="＋ 记一组"
                onPress={() =>
                  edit({
                    blocks: [
                      ...row.blocks,
                      { category: last?.category ?? (row.kind === '发球练习' ? 'sv' : 'fh'), balls: 0 },
                    ],
                  })
                }
              />
              {last && (
                <Button title="复制上一组" onPress={() => edit({ blocks: [...row.blocks, copyBlock(last)] })} />
              )}
            </View>
          </>
        )}
        {children}
      </ScrollView>
      {visible && picker === 'kind' && (
        <ChoicePicker title="训练类型" options={kinds} value={row.kind} cancel={() => setPicker(undefined)}
          select={kind => { edit({ kind }); setPicker(undefined) }} />
      )}
      {visible && picker === 'date' && (
        <DatePicker value={row.date} min={row.date < '1900-01-01' ? row.date.slice(0, 4) + '-01-01' : '1900-01-01'}
          max={today} cancel={() => setPicker(undefined)}
          select={date => { edit({ date }); setPicker(undefined) }} />
      )}
      {visible && picker === 'minutes' && (
        <DurationPicker value={row.minutes} cancel={() => setPicker(undefined)}
          select={minutes => { edit({ minutes }); setPicker(undefined) }} />
      )}
    </View>
  )
}
