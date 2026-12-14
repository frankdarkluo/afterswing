import { useState } from 'react'
import { Platform, View, useColorScheme } from 'react-native'
import { strokes } from '@afterswing/core'
import wiki from '../../../content/wiki.json'
import { designRoot } from './design'
import { Line } from './Ledger'
import { Button, Field, Label, useColors, font } from './ui'

const cards = Object.values(wiki.categories).flat()
export function Technique({ initial, top }: { initial?: string; top: () => void }) {
  const [card, setCard] = useState(cards.find((item) => item.id === initial))
  const [group, setGroup] = useState(initial?.split('-')[0])
  const [details, showDetails] = useState(false)
  const [media, showMedia] = useState(false)
  const [references, showReferences] = useState(false)
  const [left, setLeft] = useState(false)
  // Same left/right and clock conventions as V3 mirror.js. Keep source titles verbatim.
  function cue(text: string) {
    return left && card?.anim
      ? text
          .replace(/左右|右左|[左右]/g, (m) => (m === '左' ? '右' : m === '右' ? '左' : m))
          .replace(/\d+(?=\s*点)/g, (h) => (+h > 0 && +h < 12 ? String(12 - Number(h)) : h))
      : text
  }
  const [search, setSearch] = useState('')
  const c = useColors()
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light'
  if (card) {
    const anim = card.anim?.id
    return (
      <>
        <Line
          title={'返回' + strokes[card.id.split('-')[0]].name}
          onPress={() => {
            setCard(undefined)
            top()
          }}
        />
        <Label size={26}>{cue(card.name)}</Label>
        <Label muted size={14}>
          {card.review.status}
          {'question' in card.review ? ' · ' + card.review.question : ' · 练习建议仅供参考'}
        </Label>
        <Label size={22}>{cue(card.cue)}</Label>
        <Label>{cue(card.sections.怎么改)}</Label>
        {anim && Platform.OS === 'web' && (
          <Line
            icon="play"
            title={media ? '收起示范' : '看动作示范'}
            detail="2D / 3D"
            onPress={() => showMedia(!media)}
          />
        )}
        {media && anim && Platform.OS === 'web' && (
          <View
            style={{ alignItems: 'center', backgroundColor: c.panel, borderRadius: 16, paddingVertical: 10 }}
          >
            <video
              key={anim + theme}
              aria-label="动作示范"
              controls
              playsInline
              preload="metadata"
              style={{
                width: '100%',
                maxWidth: 270,
                aspectRatio: '1',
                transform: left ? 'scaleX(-1)' : undefined,
              }}
              poster={designRoot + 'flat/' + anim + '-' + card.anim?.phase + '-' + theme + '.png'}
              src={designRoot + 'flat/' + anim + '-' + theme + '.mp4'}
            />
            <a
              href={designRoot + 'viewer3d/?stroke=' + encodeURIComponent(anim) + (left ? '&mirror=1' : '')}
              target="_blank"
              rel="noopener"
              style={{
                display: 'flex',
                alignItems: 'center',
                minHeight: 44,
                color: c.accent,
                fontFamily: font(),
              }}
            >
              打开 3D 动作
            </a>
          </View>
        )}
        {media && anim && (
          <Button
            title={left ? '恢复右手示范' : '切换左手示范'}
            active={left}
            onPress={() => setLeft(!left)}
          />
        )}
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
        <Line title={references ? '收起参考资料' : '参考资料'} onPress={() => showReferences(!references)} />
        {references && <Label>{card.sections.参考}</Label>}
        <Button
          title="返回技术列表"
          onPress={() => {
            setCard(undefined)
            top()
          }}
        />
      </>
    )
  }
  const matches = cards.filter(
    (item) =>
      (!group || item.id.startsWith(group + '-')) &&
      [item.name, item.sections.表现, item.cue, strokes[item.id.split('-')[0]].name]
        .join(' ')
        .includes(search.trim()),
  )
  return (
    <>
      {group && (
        <Line
          title="全部技术"
          detail={strokes[group].name}
          onPress={() => {
            setGroup(undefined)
            setSearch('')
            top()
          }}
        />
      )}
      <Field label="搜索动作或问题，比如下网" value={search} onChangeText={setSearch} />
      <View>
        {!group && !search.trim()
          ? Object.entries(strokes).map(([key, stroke]) => (
              <Line
                key={key}
                title={stroke.name}
                detail={cards.filter((item) => item.id.startsWith(key + '-')).length + ' 项'}
                onPress={() => {
                  setGroup(key)
                  top()
                }}
              />
            ))
          : matches.map((item) => (
              <Line
                key={item.id}
                title={item.name}
                detail={item.review.status}
                onPress={() => {
                  showDetails(false)
                  showMedia(false)
                  showReferences(false)
                  setCard(item)
                  top()
                }}
              />
            ))}
      </View>
      {!matches.length && <Label muted>没找到相关动作，换个词试试。</Label>}
    </>
  )
}
