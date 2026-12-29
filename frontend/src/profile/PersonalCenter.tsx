import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Platform, Text, View, useColorScheme } from 'react-native'
import BookUser from 'lucide-react-native/icons/book-user'
import Link from 'lucide-react-native/icons/link'
import Rows from 'lucide-react-native/icons/rows-4'
import Settings from 'lucide-react-native/icons/settings-2'
import { type Training } from '@afterswing/core'
import { CoachMark } from '../coach/CoachMark'
import type { CoachConnection } from '../coach/Settings'
import { guest } from '../training/data/replica'
import { assetRoot, previewOnly } from '../ui/design'
import { PersonalAvatar } from './PersonalAvatar'
import { AppVersion, InstallApp, OfflineStatus } from './InstallApp'
import { TrainingBackup } from './TrainingBackup'
import { Group, PageHeader, Row, SubpageTitle } from '../ui/Sections'
import { Label, styles, useColors } from '../ui'

const titles = {
  home: '我的',
  profile: '训练档案',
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

function GuideFilm() {
  const [failed, setFailed] = useState(false)
  const film = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    film.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <video
        ref={film}
        aria-label="随挥笔记使用指南"
        src={`${assetRoot}guide/first-note.mp4`}
        poster={`${assetRoot}guide/first-note.png`}
        controls={!failed} muted playsInline preload="none"
        style={{ width: '100%', maxWidth: 'clamp(224px, 38vh, 300px)', aspectRatio: '9 / 16', borderRadius: 14, scrollMarginBottom: 36 }}
        onError={() => setFailed(true)}
      />
      <Label muted size={14}>{failed ? '播放失败，请看文字指南。' : previewOnly ? '临时体验 · 刷新后清空' : '30 秒 · 无声动画'}</Label>
    </View>
  )
}

function Guide() {
  const [guide, read] = useState(false)
  return (
    <>
      <Row title="使用指南" expanded={guide} onPress={() => read(!guide)} />
      {guide && (
        <View style={{ gap: 8, paddingBottom: 12 }}>
          {Platform.OS === 'web' && <GuideFilm />}
          <Label size={15}>在「随手记」写一句或说一句，保存后见「最近记录」。</Label>
          <Label size={15}>添加视频，暂停后标记一拍。</Label>
          <Label size={15}>点首页右上角的日期，回看之前的训练。</Label>
          <Label size={15}>在「教练 → 技术」看示范，点「练这一项」安排训练。</Label>
          <Label size={15}>在「训练档案」开启记忆，教练才能查球记。共享给模型需单独授权。</Label>
          {Platform.OS === 'web' && !previewOnly && <Label size={15}>换设备、换浏览器或清除网站数据前，先到「我的 → 存储」导出笔记。</Label>}
        </View>
      )}
    </>
  )
}

function ShareLink({ invite }: { invite: boolean }) {
  const c = useColors()
  const [notice, setNotice] = useState('')
  // Share the canonical Pages address, never callbacks or the current view.
  const home = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  const link = location.origin + (home ? new URL(home.href).pathname : new URL('./', location.href).pathname + (invite ? '?invite=1' : ''))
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
      <Row title="复制球友体验链接" hint="不含邀请码或个人记录" icon={<Link size={20} color={c.accent} />} divider onPress={copy} />
      {!!notice && <Text selectable style={{ color: c.accent, fontSize: 13, marginBottom: 12 }}>{notice}</Text>}
    </View>
  )
}

export function PersonalCenter(props: Props) {
  const { page, navigate, owner, connection, account, preferences, notice, externalCount } = props
  const c = useColors()
  const theme = useColorScheme() === 'dark' ? '深色' : '浅色'
  const home = page === 'home'
  const icon = { size: 21, color: c.accent, strokeWidth: 1.8 }
  const { config, fault, loaded, memory, canInvite } = connection
  const beta = config?.provider === 'beta'
  const model = !loaded ? '读取中…' : fault ? '无法读取连接'
    : !config ? '本地教练' : beta ? (connection.needsInvite ? '需要新邀请码' : config.enabled ? '云端 Qwen' : '云端 Qwen · 已暂停')
    : !config.enabled ? '已停用 · 本地教练' : `${connection.source}已启用`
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
          <Group>
            <Row
              title="训练档案"
              icon={<BookUser {...icon} />}
              hint="习惯、记忆与纠错"
              value={memory.enabled ? (memory.shared ? '已授权模型' : '记忆未共享') : '记忆未开启'}
              onPress={() => navigate('profile')}
            />
            {account}
            {!previewOnly && <Row title="教练设置" label="教练 API 设置" divider icon={<Settings {...icon} />}
              value={model} onPress={loaded ? () => connection.show(beta ? 'menu' : 'edit') : undefined} />}
            {!previewOnly && canInvite && loaded && !beta && (
              <Row title="输入邀请码" icon={<Link {...icon} />} value="云端 Qwen" divider onPress={() => connection.show('invite')} />
            )}
          </Group>
          <Group contentStyle={{ marginTop: 16 }}>
            <Row title="存储" icon={<Rows {...icon} />} onPress={() => navigate('storage')} />
            <InstallApp guestNotes={owner === guest && props.sessions.length > 0} />
            {!previewOnly && !connection.launched && Platform.OS === 'web' && location.protocol === 'https:' && <ShareLink invite={canInvite} />}
            <Row title="关于" divider icon={<CoachMark size={21} />} onPress={() => navigate('about')} />
          </Group>
        </>
      )}
      {page === 'profile' && preferences}
      {page === 'storage' && (
        <>
          <Group>
            <Row title="训练记录" value={`${props.sessions.length} 条`} />
            <Row title="外部训练记录" value={`${externalCount} 条`} divider />
            {previewOnly && <Row title="临时体验" value="刷新后清空" divider />}
            <OfflineStatus />
          </Group>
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
              <Label muted size={14} balance>制作人：Guoqing Frank Luo</Label>
            </View>
          </View>
          <Group>
            <Guide />
            <Row title="外观" value={`跟随系统 · ${theme}`} divider />
            <Row title="隐私" detail={Platform.OS === 'web'
              ? '头像和原片不上传。关键帧、骨架可选留在本机；发送关键帧给模型需逐次允许。'
              : '头像不上传。视频只保存标注和时间点，不保存原片。'} divider />
            <AppVersion />
          </Group>
        </>
      )}
    </View>
  )
}
