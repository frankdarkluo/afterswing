import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { openAccess } from '../backend/coach/access.mjs'

// Route only the built-in client origin to an ephemeral loopback listener. Never call a provider.
const app = 'https://training.example'
const endpoint = 'https://coach.example'
process.env.EXPO_PUBLIC_COACH_BETA_URL = endpoint
const { coachServer, configuration } = await import('../backend/coach/server.mjs')
const { coachOrigin } = await import('../core/coaching/beta.ts')
const { askModel, availableModels, BetaError, credential, leaveBeta, redeemInvite, settingsOf } =
  await import('../core/coaching/api.ts')
const { publicCards, shortlist } = await import('../core/coaching/library.ts')

const question = '遇到深球，双反怎么提前准备？'
const cards = shortlist(publicCards, [], question)
const body = { expectedModel: 'qwen3.7-flash', recent: [], question, stream: false, cardIds: ['bh-02'] }
const settings = {
  COACH_ORIGIN: app,
  DASHSCOPE_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  DASHSCOPE_API_KEY: randomBytes(32).toString('base64url'),
}
const reply = { text: '观察球落地时肩膀的位置。', cardId: 'bh-02' }
const completion = (answer = reply) => Response.json({
  choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: 'stop' }],
})
const event = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
const sse = (chunks) => new Response(chunks, { headers: { 'Content-Type': 'text/event-stream' } })

async function setup(t, env = {}, upstream = () => completion()) {
  let now = Date.now()
  const access = openAccess(':memory:', () => now)
  const config = configuration({ ...settings, ...env })
  const server = coachServer(config, access).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    access.close()
  })
  const local = 'http://127.0.0.1:' + server.address().port
  const transport = globalThis.fetch
  const client = [], cloud = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === config.qwen.base + '/chat/completions') {
      cloud.push(init)
      return upstream(init)
    }
    if (!url.startsWith(endpoint + '/')) throw Error('Unexpected destination')
    client.push({ url, ...init })
    return transport(local + url.slice(endpoint.length), { ...init, headers: { ...init.headers, Origin: app } })
  })
  function post(data, session, path = '/v1/coach', origin = app) {
    return transport(local + path, {
      method: 'POST',
      headers: {
        Origin: origin, 'Content-Type': 'application/json',
        ...(session && { Authorization: 'Bearer ' + session.key }),
      },
      body: JSON.stringify(data),
    })
  }
  return { access, local, transport, client, cloud, post, advance: (ms) => { now += ms } }
}

test('build and server trust only configured origins, a fixed Qwen endpoint, model and bounded limits', () => {
  assert.equal(coachOrigin(app + '/'), app)
  for (const url of ['', 'http://training.example', app + '/settings', app + '?code=test', app + '#test',
    'https://user@training.example', 'http://127.0.0.1:8787'])
    assert.equal(coachOrigin(url), '')
  assert.equal(coachOrigin('http://127.0.0.1:8787', true), 'http://127.0.0.1:8787')
  for (const invalid of [
    { COACH_ORIGIN: '*' }, { DASHSCOPE_API_KEY: '' }, { COACH_MODEL: 'other' },
    { DASHSCOPE_BASE_URL: app }, { COACH_PER_MINUTE: '-1' }, { COACH_CONCURRENCY: '0' },
  ]) assert.throws(() => configuration({ ...settings, ...invalid }))
  assert.equal(configuration({ ...settings, COACH_MODEL: 'qwen3.8-flash' }).qwen.model, 'qwen3.8-flash')
})

test('one exchange, then only an app token on the device; limited turns, public cards and optional summary upstream', async (t) => {
  const { access, client, cloud } = await setup(t)
  const { code } = access.issue()
  await assert.rejects(redeemInvite('wrong format'), BetaError)
  assert.equal(client.length, 0)
  const c = await redeemInvite(code)
  assert.equal(c.provider, 'beta')
  assert.equal(c.base, endpoint)
  assert.ok(c.expiresAt > Date.now())
  assert.ok(!('key' in settingsOf(c)))
  assert.equal(settingsOf(c).expiresAt, c.expiresAt)
  assert.equal(client[0].headers.Authorization, undefined)
  assert.deepEqual(JSON.parse(client[0].body), { code })
  await assert.rejects(redeemInvite(code), /已使用/)
  assert.throws(() => credential(c))
  await assert.rejects(availableModels(c))
  await assert.rejects(askModel({ ...c, base: app }, [], question), /服务已变更/)
  await assert.rejects(askModel({ ...c, expiresAt: 1 }, [], question), /失效/)
  assert.equal((await askModel(c, [], '肩膀疼')).safety, true)
  assert.equal(client.length, 2)
  assert.equal(cloud.length, 0)
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user', text: '第' + i + '条', private: 'PRIVATE-history',
  }))
  const answer = await askModel(c, history, question, undefined, [{ ...cards[0], cue: 'PRIVATE-cue' }])
  assert.deepEqual(answer, { ...reply, options: [], hasPractice: true })
  const request = client.at(-1)
  assert.equal(request.headers.Authorization, 'Bearer ' + c.key)
  assert.equal(request.credentials, 'omit')
  assert.equal(request.redirect, 'error')
  assert.deepEqual(JSON.parse(request.body), { ...body, recent: history.slice(-6).map(({ role, text }) => ({ role, text })) })
  assert.equal(cloud[0].headers.Authorization, 'Bearer ' + settings.DASHSCOPE_API_KEY)
  const payload = JSON.parse(cloud[0].body)
  assert.equal(payload.model, 'qwen3.7-flash')
  assert.equal(payload.enable_thinking, false)
  assert.equal(payload.max_completion_tokens, 512)
  assert.equal(payload.response_format.type, 'json_object')
  assert.deepEqual(payload.messages.map((m) => m.role), ['system', 'user'])
  const input = JSON.parse(payload.messages[1].content)
  assert.equal(input.cards[0].cue, cards[0].cue)
  assert.equal(input.memory, undefined)
  const goal = '练'.repeat(73)
  await askModel(c, [], question, undefined, cards, undefined, {
    goal, hand: '左手', corrected: ['转肩'], notes: 'PRIVATE-note', coach: 'PRIVATE-coach',
  })
  const shared = JSON.parse(JSON.parse(cloud[1].body).messages[1].content)
  assert.deepEqual(shared.memory, { goal: '练'.repeat(72), hand: '左手', corrected: ['转肩'] })
  for (const secret of [code, c.key, settings.DASHSCOPE_API_KEY, 'PRIVATE-'])
    assert.ok(cloud.every((req) => !req.body.includes(secret)))
  assert.ok(!JSON.stringify(client).includes(settings.DASHSCOPE_API_KEY))
})

test('listening stays on device; an authenticated legacy client cannot trigger a drill or replay that exchange to Qwen', async (t) => {
  const { access, client, cloud, post } = await setup(t)
  const c = await redeemInvite(access.issue().code)
  const q = '我就想吐槽一下，不用教我'
  const answer = await askModel(c, [], q, undefined, cards)
  assert.ok(answer.acknowledged && !answer.cardId)
  assert.equal(client.length, 1) // redeem only
  const data = { ...body, question: q }
  assert.equal((await post(data)).status, 401)
  const result = await post(data, c)
  assert.deepEqual((await result.json()).answer, answer)
  assert.equal(cloud.length, 0)
  const recent = [{ role: 'user', text: q }, { role: 'assistant', text: answer.text }]
  assert.equal((await post({ ...body, recent }, c)).status, 200)
  assert.deepEqual(JSON.parse(JSON.parse(cloud[0].body).messages[1].content).recent, [])
})

test('a private mobility answer is removed along with the question before the next model call', async (t) => {
  const { access, cloud, post } = await setup(t)
  const c = await redeemInvite(access.issue().code)
  const q = '反手接低球，弯腰好费劲。'
  const prompt = await askModel(c, [], q)
  const recent = [{ role: 'user', text: q }, { role: 'assistant', text: prompt.text }]
  const answer = (await (await post({ ...body, recent, question: '平时也受限。' }, c)).json()).answer
  assert.equal(answer.safety, true)
  assert.equal(cloud.length, 0)
  recent.push({ role: 'user', text: '平时也受限。' }, { role: 'assistant', text: answer.text })
  assert.equal((await post({ ...body, recent }, c)).status, 200)
  assert.deepEqual(JSON.parse(JSON.parse(cloud[0].body).messages[1].content).recent, [])
})

test('beta rebuilds the same drop-shot side for a shared goal, follow-up and explicit switch', async (t) => {
  const { coachInput } = await import('../core/memory/recall.ts')
  const { access, client, cloud } = await setup(t, {}, () => completion({ text: '留意拍面。', cardId: 'dr-02' }))
  const c = await redeemInvite(access.issue().code)
  const facts = { goal: '反手放小球时怎样稳住拍面？' }
  const history = []
  for (const [text, backhand] of [['今天练什么？', true], ['那触球时的拍面呢？', true], ['那正手呢？', false]]) {
    const input = coachInput({ facts, ratings: [], hints: [] }, history, text)
    const card = input.cards[0]
    assert.equal(card.id, 'dr-02')
    assert.equal(card.backhandDemo, backhand)
    const answer = await askModel(c, history, text, undefined, input.cards, undefined, input.summary)
    const sent = JSON.parse(client.at(-1).body)
    const rebuilt = JSON.parse(JSON.parse(cloud.at(-1).body).messages[1].content)
    assert.equal(sent.question, text)
    assert.deepEqual(sent.recent, history.map(({ role, text }) => ({ role, text })))
    assert.ok(!client.at(-1).body.includes('offerContext'))
    assert.equal(rebuilt.cards[0].instruction, card.instruction)
    history.push({ role: 'user', text }, { role: 'assistant', ...answer })
  }
})

test('CORS, schema, payload size, model changes and uninvited requests are handled before spending', async (t) => {
  const { access, transport, local, post, cloud } = await setup(t, { COACH_PER_DAY: '1' })
  const c = await redeemInvite(access.issue().code)
  const preflight = await transport(local + '/v1/coach', {
    method: 'OPTIONS', headers: { Origin: app, 'Access-Control-Request-Method': 'POST' },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), app)
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null)
  assert.equal((await post(body)).status, 401)
  assert.equal((await post(body, c, '/v1/coach', 'https://other.example')).status, 403)
  assert.equal((await post(body, c, '/v1/coach?debug=1')).status, 404)
  assert.equal((await post({ ...body, expectedModel: 'qwen3.8-flash' }, c)).status, 409)
  assert.equal((await post({ ...body, question: 'A'.repeat(65536) }, c)).status, 413)
  for (const invalid of [
    { model: 'another' }, { stream: 1 }, { question: ' ' }, { question: '肩膀疼' }, { question: '字'.repeat(2401) },
    { recent: [{ role: 'system', text: 'bad' }] }, { recent: Array(7).fill({ role: 'user', text: 'hi' }) },
    { cardIds: ['unknown'] }, { cardIds: ['bh-02', 'bh-02'] }, { cards: [] },
    { memory: { notes: 'PRIVATE' } }, { memory: { goal: '字'.repeat(73) } },
    { memory: { corrected: ['1', '2', '3', '4'] } }, { memory: { frequency: 'PRIVATE' } },
  ]) assert.equal((await post({ ...body, ...invalid }, c)).status, 400)
  assert.equal(cloud.length, 0)
  const response = await post(body, c)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(cloud.length, 1)
})

test('stream previews arrive before completion, only requested cards survive, non-stream also works', async (t) => {
  const started = Promise.withResolvers()
  let finish
  const { access } = await setup(t, {}, ({ body }) => {
    if (!JSON.parse(body).stream) return completion({ ...reply, cardId: 'sv-20' })
    return sse(new ReadableStream({
      start(controller) {
        const send = (s) => controller.enqueue(new TextEncoder().encode(s))
        send(event('{"text":"先看'))
        finish = () => {
          send(event('这一拍。","cardId":"sv-20"}') + 'data: [DONE]\n\n')
          controller.close()
        }
      },
    }))
  })
  const c = await redeemInvite(access.issue().code)
  const partial = []
  const job = askModel(c, [], question, undefined, cards, (text) => {
    partial.push(text)
    started.resolve()
  })
  await started.promise
  assert.deepEqual(partial, ['先看'])
  finish()
  assert.deepEqual(await job, { text: '先看这一拍。', options: [] })
  assert.deepEqual(partial, ['先看', '先看这一拍。'])
  assert.equal((await askModel(c, [], question, undefined, cards)).cardId, undefined)
})

test('a recent one-handed backhand does not get a two-handed drill; an explicit change wins', async (t) => {
  const { access, cloud } = await setup(t, {}, ({ body }) => JSON.parse(body).stream
    ? sse(event(JSON.stringify(reply)) + 'data: [DONE]\n\n') : completion())
  const c = await redeemInvite(access.issue().code)
  const history = [{ role: 'user', text: '我是单反' }, { role: 'assistant', text: '好的。' }]
  for (const preview of [undefined, () => {}]) {
    for (const q of ['反手总来不及', question]) {
      const matches = shortlist(publicCards, history, q)
      const result = await askModel(c, history, q, undefined, matches, preview)
      const input = JSON.parse(JSON.parse(cloud.at(-1).body).messages[1].content)
      assert.equal(result.cardId, 'bh-02')
      assert.equal(result.hasPractice, q === question)
      assert.equal(!!input.cards[0].practice, result.hasPractice)
    }
  }
})

test('local reactions are not resent to Qwen; a negative reaction also removes the old advice', async (t) => {
  const { access, cloud } = await setup(t)
  const c = await redeemInvite(access.issue().code)
  const offer = [{ role: 'user', text: question }, { role: 'assistant', ...reply, hasPractice: true }]
  for (const rating of ['和我的情况不符', '刚才这个练习，没帮助。', '刚才这个练习，有帮助。']) {
    const ack = await askModel(c, offer, rating)
    assert.ok(ack.acknowledged)
    const history = [...offer, { role: 'user', text: rating }, { role: 'assistant', ...ack }]
    const matches = shortlist(publicCards, history, '换个练法')
    await askModel(c, history, '换个练法', undefined, matches)
    const input = JSON.parse(JSON.parse(cloud.at(-1).body).messages[1].content)
    assert.equal(input.recent.length, rating.includes('有帮助') ? 2 : 1)
    assert.equal(input.recent[0].text, question)
    assert.equal(input.cards?.some((card) => card.id === 'bh-02') ?? false, rating.includes('有帮助'))
  }
  assert.equal(cloud.length, 3)
})

test('operator revocation, expiry, daily cap and logout are distinct from upstream failures', async (t) => {
  const { access, cloud, advance } = await setup(t, { COACH_PER_DAY: '1' }, () =>
    new Response(settings.DASHSCOPE_API_KEY, { status: 403 }))
  const invite = access.issue()
  const c = await redeemInvite(invite.code)
  await assert.rejects(askModel(c, [], question), /^Error: 云端 Qwen 暂时不可用。$/)
  await assert.rejects(askModel(c, [], question), { action: 'wait', message: /今天的内测额度/ })
  assert.ok(access.revoke(invite.id))
  await assert.rejects(askModel(c, [], question), { action: 'invite', message: /失效/ })
  const second = await redeemInvite(access.issue().code)
  await leaveBeta(second)
  await leaveBeta(second)
  await assert.rejects(askModel(second, [], question), /失效/)
  const old = await redeemInvite(access.issue().code)
  advance(31 * 86400000)
  await assert.rejects(askModel(old, [], question), /失效/)
  assert.equal(cloud.length, 1)
})

test('an interrupted or invalid result is never accepted as a complete answer', async (t) => {
  const { access } = await setup(t, {}, ({ body }) => JSON.parse(body).stream
    ? sse(event('{"text":"只是一半"}')) : completion({ text: '', cardId: cards[0].id }))
  const c = await redeemInvite(access.issue().code)
  await assert.rejects(askModel(c, [], question, undefined, cards, () => {}), BetaError)
  await assert.rejects(askModel(c, [], question), BetaError)
})

test('cancel closes the upstream request; an occupied slot is not charged twice', async (t) => {
  const started = Promise.withResolvers(), cancelled = Promise.withResolvers()
  const { access, cloud } = await setup(t, { COACH_PER_MINUTE: '2', COACH_CONCURRENCY: '1' }, ({ signal }) => {
    if (cloud.length > 1) return completion()
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => { cancelled.resolve(); reject(signal.reason) }, { once: true })
      started.resolve()
    })
  })
  const c = await redeemInvite(access.issue().code)
  const controller = new AbortController()
  const job = askModel(c, [], question, controller.signal)
  await started.promise
  await assert.rejects(askModel(c, [], question), /正忙/)
  controller.abort()
  await assert.rejects(job, /已取消请求/)
  await cancelled.promise
  assert.equal((await askModel(c, [], question)).text, reply.text)
  await assert.rejects(askModel(c, [], question), /请求较多/)
  assert.equal(cloud.length, 2)
})
