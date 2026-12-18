// Chromium only: no dotenv, real grants, filesystem database, or upstream network.
import { randomBytes } from 'node:crypto'
import { openAccess } from './access.mjs'
import { coachServer, configuration } from './server.mjs'

const origin = process.argv[2]
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('Expected a local test page')
const config = configuration({
  COACH_ORIGIN: origin,
  COACH_PER_DAY: '5',
  DASHSCOPE_API_KEY: randomBytes(32).toString('base64url'),
  DASHSCOPE_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
})
globalThis.fetch = async (_, { body, signal }) => {
  const { question, memory, cards } = JSON.parse(JSON.parse(body).messages.at(-1).content)
  if (body.includes('PRIVATE-')) throw Error('Unexpected private data')
  if (question.includes('断线')) return new Response(null, { status: 503 })
  if (question.includes('等待')) return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const text = memory?.goal ? '继续练：' + memory.goal : '拍子在落地前准备好，看看击球点有没有向前。'
  const answer = JSON.stringify({ text, cardId: cards?.[0]?.id })
  const event = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
  return new Response(event(answer.slice(0, 13)) + event(answer.slice(13)) + 'data: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } })
}
const access = openAccess(':memory:')
coachServer(config, access).listen(config.port, '127.0.0.1', () => {
  const { id, code } = access.issue()
  console.log(JSON.stringify({ id, code, code2: access.issue().code, code3: access.issue().code }))
})
