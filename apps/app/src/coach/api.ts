import { lessons } from '../homeLessons.ts'
import { lessonFor, practiceFeedback, publicCards, shortlist, type Candidate } from './library.ts'
// Shared between the on-device coach and the private CLI. Credentials go only in headers.
export const google = 'https://generativelanguage.googleapis.com/v1beta'
export const defaultModel = 'gemini-3.8-flash'
export const localBase = 'http://127.0.0.1:8765/v1'
export const localModel = 'Qwen2.5-3B-Instruct'
export const testQuestion = '连接测试，请仅回答「已连接」，选项留空。'
export type Connection = {
  provider: 'gemini' | 'compatible' | 'local'
  base: string
  key: string
  model: string
  enabled: boolean
}
export type Message = { role: 'assistant' | 'user'; text: string; cardId?: string }
export type Answer = {
  text: string
  options: string[]
  cardId?: string
  hasPractice?: boolean
  backhandDrop?: true
  fallback?: true
  safety?: true
  acknowledged?: true
}
export type PublicSettings = Omit<Connection, 'key'>
export function settingsOf({ provider, base, model, enabled }: Connection): PublicSettings {
  return { provider, base, model, enabled }
}

class CoachError extends Error {}
export class CoachInputError extends CoachError {}
export class CoachTimeout extends CoachError {}
export function problem(e: unknown) {
  return e instanceof CoachError ? e.message : '无法保存或读取本机设置，请检查设备的存储权限。'
}
export function serviceBase(provider: Connection['provider'], value: string) {
  if (provider === 'gemini') return google
  if (provider === 'local') {
    // Never relax HTTPS for a remote, LAN or DNS-resolved destination.
    const local = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/v1(?:\/chat\/completions)?\/?$/.exec(value.trim())
    if (!local || +local[1] < 1024 || +local[1] > 65535)
      throw new CoachInputError('本机模型只接受 http://127.0.0.1:端口/v1，端口范围 1024–65535。')
    return `http://127.0.0.1:${local[1]}/v1`
  }
  if (provider !== 'compatible') throw new CoachInputError('请选择服务商。')
  try {
    const u = new URL(value.trim())
    if (u.protocol !== 'https:' || u.username || u.password || /[?#]/.test(value)) throw Error()
    return u.href.replace(/\/+$/, '').replace(/\/chat\/completions$/, '')
  } catch {
    throw new CoachInputError('请填写 HTTPS 接口地址，不含密钥、参数或账号。')
  }
}
export function modelId(value: string, provider: Connection['provider']) {
  const id = value.trim().replace(/^models\//, '')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.:/@-]{0,149}$/.test(id) || (provider === 'gemini' && id.includes('/')))
    throw new CoachInputError('请填写正确的模型 ID，或从列表中选择。')
  return id
}
export function credential(draft: Connection, previous?: Connection | null): Connection {
  const base = serviceBase(draft.provider, draft.base)
  const keep = previous?.provider === draft.provider && previous.base === base
  const key = draft.key.trim() || (keep ? previous.key : '')
  if (!key || /\s/.test(key) || key.length > 1024)
    throw new CoachInputError(
      draft.provider === 'local' ? '请粘贴本机服务的访问码。' : '请粘贴这个服务的 API 密钥，检查是否有多余空格。',
    )
  if (!keep && previous && key === previous.key)
    throw new CoachInputError('更换服务时请使用该服务自己的密钥或访问码。')
  if (
    base.includes(key) ||
    draft.model.includes(key) ||
    (previous && (base.includes(previous.key) || draft.model.includes(previous.key)))
  )
    throw new CoachInputError('请只在密钥输入框里填写密钥。')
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

// SSE frames and UTF-8 characters can be split at arbitrary byte boundaries.
async function streamReply(
  resp: Response, key: string, preview: Preview, signal: AbortSignal,
  compatible = false,
) {
  const reader = resp.body!.getReader()
  const decoder = new TextDecoder()
  let pending = '', result = '', shown = '', finished = false
  function consume(block: string) {
    const data = block.split(/\r?\n|\r/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart()).join('\n')
    if (!data) return
    if (data.trim() === '[DONE]') {
      finished = true
      return
    }
    const frame = JSON.parse(data)
    if (frame.error) throw Error()
    let delta = ''
    if (compatible) {
      if (!Array.isArray(frame.choices) || !frame.choices.length) throw Error()
      const choice = frame.choices[0]
      if (choice.finish_reason != null) {
        if (choice.finish_reason !== 'stop') throw Error()
        finished = true
      }
      const content = choice.delta?.content
      if (content != null && typeof content !== 'string') throw Error()
      delta = content ?? ''
    } else delta = geminiText(frame)
    result += delta
    if (result.length > 20000) throw Error()
    let text = partialText(result)
    const prefix = key.slice(0, 6)
    if (result.includes(key) || text.includes(prefix))
      throw new CoachError('服务返回了敏感内容，已停止显示。')
    // Don't preview a credential split over several events, even its first few bytes.
    for (let n = prefix.length - 1; n > 0; n--)
      if (text.endsWith(prefix.slice(0, n))) {
        text = text.slice(0, -n)
        break
      }
    if (text && text !== shown && text.length <= 2400) {
      shown = text
      preview(text)
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (signal.aborted) throw Error()
      pending += decoder.decode(done ? undefined : value, { stream: !done })
      // Normalize complete lines, keeping a trailing CR for the next read.
      const tail = !done && pending.endsWith('\r') ? '\r' : ''
      const complete = tail ? pending.slice(0, -1) : pending
      const blocks = complete.replace(/\r\n|\r/g, '\n').split('\n\n')
      pending = blocks.pop()! + tail
      if (pending.length > 131072) throw Error()
      for (const block of blocks) {
        consume(block)
        if (signal.aborted) throw Error()
        if (finished) break
      }
      if (finished) {
        await reader.cancel().catch(() => {})
        return result
      }
      if (done) {
        if (pending.trim()) throw Error()
        if (compatible && !finished) throw Error()
        return result
      }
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
  compatibleStream = false,
) {
  const base = serviceBase(c.provider, c.base)
  if (c.base !== base || !c.key) throw new CoachInputError('请重新连接教练服务。')
  if (signal?.aborted) throw new CoachError('已取消请求。')
  const control = new AbortController()
  const stop = () => control.abort()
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
    if (c.provider === 'local' && (response.status === 401 || response.status === 403))
      throw new CoachError('请检查本机访问码和允许连接的网页来源。')
    if (c.provider === 'local' && response.status === 429)
      throw new CoachError('本机模型正在回答其他问题，请稍后再试。')
    if (response.status === 401 || response.status === 403)
      throw new CoachError('密钥未通过验证，或没有这个模型的权限。')
    if (response.status === 429) throw new CoachError('请求过于频繁或额度不足，请检查配额后再试。')
    if (response.status === 404 || response.status === 400)
      throw new CoachError('请检查模型 ID、接口地址和密钥，或重新选择可用模型。')
    if (!response.ok) throw new CoachError('服务暂时不可用，请稍后再试。')
    if (preview && response.body && response.headers.get('content-type')?.includes('text/event-stream'))
      return await streamReply(response, c.key, onText, control.signal, compatibleStream)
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
    if (c.provider === 'local')
      throw new CoachError('无法连接本机模型，请检查服务是否启动、端口和允许连接的网页来源。')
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
      if (selected.backhandDrop) answer.backhandDrop = true
    }
    return answer
  } catch {
    throw new CoachError('模型未返回有效的教练回复，请重试或换一个模型。')
  }
}

export function safety(text: string): Answer | null {
  return /疼|痛|受伤|扭伤|肿胀|不适(?!合|用|应)|麻木|拉伤|伤了|pain|hurt|sore|injur|(?:^|[^a-z])aching(?![a-z])/i.test(text)
    ? {
        text: '先暂停让你不舒服的动作，别带痛试打。如果不适持续、加重或影响活动，请找医生或运动康复专业人员评估。',
        options: [],
        safety: true,
      }
    : null
}

export function unclearSecondServe(question: string) {
  return /二发.*出界/.test(question) && !/侧线|发球线|偏出|飞长/.test(question)
}

export function feedbackTip(question: string) {
  switch (practiceFeedback(question)) {
    case '有帮助': return '下次用相近的球速再试，看看这个感觉还在不在。'
    case '没帮助': return '这个练法先放下。刚才最不顺的是哪一步？'
    case '还不确定': return '不用急着下结论。下次只观察同一个变化。'
    case '没做': return '没关系，等有机会试过再聊感受。'
    case '纠正': return '先放下刚才的建议。能说说你实际看到的情况吗？'
  }
}

// Smaller models work better with one public drill and the actual conversation roles.
function localPrompt(question: string, card?: Candidate) {
  if (unclearSecondServe(question))
    return '你是网球教练。二发出界的方向还不清楚，先问落点。只返回这个JSON：{"text":"二发出界时，球通常落在哪里？","options":["过了发球线","偏出侧线","还不确定"]}'
  const role = '你是球场边的网球教练。你只能读到本次对话的文字。没有录像或档案。按球友最新纠正回答，不诊断动作原因。只输出中文 JSON 对象。'
  if (!card) {
    const tip = feedbackTip(question)
    return role + (tip
      ? '\n在 text 中简短回应反馈，不重复上条建议，不做效果判断。参考：' + tip
      : '\ntext 字段中简短回答，不确定时只问一个问题。')
  }
  const topic = card.practice && lessonFor(card.id)
  const tip = topic ? lessons[topic].instruction : card.localCue || card.cue
  return '你是球场边的网球教练，只输出中文 JSON。请用下方教练原话回答球友。' +
    '第一项 text 尽量照原话，保留动作和观察点，不额外补充，不追问。' +
    '第二项 cardId 必须是 "' + card.id + '"。\n教练原话：「' + tip + '」'
}

export async function askModel(
  c: Connection,
  history: Message[],
  question: string,
  signal?: AbortSignal,
  cards: Candidate[] = [],
  preview?: Preview,
): Promise<Answer> {
  if (signal?.aborted) throw new CoachError('已取消请求。')
  if (!c.enabled) throw new CoachInputError('已切换至本地教练。')
  const model = modelId(c.model, c.provider)
  if (!c.key || model.includes(c.key)) throw new CoachInputError('请核对模型 ID 和密钥。')
  const local = c.provider === 'local'
  const selected = local && unclearSecondServe(question) ? [] : cards.slice(0, local ? 1 : 3)
  const candidates = selected.map(({ id, name, cue, symptom, practice }) => ({
    id, name, cue, symptom, practice,
  }))
  const recent = history
    .slice(-6)
    // Don't let a stale suggestion override a new drill or the user's correction.
    .filter((m) => !local || m.role !== 'assistant' || !m.cardId || m.cardId === selected[0]?.id)
    .map(({ role, text }) => ({ role, text: text.slice(0, 2400) }))
  const input = JSON.stringify({
    recent,
    question: question.slice(0, 2400),
    cards: candidates.length ? candidates : undefined,
  })
  if (question.includes(c.key) || input.includes(c.key))
    throw new CoachInputError('消息中包含当前密钥，请删除后重试。')
  const safe = safety(question)
  if (safe) return safe
  const original = history.at(-2), last = history.at(-1)
  const text = local && feedbackTip(question)
  if (text && original?.role === 'user' && last?.role === 'assistant' && last.cardId) {
    // A correction applies to any verified suggestion, but an outcome requires a drill.
    const [card] = shortlist(publicCards, history.slice(-8, -2), original.text)
    if (card?.id === last.cardId && (card.practice || practiceFeedback(question) === '纠正'))
      return { text, options: [], acknowledged: true }
  }
  function answer(value: unknown) {
    const result = parseAnswer(value, selected)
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
      messages: local
        ? [
            { role: 'system', content: localPrompt(question, selected[0]) },
            ...recent.map(({ role, text }) => ({ role, content: text })),
            { role: 'user', content: question.slice(0, 2400) },
          ]
        : [
            { role: 'system', content: prompt },
            { role: 'user', content: input },
          ],
      response_format: { type: 'json_object' },
      stream: !!preview,
    },
    signal,
    preview,
    true,
  )
  if (typeof r === 'string') return answer(r)
  const choice = r?.choices?.[0]
  if (choice?.finish_reason != null && choice.finish_reason !== 'stop')
    throw new CoachError('回复中断，请再试一次。')
  return answer(choice?.message?.content)
}
