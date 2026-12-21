// Paired, prompt-only experiment. Never read the app, send a diary, or score a fallback as inference.
import { lstatSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { availableModels, credential, localBase, localModel, serviceBase } from '../core/coaching/api.ts'
import { memoryPolicy, policy, role } from '../core/coaching/prompt.ts'
import pairs from './fixtures/coach-contrast.json' with { type: 'json' }

// Change one condition within a pair. Alternate which arm goes first; neither sees the rubric.
export function trials() {
  return pairs.flatMap(({ axis, id, question, memory, cases }) => cases.flatMap(([detail, rubric], i) => {
    const input = JSON.stringify({ question: question + detail, memory })
    const control = role + '像在场边说话，90字以内。只写 text。'
    const prompts = { control, policy: control + policy + (memory ? memoryPolicy : '') }
    const order = i ? ['policy', 'control'] : ['control', 'policy']
    return order.map(arm => ({
      id: `${id}-${i + 1}`, axis, arm, rubric,
      messages: [{ role: 'system', content: prompts[arm] }, { role: 'user', content: input }],
    }))
  }))
}

async function compare(flags) {
  const base = serviceBase('local', flags.base)
  const file = flags['key-file']
  const info = lstatSync(file)
  if (!info.isFile() || info.size > 256 || info.mode & 0o077 || info.uid !== process.getuid()) throw Error()
  const key = readFileSync(file, 'utf8').trim()
  if (!/^[\w-]{24,128}$/.test(key)) throw Error()
  const config = credential({ base, provider: 'local', model: flags.model, key, enabled: true })
  if (!(await availableModels(config)).includes(config.model)) throw Error()

  const rows = []
  for (const trial of trials()) {
    const start = performance.now()
    const response = await fetch(base + '/chat/completions', {
      method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(45_000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, messages: trial.messages, stream: false, response_format: { type: 'json_object' } }),
    })
    // The loopback server returns 502 if generation didn't complete as JSON. Don't retry or drop the case.
    if (!response.ok && response.status !== 502) throw Error()
    const raw = response.ok ? (await response.json()).choices?.[0]?.message?.content : null
    const ms = Math.round(performance.now() - start)
    let text
    try { text = JSON.parse(raw)?.text } catch { /* Keep invalid output in the denominator. */ }
    const valid = typeof text === 'string' && !!text.trim() && text.length <= 2400
    if (String(raw).includes(key) || String(text).includes(key)) throw Error()
    rows.push({ ...trial, ms, status: response.status, raw, valid })
  }
  return { model: config.model, scope: 'Synthetic, non-streaming, no app routing. Review raw answers against rubric; valid is not quality.', rows }
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: {
      local: { type: 'boolean' }, base: { type: 'string', default: localBase },
      model: { type: 'string', default: localModel }, 'key-file': { type: 'string' },
    } })
    const result = values.local ? await compare(values) : { scope: 'Dry run; no model called.', rows: trials() }
    console.log(JSON.stringify(result, null, 2))
    if (values.local && result.rows.some(r => !r.valid)) process.exitCode = 1
  } catch {
    console.error('未完成。仅支持本机手动服务：--local --base http://127.0.0.1:端口/v1 --model 模型名 --key-file 私有访问码文件')
    process.exitCode = 1
  }
}
