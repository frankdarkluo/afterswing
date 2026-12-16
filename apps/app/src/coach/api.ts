import type { Candidate } from './library.ts'
// Shared between the on-device coach and the private CLI. Credentials go only in headers.
export const google = 'https://generativelanguage.googleapis.com/v1beta'
export const defaultModel = 'gemini-3.8-flash'
export const testQuestion = '连接测试，请仅回答「已连接」，选项留空。'
export type Connection = {
  provider: 'gemini' | 'compatible'
  base: string
  key: string
  model: string
  enabled: boolean
}
export type Message = { role: 'assistant' | 'user'; text: string }
export type Answer = { text: string; options: string[]; cardId?: string; hasPractice?: boolean }
export type PublicSettings = Omit<Connection, 'key'>
export function settingsOf({ provider, base, model, enabled }: Connection): PublicSettings {
  return { provider, base, model, enabled }
}

class CoachError extends Error {}
export class CoachTimeout extends CoachError {}
export function problem(e: unknown) {
  return e instanceof CoachError ? e.message : '无法保存或读取本机设置，请检查设备的存储权限。'
}
export function serviceBase(provider: Connection['provider'], value: string) {
  if (provider === 'gemini') return google
  if (provider !== 'compatible') throw new CoachError('请选择服务商。')
  try {
    const u = new URL(value.trim())
    if (u.protocol !== 'https:' || u.username || u.password || /[?#]/.test(value)) throw Error()
    return u.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  } catch {
    throw new CoachError('请填写 HTTPS 接口地址，不含密钥、参数或账号。')
  }
}
export function modelId(value: string, provider: Connection['provider']) {
  const id = value.trim().replace(/^models\//, '')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:/@-]{0,149}$/.test(id) || (provider === 'gemini' && id.includes('/')))
    throw new CoachError('请填写服务商提供的模型 ID，或从列表中选择。')
  return id
}
export function credential(draft: Connection, previous?: Connection | null): Connection {
  const base = serviceBase(draft.provider, draft.base)
  const keep = previous?.provider === draft.provider && previous.base === base
  const key = draft.key.trim() || (keep ? previous.key : '')
  if (!key || /\s/.test(key) || key.length > 1024)
    throw new CoachError('请粘贴这个服务的 API 密钥，检查是否有多余空格。')
  if (!keep && previous && key === previous.key)
    throw new CoachError('更换服务地址时请使用新服务签发的密钥。')
  if (
    base.includes(key) ||
    draft.model.includes(key) ||
    (previous && (base.includes(previous.key) || draft.model.includes(previous.key)))
  )
    throw new CoachError('请只在密钥输入框里填写密钥。')
  return { ...draft, key, base }
}

type Preview = (text: string) => void
// Only surface the first string in the JSON envelope. A split escape sequence
// waits for the next delta. No buttons or links are created from partial data.
function partialText(json: string) {
  const match = /(?:^\s*\{|,)\s*"text"\s*:\s*"((?:[^"\\]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*)/.exec(json)
  if (!match) return ''
  try {
    return JSON.parse('"' + match[1] + '"') as string
  } catch {
    return ''
  }
}

function geminiText(
  frame: { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null,
) {
  const parts = frame?.candidates?.[0]?.content?.parts
  return Array.isArray(parts)
    ? parts
        .filter((p) => !p?.thought)
        .map((p) => p.text)
        .join('')
    : ''
}

async function streamReply(resp: Response, key: string, preview: Preview, signal: AbortSignal) {
  const reader = resp.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = '',
    result = '',
    shown = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (signal.aborted) throw Error()
      buffer += decoder.decode(value, { stream: !done }) + (done ? '\n\n' : '')
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop()!
      if (buffer.length > 131072) throw Error()
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n')
        if (!data || data === '[DONE]') continue
        const frame = JSON.parse(data)
        if (frame.error) throw Error()
        result += geminiText(frame)
        if (result.length > 20000) throw Error()
      }
      const text = partialText(result)
      if (result.includes(key) || text.includes(key)) throw new CoachError('服务返回了敏感内容，已停止显示。')
      if (text && text !== shown && text.length <= 2400 && !text.includes(key.slice(0, 6))) {
        shown = text
        preview(text)
      }
      if (done) return result
    }
  } catch (e) {
    await reader.cancel().catch(() => {})
    if (e instanceof CoachError || signal.aborted) throw e
    throw new CoachError('回复中断，请再试一次。')
  }
}

async function request(
  c: Connection,
  route: string,
  payload?: object,
  signal?: AbortSignal,
  preview?: Preview,
) {
  const base = serviceBase(c.provider, c.base)
  if (c.base !== base || !c.key) throw new CoachError('请重新连接教练服务。')
  const control = new AbortController()
  const stop = () => control.abort()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  // A slow first token and a stalled stream are different failures.
  let streaming = false
  let timer = setTimeout(stop, payload ? 45000 : 25000)
  function onText(text: string) {
    streaming = true
    clearTimeout(timer)
    timer = setTimeout(stop, 20000)
    preview?.(text)
  }
  try {
    const headers: Record<string, string> =
      c.provider === 'gemini' ? { 'x-goog-api-key': c.key } : { Authorization: 'Bearer ' + c.key }
    if (payload) headers['Content-Type'] = 'application/json'
    const response = await fetch(base + route, {
      method: payload ? 'POST' : 'GET',
      headers,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: control.signal,
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (response.status === 401 || response.status === 403)
      throw new CoachError('密钥未通过验证，或没有这个模型的权限。')
    if (response.status === 429) throw new CoachError('请求过于频繁或额度不足，请检查配额后再试。')
    if (response.status === 404 || response.status === 400)
      throw new CoachError('请检查模型 ID、接口地址和密钥，或重新选择可用模型。')
    if (!response.ok) throw new CoachError('服务暂时不可用，请稍后再试。')
    if (preview && response.body && response.headers.get('content-type')?.includes('text/event-stream'))
      return await streamReply(response, c.key, onText, control.signal)
    const raw = await response.text()
    if (raw.includes(c.key)) throw new CoachError('服务返回了敏感内容，已停止显示。')
    if (control.signal.aborted) throw Error()
    try {
      return JSON.parse(raw)
    } catch {
      throw new CoachError('响应格式不正确，请核对接口地址。')
    }
  } catch (e) {
    if (signal?.aborted) throw new CoachError('已取消请求。')
    if (control.signal.aborted)
      throw new CoachTimeout(streaming ? '回复中断，20 秒没有新内容。' : '等待服务回复超时，请稍后重试。')
    if (e instanceof CoachError) throw e
    throw new CoachError('无法连接，请检查网络，以及服务商是否允许从浏览器访问。')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

export async function availableModels(c: Connection, signal?: AbortSignal) {
  const gem = c.provider === 'gemini'
  const models = new Set<string>()
  let page = ''
  for (let i = 0; i < 5; i++) {
    const reply = await request(
      c,
      gem ? '/models?pageSize=1000' + (page ? '&pageToken=' + encodeURIComponent(page) : '') : '/models',
      undefined,
      signal,
    )
    const rows = gem ? reply?.models : reply?.data
    if (!Array.isArray(rows)) break
    for (const row of rows) {
      if (
        gem &&
        (!row?.supportedGenerationMethods?.includes('generateContent') ||
          !/^models\/gemini-/i.test(row.name) ||
          /image|audio|tts|robotics|computer-use/i.test(row.name))
      )
        continue
      try {
        const id = modelId(gem ? row.name : row.id, c.provider)
        if (!id.includes(c.key)) models.add(id)
      } catch {
        /* Ignore unsupported identifiers. */
      }
    }
    page = reply?.nextPageToken
    if (!gem || !page || typeof page !== 'string' || page.length > 2048 || page.includes(c.key)) break
  }
  if (!models.size) throw new CoachError('没有读到可用模型，试试手动填写模型 ID。')
  const rank = (s: string) =>
    s === defaultModel ? -1 : /flash/i.test(s) ? (/preview|experimental|exp-|latest/i.test(s) ? 1 : 0) : 2
  return [...models].sort((a, b) => rank(a) - rank(b))
}

const prompt =
  '你是随挥笔记的网球教练。只返回 JSON，按顺序输出 {"text":"给球友的话","options":[],"cardId":null}。用日常中文，回应眼前的困惑，单凭结果不推断原因。二发出界方向不明时，先问过了发球线还是偏出侧线。不同答案会改变建议时才追问一个问题，给 2–3 个简短选项并停下，cardId 留空。信息够了就直接回答，options 留空。优先用用户最新纠正。仅从提供的 cards 选一张最贴合的卡，cardId 填其 id。无关或不确定就填 null。技术卡只作参考，不可当成诊断。用一个画面讲清一个动作和一个可观察的变化，尽量在 90 字内。若卡片有 practice，界面会显示它，避免重复或另给练法。否则可补一个小练习。不编造录像、档案、保存结果、链接或卡号。疼痛受伤建议暂停并视情况就医，不诊断、不带痛试练。'

export function parseAnswer(value: unknown, cards: Candidate[] = []): Answer {
  try {
    if (typeof value !== 'string') throw Error()
    const r = JSON.parse(value.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
    const options = r.options ?? []
    if (
      typeof r.text !== 'string' ||
      !r.text.trim() ||
      r.text.length > 2400 ||
      !Array.isArray(options) ||
      options.length > 3 ||
      options.some((x) => typeof x !== 'string' || !x.trim() || x.length > 80)
    )
      throw Error()
    const answer: Answer = {
      text: r.text.trim(),
      options: [...new Set<string>(options.map((x) => x.trim()))],
    }
    const selected = cards.find((card) => card.id === r.cardId)
    if (selected && !options.length && !safety(answer.text)) {
      answer.cardId = selected.id
      answer.hasPractice = !!selected.practice
    }
    return answer
  } catch {
    throw new CoachError('模型未返回有效的教练回复，请重试或换一个模型。')
  }
}

export function safety(text: string): Answer | null {
  return /疼|痛|受伤|扭伤|肿胀|不适(?!合|用|应)|麻木|拉伤|伤了|pain|hurt|sore|injur|aching/i.test(text)
    ? {
        text: '先暂停让你不舒服的动作，别带痛试打。如果不适持续、加重或影响活动，请找医生或运动康复专业人员评估。',
        options: [],
      }
    : null
}

export async function askModel(
  c: Connection,
  history: Message[],
  question: string,
  signal?: AbortSignal,
  cards: Candidate[] = [],
  preview?: Preview,
): Promise<Answer> {
  const safe = safety(question)
  if (safe) return safe
  if (!c.enabled) throw new CoachError('已切换至本地教练。')
  const model = modelId(c.model, c.provider)
  if (model.includes(c.key)) throw new CoachError('请核对模型 ID。')
  const input = JSON.stringify({
    recent: history.slice(-6).map(({ role, text }) => ({ role, text: text.slice(0, 2400) })),
    question: question.slice(0, 2400),
    cards: cards.length ? cards : undefined,
  })
  if (input.includes(c.key)) throw new CoachError('消息中包含当前密钥，请删除后重试。')
  function answer(value: unknown) {
    const result = parseAnswer(value, cards)
    if ([result.text, ...result.options].some((s) => s.includes(c.key)))
      throw new CoachError('服务返回了敏感内容，已停止显示。')
    return result
  }
  if (c.provider === 'gemini') {
    const r = await request(
      c,
      '/models/' + model + (preview ? ':streamGenerateContent?alt=sse' : ':generateContent'),
      {
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(model === defaultModel ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}),
        },
      },
      signal,
      preview,
    )
    return answer(preview && typeof r === 'string' ? r : geminiText(r))
  }
  const r = await request(
    c,
    '/chat/completions',
    {
      model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: input },
      ],
      response_format: { type: 'json_object' },
      stream: false,
    },
    signal,
  )
  return answer(r?.choices?.[0]?.message?.content)
}
