import { useEffect, useRef, useState } from 'react'
import { Platform, Pressable } from 'react-native'
import Mic from 'lucide-react-native/icons/mic'
import Square from 'lucide-react-native/icons/square'
import { Button, Label, useColors } from './index'

type Recognition = {
  lang: string
  start(): void
  stop(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: () => void
  onend: () => void
}
type SpeechBrowser = {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

export function Dictation({
  append,
  compact = false,
  onNotice,
  focusKeyboard,
}: {
  append: (text: string) => void
  compact?: boolean
  onNotice?: (message: string) => void
  focusKeyboard?: () => void
}) {
  const c = useColors()
  const current = useRef<Recognition | null>(null)
  const accept = useRef(append)
  accept.current = append
  const [listening, listen] = useState(false)
  const [message, setMessage] = useState('')
  const tell = onNotice ?? setMessage
  useEffect(
    () => () => {
      const voice = current.current
      current.current = null
      voice?.abort()
    },
    [],
  )
  function dictate() {
    const browser = Platform.OS === 'web' ? window as SpeechBrowser : undefined
    const Speech = browser?.SpeechRecognition || browser?.webkitSpeechRecognition
    if (!Speech) {
      focusKeyboard?.()
      return tell(focusKeyboard ? '请使用键盘的语音输入。' : '请点输入框，使用手机键盘的语音输入。')
    }
    if (current.current) return current.current.stop()
    if (!window.confirm('浏览器可能将这段语音发送到识别服务。继续录音？')) return
    tell('')
    try {
      const voice = new Speech()
      current.current = voice
      voice.lang = 'zh-CN'
      voice.onresult = (e) => {
        if (current.current === voice) accept.current(e.results[0][0].transcript)
      }
      voice.onerror = () => {
        if (current.current === voice) {
          current.current = null
          listen(false)
          tell('未能识别，可以用键盘继续输入。')
        }
      }
      voice.onend = () => {
        if (current.current === voice) {
          current.current = null
          listen(false)
        }
      }
      listen(true)
      voice.start()
    } catch {
      current.current = null
      listen(false)
      tell('无法启动语音，请使用键盘输入。')
    }
  }
  return (
    <>
      {compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? '停止录音' : '语音输入'}
          onPress={dictate}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: listening || pressed ? c.soft : 'transparent',
          })}
        >
          {listening ? (
            <Square size={18} fill={c.accent} color={c.accent} />
          ) : (
            <Mic size={21} color={c.accent} />
          )}
        </Pressable>
      ) : (
        <Button title={listening ? '停止录音' : '语音输入'} onPress={dictate} />
      )}
      {!!message && (
        <Label size={14} muted>
          {message}
        </Label>
      )}
    </>
  )
}
