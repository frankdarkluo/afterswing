import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Alert, Linking, Platform, Pressable, Text, View, useColorScheme, type TextInput } from 'react-native'
import { strokes } from '@afterswing/core'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { clips, direction, groups, pairedFilm, publicCards as cards, questionForCard, shortlist } from '@afterswing/core/coaching/library.ts'
import { practiceTags } from '@afterswing/core/feedback/context.mjs'
import { savedCheck } from '@afterswing/core/coaching/rallyCheck.ts'
import { mediaRoot, viewerHref } from '../ui/design'
import { cardEntry, explanationFor, tacticBoard, takeFor, viewerQuery, type CardEntry } from './demo'
import { guideQuery, guides, matchingGuides, type Guide } from './guides'
import { ActionPoints, GuideList, LessonFooter, VideoLesson } from './Lesson'
import { practiceFocus } from './practiceFocus'
import { Replay } from './Replay'
import { TechniqueFilm, type FilmPosition } from './TechniqueFilm'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { techniqueFilm } from './techniqueFilms'
import { Group, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import { CourtButton } from '../ui/Courtside'
import Box from 'lucide-react-native/icons/box'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import ChevronUp from 'lucide-react-native/icons/chevron-up'
import Mirror from 'lucide-react-native/icons/carets-to-axis-dashed-vertical'
import Maximize from 'lucide-react-native/icons/maximize'
import Search from 'lucide-react-native/icons/search'
import X from 'lucide-react-native/icons/x'
import { TechniqueGlyph } from './TechniqueGlyph'
import { practiceTap } from '../ui/practiceTap'
import { Button, Field, Label, useColors, usePageSize, font, styles } from '../ui'

function Categories({ open }: { open: (key: string) => void }) {
  const c = useColors()
  const { compact } = usePageSize()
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
              width: `${100 / columns}%`, minHeight: compact ? 72 : 84, gap: 4, alignItems: 'center', justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <TechniqueGlyph category={key} size={50} />
            <Label>{strokes[key].name}</Label>
          </Pressable>
        ))}
      </View>
    ))
  }
  return (
    <>
      <Group plain contentStyle={{ marginTop: 12 }}>{grid(keys.slice(0, 9), 3)}</Group>
      <Group plain title="综合训练">{grid(keys.slice(9), 2)}</Group>
    </>
  )
}

function TacticBoard({ steps, theme, i, show }: {
  steps: NonNullable<ReturnType<typeof tacticBoard>>; theme: string; i: number; show: (i: number) => void
}) {
  const c = useColors()
  const [failed, fail] = useState('')
  const previous = useRef<View>(null)
  const forward = useRef<View>(null)
  const step = steps[i]
  const src = `${mediaRoot}figure/${step.asset}-${theme}.svg`
  function arrow(next: number, label: string, Icon: typeof ChevronLeft) {
    const disabled = !steps[next]
    return <Pressable ref={next < i ? previous : forward} accessibilityLabel={label} accessibilityRole="button"
      disabled={disabled} onPress={() => {
        show(next)
        // At either end the pressed button becomes disabled and loses keyboard focus.
        if (next === 0 || next === steps.length - 1)
          requestAnimationFrame(() => (next === 0 ? forward : previous).current?.focus())
      }}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? .35 : pressed ? .6 : 1 }]}>
      <Icon size={20} color={c.accent} />
    </Pressable>
  }
  return (
    <View style={{ gap: 6, paddingBottom: 12 }}>
      <View style={{ width: '100%', maxWidth: 420, aspectRatio: 3 / 2, alignSelf: 'center',
        justifyContent: 'center', backgroundColor: c.soft, borderRadius: 10 }}>
        {failed === src ? <Button title="重新加载图解" onPress={() => fail('')} /> :
          <img key={src} src={src} alt={step.label} onError={() => fail(src)}
            style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 10 }} />}
      </View>
      <View style={[styles.row, { gap: 0, flexWrap: 'nowrap' }]}>
        {arrow(i - 1, '上一张', ChevronLeft)}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Label size={15} balance>{i + 1}/{steps.length}　{step.label}</Label>
        </View>
        {arrow(i + 1, '下一张', ChevronRight)}
      </View>
      <View accessibilityLiveRegion="polite"><Label size={15} balance>{step.cue}</Label></View>
    </View>
  )
}

function Reference({ title, author, links }: (typeof cards)[number]['refs'][number]) {
  const c = useColors()
  // The wiki build validates HTTPS links and puts the optional Bilibili mirror last.
  const href = links.at(-1)!
  const contents = <>
    <Text style={{ color: c.accent, fontFamily: font(), fontSize: 15, lineHeight: 23, textDecorationLine: 'underline',
      ...(Platform.OS === 'web' && { textWrap: 'balance', textSpacingTrim: 'space-all', overflowWrap: 'anywhere' }) }}>
      {title}
    </Text>
    <Label muted size={15}>{author}</Label>
  </>
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.line }}>
      {Platform.OS === 'web' ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex', flexDirection: 'column', paddingBlock: 10, textDecoration: 'none',
            overflowWrap: 'anywhere', textUnderlineOffset: 3,
          }}
        >
          {contents}
        </a>
      ) : (
        <Pressable accessibilityRole="link" style={{ minHeight: 44, paddingVertical: 10 }}
          onPress={() => void Linking.openURL(href).catch(() => Alert.alert('无法打开这条参考资料，请稍后重试。'))}
        >
          {contents}
        </Pressable>
      )}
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
      aria-pressed={left}
      accessibilityState={{ selected: left }}
      style={({ pressed }) => [styles.row, { flexWrap: 'nowrap', gap: 4, minHeight: 44, minWidth: 60, justifyContent: 'center',
        borderRadius: 10, borderWidth: 1, borderColor: left ? c.accent : 'transparent',
        backgroundColor: left ? c.soft : 'transparent', opacity: pressed ? .6 : 1 }]}
      onPress={() => { practiceTap(); toggle() }}>
      <Mirror size={17} color={left ? c.accent : c.muted} />
      <Text style={{ fontFamily: font(), fontSize: 14, color: left ? c.accent : c.ink }}>
        镜像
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
      style={{ ...style, display: 'flex', color: c.accent, fontFamily: font(), fontSize: 14, fontWeight: 600, textDecoration: 'none' }}>
      {expand ? <Maximize size={16} color={c.accent} /> : box}3D
    </a>
  )
  // Only the public stroke and camera settings leave the app, on an explicit tap.
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint="在浏览器中打开"
      onPress={() => void Linking.openURL(href).catch(() => Alert.alert('无法打开 3D 动作。'))}
      style={[style, { flexDirection: 'row' }]}>
      {box}<Text style={{ color: c.accent, fontSize: 14, fontWeight: '600' }}>3D</Text>
    </Pressable>
  )
}

type Player = { pause(): void }

// Only one player is shown at a time. Carry the selected teaching stop and
// preset camera across mirroring, switching to the lecture and opening 3D.
function GuideMedia({ guide, left, toggle, theme, attach }: {
  guide: Guide; left: boolean; toggle: () => void; theme: 'light' | 'dark'
  attach: (player: Player | null) => void
}) {
  const c = useColors()
  const frame = useRef<HTMLIFrameElement>(null)
  const [lecture, showLecture] = useState(false)
  const [position, remember] = useState<{ view?: string; phase?: string }>({})
  function current() {
    const { view, phase } = frame.current?.contentDocument?.documentElement.dataset ?? position
    return { view, phase }
  }
  const lesson = <VideoLesson ref={attach} clip={guide.id} left={left} open={lecture} expand={open => {
    if (open) remember(current())
    showLecture(open)
  }} />
  const base = guideQuery(guide, left)
  const cue = <Label size={15} balance>{guide.cue}</Label>
  if (!base || !guide.motion) return <>{cue}{lesson}</>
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
      <View style={[styles.row, { flexWrap: 'nowrap', minHeight: 44, marginBottom: 4 }]}>
        <View style={{ flex: 1 }}>{cue}</View>
        {!lecture && <View style={[styles.row, { gap: 4 }]}>
          <MirrorButton left={left} toggle={() => { remember(current()); toggle() }} />
          <ViewerLink query={query} expand={web ? () => bookmark(current()) : undefined} />
        </View>}
      </View>
      {lesson}
      {!lecture && (web ? (
        <iframe key={String(query)} ref={node => {
          frame.current = node
          attach(node && { pause: () => node.contentDocument?.dispatchEvent(new Event('pause')) })
        }} title={`${guide.label} · 3D 拆解`} referrerPolicy="no-referrer"
          src={viewerHref(query, true) + `&inline=1&focus=${guide.motion.phase}&other=${guide.motion.view}`}
          style={{ border: 0, borderRadius: 12, backgroundColor: c.soft, width: '100%', height: 'clamp(280px, 37dvh, 370px)' }} />
      ) : film !== undefined && <Replay ref={attach} source={film} left={left} slow />)}
    </>
  )
}

export function Technique({
  tabs,
  chat,
  notice,
  initial,
  top,
  rememberList,
  resumeReplay,
  leftHanded,
  practice,
  discuss,
  hasDraft,
}: {
  tabs: React.ReactNode
  chat: () => void
  notice: React.ReactNode
  initial?: CardEntry
  top: () => void
  rememberList: (id: string) => () => void
  resumeReplay?: () => void
  leftHanded?: boolean
  practice: (focus?: string) => void
  discuss: (suggestion: string) => void
  hasDraft: boolean
}) {
  const [entry, setEntry] = useState(initial)
  const restore = useRef<() => void>(undefined)
  const active = useRef<Player>(null)
  const attach = useCallback((node: Player | null) => { active.current = node }, [])
  // Keep each take on its own clock, only while this card is open.
  const primary = useRef<FilmPosition>(null)
  const comparison = useRef<FilmPosition>(null)
  const [boardStep, setBoardStep] = useState(0)
  useLayoutEffect(() => {
    if (entry || !restore.current) return
    restore.current()
    restore.current = undefined
  }, [entry])
  function open(next: CardEntry) {
    restore.current = rememberList(next.id)
    primary.current = comparison.current = null
    setBoardStep(0)
    setEntry(next)
    top()
  }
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
  const field = useRef<TextInput>(null)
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
      <Label>问教练</Label>
    </Pressable>
  )
  const guide = entry && guides.find(item => item.id === entry.id)
  function startPractice() {
    active.current?.pause()
    practice(entry && practiceFocus(entry))
  }
  const back = entry === initial && resumeReplay
    ? { backText: '返回录像', back: resumeReplay }
    : {
        label: card && initial?.id === card.id ? '返回' + strokes[card.id.slice(0, 2)].name : '返回技术列表',
        back: () => { setEntry(undefined); if (!restore.current) top() },
      }
  if (guide) {
    return (
      <>
        <PageHeader>
          <SubpageTitle title={guide.label} size={24} {...back} />
        </PageHeader>
        {notice}
        <GuideMedia key={guide.id} attach={attach} guide={guide} left={left} toggle={() => setLeft(!left)} theme={theme} />
        <ActionPoints watch={guide.watch} trial={guide.trial} practice={startPractice} />
        <LessonFooter clip={guide.id} hasDraft={hasDraft} ask={() => discuss(`${guide.label}，怎么练？`)} />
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
    const canCompare = media && !!alternate && techniqueFilm(alternate, theme) !== undefined
    const board = tacticBoard(card.id, Platform.OS === 'web')
    const category = strokes[card.id.split('-')[0]].name
    const question = questionForCard(category, cue(card.name), entry?.missingSide ?? side)
    const focus = check && card.closeup ? { start: take.start ?? 0, speed: card.closeup.speed } : undefined
    const how = direction(card.sections.怎么改)
    const watch = source === undefined || !caption ? undefined : canCompare && side
      ? cue(caption.replace(/^(正手|反手)：/, ''))
      : (demo && !caption.startsWith(demo) ? `${demo} · ` : '') + cue(caption)
    const review = 'question' in card.review && <Label size={15}>存疑 · {card.review.question}</Label>
    const fullWarning = card.id.startsWith('ft-')
    const voiceClip = explanationFor(card, comparing, entry?.missingSide)
    const [drill, result] = card.sections.体感小练习.split('怎么知道做对了：')
    return (
      <>
        <PageHeader>
          <SubpageTitle title={(check ? '参考 · ' : '') + cue(card.name)} size={24} backText={group && !search ? category : '返回'} {...back} />
          {!resumeReplay && initial?.id === card.id && (!hasDraft || check) && toChat}
        </PageHeader>
        {notice}
        <View style={{ marginBottom: 12, gap: 6 }}>
          <Label pageTitle size={21} balance>{cue(check?.cue ?? card.cue)}</Label>
          {check && <Label size={15} balance>{cue(check.how + check.check)}</Label>}
          {entry?.missingSide && <Label>暂无{entry.missingSide}示范。</Label>}
          {!check && review && (fullWarning ? review : <Label muted size={15}>存疑 · 仅作练习参考</Label>)}
        </View>
        <VideoLesson key={voiceClip ?? 'missing'} ref={attach} clip={voiceClip} left={left} open={player === 'lecture'}
          expand={open => show(open ? 'lecture' : undefined)} />
        {(board || source !== undefined) && <Group contentStyle={{ marginBottom: 6 }}>
          {board && <>
            <Row
              title="战术图解"
              label={media ? '收起图解' : '看战术图解'}
              value={media ? undefined : `${board.length} 张`}
              expanded={media}
              onPress={() => show(media ? undefined : 'demo')}
            />
            {media && <TacticBoard steps={board} theme={theme} i={boardStep} show={setBoardStep} />}
          </>}
          {source !== undefined && (
            <View style={[styles.row, { gap: 4 }]}>
              <View style={[styles.row, { flex: 1, minWidth: canCompare ? 132 : 96, gap: 0, flexWrap: 'nowrap' }]}>
                {canCompare && (side ? ['正手', '反手'] : ['示范', '对照']).map((title, i) => (
                  <CourtButton key={title} title={title} active={comparing === !!i}
                    style={{ flex: 1, borderWidth: 1, borderColor: comparing === !!i ? c.accent : 'transparent' }}
                    label={side ? `看${title}${category}` : i ? '看对照动作' : '返回原示范'}
                    onPress={() => compare(!!i)} />
                ))}
                <View style={canCompare ? { width: 44 } : { flex: 1 }}>
                  <Row
                    title={canCompare ? '' : '动作示范'}
                    label={media ? '收起示范' : '看动作示范'}
                    expanded={media}
                    accessory={canCompare ? <ChevronUp size={18} color={c.accent} style={{ marginRight: 13 }} /> : undefined}
                    onPress={() => show(media ? undefined : 'demo')}
                  />
                </View>
              </View>
              <View style={[styles.row, { gap: 4, marginLeft: 'auto' }]}>
                <MirrorButton left={left} toggle={() => { setLeft(!left); show('demo') }} />
                <ViewerLink query={viewerQuery(card, take, left)} />
              </View>
            </View>
          )}
          {media && source !== undefined && (
            <View style={{ gap: 8, paddingBottom: 10 }}>
              {!webFilm ? (
                <Replay key={source} ref={attach} source={source} left={left} focus={focus} />
              ) : (
                <TechniqueFilm
                  key={source}
                  ref={attach}
                  position={comparing ? comparison : primary}
                  source={source}
                  poster={`${mediaRoot}flat/${film}-${take.poster}-${theme}.png`}
                  left={left}
                  wide={take.wide}
                  focus={focus}
                />
              )}
              {watch && <Label size={15} balance>{watch}</Label>}
            </View>
          )}
        </Group>}
        <ActionPoints practice={startPractice}
          watch={check || (media && watch) ? undefined : watch ?? cue(how)}
          trial={check ? undefined : cue(result.trim())} />
        <Group contentStyle={{ marginTop: 8 }}>
          <Row
            title="练习说明"
            label={details ? '收起练习说明' : '展开练习说明'}
            expanded={details}
            onPress={() => showDetails(!details)}
          />
          {details && (check || !fullWarning) && review}
          {details && (['怎么改', '表现', '体感小练习', '视频里看哪', '常见误区'] as const).map((key) =>
            (key !== '怎么改' || check || watch) && card.sections[key] && (
              <View key={key} style={{ gap: 8, paddingVertical: 13 }}>
                <Label size={17}>{key}</Label>
                {cue(key === '怎么改' ? how.replace(/。(?=[^\n”」）])/g, '。\n')
                  : key === '体感小练习' && !check ? drill.trim() : card.sections[key]).split('\n').map((line, i) =>
                  <Label key={i} size={15}>{line}</Label>)}
              </View>
            ),
          )}
          <Row
            title="参考资料"
            label={references ? '收起参考资料' : '参考资料'}
            expanded={references}
            divider
            onPress={() => showReferences(!references)}
          />
          {references && card.refs.map((ref) => <Reference key={ref.links.at(-1)} {...ref} />)}
        </Group>
        <LessonFooter clip={voiceClip} hasDraft={hasDraft} ask={check ? undefined : () => discuss(question)} />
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
        <Search size={19} strokeWidth={1.8} color={c.muted} />
        <Field ref={field} label="搜索动作或问题" value={search} onChangeText={setSearch}
          style={{ flex: 1, minWidth: 0, borderWidth: 0, paddingHorizontal: 0 }} />
        {!!search && (
          <Pressable accessibilityRole="button" accessibilityLabel="清空搜索" style={styles.iconButton}
            onPress={() => { setSearch(''); field.current?.focus() }}>
            <X size={18} color={c.muted} />
          </Pressable>
        )}
      </Group>
      {!group && !query ? (
        <Categories open={(key) => { setGroup(key); top() }} />
      ) : (
        <>
          {!!actions.length && <GuideList items={actions} show={item => open({ id: item.id })} />}
          <Group plain title={actions.length && matches.length ? '常见问题' : undefined} contentStyle={{ marginTop: actions.length ? 0 : 16 }}>
            {matches.map((item, i) => {
              const category = strokes[item.id.slice(0, 2)].name
              const name = left && item.anim ? mirrorCue(item.name) : item.name
              return <Row
                key={item.id}
                nativeID={`tech-${item.id}`}
                divider={i > 0}
                title={mixed && !name.includes(category) ? `${category} · ${name}` : name}
                onPress={() => {
                  showDetails(false)
                  show(undefined)
                  const pick = cardEntry(item, practiceTags(query))
                  compare(!!pick.backhandDemo)
                  showReferences(false)
                  open(pick)
                }}
              />
            })}
            {!matches.length && !actions.length && <View style={{ paddingVertical: 16 }}><Label>没找到，换个词试试。</Label></View>}
          </Group>
        </>
      )}
    </>
  )
}
