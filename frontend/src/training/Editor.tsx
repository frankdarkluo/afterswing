import { useRef, useState } from 'react'
import { linked } from '../calendar/review'
import { exercise } from '../today/drills'
import { Dictation } from '../ui/Dictation'
import { Platform, View } from 'react-native'
import { copyBlock, kinds, methods, strokes, session, tagChoices, type Block, type Training } from '@afterswing/core'
import { ChooseVideo, Clip } from './VideoInput'
import { noteFields, noteTopics } from './note'
import { Button, Choices, Field, Label, styles, useColors } from '../ui'

function Counter({ label, value, change }: { label: string; value?: number; change: (v?: number) => void }) {
  return (
    <View style={styles.row}>
      <Label>{label}</Label>
      <Button title="−" onPress={() => change(Math.max(0, (value ?? 0) - 1))} />
      <View style={{ flex: 1 }}>
        <Field
          label={label}
          keyboardType="number-pad"
          maxLength={4}
          value={value?.toString() ?? ''}
          onChangeText={(s) => {
            if (/^\d*$/.test(s)) change(s ? Number(s) : undefined)
          }}
        />
      </View>
      <Button title="＋" onPress={() => change(Math.min(9999, (value ?? 0) + 1))} />
    </View>
  )
}

function Group({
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
  const c = useColors()
  const category = strokes[block.category]
  return (
    <View style={[styles.line, { borderColor: c.line }]}>
      <View style={styles.row}>
        <Label size={18}>第 {index + 1} 组</Label>
        <Button title={category.name + ' ▾'} onPress={() => showOptions(!options)} />
        <View style={{ flex: 1 }} />
        <Button title="移除" onPress={remove} />
      </View>
      {options && (
        <View style={styles.row}>
          {Object.entries(strokes).map(([id, s]) => (
            <Button
              key={id}
              title={s.name}
              active={id === block.category}
              onPress={() => {
                if (id !== block.category) update({ category: id, tag: undefined })
                showOptions(false)
              }}
            />
          ))}
        </View>
      )}
      <Counter
        label="球数"
        value={block.balls || undefined}
        change={(balls) => update({ balls: balls ?? 0 })}
      />
      <Counter label="进球" value={block.hits} change={(hits) => update({ hits })} />
      <Button title={expanded ? '收起' : '技术、练习方式与感受'} onPress={() => expand(!expanded)} />
      {expanded && (
        <>
          <View style={styles.row}>
            {tagChoices(block).map(([id, t]) => (
              <Button
                key={id}
                title={t}
                active={block.tag === id}
                onPress={() => update({ tag: block.tag === id ? undefined : id })}
              />
            ))}
          </View>
          <Choices
            options={methods}
            value={block.method}
            onChange={(method) => update({ method: block.method === method ? undefined : method })}
          />
          <Field
            label="这组感受（1–5）"
            keyboardType="number-pad"
            value={block.feel?.toString() ?? ''}
            onChangeText={(s) => update({ feel: s ? Number(s) : undefined })}
          />
          <Field label="这组备注" value={block.note ?? ''} onChangeText={(note) => update({ note })} />
        </>
      )}
    </View>
  )
}

export function Editor({
  initial,
  onSave,
  clip,
  setClip,
  visible,
  left,
}: {
  left: boolean
  clip?: string
  setClip: (uri?: string) => void
  visible: boolean
  initial: Training
  onSave: (entry: Training) => void
}) {
  const [row, set] = useState(initial)
  const [error, fail] = useState('')
  const [more, toggle] = useState(initial.blocks.length > 0)
  const [match, showMatch] = useState(false)
  const manual = useRef(
    new Set<string>(initial.rawText !== undefined ? ['kind', 'minutes', 'score', 'rival'] : []),
  )
  function edit(patch: Partial<Training>) {
    Object.keys(patch).forEach((k) => manual.current.add(k))
    set((prev) => ({ ...prev, ...patch }))
  }
  function parse(text: string) {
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
  function save() {
    const result = session.safeParse(
      row.kind === '比赛' ? row : { ...row, score: undefined, rival: undefined },
    )
    if (result.success) return onSave({ ...result.data, rawText: initial.rawText ?? result.data.text })
    if (result.error.issues[0].path.length) toggle(true)
    const { path, message, code } = result.error.issues[0]
    const label = path.at(-1)
    fail(
      code === 'custom'
        ? message
        : label === 'date'
          ? '日期请用 YYYY-MM-DD'
          : label === 'minutes'
            ? '时长请填 1–1440 分钟'
            : label === 'feel'
              ? '感受请填 1–5'
              : '请填写每组球数（1–9999）与有效的进球数',
    )
  }
  const pick = linked(row)
  const last = row.blocks.at(-1)
  const summary = [
    row.kind,
    row.minutes ? row.minutes + ' 分钟' : null,
    ...noteTopics(row.text).filter((t) => !row.kind.includes(t)),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <View style={styles.stack}>
      {pick && (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Label muted>练习 · {exercise(pick).drill}</Label>
          <Button title="取消关联" onPress={() => edit({ practice: undefined })} />
        </View>
      )}
      {clip && (
        <Clip
          uri={clip}
          left={left}
          visible={visible}
          close={() => setClip(undefined)}
          mark={(time, description = '') =>
            edit({ text: [row.text, '视频 · ' + time + ' 秒　' + description].filter(Boolean).join('\n') })
          }
        />
      )}
      {initial.rawText && initial.rawText !== row.text && <Label muted>原文 · {initial.rawText}</Label>}
      <Label size={21}>今天打得怎么样？</Label>
      <Field
        multiline
        label="今天打得怎么样？"
        placeholder="比如，今天练了半小时，正手终于能连续打五拍了。"
        value={row.text}
        onChangeText={parse}
      />
      <View style={styles.row}>
        {visible && Platform.OS === 'web' && <Dictation append={(text) => parse(row.text + text)} />}
        <View style={{ flex: 1 }} />
        <Button title={more ? '收起' : '更多信息'} onPress={() => toggle(!more)} />
      </View>
      {!more && !!row.text.trim() && (
        <Label size={14} muted>
          {summary}
        </Label>
      )}
      {row.kind === '比赛' && !more && (
        <Button
          title={match ? '收起比分和对手' : '补充比分和对手（选填）'}
          onPress={() => showMatch(!match)}
        />
      )}
      {row.kind === '比赛' && (more || match) && (
        <>
          <Field label="比分" value={row.score ?? ''} onChangeText={(score) => edit({ score })} />
          <Field label="对手" value={row.rival ?? ''} onChangeText={(rival) => edit({ rival })} />
        </>
      )}
      {more && (
        <>
          <Label muted>训练类型</Label>
          <Choices options={kinds} value={row.kind} onChange={(kind) => edit({ kind })} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Field label="日期" value={row.date} onChangeText={(date) => edit({ date })} />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="时长（分钟）"
                keyboardType="number-pad"
                value={row.minutes?.toString() ?? ''}
                onChangeText={(s) => {
                  if (/^\d*$/.test(s)) edit({ minutes: s ? Number(s) : undefined })
                }}
              />
            </View>
          </View>
          <Field label="场地" value={row.place ?? ''} onChangeText={(place) => edit({ place })} />
          <Field label="陪练或教练" value={row.partner ?? ''} onChangeText={(partner) => edit({ partner })} />
          {row.blocks.map((block, i) => (
            <Group
              key={i}
              index={i}
              block={block}
              update={(fields) =>
                edit({ blocks: row.blocks.map((b, j) => (j === i ? { ...b, ...fields } : b)) })
              }
              remove={() => edit({ blocks: row.blocks.filter((_, j) => i !== j) })}
            />
          ))}
          <View style={styles.row}>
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
          {!clip && <ChooseVideo select={setClip} />}
        </>
      )}
      {error && <Label>{error}</Label>}
      <Button primary title="保存" onPress={save} />
    </View>
  )
}
