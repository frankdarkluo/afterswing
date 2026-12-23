import { useState, type ReactNode } from 'react'
import { Platform, Text, View, useColorScheme } from 'react-native'
import BookUser from 'lucide-react-native/icons/book-user'
import Contrast from 'lucide-react-native/icons/contrast'
import Link from 'lucide-react-native/icons/link'
import Rows from 'lucide-react-native/icons/rows-4'
import Settings from 'lucide-react-native/icons/settings-2'
import { type Training } from '@afterswing/core'
import { CoachMark } from '../coach/CoachMark'
import type { CoachConnection } from '../coach/Settings'
import { guest } from '../training/data/replica'
import { previewOnly } from '../ui/design'
import { PersonalAvatar } from './PersonalAvatar'
import { TrainingBackup } from './TrainingBackup'
import { Group, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import { Label, styles, useColors } from '../ui'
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
  sessions: Training[]
  restoreTrainings: (items: Training[]) => Promise<number>
  externalCount: number
  connection: CoachConnection
  preferences: ReactNode
  account: ReactNode
  notice: string
}

function Guide() {
  const [guide, read] = useState(false)
  return (
    <>
      <Line title="第一次用随挥笔记" expanded={guide} detail={guide ? '收起' : '使用指南'} onPress={() => read(!guide)} />
      {guide && (
        <View style={styles.stack}>
          <Label>点首页右上角的日期，回看之前的训练。</Label>
          <Label>
            在首页点「随手记」，写一句或点话筒。选「更多信息」补充时长、比分和练习组。
          </Label>
          <Label>
            遇到困惑，点「问教练」。一次试一个练习，练过再说有没有帮助。想看示范，到「教练 → 技术」搜动作。
          </Label>
          <Label>在「我的 → 训练档案」中填写目标和习惯，开启对话记忆。使用本机或在线模型需要单独允许。</Label>
          <Label>在「随手记」里添加视频，暂停标记一拍。只保存文字和时间点，原片留在相册。</Label>
        </View>
      )}
    </>
  )
}

function ShareLink() {
  const c = useColors()
  const [notice, setNotice] = useState('')
  // Share the canonical Pages address, never callbacks or the current view.
  const home = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  const link = location.origin + (home ? new URL(home.href).pathname : location.pathname + '?invite=1')
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setNotice('体验链接已复制。')
    } catch {
      setNotice(link)
    }
  }
  return (
    <View accessibilityLiveRegion="polite">
      <Row title="复制球友体验链接" detail="只分享入口，不含邀请码或个人记录。" divider onPress={copy} />
      {!!notice && <Text selectable style={{ color: c.accent, fontSize: 14, marginBottom: 12 }}>{notice}</Text>}
    </View>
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
      <PageHeader>
        {home ? <Label pageTitle size={30}>{titles[page]}</Label> : (
          <SubpageTitle title={titles[page]} back={() => navigate('home')} />
        )}
        {home && <PersonalAvatar key={owner} owner={owner} />}
      </PageHeader>
      {notice ? (
        <View accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>
          <Label muted size={14}>{notice}</Label>
        </View>
      ) : null}
      {home && (
        <>
          <Group title="个人空间">
            <Row
              title="训练档案"
              icon={<BookUser {...icon} />}
              detail="习惯、记忆与纠错"
              value={memory.enabled ? (memory.shared ? '已授权模型' : '记忆仅本地') : '记忆未开启'}
              onPress={() => navigate('profile')}
            />
            <Row title="连接" icon={<Link {...icon} />} detail="教练模型与训练记录" divider onPress={() => navigate('connections')} />
          </Group>
          <Group title="偏好与数据">
            <Row title="显示" icon={<Contrast {...icon} />} detail={`跟随系统 · ${theme}`} onPress={() => navigate('display')} />
            <Row title="存储" icon={<Rows {...icon} />} detail="训练记录与本机数据" divider onPress={() => navigate('storage')} />
          </Group>
          <Group title="更多">
            {!previewOnly && coach}
            {account}
            <Row title="关于" divider={!previewOnly} icon={<CoachMark size={21} />} onPress={() => navigate('about')} />
          </Group>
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
            {!previewOnly && !connection.launched && Platform.OS === 'web' && location.protocol === 'https:' && <ShareLink />}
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
                ? Platform.OS === 'web'
                  ? '未登录的记录只保存在当前浏览器的这个网站中。清除网站数据或换设备前，请先备份训练笔记。'
                  : '未登录的记录只保存在这台设备。清除应用数据可能会丢失这些记录。'
                : '账号笔记先保存在本机。清除应用数据前，请在「账号与同步」检查是否还有待同步的修改。'}
            </Label>
          </View>
          {!previewOnly && Platform.OS === 'web' && (
            <TrainingBackup sessions={props.sessions} guest={owner === guest} restore={props.restoreTrainings} />
          )}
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
            <Guide />
            <Row title="隐私" detail="头像不会上传。选择视频回看时，只保存你写下的标注和时间点，不保存原片。" />
            <Row title="数据存储" value={scope} divider />
          </Group>
        </>
      )}
    </View>
  )
}
