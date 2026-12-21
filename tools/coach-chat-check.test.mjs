import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatPause, notebookStop, turnCheckIn } from '../core/feedback/intent.mjs'
import { askModel, localBase, localModel } from '../core/coaching/api.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { coachInput } from '../core/memory/recall.ts'

const ask = '今天练完二发我来冒个泡。到时问我一句效果就行。'
const greet = '今天练完二发我来冒个泡。到时先别问效果，咱直接收工。'
const wait = '等我真用过了咱再聊效果。'
const pair = '我跟搭档说好，中间球谁接谁喊，今天打完想跟你核一件事，看看还会不会两人都让，别的先不管。'
const history = text => [{ role: 'user', text }, { role: 'assistant', text: '好。' }]
const reply = (first, next) => turnCheckIn(history(first), next)

test('a spoken agreement waits for the player to come back to this conversation', () => {
  for (const first of [ask, greet, wait, pair, '我练完截击回来只报个到。']) {
    const answer = turnCheckIn([], first)
    assert.match(answer, /回来|回到/)
    assert.doesNotMatch(answer, /[?？]|提醒|定时|保存|记下/)
  }
  const done = '那筐二发发完了。'
  assert.match(reply(ask, done), /二发.*[？]$/)
  assert.doesNotMatch(reply(greet, done), /[？?]/)
  assert.doesNotMatch(reply(ask, '二发发完了，先别追问。'), /[？?]/)
  assert.doesNotMatch(reply(ask, '二发发完了，比昨天稳多了。'), /[？?]/)
  assert.doesNotMatch(reply(ask, '二发发完了，从十中五到十中八。'), /[？?]/)
  assert.doesNotMatch(reply(ask, '今天二发十中八。'), /[？?]/)
  assert.doesNotMatch(reply(ask, '二发成功率没变。'), /[？?]/)
  assert.doesNotMatch(reply('接二发练完再问我一句效果。', '接二发练完了。'), /二发的成功率/)
  assert.equal(reply('接二发练完再问我一句效果。', done), undefined)
  assert.equal(reply('接一发练完再问我一句效果。', '一发发完了。'), undefined)
  assert.equal(reply(ask, '抛球练完了。'), undefined)
  assert.match(reply('练完截击再问我一句效果。', '截击刚练了几组。'), /不同.*？$/)
  assert.equal(turnCheckIn([...history(ask), ...history(done)], done), undefined)
  assert.equal(turnCheckIn([{ role: 'user', text: '今天练二发。' }, { role: 'assistant', text: ask }], done), undefined)
})

test('using a drill and not getting a chance to use it are different', () => {
  const plan = '你说先把他压到底线再放短，我想打分的时候试试。' + wait
  assert.match(reply(plan, '刚下场，那招今天用上好几回。'), /不同.*？$/)
  assert.match(reply(plan, '刚下场，今天没用上那招。'), /机会|不下结论/)
  assert.equal(turnCheckIn([], '他说先把我压到底线再放短。' + wait), undefined)
  assert.equal(turnCheckIn([], '我把他说的原话念给你：' + wait), undefined)
  assert.match(reply(wait, '刚下场，那招今天用上好几回。'), /变化|不同|有帮助/)
  for (const q of ['刚下场，那招今天一回也没用上。', '没机会试。', '还没用过。']) {
    const answer = reply(wait, q)
    assert.match(answer, /机会|不下结论/)
    assert.doesNotMatch(answer, /没用|没帮助|[？?]/)
  }
  assert.doesNotMatch(reply(wait, '试过了，没什么帮助。'), /[？?]/)
  assert.equal(reply(wait, '我回来了。'), undefined)
})

test('a refusal before the time clause or a withdrawn request cannot authorize a question', () => {
  for (const q of ['别在我练完二发后问我一句效果。', '不要等我练完二发后再问我效果。',
    '我没说练完二发再问我一句。', '练完二发问我一句效果，算了，取消。', ask + '取消这个约定。']) {
    assert.doesNotMatch(chatPause([], q).text, /[？?]|我只问一句/, q)
    assert.equal(reply(q, '那筐二发发完了。'), undefined, q)
  }
  assert.doesNotMatch(reply(ask, '取消刚才的约定。'), /[？?]/)
  assert.equal(reply(ask, '先别取消回访。'), undefined)
})

test('only an adjacent answer to our own question closes the spoken visit', () => {
  const done = '那筐二发发完了。'
  const thread = [{ role: 'user', text: done }, { role: 'assistant', ...chatPause(history(ask), done) }]
  for (const q of ['成功率没变化。', '十个进了八个。', '二发还是不稳。', '别问了。', '取消刚才的约定。']) {
    assert.doesNotMatch(chatPause(thread, q).text, /[？?]|保存|记下/, q)
    assert.equal(turnCheckIn(history(done), q), undefined, q)
  }
  for (const q of ['朋友十个进了八个。', '接二发没什么变化。', '今天正手稳多了。', '十个进了八个，接下来怎么练？', '我想了解二发的成功率。',
    '二发发完了。', '只记十个进了八个。', '十个进了八个，别读日记。'])
    assert.equal(turnCheckIn(thread, q), undefined, q)
  assert.equal(chatPause(thread, '二发稳了，但手腕疼。').safety, true)
  assert.match(chatPause(thread, '没变化，我只想吐槽。').text, /我在听/)
})

test('a doubles process report is not yet the agreed outcome', () => {
  const done = '双打回来了，这回我俩都记得喊了。'
  const question = reply(pair, done)
  assert.match(question, /中间球.*让.*？$/)
  assert.equal(question.match(/？/g).length, 1)
  const thread = [{ role: 'user', text: done }, { role: 'assistant', text: question, acknowledged: true }]
  assert.doesNotMatch(chatPause(thread, '这次没有了。')?.text, /[？?]/)
  assert.doesNotMatch(chatPause(thread, '中间球还是让过去了。')?.text, /[？?]/)
  assert.doesNotMatch(reply(pair, done + '中间球没再俩人一块儿让。'), /[？?]/)
  assert.doesNotMatch(reply(pair, '中间球没再俩人一块儿让。'), /[？?]/)
})

test('no inferred consent or check-in across boundaries', () => {
  for (const first of ['复盘先问我一句就好。', '朋友说练完再问我一句效果。', '如果练完再问我一句效果呢？',
    '只记一句：练完再问我效果。', '别用我的日记，练完回来问我效果。', '等我练完再问我怎么找场地。',
    '练完二发再问我一句效果，现在教我怎么打。', '刚练完二发，问我一句就好。', '等我睡醒再问我一句。']) {
    assert.equal(turnCheckIn([], first), undefined, first)
    assert.equal(reply(first, '刚练完了。'), undefined, first)
  }
  for (const q of ['正手练完了。', '一发发完了。', '接二发练完了。', '朋友二发发完了。', '搭档说他发完二发了。',
    '要是我练完二发了呢？', '我二发发完了，想练反手。', '二发练完了，手腕疼。', '练完二发了，弯不下腰。',
    '二发发完了，只是想吐槽。', '二发练完了，接下来呢？', '只记我二发练完了。', '二发练完了，别查笔记。',
    '二发练完了，咱们聊聊截击。', '明天练完二发。', '二发发完了，出了点别的状况。'])
    assert.equal(reply(ask, q), undefined, q)
})

test('chat routes spoken visits on device, excluding both turns from the next request', async t => {
  const model = { provider: 'local', enabled: true, key: 'test-only', model: localModel, base: localBase }
  const memory = { facts: { goal: '合成目标' }, hints: [], ratings: [] }
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    assert.deepEqual(JSON.parse(body).messages.slice(1), [{ role: 'user', content: '截击怎么练？' }])
    return Response.json({ choices: [{ message: { content: '{"text":"模拟回答。"}' } }] })
  })
  for (const [first, next, pattern] of [[ask, '那筐二发发完了。', /二发.*？$/], [greet, '那筐二发发完了。', /到这儿。$/],
    [wait, '刚下场，那招今天用上好几回。', /不同.*？$/]]) {
    const conversation = [], calls = fetch.mock.callCount()
    for (const text of [first, next]) {
      assert.deepEqual(coachInput(memory, conversation, text), { cards: [], summary: undefined })
      const reply = await askModel(model, conversation, text)
      assert.deepEqual(reply, { text: turnCheckIn(conversation, text), options: [], acknowledged: true })
      assert.deepEqual(localAdvice([], text, conversation), reply)
      assert.match(reply.text, text === next ? pattern : /回到|回来/)
      conversation.push({ role: 'user', text }, { role: 'assistant', ...reply })
    }
    assert.equal(fetch.mock.callCount(), calls)
    assert.equal(chatPause(conversation, next), null, 'one visit only')
    assert.equal(chatPause(conversation, next, 2).text, conversation[3].text)
    assert.equal(chatPause(conversation, next, 0), null, 'future rows are not evidence')
    if (first !== greet) {
      const text = first === ask ? '十个进了八个。' : '有帮助'
      assert.deepEqual(coachInput(memory, conversation, text), { cards: [], summary: undefined })
      const answer = await askModel(model, conversation, text)
      assert.deepEqual(localAdvice([], text, conversation), answer)
      assert.equal(answer.acknowledged, true)
      assert.doesNotMatch(answer.text, /[？?]|保存|记入/)
      conversation.push({ role: 'user', text }, { role: 'assistant', ...answer })
    }
    await askModel(model, conversation, '截击怎么练？')
    assert.equal(fetch.mock.callCount(), calls + 1)
  }
})

test('an agreement cannot restart stopped practice or override a private note or request to listen', () => {
  for (const text of [notebookStop, chatPause([], '手腕疼。').text]) {
    const stopped = [{ role: 'user', text: '手腕疼。' }, { role: 'assistant', text }]
    assert.equal(chatPause(stopped, ask).safety, true)
  }
  assert.equal(chatPause(history(ask), '发完二发手肘疼。').safety, true)
  assert.equal(chatPause([], '只记一句：' + ask), null)
  assert.equal(chatPause([], '别查笔记。' + ask), null)
  assert.match(chatPause([], ask + '现在我只想吐槽。').text, /我在听/)
  assert.match(chatPause([], '复盘先问我一句就好。').text, /？$/)
})
