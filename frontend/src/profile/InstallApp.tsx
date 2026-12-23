import { useState, useSyncExternalStore } from 'react'
import { View } from 'react-native'
import { Label } from '../ui'
import { assetRoot, previewOnly } from '../ui/design'
import { Row } from '../ui/Sections'

type Choice = { outcome: 'accepted' | 'dismissed' }
type InstallPrompt = Event & { prompt(): Promise<Choice | void>; userChoice?: Promise<Choice> }

let build = ''
let standaloneMode: MediaQueryList | undefined
const hints = {
  准备中: '首次打开请保持联网。',
  已就绪: undefined,
  待更新: '关闭所有随挥窗口后重开。',
  暂不可用: '请用系统浏览器联网重试。',
}
let offline: keyof typeof hints = '准备中'
let deferred: InstallPrompt | undefined
let prompting = false
let done = false

function appWindow() {
  return !!build && (!!standaloneMode?.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone)
}
function available() {
  return !!build && !done && !appWindow()
}

const listeners = new Set<() => void>()
function subscribe(update: () => void) {
  listeners.add(update)
  return () => { listeners.delete(update) }
}
function refresh() {
  listeners.forEach(update => update())
}
function stopOffering() {
  deferred = undefined
  done = true
  refresh()
}

// Start at Web boot: the single-use browser prompt may arrive before “我的” is opened.
export function startWebApp() {
  const revision = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.dataset.revision
  if (!window.isSecureContext || previewOnly || !revision || !/^[a-f0-9]{20}$/.test(revision) ||
      document.querySelector('meta[name="afterswing-runtime"], meta[name="afterswing-launch"]')) return
  build = revision.slice(0, 8)
  standaloneMode = window.matchMedia?.('(display-mode: standalone)')
  window.addEventListener('beforeinstallprompt', event => {
    if (!available() || prompting || !('prompt' in event) || typeof event.prompt !== 'function') return
    event.preventDefault()
    deferred = event as InstallPrompt
  })
  window.addEventListener('appinstalled', stopOffering, { once: true })
  standaloneMode?.addEventListener?.('change', refresh)
  // Installed windows also need their own offline copy. Storage restrictions must not block the notebook.
  void prepareOffline(revision).catch(() => {
    offline = '暂不可用'
    refresh()
  })
}

async function prepareOffline(revision: string) {
  const script = new URL(`./sw.js?v=${revision}`, location.href)
  const registration = await navigator.serviceWorker.register(script, { scope: './', updateViaCache: 'none' })
  // A previous version may still control other tabs until those windows close.
  const worker = [registration.installing, registration.waiting, registration.active].find(w => w?.scriptURL === script.href)
  const update = () => {
    if (!worker || worker.state === 'redundant') offline = '暂不可用'
    else if (worker.state === 'activated') offline = '已就绪'
    else if (worker.state === 'installed' && registration.active) offline = '待更新'
    refresh()
  }
  worker?.addEventListener('statechange', update)
  update()
}

export function AppVersion() {
  return build ? <Row title="版本" value={build} divider /> : null
}

export function OfflineStatus() {
  const state = useSyncExternalStore(subscribe, () => offline, () => offline)
  const standalone = useSyncExternalStore(subscribe, appWindow, () => false)
  if (!build) return null
  return (
    <>
      <Row title="打开方式" value={standalone ? '独立窗口' : '浏览器'} divider />
      <Row title="离线记球" value={state} divider detail={hints[state]} />
    </>
  )
}

function instructions() {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (/MicroMessenger/i.test(ua))
    return `点微信右上角「…」，用${ios ? ' Safari ' : '手机浏览器'}打开，再到「我的」添加。`
  if (ios) return '在 Safari 打开此页，点「共享」→「添加到主屏幕」。若有「作为网页 App 打开」，请开启。'
  if (/Android/i.test(ua)) return '在 Chrome 菜单点「安装并创建快捷方式」→「安装」。其他浏览器可找「安装应用」或「添加到主屏幕」。'
  return '在浏览器地址栏或菜单里找「安装应用」。没有安装选项时，可以先收藏网页。'
}

export function InstallApp({ guestNotes }: { guestNotes: boolean }) {
  const [help, show] = useState('')
  const visible = useSyncExternalStore(subscribe, available, () => false)
  if (!visible) return null

  async function toggle() {
    if (prompting || !available()) return
    if (help) return show('')
    if (!deferred) return show(instructions())
    const event = deferred
    deferred = undefined
    prompting = true
    try {
      const choice = await event.prompt() ?? await event.userChoice
      if (choice?.outcome === 'accepted') stopOffering()
      else show('已取消安装。' + instructions())
    } catch {
      show('未能打开安装窗口。' + instructions())
    } finally {
      prompting = false
    }
  }

  return (
    <>
      <Row title="添加到主屏幕" divider
        icon={<img src={`${assetRoot}icons/app-icon-light.svg`} width={34} height={34} style={{ borderRadius: 10 }} alt="" />}
        detail={guestNotes ? '访客笔记可能不互通，请先到「存储」导出训练笔记。' : undefined}
        expanded={!!help} onPress={toggle} />
      {!!help && <View accessibilityLiveRegion="polite" style={{ paddingBottom: 14 }}><Label size={14}>{help}</Label></View>}
    </>
  )
}
