import { useState } from 'react'
import { Platform, Pressable, View, useColorScheme } from 'react-native'
import { strokes } from '@afterswing/core'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import { backhandDemoFor, clips, direction, groups, pairedFilm, publicCards as cards, questionForCard, shortlist } from '@afterswing/core/coaching/library.ts'
import { designRoot, mediaRoot } from '../ui/design'
import { Replay } from './Replay'
import { TechniqueFilm } from './TechniqueFilm'
import { mirrorCue } from '@afterswing/core/coaching/homeLessons.ts'
import { techniqueFilm } from './techniqueFilms'
import { Line } from '../ui/Ledger'
import { TechniqueGlyph } from './TechniqueGlyph'
import { practiceTap } from '../ui/practiceTap'
import { Button, Field, Label, useColors, font, styles } from '../ui'

const views: Record<string, string> = { 正面: 'front', 背后: 'back', 前斜: 'front3q', 侧面: 'side', 俯视: 'top' }
function Categories({ open }: { open: (key: string) => void }) {
  const c = useColors()
  const keys = Object.keys(strokes)
  return (
    <View>
      <Label size={19}>全部技术</Label>
      {[keys.slice(0, 3), keys.slice(3, 6), keys.slice(6, 9), keys.slice(9)].map((row) => (
        <View key={row[0]} style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: c.line }}>
          {row.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={strokes[key].name}
              onPress={() => {
                practiceTap()
                open(key)
              }}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 93,
                gap: 6,
                backgroundColor: pressed ? c.soft : undefined,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              })}
            >
              <TechniqueGlyph category={key} />
              <Label>{strokes[key].name}</Label>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  )
}

function Back({ title, label, onPress }: { title: string; label: string; onPress: () => void }) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { gap: 3, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}
    >
      <ChevronLeft size={18} color={c.muted} />
      <Label muted>{title}</Label>
    </Pressable>
  )
}

export function Technique({
  initial,
  backhandDemo,
  top,
  leftHanded,
  discuss,
  hasDraft,
}: {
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
        <View style={[styles.row, { justifyContent: 'space-between', marginVertical: -8 }]}>
          <Back
            title={group ? category : '搜索结果'}
            label={initial === card.id ? '返回' + category : '返回技术列表'}
            onPress={() => {
              setCard(undefined)
              top()
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hasDraft ? '回到提问草稿' : '就这条问教练'}
            accessibilityHint={hasDraft ? '保留正在编辑的问题' : '填入问题，可修改后发送'}
            onPress={() => discuss(question)}
            style={({ pressed }) => [styles.row, { minHeight: 44, gap: 6, opacity: pressed ? 0.6 : 1 }]}
          >
            <MessageCircle size={17} color={c.accent} />
            <Label size={14}>{hasDraft ? '回到草稿' : '问一问'}</Label>
          </Pressable>
        </View>
        <View style={{ gap: 10 }}>
          <Label size={25}>{cue(card.name)}</Label>
          <Label size={18} muted>{cue(card.cue)}</Label>
          {'question' in card.review && <Label muted size={14}>存疑 · {card.review.question}</Label>}
        </View>
        {source !== undefined && (
          <Line
            icon="play"
            title={media ? '收起示范' : '看动作示范'}
            detail={Platform.OS === 'web' ? '2D / 3D' : '2D'}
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
        <Label>{cue(direction(card.sections.怎么改))}</Label>
        <Line title={details ? '收起练习说明' : '展开练习说明'} onPress={() => showDetails(!details)} />
        {details &&
          (['表现', '体感小练习', '视频里看哪', '常见误区'] as const).map(
            (key) =>
              card.sections[key] && (
                <View key={key} style={{ gap: 6 }}>
                  <Label size={18}>{key}</Label>
                  <Label>{cue(card.sections[key])}</Label>
                </View>
              ),
          )}
        <Line
          title={references ? '收起参考资料' : '参考资料'}
          detail={card.review.status}
          onPress={() => showReferences(!references)}
        />
        {references && <Label>{card.sections.参考}</Label>}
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
      {group && (
        <View style={[styles.row, { justifyContent: 'space-between', marginVertical: -6 }]}>
          <Back title="全部技术" label="全部技术" onPress={() => {
            setGroup(undefined)
            setSearch('')
            top()
          }} />
          <View style={styles.row}>
            <TechniqueGlyph category={group} size={36} />
            <Label size={22}>{strokes[group].name}</Label>
          </View>
        </View>
      )}
      <Field label="搜索动作或问题，比如下网" value={search} onChangeText={setSearch} />
      <View>
        {!group && !search.trim() ? (
          <Categories
            open={(key) => {
              setGroup(key)
              top()
            }}
          />
        ) : (
          matches.map((item) => {
            const category = strokes[item.id.slice(0, 2)].name
            return <Line
              key={item.id}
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
          })
        )}
      </View>
      {!matches.length && <Label muted>没找到相关动作，换个词试试。</Label>}
    </>
  )
}
