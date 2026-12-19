import { useState } from 'react'
import { Alert, Linking, Platform, Pressable, Text, View, useColorScheme } from 'react-native'
import { strokes } from '@afterswing/core'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { backhandDemoFor, clips, direction, groups, pairedFilm, publicCards as cards, questionForCard, shortlist } from '@afterswing/core/coaching/library.ts'
import { designRoot, mediaRoot } from '../ui/design'
import { Replay } from './Replay'
import { TechniqueFilm } from './TechniqueFilm'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { techniqueFilm } from './techniqueFilms'
import { Group, Lead, LeadTitle, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import CirclePlay from 'lucide-react-native/icons/circle-play'
import Search from 'lucide-react-native/icons/search'
import BookOpen from 'lucide-react-native/icons/book-open'
import Library from 'lucide-react-native/icons/library'
import { TechniqueGlyph } from './TechniqueGlyph'
import { practiceTap } from '../ui/practiceTap'
import { Button, Field, Label, useColors, font, styles } from '../ui'

const views: Record<string, string> = { 正面: 'front', 背后: 'back', 前斜: 'front3q', 侧面: 'side', 俯视: 'top' }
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

export function Technique({
  tabs,
  chat,
  notice,
  initial,
  backhandDemo,
  top,
  leftHanded,
  discuss,
  hasDraft,
}: {
  tabs: React.ReactNode
  chat: () => void
  notice: React.ReactNode
  initial?: string
  backhandDemo?: boolean
  top: () => void
  leftHanded?: boolean
  discuss: (suggestion: string) => void
  hasDraft: boolean
}) {
  const [card, setCard] = useState(cards.find((item) => item.id === initial))
  const [group, setGroup] = useState(initial?.split('-')[0])
  const [details, showDetails] = useState(false)
  const [media, showMedia] = useState(false)
  const [comparing, compare] = useState(!!(backhandDemo && initial && pairedFilm(initial)))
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
  if (card) {
    const clip = clips[card.id]
    const other = comparing ? clip.alternate : undefined
    const anim = other?.id ?? card.anim?.id
    const film = other?.id ?? clip.flatId ?? anim
    const source = film && clip.video ? techniqueFilm(film, theme) : undefined
    const shot = card.closeup
    const phases = other?.phases ?? shot?.phases
    const category = strokes[card.id.split('-')[0]].name
    const side = pairedFilm(card.id) ? (other ? '反手' : '正手') : ''
    const question = questionForCard(category, card.name, side)
    const demo = anim === 'vo.drop_volley' ? '反手' : anim === 'vo.half_volley' || anim === 'vo.first_recovery' || clip.flatId === 'dr-04' ? '正手' : side
    const caption = other?.cue ?? shot?.caption
    const query = new URLSearchParams({ stroke: anim ?? '', from: card.id })
    if (left) query.set('mirror', '1')
    if (clip.flatId) query.set('flat', clip.flatId)
    if (shot && phases) {
      query.set('phase', phases[0])
      query.set('until', phases[phases.length - 1])
      query.set('view', views[shot.view])
      query.set('speed', String(shot.speed))
      query.set('parts', shot.parts.join(','))
    }
    return (
      <>
        <PageHeader>
          <SubpageTitle
            title="技术卡"
            label={initial === card.id ? '返回' + category : '返回技术列表'}
            back={() => {
              setCard(undefined)
              top()
            }}
          />
          {initial === card.id && !hasDraft && toChat}
        </PageHeader>
        {notice}
        <Lead>
          <View style={styles.row}>
            <TechniqueGlyph category={card.id.slice(0, 2)} size={34} />
            <View style={{ flex: 1 }}><Label size={15} muted>{cue(card.name)}</Label></View>
          </View>
          <LeadTitle>{cue(card.cue)}</LeadTitle>
          {'question' in card.review && <Label muted size={14}>存疑 · {card.review.question}</Label>}
        </Lead>
        <View style={{ marginVertical: 18, marginHorizontal: 5 }}>
          <Label>{cue(direction(card.sections.怎么改))}</Label>
        </View>
        <Group>
          {source !== undefined && (
            <Row
              title={media ? '收起示范' : '看动作示范'}
              icon={<CirclePlay {...icon} />}
              value={Platform.OS === 'web' ? '2D / 3D' : '2D'}
              expanded={media}
              onPress={() => showMedia(!media)}
            />
          )}
          {media && source !== undefined && (
            <View style={{ gap: 8 }}>
              {typeof source === 'number' ? (
                <Replay key={source} source={source} left={left} />
              ) : (
                <TechniqueFilm
                  key={source}
                  source={source}
                  poster={`${mediaRoot}flat/${film}-${other?.phases[0] ?? card.anim?.phase}-${theme}.png`}
                  left={left}
                  wide={!!clip.flatId}
                />
              )}
              {caption && (
                <Label size={15}>
                  {demo && !caption.startsWith(demo) ? `${demo}示范 · ` : ''}{cue(caption)}
                </Label>
              )}
              <View style={[styles.row, { gap: 3, justifyContent: 'space-between' }]}>
                {typeof source !== 'number' && (
                  <a
                    href={`${designRoot}viewer3d/?${query}`}
                    target="_blank"
                    rel="noopener"
                    aria-label="打开 3D 动作"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 44,
                      paddingInline: 8,
                      color: c.accent,
                      fontFamily: font(),
                      fontWeight: 600,
                    }}
                  >
                    看 3D
                  </a>
                )}
                {clip.alternate?.video && (
                  <Button
                    title={side ? `看${other ? '正手' : '反手'}${category}` : other ? '返回原示范' : '看对照动作'}
                    active={!!other}
                    onPress={() => compare(!comparing)}
                  />
                )}
                <Button
                  title={left ? '恢复右手示范' : '切换左手示范'}
                  active={left}
                  onPress={() => setLeft(!left)}
                />
              </View>
            </View>
          )}
          <Row
            title={details ? '收起练习说明' : '展开练习说明'}
            icon={<BookOpen {...icon} />}
            expanded={details}
            divider={source !== undefined}
            onPress={() => showDetails(!details)}
          />
          {details && (['表现', '体感小练习', '视频里看哪', '常见误区'] as const).map((key) =>
            card.sections[key] && (
              <View key={key} style={{ gap: 5, paddingVertical: 10 }}>
                <Label size={18}>{key}</Label>
                <Label>{cue(card.sections[key])}</Label>
              </View>
            ),
          )}
          <Row
            title={references ? '收起参考资料' : '参考资料'}
            icon={<Library {...icon} />}
            expanded={references}
            divider
            onPress={() => showReferences(!references)}
          />
          {references && card.refs.map((ref) => <Reference key={ref.links.at(-1)} {...ref} />)}
        </Group>
        <View style={{ marginTop: 14 }}>
          <Button title={hasDraft ? '回到提问草稿' : '就这条问教练'} onPress={() => discuss(question)} />
        </View>
      </>
    )
  }
  const query = search.trim()
  const direct = cards.filter(
    (item) =>
      (!group || item.id.startsWith(group + '-')) &&
      [
        item.name,
        item.sections.表现,
        item.cue,
        strokes[item.id.split('-')[0]].name,
        ...item.tags.map((tag) => strokes[tag.slice(0, 2)].tags[tag]),
      ]
        .join(' ')
        .includes(query),
  )
  // Preserve the full text index; use the coach's public retrieval only to resolve conversational queries.
  const ranked = query && groups(query).some((key) => key === 'vo' || key === 'dr')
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
        <Field label="搜索动作或问题，比如下网" value={search} onChangeText={setSearch}
          style={{ flex: 1, minWidth: 0, borderWidth: 0, paddingHorizontal: 0 }} />
      </Group>
      {!group && !query ? (
        <Categories open={(key) => { setGroup(key); top() }} />
      ) : (
        <Group plain contentStyle={{ marginTop: 16 }}>
          {matches.map((item, i) => {
            const category = strokes[item.id.slice(0, 2)].name
            return <Row
              key={item.id}
              divider={i > 0}
              title={mixed && !item.name.includes(category) ? `${category} · ${item.name}` : item.name}
              onPress={() => {
                showDetails(false)
                showMedia(false)
                compare(!!backhandDemoFor(item.id, query))
                showReferences(false)
                setCard(item)
                top()
              }}
            />
          })}
          {!matches.length && <View style={{ paddingVertical: 16 }}><Label muted>没找到相关动作，换个词试试。</Label></View>}
        </Group>
      )}
    </>
  )
}
