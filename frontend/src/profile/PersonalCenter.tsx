import { useState, type ReactNode } from 'react'
import { Pressable, Text, View, useColorScheme, useWindowDimensions } from 'react-native'
import BookUser from 'lucide-react-native/icons/book-user'
import ChevronDown from 'lucide-react-native/icons/chevron-down'
import ChevronLeft from 'lucide-react-native/icons/chevron-left'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import Contrast from 'lucide-react-native/icons/contrast'
import Link from 'lucide-react-native/icons/link'
import Rows from 'lucide-react-native/icons/rows-4'
import Settings from 'lucide-react-native/icons/settings-2'
import { startOfWeek, strokes, type Profile, type Training } from '@afterswing/core'
import { CoachMark } from '../coach/CoachMark'
import type { CoachConnection } from '../coach/Settings'
import { guest } from '../training/data/replica'
import { previewOnly } from '../ui/design'
import { exercise } from '../today/drills'
import type { Topic } from '../today/home'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { PersonalAvatar } from './PersonalAvatar'
import { practiceTap } from '../ui/practiceTap'
import { linked } from '../calendar/review'
import { font, Label, styles, useColors } from '../ui'
import { Line } from '../ui/Ledger'

const titles = {
  home: '我的',
  profile: '训练档案',
  connections: '连接',
  display: '显示',
  storage: '存储',
  about: '关于',
}
export type PersonalPage = keyof typeof titles

type Props = {
  page: PersonalPage
  navigate: (page: PersonalPage) => void
  owner: string
  today: string
  sessions: Training[]
  externalCount: number
  focus?: Topic
  profile?: Profile
  connection: CoachConnection
  preferences: ReactNode
  account: ReactNode
  notice: string
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const c = useColors()
  const { width } = useWindowDimensions()
  return (
    <>
      {title && (
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: font(), color: c.ink, fontSize: 14, fontWeight: '700', lineHeight: 22,
            letterSpacing: 0.56, marginTop: 25, marginHorizontal: 4, marginBottom: 9,
          }}
        >
          {title}
        </Text>
      )}
      <View
        style={{
          backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: 17,
          paddingHorizontal: width <= 375 ? 12 : 15, boxShadow: '0 6px 20px rgba(0,0,0,0.035)',
        }}
      >
        {children}
      </View>
    </>
  )
}

export function Row({
  title, label = title, detail, value, icon, divider, onPress, expanded,
}: {
  title: string
  label?: string
  detail?: string
  value?: string
  icon?: ReactNode
  divider?: boolean
  expanded?: boolean
  onPress?: () => void
}) {
  const c = useColors()
  const { width, height } = useWindowDimensions()
  const small = width <= 375
  const size = small ? 33 : 37
  const minHeight = detail ? (!onPress ? 62 : height >= 840 ? 81 : 75) : expanded !== undefined ? 54 : 57
  const body = (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: small ? 8 : 12,
        minHeight, paddingVertical: detail && !onPress ? 8 : 10,
        borderTopWidth: divider ? 1 : 0, borderTopColor: c.line,
      }}
    >
      {icon && (
        <View style={{
          width: size, height: size, backgroundColor: c.soft, borderRadius: 11,
          alignItems: 'center', justifyContent: 'center',
        }}>
          {icon}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ fontFamily: font(), color: c.ink, fontWeight: '700', fontSize: small ? 15 : 16, lineHeight: 23 }}>
          {title}
        </Text>
        {detail && <Label size={13} muted>{detail}</Label>}
      </View>
      {value && <Label size={13} muted>{value}</Label>}
      {onPress && (expanded === undefined
        ? <ChevronRight size={18} strokeWidth={1.8} color={c.muted} />
        : <ChevronDown size={18} color={expanded ? c.accent : c.muted} style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }} />)}
    </View>
  )
  if (!onPress) return body
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityValue={value ? { text: value } : undefined}
      accessibilityState={{ expanded }}
      onPress={() => { practiceTap(); onPress() }}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      {body}
    </Pressable>
  )
}

function lastPractice(row: Training, today: string) {
  const [year, month, day] = row.date.split('-')
  const date = `${year === today.slice(0, 4) ? '' : year + ' 年 '}${+month} 月 ${+day} 日`
  const drill = linked(row)
  const block = row.blocks.length === 1 ? row.blocks[0] : undefined
  const shot = block && strokes[block.category]?.name
  const name = drill ? exercise(drill).drill
    : shot ? shot + (block.method && block.method !== '其他' ? block.method : '') : row.kind
  return `上次 · ${date}　${name}`
}

function Summary({ today, sessions, focus, profile }: Pick<Props, 'today' | 'sessions' | 'focus' | 'profile'>) {
  const c = useColors()
  const start = startOfWeek(today)
  const count = sessions.filter((s) => s.date >= start && s.date <= today).length
  const last = sessions.find((s) => s.date <= today)
  const lesson = focus && lessons[focus]
  const goal = lesson?.goal || profile?.goal?.trim()
  return (
    <View style={{ backgroundColor: c.soft, padding: 18, paddingVertical: 24, borderRadius: 18, gap: 10 }}>
      <Label muted size={13}>我的训练 · 本周 {count} 次</Label>
      <Text
        numberOfLines={2}
        style={{ fontFamily: font(true), fontSize: 22, fontWeight: '700', lineHeight: 30, color: c.ink }}
      >
        {goal || '下次想练哪一拍？'}
      </Text>
      <Label muted size={14}>{last ? lastPractice(last, today) : '还没有训练记录'}</Label>
      <View style={{ marginTop: 4, paddingTop: 12, borderTopWidth: 1, borderColor: c.ink + '1f' }}>
        <Label muted size={14}>
          {lesson?.cue || (last ? '上次练习，有哪一拍想再试一次？' : '点底部「＋」，记下第一场练习。')}
        </Label>
      </View>
    </View>
  )
}

function Guide() {
  const [guide, read] = useState(false)
  return (
    <>
      <Line title="第一次用随挥笔记" detail={guide ? '收起' : '使用指南'} onPress={() => read(!guide)} />
      {guide && (
        <View style={styles.stack}>
          <Label size={20}>记下今天，知道下次练什么</Label>
          <Label>
            打完球，点「记今天」，说或写一句就能保存。想补时长和练习组，点「更多信息」。在日历里可以找回原话。
          </Label>
          <Label>
            遇到困惑，点「问教练」。一次试一个练习，练过再说有没有帮助。想看示范，到「教练 → 技术」搜动作。
          </Label>
          <Label>在「我的 → 训练档案」中填写目标和习惯，开启对话记忆。使用本机或在线模型需要单独允许。</Label>
          <Label>底部「＋」可以选择视频。暂停后标记一拍，保存文字和时间点，原片留在相册。</Label>
        </View>
      )}
    </>
  )
}

export function PersonalCenter(props: Props) {
  const { page, navigate, owner, connection, account, preferences, notice, externalCount } = props
  const c = useColors()
  const theme = useColorScheme() === 'dark' ? '深色' : '浅色'
  const home = page === 'home'
  const scope = previewOnly ? '体验 · 刷新清空' : owner === guest ? '仅存本机' : '账号笔记'
  const icon = { size: 21, color: c.accent, strokeWidth: 1.8 }
  const { config, fault, loaded, memory, canInvite } = connection
  const beta = config?.provider === 'beta'
  const model = !loaded ? '读取中…' : fault ? '无法读取连接'
    : !config ? '本地教练' : beta ? (connection.needsInvite ? '需要新邀请码' : config.enabled ? '云端 Qwen' : '云端 Qwen · 已暂停')
    : !config.enabled ? '已停用 · 本地教练' : `${connection.source}已启用`
  const coach = (
    <Row
      title="教练设置"
      label="教练 API 设置"
      icon={<Settings {...icon} />}
      value={model}
      onPress={loaded && !previewOnly ? () => connection.show(beta ? 'menu' : 'edit') : undefined}
    />
  )
  const records = <Row title="外部训练记录" value={`${externalCount} 条`} divider />
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62, marginBottom: 18 }}>
        {!home && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            onPress={() => navigate('home')}
            style={({ pressed }) => [styles.row, { minHeight: 44, gap: 0, opacity: pressed ? 0.6 : 1 }]}
          >
            <ChevronLeft color={c.accent} size={16} />
            <Text style={{ color: c.accent, fontFamily: font(), fontSize: 16 }}>返回</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          {!home && (
            <Text style={{ fontFamily: font(), fontSize: 12, letterSpacing: 1.2, color: c.muted, lineHeight: 19 }}>
              我的
            </Text>
          )}
          <Label pageTitle size={30}>{titles[page]}</Label>
        </View>
        {home ? <PersonalAvatar key={owner} owner={owner} /> : (
          <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 22, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Label muted size={12}>{scope}</Label>
          </View>
        )}
      </View>
      {notice ? (
        <View accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>
          <Label muted size={14}>{notice}</Label>
        </View>
      ) : null}
      {home && (
        <>
          <Summary {...props} />
          <Group title="个人空间">
            <Row
              title="训练档案"
              icon={<BookUser {...icon} />}
              detail="习惯、记忆与纠错"
              value={memory.enabled ? (memory.shared ? '已授权模型' : '仅限本地') : '未开启'}
              onPress={() => navigate('profile')}
            />
            <Row title="连接" icon={<Link {...icon} />} detail="教练模型与训练记录" divider onPress={() => navigate('connections')} />
          </Group>
          <Group title="偏好与数据">
            <Row title="显示" icon={<Contrast {...icon} />} detail={`跟随系统 · ${theme}`} onPress={() => navigate('display')} />
            <Row title="存储" icon={<Rows {...icon} />} detail="训练记录与本机数据" divider onPress={() => navigate('storage')} />
          </Group>
          <View style={{ marginTop: 15 }}>
            <Group title="更多">
              {!previewOnly && coach}
              {account}
              <Guide />
              <Row title="关于" icon={<CoachMark size={21} />} onPress={() => navigate('about')} />
            </Group>
          </View>
        </>
      )}
      {page === 'profile' && preferences}
      {page === 'connections' && (
        <>
          <Group>
            {coach}
            {canInvite && loaded && !beta && (
              <Row title="输入邀请码" value="云端 Qwen" divider onPress={() => connection.show('invite')} />
            )}
            {records}
            <Row title="运动手表" value="暂不支持直连" divider />
            {account}
          </Group>
          {previewOnly && <Label muted size={14}>体验模式不读取已保存的模型连接。</Label>}
        </>
      )}
      {page === 'display' && (
        <Group>
          <Row title="外观" value={theme} detail="跟随系统。更改设备的外观设置后，这里也会切换。" />
        </Group>
      )}
      {page === 'storage' && (
        <>
          <Group>
            <Row title="训练记录" value={`${props.sessions.length} 条`} />
            {records}
            <Row title="头像" value={previewOnly ? '刷新后清空' : '仅存本机'} divider />
          </Group>
          <View style={{ marginTop: 14 }}>
            <Label muted size={14}>
              {previewOnly ? '体验记录会在刷新时清空。' : owner === guest
                ? '未登录的记录只保存在这台设备。清除应用数据可能会丢失这些记录。'
                : '账号笔记先保存在本机。清除应用数据前，请在「账号与同步」检查是否还有待同步的修改。'}
            </Label>
          </View>
        </>
      )}
      {page === 'about' && (
        <>
          <View style={[styles.row, { padding: 12, gap: 14, marginBottom: 12, flexWrap: 'nowrap' }]}>
            <CoachMark size={48} />
            <View style={{ flex: 1, gap: 6 }}>
              <Label pageTitle size={22}>随挥笔记</Label>
              <Label muted size={14}>制作人: Guoqing Frank Luo</Label>
            </View>
          </View>
          <Group>
            <Row title="隐私" detail="头像不会上传。选择视频回看时，只保存你写下的标注和时间点，不保存原片。" />
            <Row title="数据存储" value={scope} divider />
          </Group>
        </>
      )}
    </View>
  )
}
