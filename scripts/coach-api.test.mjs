import { lessons } from '../apps/app/src/homeLessons.ts'
import { starters } from '../apps/app/src/coach/starters.ts'
import { personalModel } from '../packages/core/src/personal.ts'
import wiki from '../content/wiki.json' with { type: 'json' }
import { shortlist, lessonFor } from '../apps/app/src/coach/library.ts'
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
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'LOW')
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

const cards = Object.values(wiki.categories).flat()
const dialogue = [
  { role: 'user', text: '遇到深球，双反总是来不及。' },
  { role: 'assistant', text: '遇到深球你想怎么处理？' },
]
const follow = '想留在底线借力，但引拍太大被挤到'

test('the latest choice narrows deep backhands to compact preparation and a real six-rep lesson', () => {
  const matches = shortlist(cards, dialogue, follow)
  assert.equal(matches[0].id, 'bh-05')
  assert.equal(lessonFor(matches[0].id), 'loop')
  assert.match(matches[0].practice, /6 次/)
  assert.ok(matches.length <= 3 && matches.every((m) => m.id.startsWith('bh-')))
  assert.equal(shortlist(cards, dialogue, '现在想问发球抛球不稳')[0].id, 'sv-01')
  assert.equal(shortlist(cards, [], '正手引拍过大')[0].id, 'fh-04')
  assert.equal(shortlist(cards, [], '接一发来不及')[0].id, 'rt-01')
  assert.ok(!shortlist(cards, [], '单反引拍晚').some((m) => m.id === 'bh-05' || m.practice))
  assert.deepEqual(shortlist(cards, [], '天气怎么样'), [])
})

test('a vague second serve miss does not imply a cause, a follow-up about spin finds the brush drill', () => {
  const question = '我二发总是出界，怎么办？'
  assert.deepEqual(shortlist(cards, [], question), [])
  assert.equal(shortlist(cards, [], '二发总是下网')[0].id, 'sv-15')
  const history = [
    { role: 'user', text: question },
    { role: 'assistant', text: '过了发球线还是偏出侧线？' },
  ]
  const matches = shortlist(cards, history, '想往上刷，但刷不转还飞长')
  assert.equal(matches[0].id, 'sv-18')
  assert.equal(lessonFor(matches[0].id), 'brush')
  assert.match(matches[0].practice, /先感受向上挥/)
  assert.ok(!matches.some((m) => m.id === 'sv-21'))
  assert.equal(shortlist(cards, history, '一发总发不进怎么办？')[0].id, 'sv-21')
})

test('only allow shortlisted IDs on complete recommendations, never actionable URLs or invented drills', () => {
  const matches = shortlist(cards, dialogue, follow)
  const selection = {
    text: '试着让肩带拍走。',
    options: [],
    cardId: 'bh-05',
    url: 'https://example.com',
    practice: 'invented',
  }
  const parse = (fields) => parseAnswer(JSON.stringify({ ...selection, ...fields }), matches)
  assert.deepEqual(parse({}), { text: selection.text, options: [], cardId: 'bh-05', hasPractice: true })
  for (const fields of [
    { cardId: 'sv-01' },
    { cardId: 'unknown' },
    { options: ['会', '不会'] },
    { text: '手肘痛请先休息。' },
  ])
    assert.equal(parse(fields).cardId, undefined)
})

test('Gemini streams visible text across UTF-8 and JSON boundaries before exposing a card', async (t) => {
  const matches = shortlist(cards, dialogue, follow)
  const event = (part) =>
    'data: ' + JSON.stringify({ candidates: [{ content: { parts: [part] } }] }) + '\r\n\r\n'
  const frames = [
    { thought: true, text: 'hidden' },
    { text: '{"text":"第一' },
    { text: '步\\' },
    { text: 'n转肩","options":[],"cardId":"bh-05"}' },
  ]
  const bytes = new TextEncoder().encode(frames.map(event).join(''))
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, google + '/models/gemini-3.8-flash:streamGenerateContent?alt=sse')
    const data = JSON.parse(JSON.parse(init.body).contents[0].parts[0].text)
    assert.equal(data.cards[0].id, 'bh-05')
    assert.ok(!init.body.includes('https://'))
    const body = new ReadableStream({
      start(ctrl) {
        for (let i = 0; i < bytes.length; i += 2) ctrl.enqueue(bytes.slice(i, i + 2))
        ctrl.close()
      },
    })
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } })
  })
  const result = await askModel(c, dialogue, follow, undefined, matches, (s) => seen.push(s))
  assert.deepEqual(seen, ['第一', '第一步', '第一步\n转肩'])
  assert.equal(result.cardId, 'bh-05')
})

test('incomplete stream drops pending recommendations, no second paid request', async (t) => {
  const frame = { candidates: [{ content: { parts: [{ text: '{"text":"先转肩","cardId":"bh-05"' }] } }] }
  const f = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('data: ' + JSON.stringify(frame) + '\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      }),
  )
  await assert.rejects(
    askModel(c, dialogue, follow, undefined, shortlist(cards, dialogue, follow), () => {}),
    /有效的教练回复/,
  )
  assert.equal(f.mock.callCount(), 1)
})

test('compatible chat also receives local candidates and can select a real library card', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(JSON.parse(JSON.parse(init.body).messages[1].content).cards[0].id, 'bh-05')
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ text: '先转肩', cardId: 'bh-05' }) } }],
    })
  })
  const result = await askModel(alt, dialogue, follow, undefined, shortlist(cards, dialogue, follow))
  assert.equal(result.cardId, 'bh-05')
})

test('three editable prompts use local focus, active coach requirements and goals without copying the diary', () => {
  const profile = {
    id: 'profile',
    type: 'profile',
    goal: '和小林打球要减少双误',
    hasCoach: true,
    coachNote: '老王要求练截击',
  }
  const suggestions = starters(personalModel([profile]), 'loop')
  assert.deepEqual(
    suggestions.map((s) => s.topic),
    ['loop', 'volley', 'serve'],
  )
  assert.doesNotMatch(JSON.stringify(suggestions), /小林|老王/)
  const changed = starters(personalModel([{ ...profile, hasCoach: false, backhand: '单反' }]), 'loop')
  assert.equal(changed.length, 3)
  assert.doesNotMatch(JSON.stringify(changed), /双反|截击/)
  assert.equal(new Set(starters(personalModel([])).map((s) => s.question)).size, 3)
})

test('questions rebuild after deletion and do not resurface an unsuccessful cue', () => {
  const record = { id: 't', date: '2026-12-16', blocks: [], text: '和老王对拉，正手快球又晚了' }
  const active = starters(personalModel([record]))
  assert.match(active[0].question, /正手遇快球/)
  assert.doesNotMatch(JSON.stringify(active), /老王/)
  assert.deepEqual(starters(personalModel([record, { id: 't', deleted: true }])), starters(personalModel([])))
  const model = personalModel([record])
  model.responses.push({ at: '2026-12-17', lessonId: 'early', result: '没帮助' })
  assert.doesNotMatch(JSON.stringify(starters(model)), /架好拍/)
  model.strategies.push({ lessonId: 'toss' })
  assert.match(starters(model)[0].question, /接上挥拍/)
})

test('each of the 24 focus starters brings its own real technique into the shortlist', () => {
  for (const [topic, lesson] of Object.entries(lessons)) {
    const prompts = starters(personalModel([]), topic)
    assert.equal(new Set(prompts.map((q) => q.question)).size, 3)
    const match = shortlist(cards, [], prompts[0].question)
    assert.equal(match[0]?.id, lesson.card, topic)
    assert.ok(match[0]?.practice, topic)
  }
})

test('first text timeout and user cancellation are distinct and do not retry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const fetch = t.mock.method(globalThis, 'fetch', (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  )
  const pending = askModel(c, [], follow)
  t.mock.timers.tick(45000)
  await assert.rejects(pending, /等待服务回复超时/)
  const control = new AbortController()
  const second = askModel(c, [], follow, control.signal)
  control.abort()
  await assert.rejects(second, /已取消请求/)
  assert.equal(fetch.mock.callCount(), 2)
})

test('visible progress refreshes the idle deadline beyond the initial wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let stream
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    const body = new ReadableStream({
      start(controller) {
        stream = controller
        signal.addEventListener('abort', () => controller.error(signal.reason))
      },
    })
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const seen = []
  const pending = askModel(c, [], follow, undefined, [], (text) => seen.push(text))
  async function delta(text) {
    const frame = { candidates: [{ content: { parts: [{ text }] } }] }
    stream.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(frame) + '\n\n'))
    await new Promise((resolve) => setImmediate(resolve))
  }
  t.mock.timers.tick(35000)
  await delta('{"text":"先')
  t.mock.timers.tick(15000)
  await delta('转肩')
  assert.deepEqual(seen, ['先', '先转肩'])
  t.mock.timers.tick(20000)
  await assert.rejects(pending, /20 秒没有新内容/)
})
