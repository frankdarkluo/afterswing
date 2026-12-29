import { useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, View } from 'react-native'
import Svg, { Image } from 'react-native-svg'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import Pencil from 'lucide-react-native/icons/pencil'
import { publicCards } from '@afterswing/core/coaching/library.ts'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { drillFor, focusFor } from '@afterswing/core/coaching/planCatalog.ts'
import type { Target } from '@afterswing/core/coaching/planExchange.ts'
import type { localBasis, PlanPack } from '@afterswing/core/coaching/planPack.ts'
import { shotLabel } from '@afterswing/core/memory/planNotes.ts'
import { takeFor } from '../technique/demo'
import { techniqueFilm } from '../technique/techniqueFilms'
import { TechniqueFilm } from '../technique/TechniqueFilm'
import { Replay } from '../technique/Replay'
import { nativeAssets, planCovers } from '../today/homeAssets'
import { styles, useColors } from '../ui'
import { CourtButton, CourtText, courtDate, useCourtLayout } from '../ui/Courtside'
import { mediaRoot } from '../ui/design'
import { Row } from '../ui/Sections'
import { ShotStrip, type ReadShot } from './PlanAttachments'
import { drillTitle, noteBody, trainingSummary } from './planSummary'

export function PlanDemo({ id, left }: { id: string; left: boolean }) {
  const { dark } = useCourtLayout()
  const card = publicCards.find(c => c.id === id)!
  const take = takeFor(card)
  const theme = dark ? 'dark' : 'light'
  const source = take.film && techniqueFilm(take.film, theme)
  const focus = card.closeup ? { start: take.start ?? 0, speed: card.closeup.speed } : undefined
  const caption = take.caption ?? focusFor(id).watch
  return <>
    {source && (Platform.OS === 'web' && typeof source === 'string'
      ? <TechniqueFilm source={source} poster={`${mediaRoot}flat/${take.film}-${take.poster}-${theme}.png`}
          left={left} wide={take.wide} focus={focus} />
      : <Replay source={source} left={left} focus={focus} />)}
    <CourtText>{left ? mirrorCue(caption) : caption}</CourtText>
  </>
}

function PlanFigure({ id, left, height }: { id: string; left: boolean; height: number }) {
  const { dark } = useCourtLayout()
  const { still, viewBox } = planCovers[id]
  const name = `${still}-${dark ? 'dark' : 'light'}.png`
  return <View style={{ width: '100%', height, transform: [{ scaleX: left ? -1 : 1 }] }}>
    <Svg width="100%" height="100%" viewBox={viewBox}>
      <Image href={nativeAssets ? nativeAssets[name] : { uri: mediaRoot + name }} width={384} height={384} />
    </Svg>
  </View>
}

function PlanPoster({ id, left, open }: { id: string; left: boolean; open: () => void }) {
  const c = useColors()
  const { dark, narrow } = useCourtLayout()
  return <Pressable accessibilityRole="button" accessibilityLabel="查看示范" onPress={open}
    style={({ pressed }) => ({ width: '30%', alignItems: 'center', gap: 6, opacity: pressed ? 0.65 : 1 })}>
    <PlanFigure id={id} left={left} height={narrow ? 94 : 115} />
    <View style={[styles.row, { gap: 4 }]}>
      <CirclePlay size={16} strokeWidth={1.8} color={dark ? c.ink : c.accent} />
      <CourtText size={14} strong accent={!dark}>示范</CourtText>
    </View>
  </Pressable>
}

type Basis = ReturnType<typeof localBasis>

function Reason({ basis, read, focus, instruction }: {
  basis: NonNullable<Basis>; read: ReadShot; focus: string; instruction?: string
}) {
  const c = useColors()
  const { dark, narrow } = useCourtLayout()
  const [open, expand] = useState(false)
  const [selected, select] = useState('')
  const { feedback } = basis
  // Only collapse a shared, generated prefix. Different days, situations and
  // uncertain attributions must remain legible, even for opposing evidence.
  const prefix = feedback && `${feedback.date} · ${focus}`
  const shared = open && prefix && basis.evidence.length > 0 &&
    basis.evidence.every(e => e.text.startsWith(`${prefix} · `) || e.text.startsWith(`${prefix}：`))
  const tag = shared ? focus : feedback?.rating === '没帮助' ? '原练法反馈' : '上次球记'
  const title = feedback ? `${courtDate(feedback.date)} · ${tag}` : '练习依据'
  const quote = feedback?.quote
  const repeated = open && feedback && basis.evidence.some(e => quote
    ? e.type === '个人感受' && e.text === `${prefix}：${quote}`
    : shared && e.type === '训练' && e.text.endsWith(` · 本人评价：${feedback.rating} · 练法「${instruction}」`))
  const summary = quote ? `「${quote.replace(/。$/, '')}」` : feedback
    ? `你给${feedback.rating === '没帮助' ? '原' : '这个'}练法标了「${feedback.rating}」。` : basis.reason
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel="看依据" aria-expanded={open} onPress={() => expand(!open)}
      accessibilityValue={{ text: repeated ? title : `${title}，${summary}` }}
      style={({ pressed }) => ({ paddingVertical: open ? 10 : narrow ? 15 : 18, gap: narrow ? 7 : 12, opacity: pressed ? 0.68 : 1 })}>
      <View style={[styles.row, { flexWrap: 'nowrap', minHeight: 25, gap: 6 }]}>
        <CourtText size={14} style={{ flex: 1, fontWeight: '500' }}>{title}</CourtText>
        {!!feedback && <CourtText size={14} accent={!dark} strong>{open ? '收起' : '看依据'}</CourtText>}
        <ChevronRight size={15} color={dark ? c.ink : c.accent} style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }} />
      </View>
      {!repeated && <CourtText size={16} style={{ fontWeight: '500', lineHeight: 27, marginLeft: quote ? -6 : 0 }}>
        {summary}
      </CourtText>}
    </Pressable>
    {open && <View style={{ gap: 10 }}>
      {basis.evidence.map(({ type, text }, i) => {
        const detail = shared ? text.slice(prefix.length).replace(/^(?: · |：)/, '') : text
        const run = type === '训练' || type === '关联'
        const body = !shared ? text : run ? trainingSummary(detail, instruction) : noteBody(type, detail)
        const vote = shared && type === '训练' && /^(.+) · 本人评价：(有帮助|没帮助|还不确定)$/.exec(body)
        return <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.line, paddingTop: i ? 9 : 0, gap: 4 }}>
          {vote ? <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <CourtText strong>{vote[1]}</CourtText>
            <CourtText>{vote[2]}</CourtText>
          </View> : <>
            <CourtText strong>{type}</CourtText>
            <CourtText>{run ? body.replace(/ · (?=(?:练法|不再重复)「)/, '\n') : body}</CourtText>
          </>}
        </View>
      })}
      {basis.shots.map(shot => {
        const key = `${shot.id}:${shot.revision}`
        const shown = selected === key
        return <View key={key}>
          <Row title="查看原拍" detail={shotLabel(shot)} expanded={shown} onPress={() => select(shown ? '' : key)} />
          {shown && <ShotStrip shot={shot} read={read} />}
        </View>
      })}
    </View>}
  </View>
}

export function PlanBench({ pack, targets, index, basis, read, left, select, pick, modify, demo, error }: {
  pack?: PlanPack; targets: Target[]; index: number; basis: Basis; read: ReadShot; left: boolean
  select: (i: number) => void; pick: () => void; modify: () => void; demo: () => void; error?: string
}) {
  const c = useColors()
  const { narrow } = useCourtLayout()
  const rail = useRef<ScrollView>(null)
  const { cardId, situation, alternate } = targets[index]
  const f = focusFor(cardId)
  const drill = drillFor(cardId, situation)
  const item = pack?.draft.exercises[index]
  const standard = item?.instruction === drill.instruction
  const title = pack?.local === 'uncued' ? '先按习惯练' : pack?.local === 'retry' && !standard ? '再试上次的练法'
    : alternate || situation === '对墙' ? f.goal : drillTitle(f)
  // Put the action first; the practice screen retains the entire drill, including progression.
  const instruction = standard ? drill.instruction.replace(/。(?:连续|看球能否|看看能否|检查|看落点能否|看击球后).+$/, '。') : item?.instruction
  return <>
    {targets.length > 1 && pack && <ScrollView horizontal ref={rail} style={{ flexShrink: 0 }}
      contentContainerStyle={{ gap: 5, paddingRight: 5 }} keyboardShouldPersistTaps="handled">
      {targets.map((t, i) => <View key={i} onLayout={i === index ? e =>
        rail.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 48), animated: false }) : undefined}>
        <CourtButton title={focusFor(t.cardId).label} label={`第 ${i + 1} 项 · ${focusFor(t.cardId).label}`}
          active={i === index} style={{ paddingHorizontal: 9 }} onPress={() => select(i)} />
      </View>)}
    </ScrollView>}
    <View style={[styles.row, { flexWrap: 'nowrap', gap: narrow ? 10 : 15, paddingTop: narrow ? 0 : 4,
      paddingBottom: narrow ? 12 : 18, minHeight: !item ? 0 : narrow ? 133 : 157,
      ...(!item && basis && { borderColor: c.line, borderBottomWidth: 1 }) }]}>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="训练重点" onPress={pick}
          style={({ pressed }) => [styles.row, { minHeight: 44, gap: 5, flexWrap: 'nowrap', opacity: pressed ? 0.68 : 1 }]}>
          <CourtText strong accent style={{ flexShrink: 1 }}>{f.label} · {situation}</CourtText>
          <ChevronDown size={15} color={c.accent} />
        </Pressable>
        <CourtText size={narrow ? 21 : 22} style={{ fontWeight: '700' }}>
          {item ? title : error ? '请调整训练重点' : '原来的练法先放一放'}
        </CourtText>
        {!!(instruction || error) && <CourtText style={{ marginTop: 8, lineHeight: narrow ? 23 : 25,
          ...(Platform.OS === 'web' && { textWrap: 'balance' }) }}>{instruction ?? error}</CourtText>}
      </View>
      {item && pack?.local !== 'uncued' && <PlanPoster id={cardId} left={left} open={demo} />}
    </View>
    {item && pack && <Pressable accessibilityRole="button" accessibilityLabel="调整练量" onPress={modify}
      accessibilityValue={{ text: `${item.sets} 组，每组 ${item.reps} ${f.unit}，共 ${pack.minutes} 分钟` }}
      style={({ pressed }) => ({ paddingTop: 12, paddingBottom: 15, gap: 11, borderColor: c.line, borderTopWidth: 1,
        borderBottomWidth: 1, opacity: pressed ? 0.68 : 1 })}>
      <View style={[styles.row, { flexWrap: 'nowrap', justifyContent: 'space-between' }]}>
        <CourtText size={14} strong>建议练量</CourtText>
        <Pencil size={17} strokeWidth={1.8} color={c.accent} />
      </View>
      <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'nowrap', gap: 4 }]}>
        {[[item.sets, '组'], [item.reps, `${f.unit} / 组`], [pack.minutes, '分钟']].map(([n, unit], i) =>
          <View key={unit} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5,
            ...(i && { borderLeftWidth: 1, borderColor: c.line, paddingLeft: narrow ? '5%' : '8%' }) }}>
            {i === 2 && targets.length > 1 && <CourtText size={14}>共</CourtText>}
            <CourtText size={24} style={{ lineHeight: 29, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{n}</CourtText>
            <CourtText size={14} style={{ fontWeight: '500' }}>{unit}</CourtText>
          </View>)}
      </View>
    </Pressable>}
    {basis ? <Reason key={`${index}:${!!alternate}`} basis={basis} read={read} focus={`${f.label} · ${situation}`}
      instruction={item?.instruction} />
      : item && <View style={{ paddingVertical: narrow ? 15 : 18, gap: 9 }}>
      <CourtText size={14} strong>{alternate ? '看哪里' : '练习目标'}</CourtText>
      <CourtText>{alternate ? left ? mirrorCue(f.watch) : f.watch : drill.check}</CourtText>
    </View>}
  </>
}
