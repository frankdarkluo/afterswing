import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { browserVault } from '../apps/app/src/coach/vault.web.ts'
import {
  askModel,
  availableModels,
  credential,
  google,
  defaultModel,
  modelId,
  parseAnswer,
  problem,
  serviceBase,
  settingsOf,
  testQuestion,
} from '../apps/app/src/coach/api.ts'

const key = crypto.randomUUID()
const c = { provider: 'gemini', base: google, key, model: defaultModel, enabled: true }
const reply = { text: '慢球呢？', options: ['也会', '只有快球会'] }
const gemini = (value) =>
  Response.json({
    candidates: [
      { content: { parts: [{ thought: true, text: 'hidden' }, { text: JSON.stringify(value) }] } },
    ],
  })
const alt = {
  provider: 'compatible',
  base: 'https://gateway.example/v1',
  model: 'vendor/demo',
  key: crypto.randomUUID(),
  enabled: true,
}

test('Gemini 3.8 Flash uses generateContent, only the latest six messages, no key in URL/body', async (t) => {
  const history = Array.from({ length: 8 }, (_, i) => ({ role: 'user', text: 'q' + i, private: 'profile' }))
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, google + '/models/gemini-3.8-flash:generateContent')
    assert.equal(init.headers['x-goog-api-key'], key)
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert.ok(!init.body.includes(key) && !init.body.includes('profile'))
    const body = JSON.parse(init.body)
    assert.equal(body.generationConfig.responseMimeType, 'application/json')
    const data = JSON.parse(body.contents[0].parts[0].text)
    assert.deepEqual(
      data.recent,
      history.slice(-6).map(({ role, text }) => ({ role, text })),
    )
    assert.equal(data.question, '正手晚')
    return gemini(reply)
  })
  assert.deepEqual(await askModel(c, history, '正手晚'), reply)
  assert.ok(!('key' in settingsOf(c)))
})

test('Gemini paginates supported text models, puts the default first and removes duplicates', async (t) => {
  const row = (id, method = 'generateContent') => ({
    name: 'models/' + id,
    supportedGenerationMethods: [method],
  })
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('pageToken=next%2B'))
      return Response.json({ models: [row(defaultModel), row('gemini-pro')] })
    return Response.json({
      models: [
        row('gemini-pro'),
        row('gemini-flash'),
        row('gemini-flash-tts'),
        row('gemini-embedding', 'embedContent'),
      ],
      nextPageToken: 'next+',
    })
  })
  assert.deepEqual(await availableModels(c), [defaultModel, 'gemini-flash', 'gemini-pro'])
  assert.equal(modelId('models/' + defaultModel, 'gemini'), defaultModel)
  assert.throws(() => modelId('../test', 'gemini'))
})

test('OpenAI compatible provider sends only its own token and selected model', async (t) => {
  const config = credential({ ...alt, base: alt.base + '/chat/completions/' }, c)
  assert.equal(config.base, alt.base)
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer ' + alt.key)
    if (url.endsWith('/models')) return Response.json({ data: [{ id: alt.model }] })
    assert.equal(url, alt.base + '/chat/completions')
    const body = JSON.parse(init.body)
    assert.equal(body.model, alt.model)
    assert.deepEqual(JSON.parse(body.messages[1].content), { recent: [], question: testQuestion })
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] })
  })
  assert.deepEqual(await availableModels(config), [alt.model])
  assert.deepEqual(await askModel(config, [], testQuestion), reply)
})

test('credentials can be reused for another model on the same endpoint only', () => {
  assert.equal(credential({ ...c, key: '', model: 'other' }, c).key, key)
  for (const base of [
    'http://x',
    'https://user:pass@x',
    'https://x/v1?key=secret',
    'https://x/#secret',
    'file:///tmp',
  ]) {
    assert.throws(() => serviceBase('compatible', base))
  }
  for (const secret of ['', key]) assert.throws(() => credential({ ...alt, key: secret }, c))
  assert.throws(() => credential({ ...alt, base: 'https://another.example/v1' }, alt))
  assert.throws(() => credential({ ...alt, base: alt.base + '/' + alt.key }))
})

test('no network call with a disabled model, leaked credential in chat, or pain report', async (t) => {
  const f = t.mock.method(globalThis, 'fetch', async () => {
    throw Error()
  })
  assert.match((await askModel(c, [], '挥拍肘痛')).text, /暂停/)
  await assert.rejects(askModel(c, [], key))
  await assert.rejects(askModel({ ...c, enabled: false }, [], testQuestion))
  assert.equal(f.mock.callCount(), 0)
})

test('reject unstructured replies, arbitrary error bodies and echoed keys', async (t) => {
  for (const val of [
    null,
    'plain',
    '{"text":"ok","options":[1]}',
    '{"text":"ok","options":["1","2","3","4"]}',
  ]) {
    assert.throws(() => parseAnswer(val))
  }
  const answers = [
    new Response(key, { status: 403 }),
    new Response(key, { status: 429 }),
    gemini({ text: key }),
  ]
  t.mock.method(globalThis, 'fetch', async () => answers.shift())
  for (const msg of [/密钥未通过/, /额度不足/, /敏感内容/]) {
    await assert.rejects(
      askModel(c, [], testQuestion),
      (e) => msg.test(problem(e)) && !problem(e).includes(key),
    )
  }
})

test('browser vault encrypts per owner with non-exportable keys and supports removal', async () => {
  const alice = browserVault('a'),
    bob = browserVault('b')
  await alice.save(c)
  assert.deepEqual(await alice.read(), c)
  assert.equal(await bob.read(), null)
  const db = await openDB('afterswing-coach-settings')
  try {
    const row = await db.get('connections', 'a')
    assert.equal(row.handle.extractable, false)
    assert.ok(!JSON.stringify(row).includes(key))
    assert.ok(!Buffer.from(row.cipher).includes(key))
    await db.put('connections', row, 'b')
    await assert.rejects(bob.read())
    await bob.save(alt)
    await alice.remove()
    assert.equal(await alice.read(), null)
    assert.deepEqual(await bob.read(), alt)
    await bob.remove()
  } finally {
    db.close()
  }
})
