import { createServer } from 'node:http'
import { askModel, safety } from '../../core/coaching/api.ts'
import { coachOrigin } from '../../core/coaching/beta.ts'
import { cardContext, publicCandidate, publicCards } from '../../core/coaching/library.ts'
import { playFrequencies } from '../../core/feedback/context.mjs'
import { openAccess } from './access.mjs'

// One process, one persistent volume. Only the TLS ingress should be publicly reachable.
export function configuration(env) {
  const origin = coachOrigin(env.COACH_ORIGIN, true)
  if (!origin) throw Error('COACH_ORIGIN 必须是一个明确的 HTTPS 网页来源（调试可用本机回环）。')
  const base = env.DASHSCOPE_BASE_URL?.replace(/\/$/, '')
  if (!/^https:\/\/(?:dashscope(?:-intl|-us)?|cn-hongkong\.dashscope|[a-z0-9-]+\.[a-z0-9-]+\.maas)\.aliyuncs\.com\/compatible-mode\/v1$/.test(base))
    throw Error('请使用百炼控制台提供的兼容模式 HTTPS 基础地址。')
  const key = env.DASHSCOPE_API_KEY
  if (!key || !/^[!-~]{16,256}$/.test(key)) throw Error('请在服务端配置 DASHSCOPE_API_KEY。')
  const model = env.COACH_MODEL ?? 'qwen3.7-flash'
  if (!['qwen3.7-flash', 'qwen3.7-flash-2026-07-15', 'qwen3.8-flash'].includes(model))
    throw Error('请使用支持非思考 JSON 输出的内测白名单模型。')
  function limit(name, fallback, min = 0, max = 1_000_000) {
    const value = env[name] ?? String(fallback)
    if (!/^\d+$/.test(value) || +value < min || +value > max) throw Error(`请核对 ${name}。`)
    return Number(value)
  }
  return {
    origin,
    port: limit('COACH_PORT', 8787, 1024, 65535),
    concurrency: limit('COACH_CONCURRENCY', 4, 1, 32),
    limits: {
      perMinute: limit('COACH_PER_MINUTE', 6),
      perDay: limit('COACH_PER_DAY', 30),
      totalPerDay: limit('COACH_TOTAL_PER_DAY', 300),
    },
    qwen: { provider: 'compatible', enabled: true, base, key, model },
  }
}

const catalog = new Map(publicCards.map((card) => [card.id, card]))
const only = (obj, keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).every((key) => keys.includes(key))
const text = (s, n) => typeof s === 'string' && !!s.trim() && Array.from(s).length <= n
const lists = ['helpful', 'corrected', 'ineffective']
function isSummary(m) {
  return only(m, ['goal', 'hand', 'backhand', 'frequency', ...lists]) &&
    (m.goal === undefined || text(m.goal, 72)) &&
    (m.hand === undefined || ['左手', '右手'].includes(m.hand)) &&
    (m.backhand === undefined || ['单反', '双反'].includes(m.backhand)) &&
    (m.frequency === undefined || playFrequencies.includes(m.frequency)) &&
    lists.every((k) => m[k] === undefined ||
      (Array.isArray(m[k]) && m[k].length <= 3 && m[k].every((s) => text(s, 60))))
}

function isTurn(data) {
  if (!only(data, ['question', 'recent', 'cardIds', 'stream', 'expectedModel', 'memory'])) return false
  const { question, recent, cardIds, stream, memory } = data
  return text(question, 2400) && !safety(question) && typeof stream === 'boolean' &&
    Array.isArray(recent) && recent.length <= 6 && recent.every((m) =>
      only(m, ['role', 'text']) && ['user', 'assistant'].includes(m.role) && text(m.text, 2400)) &&
    Array.isArray(cardIds) && cardIds.length <= 3 && new Set(cardIds).size === cardIds.length &&
    cardIds.every((id) => catalog.has(id)) && (memory === undefined || isSummary(memory))
}

async function readBody(req, max) {
  if (Number(req.headers['content-length']) > max) return undefined
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > max) return undefined
    chunks.push(chunk)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  } catch {
    return null
  }
}

const frame = (data) => `data: ${JSON.stringify(data)}\n\n`
const paths = ['/v1/redeem', '/v1/coach', '/v1/logout']

export function coachServer({ origin, limits, concurrency, qwen }, access) {
  const running = new Map()
  let minute, attempts
  return createServer({ requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 8192 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Vary', 'Origin')
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    function fail(status, error) {
      if (res.destroyed) return
      if (res.headersSent) return res.end(frame({ error }))
      json(status, { error })
    }
    try {
      // Native clients need no CORS headers. A browser must match the single configured origin.
      if (req.headers.origin !== undefined) {
        if (req.headers.origin !== origin) return fail(403, 'origin')
        res.setHeader('Access-Control-Allow-Origin', origin)
      }
      if (req.method === 'GET' && req.url === '/healthz') return res.writeHead(204).end()
      if (!paths.includes(req.url)) return fail(404, 'not_found')
      if (req.method === 'OPTIONS') {
        if (!req.headers.origin || req.headers['access-control-request-method'] !== 'POST') return fail(403, 'origin')
        return res.writeHead(204, {
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '600',
        }).end()
      }
      if (req.method !== 'POST') return fail(405, 'method')
      if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']))
        return fail(415, 'content_type')
      const redeem = req.url === '/v1/redeem'
      const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization)?.[1]
      if (!redeem && !token) return fail(401, 'unauthorized')
      if (redeem) {
        const now = Math.floor(Date.now() / 60000)
        if (now !== minute) { minute = now; attempts = 0 }
        if (++attempts > 30) return fail(429, 'rate')
      }
      const data = await readBody(req, req.url === '/v1/coach' ? 65536 : 512)
      if (res.destroyed) return
      if (data === undefined) {
        res.setHeader('Connection', 'close')
        req.resume()
        return fail(413, 'size')
      }
      if (redeem) {
        if (!only(data, ['code']) || req.headers.authorization) return fail(400, 'input')
        const session = access.redeem(data.code)
        if (!session) return fail(401, 'unauthorized')
        return json(200, { ...session, model: qwen.model })
      }
      if (req.url === '/v1/logout') {
        if (!only(data, [])) return fail(400, 'input')
        access.logout(token)
        running.get(token)?.abort()
        return res.writeHead(204).end()
      }
      if (!isTurn(data) || JSON.stringify(data).includes(token)) return fail(400, 'input')
      // Consent was granted for this deployment and model, not a future replacement.
      if (data.expectedModel !== qwen.model) return fail(409, 'model_changed')
      if (running.size >= concurrency || running.has(token)) return fail(503, 'busy')
      const result = access.reserve(token, limits)
      if (result !== 'ok') return fail(result === 'unauthorized' ? 401 : 429, result)

      const { question, recent, cardIds, memory, stream } = data
      const { input, single } = cardContext(recent, question, memory?.backhand, memory?.goal)
      const cards = cardIds.map((id) => publicCandidate(catalog.get(id), input, memory?.hand, single))
      const controller = new AbortController()
      running.set(token, controller)
      res.once('close', () => controller.abort())
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)])
      let shown = ''
      function preview(value) {
        if (signal.aborted || !value.startsWith(shown) || shown === value) return
        if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' })
        res.write(frame({ delta: value.slice(shown.length) }))
        shown = value
      }
      try {
        const answer = await askModel(qwen, recent, question, signal, cards, stream ? preview : undefined,
          memory, { maxTokens: 512 })
        signal.throwIfAborted()
        if (res.headersSent) res.end(frame({ answer }))
        else json(200, { answer })
      } catch {
        // No upstream error text, provider headers or partial JSON crosses this boundary.
        fail(502, 'unavailable')
      } finally {
        running.delete(token)
      }
    } catch {
      fail(503, 'unavailable')
    }
  })
}

if (import.meta.main) {
  process.umask(0o077)
  const config = configuration(process.env)
  if (process.env.COACH_DB === ':memory:') throw Error('请使用持久化的私有 COACH_DB。')
  const access = openAccess()
  const server = coachServer(config, access)
  server.once('close', () => access.close())
  server.listen(config.port, '127.0.0.1', () => console.log(`随挥内测服务：127.0.0.1:${config.port}`))
}
