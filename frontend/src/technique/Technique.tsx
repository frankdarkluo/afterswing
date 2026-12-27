import { useRef, useState } from 'react'
import { Alert, Linking, Platform, Pressable, Text, View, useColorScheme } from 'react-native'
import { strokes } from '@afterswing/core'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { clips, direction, groups, pairedFilm, publicCards as cards, questionForCard, shortlist } from '@afterswing/core/coaching/library.ts'
import { practiceTags } from '@afterswing/core/feedback/context.mjs'
import { savedCheck } from '@afterswing/core/coaching/rallyCheck.ts'
import { mediaRoot, viewerHref } from '../ui/design'
import { cardEntry, explanationFor, tacticBoard, takeFor, viewerQuery, type CardEntry } from './demo'
import { guideQuery, guides, matchingGuides, type Guide } from './guides'
import { ActionPoints, GuideList, VideoLesson } from './Lesson'
import { Replay } from './Replay'
import { TechniqueFilm } from './TechniqueFilm'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { techniqueFilm } from './techniqueFilms'
import { Group, Lead, LeadTitle, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import Box from 'lucide-react-native/icons/box'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import Mirror from 'lucide-react-native/icons/carets-to-axis-dashed-vertical'
import Maximize from 'lucide-react-native/icons/maximize'
import Search from 'lucide-react-native/icons/search'
import BookOpen from 'lucide-react-native/icons/book-open'
import Library from 'lucide-react-native/icons/library'
import { TechniqueGlyph } from './TechniqueGlyph'
import { practiceTap } from '../ui/practiceTap'
import { Button, Field, Label, useColors, font, styles } from '../ui'

function Categories({ open }: { open: (key: string) => void }) {
  const c = useColors()
  const keys = Object.keys(strokes)
  function grid(items: string[], columns: number) {
    return Array.from({ length: Math.ceil(items.length / columns) }, (_, i) => (
      <View key={i} style={{ flexDirection: 'row', borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
        {items.slice(i * columns, (i + 1) * columns).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={strokes[key].name}
            onPress={() => { practiceTap(); open(key) }}
            style={({ pressed }) => ({
              width: `${100 / columns}%`, minHeight: 84, gap: 6, alignItems: 'center', justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <TechniqueGlyph category={key} size={50} />
            <Label size={15}>{strokes[key].name}</Label>
          </Pressable>
        ))}
      </View>
    ))
  }
  return (
    <>
      <Group plain title="全部技术">{grid(keys.slice(0, 9), 3)}</Group>
      <Group plain title="综合训练">{grid(keys.slice(9), 2)}</Group>
    </>
  )
}

function TacticBoard({ steps, theme }: { steps: NonNullable<ReturnType<typeof tacticBoard>>; theme: string }) {
  const [i, show] = useState(0)
  const step = steps[i]
  return (
    <View style={{ gap: 6, paddingBottom: 12 }}>
      <img
        src={`${mediaRoot}figure/${step.asset}-${theme}.svg`}
        alt={step.label}
        style={{ width: '100%', maxWidth: 420, aspectRatio: '3 / 2', alignSelf: 'center' }}
      />
      <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
        <Button title="上一张" disabled={!i} onPress={() => show(i - 1)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Label size={15}>{i + 1}/{steps.length} · {step.label}</Label>
        </View>
        <Button title="下一张" disabled={i === steps.length - 1} onPress={() => show(i + 1)} />
      </View>
      <View accessibilityLiveRegion="polite"><Label size={15}>{step.cue}</Label></View>
    </View>
  )
}

function Reference({ title, author, links }: (typeof cards)[number]['refs'][number]) {
  const c = useColors()
  // The wiki build validates HTTPS links and puts the optional Bilibili mirror last.
  const href = links.at(-1)!
  const style = { color: c.accent, fontFamily: font(), fontSize: 16, minHeight: 44, paddingTop: 16, paddingBottom: 4 }
  return (
    <View style={{ paddingBottom: 12, borderTopWidth: 1, borderColor: c.line }}>
      {Platform.OS === 'web' ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            ...style,
            boxSizing: 'border-box',
            lineHeight: '24px',
            overflowWrap: 'anywhere',
            textWrap: 'balance',
            textSpacingTrim: 'space-all',
            textUnderlineOffset: 3,
          }}
        >
          {title}
        </a>
      ) : (
        <Text
          accessibilityRole="link"
          style={{ ...style, lineHeight: 24, textDecorationLine: 'underline' }}
          onPress={() => void Linking.openURL(href).catch(() => Alert.alert('无法打开这条参考资料，请稍后重试。'))}
        >
          {title}
        </Text>
      )}
      <Label muted size={14}>{author}</Label>
    </View>
  )
}

function MirrorButton({ left, toggle }: { left: boolean; toggle: () => void }) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={left ? '恢复右手示范' : '切换左手示范'}
      accessibilityHint="切换示范的持拍手，真人讲解保留原片方向"
      accessibilityState={{ selected: left }}
      style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 4, minHeight: 44, minWidth: 62, justifyContent: 'center',
        borderRadius: 12, backgroundColor: left ? c.soft : 'transparent', opacity: pressed ? .6 : 1 }]}
      onPress={() => { practiceTap(); toggle() }}>
      <Mirror size={17} color={left ? c.accent : c.muted} />
      <Text style={{ fontFamily: font(), fontSize: 14, color: left ? c.accent : c.muted }}>
        {left ? '镜像开' : '镜像关'}
      </Text>
    </Pressable>
  )
}

function ViewerLink({ query, expand }: { query: URLSearchParams; expand?: () => URLSearchParams }) {
  const c = useColors()
  const href = viewerHref(query, Platform.OS === 'web')
  const label = '打开 3D 动作'
  const box = <Box size={17} strokeWidth={1.8} color={c.accent} />
  const style = { minHeight: 44, minWidth: 54, gap: 5, alignItems: 'center', justifyContent: 'center' } as const
  if (Platform.OS === 'web') return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}
      onClick={expand && (e => { e.currentTarget.href = viewerHref(expand(), true) })}
      style={{ ...style, display: 'flex', color: c.accent, fontFamily: font(), fontSize: 15, fontWeight: 600, textDecoration: 'none' }}>
      {expand ? <Maximize size={19} color={c.accent} /> : <>{box}3D</>}
    </a>
  )
  // Only the public stroke and camera settings leave the app, on an explicit tap.
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint="在浏览器中打开"
      onPress={() => void Linking.openURL(href).catch(() => Alert.alert('无法打开 3D 动作。'))}
      style={[style, { flexDirection: 'row' }]}>
      {box}<Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>3D</Text>
    </Pressable>
  )
}

// Only one player is shown at a time. Carry the selected teaching stop and
// preset camera across mirroring, switching to the lecture and opening 3D.
function GuideMedia({ guide, left, toggle, theme }: {
  guide: Guide; left: boolean; toggle: () => void; theme: 'light' | 'dark'
}) {
  const c = useColors()
  const frame = useRef<HTMLIFrameElement>(null)
  const [lecture, showLecture] = useState(false)
  const [position, remember] = useState<{ view?: string; phase?: string }>({})
  function current() {
    const { view, phase } = frame.current?.contentDocument?.documentElement.dataset ?? position
    return { view, phase }
  }
  const lesson = <VideoLesson clip={guide.id} left={left} open={lecture} expand={open => {
    if (open) remember(current())
    showLecture(open)
  }} />
  const base = guideQuery(guide, left)
  if (!base || !guide.motion) return lesson
  const web = Platform.OS === 'web'
  const film = !web ? techniqueFilm(guide.id, theme) : undefined
  function bookmark(at: typeof position) {
    const query = new URLSearchParams(base)
    if (at.view) query.set('view', at.view)
    if (at.phase) query.set('phase', at.phase)
    return query
  }
  const query = bookmark(position)
  return (
    <>
      {lesson}
      <Group contentStyle={{ marginBottom: 14, paddingBottom: !lecture && (web || film !== undefined) ? 10 : 0 }}>
        <Row title={web ? '3D 拆解' : '动作示范'} icon={<Box size={19} color={c.accent} strokeWidth={1.8} />}
          onPress={lecture ? () => showLecture(false) : undefined}
          accessory={lecture ? undefined : <View style={[styles.row, { gap: 0 }]}>
            <MirrorButton left={left} toggle={() => { remember(current()); toggle() }} />
            <ViewerLink query={query} expand={web ? () => bookmark(current()) : undefined} />
          </View>} />
        {!lecture && (web ? (
          <iframe key={String(query)} ref={frame} title={`${guide.label} · 3D 拆解`} referrerPolicy="no-referrer"
            src={viewerHref(query, true) + `&inline=1&focus=${guide.motion.phase}&other=${guide.motion.view}`}
            style={{ border: 0, borderRadius: 12, width: '100%', height: 'clamp(280px, 37dvh, 370px)' }} />
        ) : film !== undefined && <Replay source={film} left={left} slow />)}
      </Group>
    </>
  )
}

export function Technique({
  tabs,
  chat,
  notice,
  initial,
  top,
  resumeReplay,
  leftHanded,
  discuss,
  hasDraft,
}: {
  tabs: React.ReactNode
  chat: () => void
  notice: React.ReactNode
  initial?: CardEntry
  top: () => void
  resumeReplay?: () => void
  leftHanded?: boolean
  discuss: (suggestion: string) => void
  hasDraft: boolean
}) {
  const [entry, setEntry] = useState(initial)
  const card = entry && cards.find(item => item.id === entry.id)
  const [group, setGroup] = useState(initial?.id.slice(0, 2))
  const [details, showDetails] = useState(false)
  const [player, show] = useState<'lecture' | 'demo' | undefined>(
    initial?.check?.view === 'film' || initial?.check?.view === 'board' ? 'demo' : undefined)
  const media = player === 'demo'
  const [comparing, compare] = useState(!!(initial?.backhandDemo && pairedFilm(initial.id)))
  const [references, showReferences] = useState(false)
  const [left, setLeft] = useState(!!leftHanded)
  // Same left/right and clock conventions as V3 mirror.js. Keep source titles verbatim.
  function cue(text: string) {
    return left && card?.anim ? mirrorCue(text) : text
  }
  const [search, setSearch] = useState('')
  const c = useColors()
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light'
  const toChat = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="问教练"
      onPress={chat}
      style={({ pressed }) => [styles.row, { minHeight: 44, flexWrap: 'nowrap', gap: 6, opacity: pressed ? 0.6 : 1 }]}
    >
      <MessageCircle size={17} color={c.accent} />
      <Label size={14}>问教练</Label>
    </Pressable>
  )
  const icon = { size: 19, color: c.accent, strokeWidth: 1.8 }
  const guide = entry && guides.find(item => item.id === entry.id)
  const back = entry === initial && resumeReplay
    ? { backText: '返回录像', back: resumeReplay }
    : {
        label: card && initial?.id === card.id ? '返回' + strokes[card.id.slice(0, 2)].name : '返回技术列表',
        back: () => { setEntry(undefined); top() },
      }
  if (guide) {
    return (
      <>
        <PageHeader>
          <SubpageTitle title="技术卡" {...back} />
        </PageHeader>
        {notice}
        <Lead style={{ marginBottom: 14, paddingVertical: 15, gap: 4 }}>
          <View style={[styles.row, { flexWrap: 'nowrap' }]}>
            <TechniqueGlyph category={guide.id.slice(0, 2)} size={34} />
            <View style={{ flex: 1 }}><LeadTitle>{guide.label}</LeadTitle></View>
          </View>
          <Label>{guide.cue}</Label>
        </Lead>
        <GuideMedia key={guide.id} guide={guide} left={left} toggle={() => setLeft(!left)} theme={theme} />
        <ActionPoints guide watch={guide.watch} trial={guide.trial} />
        <Button title={hasDraft ? '回到提问草稿' : '就这条问教练'} onPress={() => discuss(`${guide.label}，怎么练？`)} />
      </>
    )
  }
  if (card) {
    const clip = clips[card.id]
    const check = entry?.check && savedCheck(entry.check.id)
    const take = takeFor(card, comparing)
    const { film, side, demo, caption } = take
    const source = film && !entry?.missingSide && entry?.check?.view !== 'text' ? techniqueFilm(film, theme) : undefined
    const webFilm = Platform.OS === 'web' && typeof source === 'string'
    const alternate = clip.alternate && takeFor(card, !comparing).film
    const board = tacticBoard(card.id, Platform.OS === 'web')
    const category = strokes[card.id.split('-')[0]].name
    const question = questionForCard(category, cue(card.name), entry?.missingSide ?? side)
    const focus = check && card.closeup ? { start: take.start ?? 0, speed: card.closeup.speed } : undefined
    const how = direction(card.sections.怎么改)
    const watch = source !== undefined && caption
      ? (demo && !caption.startsWith(demo) ? `${demo} · ` : '') + cue(caption)
      : undefined
    const review = 'question' in card.review && <Label muted size={14}>存疑 · {card.review.question}</Label>
    const fullWarning = card.id.startsWith('ft-')
    const voiceClip = explanationFor(card, comparing, entry?.missingSide)
    const [practice, result] = card.sections.体感小练习.split('怎么知道做对了：')
    return (
      <>
        <PageHeader>
          <SubpageTitle title="技术卡" {...back} />
          {!resumeReplay && initial?.id === card.id && (!hasDraft || check) && toChat}
        </PageHeader>
        {notice}
        <Lead style={[{ marginBottom: 16, paddingVertical: 18, gap: 7 },
          check && { backgroundColor: 'transparent', padding: 2, paddingVertical: 10 }]}>
          <View style={styles.row}>
            <TechniqueGlyph category={card.id.slice(0, 2)} size={30} />
            <View style={{ flex: 1 }}><Label size={15} muted>{check ? '参考 · ' : ''}{cue(card.name)}</Label></View>
          </View>
          <LeadTitle>{cue(check?.cue ?? card.cue)}</LeadTitle>
          {check ? <Label balance>{cue(check.how + check.check)}</Label> : !watch && <Label balance>{cue(how)}</Label>}
          {entry?.missingSide && <Label muted size={14}>暂无{entry.missingSide}示范。</Label>}
          {!check && review && (fullWarning ? review : <Label muted size={14}>存疑 · 仅作练习参考</Label>)}
        </Lead>
        <VideoLesson key={voiceClip ?? 'missing'} clip={voiceClip} left={left} open={player === 'lecture'}
          expand={open => show(open ? 'lecture' : undefined)} />
        {(board || source !== undefined) && <Group contentStyle={{ marginBottom: 14 }}>
          {board && <>
            <Row
              title="战术图解"
              label={media ? '收起图解' : '看战术图解'}
              icon={<BookOpen {...icon} />}
              value={`${board.length} 张`}
              expanded={media}
              onPress={() => show(media ? undefined : 'demo')}
            />
            {media && <TacticBoard steps={board} theme={theme} />}
          </>}
          {source !== undefined && (
            <View style={[styles.row, { flexWrap: 'nowrap', gap: 6 }]}>
              <View style={{ flex: 1 }}>
                <Row
                  title="动作示范"
                  label={media ? '收起示范' : '看动作示范'}
                  icon={<CirclePlay {...icon} />}
                  expanded={media}
                  onPress={() => show(media ? undefined : 'demo')}
                />
              </View>
              <MirrorButton left={left} toggle={() => { setLeft(!left); show('demo') }} />
              <ViewerLink query={viewerQuery(card, take, left)} />
            </View>
          )}
          {media && source !== undefined && (
            <View style={{ gap: 8, paddingBottom: 10 }}>
              {!webFilm ? (
                <Replay key={source} source={source} left={left} focus={focus} />
              ) : (
                <TechniqueFilm
                  key={source}
                  source={source}
                  poster={`${mediaRoot}flat/${film}-${take.poster}-${theme}.png`}
                  left={left}
                  wide={take.wide}
                  focus={focus}
                />
              )}
              {check && watch && <Label size={15} muted balance>{watch}</Label>}
              {alternate && techniqueFilm(alternate, theme) !== undefined && (
                <Button
                  title={side ? `看${comparing ? '正手' : '反手'}${category}` : comparing ? '返回原示范' : '看对照动作'}
                  active={comparing}
                  onPress={() => compare(!comparing)}
                />
              )}
            </View>
          )}
        </Group>}
        {!check && <ActionPoints watch={watch ?? cue(practice.split('\n')[0].replace(/^1\.\s*/, ''))}
          trial={cue(result.trim())} />}
        <Group>
          <Row
            title="练习说明"
            label={details ? '收起练习说明' : '展开练习说明'}
            icon={<BookOpen {...icon} />}
            expanded={details}
            onPress={() => showDetails(!details)}
          />
          {details && (check || !fullWarning) && review}
          {details && (['怎么改', '表现', '体感小练习', '视频里看哪', '常见误区'] as const).map((key) =>
            (key !== '怎么改' || check || watch) && card.sections[key] && (
              <View key={key} style={{ gap: 8, paddingVertical: 13 }}>
                <Label size={18}>{key}</Label>
                {cue(key === '怎么改' ? how.replace(/。(?=[^\n”」）])/g, '。\n') : card.sections[key]).split('\n').map((line, i) =>
                  <Label key={i}>{line}</Label>)}
              </View>
            ),
          )}
          <Row
            title="参考资料"
            label={references ? '收起参考资料' : '参考资料'}
            icon={<Library {...icon} />}
            expanded={references}
            divider
            onPress={() => showReferences(!references)}
          />
          {references && card.refs.map((ref) => <Reference key={ref.links.at(-1)} {...ref} />)}
        </Group>
        <View style={{ marginTop: 14 }}>
          <Button title={hasDraft ? '回到提问草稿' : check ? '回到对话' : '就这条问教练'}
            onPress={check ? chat : () => discuss(question)} />
        </View>
      </>
    )
  }
  const query = search.trim()
  const actions = matchingGuides(group, query)
  const direct = cards.filter(
    (item) =>
      (!group || item.id.startsWith(group + '-')) &&
      [
        item.name,
        left && item.anim ? mirrorCue(item.name) : '',
        item.sections.表现,
        item.cue,
        strokes[item.id.split('-')[0]].name,
        ...item.tags.map((tag) => strokes[tag.slice(0, 2)].tags[tag]),
      ]
        .join(' ')
        .includes(query),
  )
  // Preserve the full text index; use the coach's public retrieval only to resolve conversational queries.
  const ranked = query && groups(query).some(key => ['vo', 'dr', 'sv', 'tc'].includes(key))
    ? shortlist(cards, [], query).filter((item) => !group || item.id.startsWith(group + '-'))
    : []
  const matches = !direct.length || (ranked.length && /[正反][手拍]|半截|截放|放短/.test(query))
    ? [...new Set([...ranked.map((r) => cards.find((card) => card.id === r.id)!), ...direct])]
    : direct
  // Identical titles such as “击球点太靠后” need a stroke label in mixed search results only.
  const mixed = !group && query && new Set(matches.map((item) => item.id.slice(0, 2))).size > 1
  return (
    <>
      <PageHeader>
        {group ? (
          <>
            <SubpageTitle title={strokes[group].name} label="全部技术" back={() => {
              setGroup(undefined)
              setSearch('')
              top()
            }} />
            {toChat}
          </>
        ) : tabs}
      </PageHeader>
      {notice}
      <Group contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Search {...icon} color={c.muted} />
        <Field label="搜索动作或问题" value={search} onChangeText={setSearch}
          style={{ flex: 1, minWidth: 0, borderWidth: 0, paddingHorizontal: 0 }} />
      </Group>
      {!group && !query ? (
        <Categories open={(key) => { setGroup(key); top() }} />
      ) : (
        <>
          {!!actions.length && <GuideList items={actions} show={item => { setEntry({ id: item.id }); top() }} />}
          <Group plain title={actions.length && matches.length ? '常见问题' : undefined} contentStyle={{ marginTop: actions.length ? 0 : 16 }}>
            {matches.map((item, i) => {
              const category = strokes[item.id.slice(0, 2)].name
              const name = left && item.anim ? mirrorCue(item.name) : item.name
              return <Row
                key={item.id}
                divider={i > 0}
                title={mixed && !name.includes(category) ? `${category} · ${name}` : name}
                onPress={() => {
                  showDetails(false)
                  show(undefined)
                  const pick = cardEntry(item, practiceTags(query))
                  compare(!!pick.backhandDemo)
                  showReferences(false)
                  setEntry(pick)
                  top()
                }}
              />
            })}
            {!matches.length && !actions.length && <View style={{ paddingVertical: 16 }}><Label muted>没找到，换个词试试。</Label></View>}
          </Group>
        </>
      )}
    </>
  )
}
