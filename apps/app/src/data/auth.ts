import { Platform } from 'react-native'
import * as Linking from 'expo-linking'
import { supabase } from './supabase'

function authRedirectUrl() {
  // Web must return to the origin that is actually serving AfterSwing.
  // Native builds use the app scheme declared in app.json.
  if (Platform.OS === 'web' && typeof location !== 'undefined') {
    return `${location.origin}/`
  }
  return Linking.createURL('/')
}

export async function sendLoginCode(email: string) {
  if (!supabase) throw Error('云同步尚未配置')
  const address = email.trim()
  if (!address) throw Error('请输入邮箱')
  const { error } = await supabase.auth.signInWithOtp({
    email: address,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: authRedirectUrl(),
    },
  })
  if (error) throw error
}

export async function verifyLoginCode(email: string, token: string) {
  if (!supabase) throw Error('云同步尚未配置')
  const address = email.trim()
  const code = token.trim()
  if (!address) throw Error('请输入邮箱')
  if (!/^\d{6}$/.test(code)) throw Error('请输入邮件中的 6 位验证码')
  const { data, error } = await supabase.auth.verifyOtp({
    email: address,
    token: code,
    type: 'email',
  })
  if (error) throw error
  if (!data.session) throw Error('登录验证成功，但没有获得会话')
  return data.session
}

// Email clients and corporate security scanners may prefetch one-click Magic Links.
// A typed OTP avoids consuming the credential until the user explicitly submits it.
export const loginCodeLength = 6

export async function signOut() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
