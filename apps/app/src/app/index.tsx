import { useEffect, useRef, useState } from 'react'
import { Modal, Platform, Image, useColorScheme, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import { summarize, strokes, type Training } from '@afterswing/core'
import { advise, applyFeedback, quiet, capture } from '../../../../journal/coach.mjs'
import { list, write } from '../data/store'
import { syncNow } from '../data/sync'
import type { Entry, Turn, Profile } from '../data/types'
import { Button, Choices, Field, Label, styles, useColors } from '../ui'
import { ChooseVideo } from '../VideoInput'
import { Editor } from '../Editor'

import { Brand, Tabs, Line, type Page } from '../Ledger'
import { designRoot, previewOnly } from '../design'
import { Technique } from '../Technique'

const pad = (n: number) => String(n).padStart(2, '0')
function day(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
function blank(): Training {
  return { id: randomUUID(), date: day(), text: '', kind: '自练', blocks: [] }
}
function Calendar({ sessions, open }: { sessions: Training[]; open: (s: Training) => void }) {
  const [month, selectMonth] = useState(day().slice(0, 7))
  const [selected, selectDay] = useState('')
  const [year, m] = month.split('-').map(Number)
  const rows = sessions.filter((s) => s.date.startsWith(month))
  const stats = summarize(rows)
  const c = useColors()
  function move(n: number) {
    selectMonth(day(new Date(year, m - 1 + n, 1)).slice(0, 7))
    selectDay('')
  }
  return (
    <>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Button title="上月" onPress={() => move(-1)} />
        <Label size={18}>
          {year} 年 {m} 月
        </Label>
        <Button title="下月" onPress={() => move(1)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {[...'一二三四五六日'].map((w) => (
          <View key={w} style={{ width: '14.28%', alignItems: 'center' }}>
            <Label muted>{w}</Label>
          </View>
        ))}
        {Array.from({ length: (new Date(year, m - 1, 1).getDay() + 6) % 7 }, (_, i) => (
          <View key={i} style={{ width: '14.28%' }} />
        ))}
        {Array.from({ length: new Date(year, m, 0).getDate() }, (_, i) => {
          const date = month + '-' + pad(i + 1),
            count = rows.filter((s) => s.date === date).length
          return (
            <Pressable
              key={date}
              accessibilityRole="button"
              accessibilityLabel={date + '，' + count + '条记录'}
              onPress={() => selectDay(selected === date ? '' : date)}
              style={{
                width: '14.28%',
                height: 46,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 12,
                borderWidth: selected === date ? 1 : 0,
                borderColor: c.accent,
                backgroundColor: c.paper,
              }}
            >
              <Label>{i + 1}</Label>
              <View
                style={{
                  width: date === day() ? 12 : count ? 9 : 4,
                  aspectRatio: 1,
                  borderRadius: 6,
                  borderWidth: date === day() ? 1 : 0,
                  borderColor: c.ink,
                  backgroundColor: date === day() ? c.ball : count ? c.accent : c.line,
                }}
              />
            </Pressable>
          )
        })}
      </View>
      <Label size={16}>
        本月 {stats.count} 次 · 已记 {stats.minutes} 分钟 · {stats.balls} 球
      </Label>
      <Records rows={rows.filter((s) => s.date.startsWith(selected))} open={open} />
    </>
  )
}

function Records({ rows, open }: { rows: Training[]; open: (s: Training) => void }) {
  const c = useColors()
  return (
    <View>
      {!rows.length && <Label muted>还没有记录。</Label>}
      {rows.map((s) => (
        <Pressable
          key={s.id}
          accessibilityRole="button"
          style={[styles.line, { borderColor: c.line }]}
          onPress={() => open(s)}
        >
          <Label muted size={14}>
            {s.date} · {s.kind}
            {s.minutes ? ' · ' + s.minutes + ' 分钟' : ''}
            {s.blocks.length ? ' · ' + s.blocks.length + ' 组 · ' + summarize([s]).balls + ' 球' : ''}
          </Label>
          <Label>{s.text || s.score || s.blocks.map((b) => strokes[b.category].name).join(' · ')}</Label>
        </Pressable>
      ))}
    </View>
  )
}

function Motion({ size = 214 }: { size?: number }) {
  const dark = useColorScheme() === 'dark'
  const poses =
    Platform.OS === 'web'
      ? ['backswing', 'forward', 'contact'].map((phase) => ({
          uri: designRoot + 'flat/fh.topspin-' + phase + (dark ? '-dark' : '-light') + '.png',
        }))
      : dark
        ? [
            require('../../../../docs/design/v3/flat/fh.topspin-backswing-dark.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-forward-dark.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-contact-dark.png'),
          ]
        : [
            require('../../../../docs/design/v3/flat/fh.topspin-backswing-light.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-forward-light.png'),
            require('../../../../docs/design/v3/flat/fh.topspin-contact-light.png'),
          ]
  const c = useColors()
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      {poses.map((src, i) => (
        <Image
          key={i}
          source={src}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            left: (i - 1) * size * 0.115,
            opacity: [0.13, 0.24, 1][i],
            tintColor: i < 2 ? c.ink : undefined,
          }}
        />
      ))}
    </View>
  )
}

function Week({ sessions }: { sessions: Training[] }) {
  const c = useColors()
  const now = new Date()
  const today = (now.getDay() + 6) % 7
  const days = Array.from({ length: 7 }, (_, i) =>
    day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - today)),
  )
  const rows = sessions.filter((s) => days.includes(s.date))
  return (
    <View style={{ gap: 12, marginTop: 6 }}>
      <Label>本周练了 {rows.length} 次</Label>
      <View style={{ flexDirection: 'row' }}>
        <View
          style={{
            position: 'absolute',
            left: '7%',
            right: '7%',
            height: 1,
            top: 11,
            backgroundColor: c.line,
          }}
        />
        {days.map((date, i) => {
          const count = rows.filter((s) => s.date === date).length
          const width = i === today ? 16 : count ? Math.min(17, 9 + count * 2) : 5
          return (
            <View key={date} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View
                style={{
                  height: 22,
                  width: 22,
                  justifyContent: 'center',
                  alignItems: 'center',
                  backgroundColor: c.paper,
                }}
              >
                <View
                  style={{
                    width,
                    height: width,
                    borderRadius: 10,
                    backgroundColor: i === today ? c.ball : count ? c.accent : c.line,
                    borderWidth: i === today ? 1 : 0,
                    borderColor: c.ink,
                  }}
                />
              </View>
              <Label size={14} muted={i !== today}>
                {'一二三四五六日'[i]}
              </Label>
            </View>
          )
        })}
      </View>
    </View>
  )
}
function Preferences({
  profile,
  turns,
  save,
}: {
  profile?: Profile
  turns: Turn[]
  save: (p: Profile) => void
}) {
  const c = useColors()
  const [editing, setEditing] = useState(false)
  const [goal, setGoal] = useState(profile?.goal ?? '')
  const [ntrp, setNtrp] = useState(profile?.ntrp ?? '')
  const [years, setYears] = useState(profile?.years ?? '')
  const [hand, setHand] = useState(profile?.hand)
  const [backhand, setBackhand] = useState(profile?.backhand)
  const [hasCoach, setHasCoach] = useState(profile?.hasCoach ?? false)
  const [coachNote, setCoachNote] = useState(profile?.coachNote ?? '')

  const metadata = [
    profile?.ntrp ? `NTRP ${profile.ntrp}` : 'NTRP 待补充',
    profile?.years ? `球龄 ${profile.years} 年` : '球龄待补充',
    profile?.hand ?? '持拍手待补充',
    profile?.backhand ?? '反拍待补充',
  ].join(' · ')
  // Only surface model state that has a concrete interaction behind it.
  const practicing = [...turns]
    .reverse()
    .find((turn) => turn.lesson && !turn.rejected && turn.result !== '没帮助' && turn.result !== '有帮助')
  const effective = [...turns]
    .reverse()
    .find((turn) => turn.lesson && !turn.rejected && turn.result === '有帮助')

  return (
    <>
      <View
        style={{
          backgroundColor: c.panel,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: c.line,
          padding: 16,
          gap: 14,
        }}
      >
        <View style={{ gap: 6 }}>
          <Label muted size={14}>
            {metadata}
          </Label>
          <Button title={editing ? '收起编辑' : '编辑资料'} onPress={() => setEditing(!editing)} />
        </View>

        <Label muted size={14}>
          当前目标
        </Label>
        <Label>{profile?.goal || '还没有设置目标'}</Label>

        {practicing?.lesson ? (
          <>
            <Label muted size={14}>最近在练</Label>
            <Label>{practicing.lesson.cue}</Label>
          </>
        ) : null}

        {effective?.lesson ? (
          <>
            <Label muted size={14}>已验证有效</Label>
            <Label>{effective.lesson.cue}</Label>
          </>
        ) : null}

        {profile?.hasCoach && profile.coachNote ? (
          <>
            <Label muted size={14}>教练</Label>
            <Label>{profile.coachNote}</Label>
          </>
        ) : null}
      </View>

      {editing && (
        <>
          <Field label="NTRP" value={ntrp} onChangeText={setNtrp} />
          <Field label="球龄（年）" value={years} onChangeText={setYears} />
          <Label>持拍手</Label>
          <Choices options={['左手', '右手'] as const} value={hand} onChange={setHand} />
          <Label>反拍技术</Label>
          <Choices options={['单反', '双反'] as const} value={backhand} onChange={setBackhand} />
          <Field label="当前目标" value={goal} onChangeText={setGoal} />
          <Label>是否有固定教练</Label>
          <Choices
            options={['有', '没有'] as const}
            value={hasCoach ? '有' : '没有'}
            onChange={(value) => setHasCoach(value === '有')}
          />
          {hasCoach && (
            <Field label="教练当前要求（可选）" value={coachNote} onChangeText={setCoachNote} />
          )}
          <Button
            primary
            title="保存资料"
            onPress={() => {
              save({
                id: 'profile',
                type: 'profile',
                goal,
                ntrp: ntrp || undefined,
                years: years || undefined,
                hand,
                backhand,
                hasCoach,
                coachNote: hasCoach && coachNote ? coachNote : undefined,
              })
              setEditing(false)
            }}
          />
        </>
      )}
    </>
  )
}

export default function Home() {
  const c = useColors()
  const [ready, setReady] = useState(false)
  const [menu, setMenu] = useState(false)
  const startInLibrary = typeof location !== 'undefined' && location.hash === '#tech'
  const [tech, setTech] = useState(startInLibrary)
  const [card, selectCard] = useState<string>()
  const [page, setPage] = useState<Page>(startInLibrary ? '教练' : '今天')
  const [entries, setEntries] = useState<Entry[]>([])
  const [draft, setDraft] = useState<Training>()
  const [clip, setClip] = useState<string>()
  useEffect(
    () => () => {
      if (clip?.startsWith('blob:')) URL.revokeObjectURL(clip)
    },
    [clip],
  )
  const [question, ask] = useState('')
  const [message, tell] = useState('')
  const [confirm, setConfirm] = useState(false)
  const saving = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const sessions = entries
    .filter((e): e is Training => 'blocks' in e)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
  const profile = entries.find((e): e is Profile => 'type' in e && e.type === 'profile')
  const turns: Turn[] = applyFeedback(entries.filter((t) => 'type' in t && t.type === 'coach'))
  const last = turns.at(-1)
  const cue = last?.lesson && !last.rejected && last.result !== '没帮助' ? last.lesson.cue : undefined
  useEffect(() => {
    list()
      .then((rows) => {
        setEntries(rows)
        setReady(true)
        // Pull/push after the local notebook is already usable.
        void syncNow()
          .then(async () => setEntries(await list()))
          .catch(() => undefined)
      })
      .catch(() => tell('无法读取记录，请检查本机存储。'))
  }, [])
  function top() {
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  function go(p: Page) {
    setMenu(false)
    if (p !== '教练') {
      setTech(false)
      selectCard(undefined)
    }
    tell('')
    setConfirm(false)
    setPage(p)
    top()
    if (p === '＋' && !draft) setDraft(blank())
  }
  function open(s: Training) {
    if (draft && draft.id !== s.id) {
      tell('请先保存或取消正在编辑的记录')
      return
    }
    setDraft(s)
    setConfirm(false)
    setPage('＋')
    top()
  }
  async function persist(data: Entry | null, dest: Page) {
    if (saving.current) return
    saving.current = true
    try {
      await write(data?.id ?? draft!.id, data)
      setEntries(await list())
      // Local save is the success boundary. Cloud sync is deliberately
      // best-effort and must never block or roll back the notebook.
      void syncNow().catch(() => undefined)
      if (page === '＋') {
        setDraft(undefined)
        setClip(undefined)
      }
      if (page === '教练' && data && 'type' in data && data.type === 'coach' && data.id !== last?.id) ask('')
      go(dest)
      tell(data ? (previewOnly ? '体验记录，刷新后清空' : '已保存在本机') : '已删除')
    } catch {
      tell('保存失败。请检查本机存储后重试。')
    } finally {
      saving.current = false
    }
  }
  function send() {
    if (!question.trim()) return tell('先写下你想问的问题。')
    if (quiet(question)) {
      const parsed = capture(question)
      return persist(
        {
          ...blank(),
          text: question,
          rawText: question,
          minutes: parsed.minutes ?? undefined,
          kind: parsed.kind === '比赛' ? '比赛' : '自练',
          rival: parsed.rival,
          score: parsed.score,
        },
        '今天',
      )
    }
    const response = advise(question, entries, profile) as Turn
    return persist({ ...response, date: day(), id: randomUUID() }, '教练')
  }
  const first = !sessions.length && !profile && !turns.length
  const now = new Date()
  function video(uri: string) {
    setClip(uri)
    go('＋')
  }
  function library(id?: string) {
    selectCard(id)
    setTech(true)
    go('教练')
  }
  const videoRow = clip ? (
    <Line icon="video" title="继续视频回看" onPress={() => go('＋')} />
  ) : (
    <ChooseVideo row select={video} />
  )
  if (!ready)
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center' }}
      >
        {message ? (
          <>
            <Label>{message}</Label>
            {Platform.OS === 'web' && (
              <Button title="临时体验（刷新后清空）" onPress={() => (location.search = '?welcome=1')} />
            )}
          </>
        ) : (
          <Brand />
        )}
      </SafeAreaView>
    )
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.wrap}
      >
        {page === '教练' ? (
          <View
            style={[
              styles.row,
              { gap: 28, borderBottomWidth: 1, borderColor: c.line, alignItems: 'flex-end' },
            ]}
          >
            {['问教练', '技术'].map((title, i) => (
              <Pressable
                key={title}
                accessibilityRole="button"
                accessibilityState={{ selected: tech === !!i }}
                onPress={() => {
                  setTech(!!i)
                  selectCard(undefined)
                  top()
                }}
                style={{
                  minHeight: 48,
                  justifyContent: 'flex-end',
                  borderBottomWidth: 2,
                  borderColor: tech === !!i ? c.accent : 'transparent',
                  paddingBottom: 8,
                }}
              >
                <Label size={tech === !!i ? 30 : 22} muted={tech !== !!i}>
                  {title}
                </Label>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            {page === '今天' && first ? (
              <Brand />
            ) : (
              <Label size={30}>{page === '＋' ? '记一笔' : page}</Label>
            )}
            <Label muted size={15}>
              {now.getMonth() + 1} 月 {now.getDate()} 日　周{'日一二三四五六'[now.getDay()]}
            </Label>
          </View>
        )}
        {previewOnly && !message && (
          <Label size={14} muted>
            临时体验 · 刷新后清空
          </Label>
        )}
        {message && (
          <Label muted size={14}>
            {message}
          </Label>
        )}
        {page === '今天' && first && (
          <>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Motion />
              <Label size={30}>今天打得怎么样？</Label>
              <Label muted>写一句感受，留给下次上场的自己。</Label>
            </View>
            <Button primary title={draft ? '继续记录' : '写第一篇网球笔记'} onPress={() => go('＋')} />
            <View style={{ marginTop: 8, borderTopWidth: 1, borderColor: c.line }}>
              {videoRow}
              <Line icon="教练" title="问教练" detail="聊聊打球的困惑" onPress={() => go('教练')} />
              <Line icon="play" title="看动作示范" detail="技术库" onPress={() => library()} />
            </View>
          </>
        )}
        {page === '今天' && !first && (
          <>
            <View
              style={{
                borderRadius: 20,
                borderColor: c.line,
                borderWidth: 1,
                backgroundColor: c.panel,
                padding: 18,
                gap: 12,
              }}
            >
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 8 }}>
                  <Label muted size={14}>
                    {cue ? '上次的口令' : profile?.goal ? '我的目标' : '随挥笔记'}
                  </Label>
                  <Label size={22}>{cue || profile?.goal || '今天打得怎么样？'}</Label>
                </View>
                <Motion size={110} />
              </View>
              <Button primary title={draft ? '继续记录' : '＋ 记一笔'} onPress={() => go('＋')} />
            </View>
            <View>
              {videoRow}
              <Line icon="教练" title="问教练" onPress={() => go('教练')} />
            </View>
            {!!sessions.length && <Week sessions={sessions} />}
            <Label size={19}>最近记录</Label>
            <Records rows={sessions.slice(0, 4)} open={open} />
          </>
        )}
        {draft && (
          <View style={{ display: page === '＋' ? 'flex' : 'none', gap: 12 }}>
            <Editor
              clip={clip}
              setClip={setClip}
              visible={page === '＋'}
              key={draft.id}
              initial={draft}
              onSave={(s) => persist(s, '今天')}
            />
            {sessions.some((s) => s.id === draft.id) && (
              <Button
                title={confirm ? '确认删除此记录' : '删除记录'}
                onPress={() => (confirm ? persist(null, '今天') : setConfirm(true))}
              />
            )}
            <Button
              title="取消编辑"
              onPress={() => {
                setClip(undefined)
                setDraft(undefined)
                go('今天')
              }}
            />
          </View>
        )}
        {page === '日历' && (
          <>
            <Calendar sessions={sessions} open={open} />
            {!sessions.length && (
              <Button primary title={draft ? '继续记录' : '记一笔'} onPress={() => go('＋')} />
            )}
          </>
        )}
        {page === '教练' && tech && <Technique initial={card} top={top} />}
        {page === '教练' && !tech && (
          <>
            <Label muted>本地教练 · 正手、双手反拍和发球</Label>
            {!last && (
              <View>
                <Label size={22}>最近哪一拍不顺手？</Label>
                {['正手老下网怎么办？', '双手反拍总是打晚了', '发球抛不准，怎么练？'].map((q) => (
                  <Line key={q} title={q} onPress={() => ask(q)} />
                ))}
              </View>
            )}
            {last && (
              <>
                <View
                  style={{
                    backgroundColor: c.soft,
                    padding: 14,
                    borderRadius: 16,
                    alignSelf: 'flex-end',
                    maxWidth: '90%',
                  }}
                >
                  <Label>{last.text}</Label>
                </View>
                <Label>{last.reply}</Label>
                {last.lesson && !last.rejected && (
                  <>
                    <Label muted>待验证 · {last.lesson.guess}</Label>
                    <View
                      style={{
                        backgroundColor: c.panel,
                        padding: 14,
                        borderColor: c.line,
                        borderWidth: 1,
                        borderRadius: 16,
                      }}
                    >
                      <Label muted size={14}>
                        场上口令
                      </Label>
                      <Label size={22}>{last.lesson.cue}</Label>
                      <Line title="看技术难点" onPress={() => library(last.lesson?.card)} />
                    </View>
                    <Label>{last.lesson.how}</Label>
                    <Label>{last.lesson.check}</Label>
                    {last.question && <Label>{last.question}</Label>}
                    <View style={styles.row}>
                      {(['有帮助', '没帮助', '还不确定', '没做'] as const).map((result) => (
                        <Button
                          key={result}
                          title={result}
                          active={last.result === result}
                          onPress={() => persist({ ...last, result }, '教练')}
                        />
                      ))}
                    </View>
                  </>
                )}
                {last.lesson && (
                  <Button
                    title={last.rejected ? '撤销否定' : '这个猜想不对'}
                    onPress={() => persist({ ...last, rejected: !last.rejected }, '教练')}
                  />
                )}
              </>
            )}
            <Field multiline label="我刚学两个月，正手老下网怎么办？" value={question} onChangeText={ask} />
            <Button primary title="发送" onPress={send} />
            {turns
              .slice(0, -1)
              .reverse()
              .map((t) => (
                <View style={[styles.line, { borderColor: c.line }]} key={t.id}>
                  <Label muted>
                    {t.date} · {t.text}
                  </Label>
                  <Label>
                    {t.lesson?.cue ?? t.reply} {t.rejected ? '已否定' : t.result}
                  </Label>
                </View>
              ))}
          </>
        )}
        {page === '我的' && (
          <>
            <Preferences
              key={profile?.id ?? 'empty'}
              profile={profile}
              turns={turns}
              save={(data) => persist(data, '我的')}
            />
          </>
        )}
      </ScrollView>
      <Tabs page={page} go={(p) => (p === '＋' ? setMenu(true) : go(p))} />
      <Modal transparent visible={menu} animationType="slide" onRequestClose={() => setMenu(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityLabel="收起"
            onPress={() => setMenu(false)}
            style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(24,38,31,.46)' }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: 560,
              alignSelf: 'center',
              backgroundColor: c.panel,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 22,
            }}
          >
            <Line icon="write" title={draft ? '继续记录' : '随手记'} onPress={() => go('＋')} />
            {menu && videoRow}
            <Button title="取消" onPress={() => setMenu(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}
