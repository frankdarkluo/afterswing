import { useEffect, useRef, useState } from 'react'
import { Image, useColorScheme, Pressable, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import { summarize, weeklyRates, strokes, type Training } from '@afterswing/core'
import { advise, applyFeedback, quiet, capture } from '../../../../journal/coach.mjs'
import { list, write } from '../data/store'
import type { Entry, Turn, Profile } from '../data/types'
import { Button, Field, Label, styles, useColors } from '../ui'
import { ChooseVideo } from '../VideoInput'
import { Editor } from '../Editor'

const pages = ['今天', '日历', '＋', '教练', '我的'] as const
type Page = (typeof pages)[number]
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
                backgroundColor: date === day() ? c.panel : c.paper,
              }}
            >
              <Label>{i + 1}</Label>
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: count ? c.accent : 'transparent',
                }}
              />
            </Pressable>
          )
        })}
      </View>
      <Label size={18}>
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

function Motion() {
  const dark = useColorScheme() === 'dark'
  const poses = dark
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
  return (
    <View style={{ width: 160, height: 148 }}>
      {poses.map((src, i) => (
        <Image
          key={i}
          source={src}
          style={{
            position: 'absolute',
            width: 148,
            height: 148,
            right: (2 - i) * 18,
            opacity: [0.12, 0.25, 1][i],
          }}
        />
      ))}
    </View>
  )
}
function Preferences({ profile, save }: { profile?: Profile; save: (p: Profile) => void }) {
  const [goal, setGoal] = useState(profile?.goal ?? '')
  const [condition, setCondition] = useState(profile?.condition ?? '')
  return (
    <>
      <Field label="当前目标" value={goal} onChangeText={setGoal} />
      <Field label="常用训练条件" value={condition} onChangeText={setCondition} />
      <Button
        primary
        title="保存档案"
        onPress={() => save({ id: 'profile', type: 'profile', goal, condition })}
      />
    </>
  )
}
export default function Home() {
  const c = useColors()
  const [page, setPage] = useState<Page>('今天')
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
  const rates = weeklyRates(sessions)
  useEffect(() => {
    list()
      .then(setEntries)
      .catch(() => tell('无法读取记录，请检查本机存储。'))
  }, [])
  function go(p: Page) {
    tell('')
    setConfirm(false)
    setPage(p)
    scroll.current?.scrollTo({ y: 0, animated: false })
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
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  async function persist(data: Entry | null, dest: Page) {
    if (saving.current) return
    saving.current = true
    try {
      await write(data?.id ?? draft!.id, data)
      setEntries(await list())
      if (page === '＋') {
        setDraft(undefined)
        setClip(undefined)
      }
      if (page === '教练' && data && 'type' in data && data.type === 'coach' && data.id !== last?.id) ask('')
      go(dest)
      tell(data ? '已保存在本机' : '已删除')
    } catch {
      tell('保存失败。请检查本机存储后重试。')
    } finally {
      saving.current = false
    }
  }
  function send() {
    if (!question.trim()) return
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
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.wrap}
      >
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <Label size={18}>随挥笔记</Label>
          <Label muted size={14}>
            {message || day()}
          </Label>
        </View>
        <Label size={30}>{page === '＋' ? '记一笔' : page === '教练' ? '问教练' : page}</Label>
        {page === '今天' && (
          <>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 10 }}>
                <Label muted>{cue ? '上次的口令' : profile?.goal ? '我的目标' : '随手记'}</Label>
                <Label size={22}>{cue || profile?.goal || '记下这一拍'}</Label>
              </View>
              <Motion />
            </View>
            <Button primary title={draft ? '继续记录' : '＋ 记一笔'} onPress={() => go('＋')} />
            {clip ? (
              <Button title="继续视频回看" onPress={() => go('＋')} />
            ) : (
              <ChooseVideo
                select={(uri) => {
                  setClip(uri)
                  go('＋')
                }}
              />
            )}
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
        {page === '日历' && <Calendar sessions={sessions} open={open} />}
        {page === '教练' && (
          <>
            <Label muted>本地教练 · 正手、双手反拍和发球</Label>
            {last && (
              <>
                <Label>{last.text}</Label>
                <Label>{last.reply}</Label>
                {last.lesson && !last.rejected && (
                  <>
                    <Label muted>待验证 · {last.lesson.guess}</Label>
                    <Label size={22}>{last.lesson.cue}</Label>
                    <Label>{last.lesson.how}</Label>
                    <Label>{last.lesson.check}</Label>
                    {last.question && <Label>{last.question}</Label>}
                    <View style={styles.row}>
                      {['有帮助', '没帮助', '还不确定'].map((result) => (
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
              save={(data) => persist(data, '我的')}
            />
            <Label muted>当前仅保存在此设备，尚未同步。</Label>
            <Label size={19}>每周练习</Label>
            <Label muted>相同技术和练习方式下，有进球记录的样本达到 20 球后显示。</Label>
            {rates.map((t) => (
              <View
                key={[t.week, t.category, t.method, t.tag].join('/')}
                style={[styles.line, { borderColor: c.line }]}
              >
                <Label>
                  {t.week} 起 · {strokes[t.category].name}
                  {t.tag ? strokes[t.category].tags[t.tag] : ''} · {t.method}
                </Label>
                <Label size={22}>
                  {t.hits} / {t.balls}　{t.rate}%
                </Label>
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-evenly',
          padding: 8,
          borderTopWidth: 1,
          borderColor: c.line,
          backgroundColor: c.panel,
        }}
      >
        {pages.map((p) => (
          <Button key={p} title={p} active={page === p} onPress={() => go(p)} />
        ))}
      </View>
    </SafeAreaView>
  )
}
