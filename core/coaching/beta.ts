import type { Connection } from './api.ts'

// This is a build setting, never a value from a link, the invite, or the saved connection.
export function coachOrigin(value: string | undefined, allowLoopback = false) {
  if (!value) return ''
  try {
    const { origin, protocol } = new URL(value)
    if (value !== origin && value !== origin + '/') return ''
    if (protocol === 'https:') return origin
    if (allowLoopback && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) return origin
  } catch {
    // An unavailable build setting must not enable the invitation UI.
  }
  return ''
}

export const betaBase = coachOrigin(
  process.env.EXPO_PUBLIC_COACH_BETA_URL,
  typeof location !== 'undefined' && /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(location.origin),
)
export class BetaError extends Error {
  action?: 'invite' | 'wait'
  constructor(message: string, action?: BetaError['action']) {
    super(message)
    this.action = action
  }
}

const invalid = '邀请码无效、已使用或已过期。'
const expired = '内测资格已失效，请在「切换模型」更换邀请码。'
const unavailable = '云端 Qwen 暂时不可用。'
const token = /^[\w-]{43}$/

export function checkBeta(c: Connection, denied = false) {
  if (c.provider !== 'beta' || !betaBase || c.base !== betaBase)
    throw new BetaError('内测服务已变更，请重新连接。', 'invite')
  if (denied || typeof c.key !== 'string' || !token.test(c.key) ||
      !c.expiresAt || !Number.isSafeInteger(c.expiresAt) || c.expiresAt <= Date.now())
    throw new BetaError(expired, 'invite')
}

export async function betaFailure(response: Response, joining = false) {
  if (response.status === 401) return joining ? new BetaError(invalid) : new BetaError(expired, 'invite')
  if (response.status === 409) return new BetaError('云端模型已更换，请重新加入内测。', 'invite')
  if (response.status === 429) {
    const body = await response.json().catch(() => null)
    if (body?.error !== 'quota') return new BetaError('请求较多，请稍后再试。')
    const reset = new Date()
    reset.setUTCHours(24, 0, 0, 0)
    const time = reset.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    return new BetaError(`今天的内测额度已用完，${time} 恢复。`, 'wait')
  }
  return new BetaError(response.status === 503 ? '云端 Qwen 正忙，请稍后再试。' : unavailable)
}

// Joining never sends a prior credential, profile, test prompt or conversation.
async function membership(signal: AbortSignal | undefined, data: { code: string } | { session: Connection }) {
  const joining = 'code' in data
  if (!betaBase) throw new BetaError('当前版本未开放内测。')
  if (!joining) checkBeta(data.session)
  const control = new AbortController()
  const stop = () => control.abort()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  const timer = setTimeout(stop, joining ? 12000 : 3000)
  try {
    const response = await fetch(betaBase + (joining ? '/v1/redeem' : '/v1/logout'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(!joining && { Authorization: 'Bearer ' + data.session.key }),
      },
      redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      body: JSON.stringify(joining ? data : {}), signal: control.signal,
    })
    if (!joining && (response.status === 401 || response.status === 204)) return
    if (!response.ok) throw await betaFailure(response, joining)
    return await response.json()
  } catch (e) {
    if (signal?.aborted) throw new BetaError('已取消请求。')
    if (e instanceof BetaError) throw e
    throw new BetaError(joining ? '未收到兑换结果。若重试时提示已使用，请联系邀请人。' : unavailable)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

export async function redeemInvite(code: string, signal?: AbortSignal): Promise<Connection> {
  if (code.length > 64 || !/^AS[A-HJ-NP-Z2-9]{20}$/i.test(code.replace(/[- \t\r\n]/g, '')))
    throw new BetaError(invalid)
  const result = await membership(signal, { code })
  if (!result || typeof result.token !== 'string' || !token.test(result.token) ||
      !Number.isSafeInteger(result.expiresAt) || result.expiresAt <= Date.now() ||
      typeof result.model !== 'string' || !/^qwen[a-z0-9.-]{1,70}$/.test(result.model))
    throw new BetaError(unavailable)
  return {
    provider: 'beta', base: betaBase, key: result.token, model: result.model,
    enabled: true, expiresAt: result.expiresAt,
  }
}

export async function leaveBeta(c: Connection, signal?: AbortSignal) {
  if (c.expiresAt && c.expiresAt <= Date.now()) return
  await membership(signal, { session: c })
}
