import { useEffect, useRef, useState, type ReactNode } from 'react'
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
import { assetRoot, previewOnly } from '../ui/design'
import { PersonalAvatar } from './PersonalAvatar'
import { AppVersion, InstallApp, OfflineStatus } from './InstallApp'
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

function GuideFilm() {
  const [failed, setFailed] = useState(false)
  const film = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    film.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  if (failed) return <Label muted size={14}>动画暂时无法播放，请看下面的文字指南。</Label>
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <video
        ref={film}
        aria-label="随挥笔记使用指南"
        src={`${assetRoot}guide/first-note.mp4`}
        poster={`${assetRoot}guide/first-note.png`}
        controls muted playsInline preload="none"
        style={{ width: '100%', maxWidth: 'clamp(224px, 38vh, 300px)', aspectRatio: '9 / 16', borderRadius: 14, scrollMarginBottom: 36 }}
        onError={() => setFailed(true)}
      />
      <Label muted size={14}>{previewOnly ? '正式版演示。临时体验刷新后清空。' : '30 秒 · 无声动画'}</Label>
    </View>
  )
}

function Guide() {
  const [guide, read] = useState(false)
  return (
    <>
      <Line title="第一次用随挥笔记" expanded={guide} detail={guide ? '收起' : '使用指南'} onPress={() => read(!guide)} />
      {guide && (
        <View style={[styles.stack, { paddingVertical: 14 }]}>
          {Platform.OS === 'web' && <GuideFilm />}
          <Label>
            在首页点「随手记」，写一句或点话筒。选「更多信息」补充时长、比分和练习组。保存后在首页「最近记录」里找回。
          </Label>
          <Label>点首页右上角的日期，回看之前的训练。</Label>
          <Label>在「我的 → 训练档案」里可以填目标和习惯。「对话中参考记忆」默认关闭，想让教练在本机查球记时再开。向模型共享摘要需要单独允许。</Label>
          {!previewOnly && <Label>隔天首页若出现「接着上次」，点问题就能带到教练对话里。可以改好再发送。</Label>}
          <Label>
            在「问教练」里选个练法，试过再记感受。同一练法有两天帮到你，就会出现在档案的「对你有帮助」里。想看示范，到「教练 → 技术」搜动作。
          </Label>
          <Label>在「随手记」里添加视频，暂停标记一拍。只保存文字和时间点，原片留在相册。</Label>
          {Platform.OS === 'web' && !previewOnly && <Label>换设备、换浏览器或清除网站数据前，先到「我的 → 存储」导出训练笔记。</Label>}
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
      <Row title="复制球友体验链接" detail="不含邀请码或个人记录。" divider onPress={copy} />
      {!!notice && <Text selectable style={{ color: c.accent, fontSize: 14, marginBottom: 12 }}>{notice}</Text>}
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
              hint="习惯、记忆与纠错"
              value={memory.enabled ? (memory.shared ? '已授权模型' : '记忆未共享') : '记忆未开启'}
              onPress={() => navigate('profile')}
            />
            {account}
            <Row title="连接" icon={<Link {...icon} />} hint="教练模型与训练记录" divider onPress={() => navigate('connections')} />
          </Group>
          <Group title="偏好与数据">
            <Row title="显示" icon={<Contrast {...icon} />} value={theme} hint="跟随系统" onPress={() => navigate('display')} />
            <Row title="存储" icon={<Rows {...icon} />} divider onPress={() => navigate('storage')} />
            <InstallApp guestNotes={owner === guest && props.sessions.length > 0} />
          </Group>
          <Group title="更多">
            {!previewOnly && coach}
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
            {!previewOnly && !connection.launched && Platform.OS === 'web' && location.protocol === 'https:' && <ShareLink invite={canInvite} />}
            {records}
            <Row title="运动手表" value="暂不支持直连" divider />
            {account}
          </Group>
          {previewOnly && <Label muted size={14}>体验模式不读取已保存的模型连接。</Label>}
        </>
      )}
      {page === 'display' && (
        <Group>
          <Row title="外观" value={theme} detail="跟随系统" />
        </Group>
      )}
      {page === 'storage' && (
        <>
          <Group>
            <Row title="训练记录" value={`${props.sessions.length} 条`} />
            {records}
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
              <Label muted size={14}>制作人: Guoqing Frank Luo</Label>
            </View>
          </View>
          <Group>
            <Guide />
            <Row title="隐私" detail={Platform.OS === 'web'
              ? '头像和原片不上传。关键帧、骨架可选留在本机；发送关键帧给模型需逐次允许。'
              : '头像不上传。视频只保存标注和时间点，不保存原片。'} />
            <AppVersion />
          </Group>
        </>
      )}
    </View>
  )
}
