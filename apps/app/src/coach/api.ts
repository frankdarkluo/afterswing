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
export type Answer = { text: string; options: string[] }
export type PublicSettings = Omit<Connection, 'key'>
export function settingsOf({ provider, base, model, enabled }: Connection): PublicSettings {
  return { provider, base, model, enabled }
}

class CoachError extends Error {}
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

async function request(c: Connection, route: string, payload?: object, signal?: AbortSignal) {
  const base = serviceBase(c.provider, c.base)
  if (c.base !== base || !c.key) throw new CoachError('请重新连接教练服务。')
  const control = new AbortController()
  const stop = () => control.abort()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  const timer = setTimeout(stop, 25000)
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
    const raw = await response.text()
    if (raw.includes(c.key)) throw new CoachError('服务返回了敏感内容，已停止显示。')
    if (control.signal.aborted) throw Error()
    try {
      return JSON.parse(raw)
    } catch {
      throw new CoachError('响应格式不正确，请核对接口地址。')
    }
  } catch (e) {
    if (e instanceof CoachError) throw e
    throw new CoachError(
      control.signal.aborted
        ? '请求已取消或超时。'
        : '无法连接，请检查网络，以及服务商是否允许从浏览器访问。',
    )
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
  '你是随挥笔记的网球教练，用球友的语言简洁回答。区分来球、意图、主观感受和推测。只在不同答案会改变建议时，问一个有用的问题，提供 2 到 3 个简短可点的选项并停下，允许用户自己补充。信息足够时直接解释或给一个画面、一个可行的小练习和一个观察点，选项留空。打分时优先熟悉的战术。用户纠正就修正。一次奏效不能证明原因。不要编造录像观察、档案或保存结果。疼痛或受伤时建议暂停相关动作并视情况专业评估，不诊断或带痛试练。只返回 JSON 对象 {"text":"回复或一个问题","options":["选项一","选项二"]}。'

export function parseAnswer(value: unknown): Answer {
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
    return { text: r.text.trim(), options: [...new Set<string>(options.map((x) => x.trim()))] }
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
): Promise<Answer> {
  const safe = safety(question)
  if (safe) return safe
  if (!c.enabled) throw new CoachError('已切换至本地教练。')
  const model = modelId(c.model, c.provider)
  if (model.includes(c.key)) throw new CoachError('请核对模型 ID。')
  const input = JSON.stringify({
    recent: history.slice(-6).map(({ role, text }) => ({ role, text: text.slice(0, 2400) })),
    question: question.slice(0, 2400),
  })
  if (input.includes(c.key)) throw new CoachError('消息中包含当前密钥，请删除后重试。')
  function answer(value: unknown) {
    const result = parseAnswer(value)
    if ([result.text, ...result.options].some((s) => s.includes(c.key)))
      throw new CoachError('服务返回了敏感内容，已停止显示。')
    return result
  }
  if (c.provider === 'gemini') {
    const r = await request(
      c,
      '/models/' + model + ':generateContent',
      {
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { responseMimeType: 'application/json' },
      },
      signal,
    )
    const parts = r?.candidates?.[0]?.content?.parts
    return answer(
      Array.isArray(parts)
        ? parts
            .filter((x) => !x?.thought)
            .map((x) => x.text)
            .join('')
        : null,
    )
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
