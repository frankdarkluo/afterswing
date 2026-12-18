import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, feedbackTip, localBase, localModel } from '../core/coaching/api.ts'
import { pairedFilm, practiceFeedback, publicCards, readExercise, shortlist } from '../core/coaching/library.ts'
import { localAdvice } from '../core/coaching/localAdvice.ts'
import { cardFeedback, coachInput, coachRecall, notebookAdvice } from '../core/memory/recall.ts'
import { starters } from '../core/coaching/starters.ts'
import { personalModel } from '../core/memory/personal.ts'

const find = (text, history = []) => shortlist(publicCards, history, text)
const half = '半截击总打到拍框，怎么练？'
function permit(entries) {
  const model = personalModel(entries)
  return { entries, model, recall: coachRecall(model), profile: entries.find((e) => e.type === 'profile') }
}

test('a volley drop, half-volley and two crowded arms each offer only the relevant film and drill', () => {
  for (const [q, id, motion, cue] of [
    ['网前截击放短总是太深', 'vo-06', 'vo.drop_volley', /少往前送/],
    [half, 'vo-07', 'vo.half_volley', /刚弹起/],
    ['反手截击时两手挤在一起', 'vo-08', 'vo.backhand', /拍喉/],
  ]) {
    const cards = find(q)
    assert.deepEqual(cards.map((c) => c.id), [id], q)
    assert.equal(publicCards.find((c) => c.id === id).anim.id, motion)
    assert.equal(pairedFilm(id), undefined, 'a dedicated film is not a side switch')
    const fallback = localAdvice(cards, q)
    assert.equal(fallback.hasPractice, true)
    assert.match(fallback.text, cue)
    assert.equal(notebookAdvice(q, []).reply, fallback.text)
  }
  assert.equal(find('脚下球刚弹起来怎么打？')[0].id, 'vo-07')
  const bounced = find('网前落地后放小球总是太深')
  assert.equal(bounced[0].id, 'dr-04')
  assert.ok(bounced.every((c) => c.id.startsWith('dr-')))
})

test('explicit volley symptoms beat the generic backhand; editable starters open the same lesson', () => {
  for (const [goal, id] of [
    ['反手截击引拍过大', 'vo-01'], ['反手截击击球点太晚', 'vo-02'],
    ['反手截击手腕不稳', 'vo-03'], ['反手截击脚停住', 'vo-04'],
    ['反手截击上步太迟', 'vo-04'], ['反手截击回位跟不上', 'vo-05'],
    ['反手截击怎么练？', 'vo-08'], ['反手放小球击球点太靠后', 'dr-03'],
  ]) {
    const [first] = starters(personalModel([{ type: 'profile', id: 'profile', goal }]))
    assert.equal(notebookAdvice(goal, []).topic, id.startsWith('vo-') ? '截击' : '放小球', goal)
    for (const q of [goal, first.question]) {
      const card = find(q)[0]
      assert.equal(card.id, id, q)
      const alternate = id !== 'vo-05' && id !== 'vo-08'
      assert.equal(card.backhandDemo, alternate, q)
      if (alternate) assert.equal(pairedFilm(id).id, id.split('-')[0] + '.backhand')
    }
  }
})

test('repeated side switches retain the stroke and symptom, not an old demonstration', () => {
  for (const [q, id] of [
    ['反手截击击球点太晚', 'vo-02'], ['反手截击手腕不稳', 'vo-03'],
    ['反手截击上步太迟', 'vo-04'], ['反手放小球击球点靠后', 'dr-03'],
  ]) {
    const history = []
    for (const [text, backhand] of [[q, true], ['那正手呢？', false], ['那反手呢？', true]]) {
      const [card] = coachInput(undefined, history, text).cards
      assert.equal(card.id, id)
      assert.equal(card.backhandDemo, backhand)
      if (backhand) assert.equal(card.localCue, pairedFilm(id).cue)
      history.push({ role: 'user', text }, { role: 'assistant', ...localAdvice([card], text) })
    }
    assert.equal(find('二发紧张怎么减少双误？', history)[0].id, 'sv-20')
  }
})

test('short follow-ups read the open exercise and use the selected side and playing hand', () => {
  assert.match(readExercise('vo-07', '具体怎么练？'), /轻喂 5 球/)
  assert.match(readExercise('vo-07', '那具体怎么练？'), /轻喂 5 球/)
  assert.match(readExercise('vo-07', '怎么知道做对了？'), /落地声和碰拍声/)
  assert.match(readExercise('vo-07', '为什么这样练？'), /落地后/)
  assert.match(readExercise('vo-04', '慢放看哪里？', true, false), /反手：右脚.*左脚/)
  assert.match(readExercise('vo-04', '慢放看哪里？', true, true), /反手：左脚.*右脚/)
  assert.match(readExercise('vo-05', '慢放看哪里？'), /分腿双脚重新落地/)
  assert.match(readExercise('dr-04', '示范里看什么？'), /球底越过网带/)
  assert.match(readExercise('dr-04', '我自己怎么拍？'), /从侧后方/)
  for (const q of ['为什么我总是失误？', '手腕疼怎么练？', '那正手呢？', '没帮助'])
    assert.equal(readExercise('vo-07', q), undefined, q)
})

test('short typed ratings need an actual drill, not a clarification, question or inferred outcome', () => {
  const offer = localAdvice(find(half), half)
  for (const [text, result] of [
    ['有帮助', '有帮助'], ['我试过了，有帮助。', '有帮助'], ['没帮助', '没帮助'],
    ['还不确定。', '还不确定'], ['没做', '没做'], ['我还没试过！', '没做'],
  ]) {
    assert.equal(practiceFeedback(text, true), result)
    assert.equal(cardFeedback(offer, half, text, 'id', '2026-12-10').result, result)
    assert.equal(cardFeedback({ ...offer, hasPractice: false }, half, text, 'id', '2026-12-10'), undefined)
    assert.ok(feedbackTip(text, true))
  }
  assert.equal(feedbackTip('还不确定'), undefined)
  for (const q of ['有帮助吗？', '我还不确定有没有用', '没做错吧', '不是没帮助', '手腕疼，没试'])
    assert.equal(practiceFeedback(q, true), undefined)
})

test('human instructions guide a general plan, not an unrelated shot; pain and court access take priority', () => {
  const profile = { id: 'profile', type: 'profile', goal: '反手截击脚停住', hasCoach: true, coachNote: '二发要减速' }
  const allowed = permit([profile])
  const ask = (q) => notebookAdvice(q, [], allowed)
  assert.match(ask('今天练什么？').reply, /二发要减速/)
  assert.equal(ask(half).reference.id, 'vo-07')
  assert.doesNotMatch(JSON.stringify(coachInput(allowed.recall, [], half)), /二发要减速/)
  const limited = ask('没有球场，怎么练半截击？')
  assert.equal(limited.reference, undefined)
  assert.match(limited.reply, /慢放/)
  assert.equal(notebookAdvice('在球场，半截击怎么练？', [limited]).reference.id, 'vo-07')
  const pain = '反手截击手腕疼，怎么练？'
  assert.match(ask(pain).reply, /先停/)
  assert.equal(localAdvice(find(pain), pain).safety, true)
})

test('a correction supersedes two good days without blocking other volleys; undo rebuilds the evidence', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-18T12:00:00') })
  const offer = localAdvice(find(half), half)
  const vote = (date, result = '刚才这个练习，有帮助。') => cardFeedback(offer, half, result, date, date)
  const good = [vote('2026-12-10'), vote('2026-12-11')]
  const sameDay = permit([good[0], { ...good[0], id: 'repeat' }])
  assert.equal(coachInput(sameDay.recall, [], half).summary.helpful, undefined)
  const correction = vote('2026-12-12', '这个猜想不对')
  const current = permit([...good, correction])
  assert.equal(correction.result, undefined)
  assert.deepEqual(coachInput(current.recall, [], half).cards, [])
  assert.equal(notebookAdvice(half, [], current).reference, undefined)
  assert.match(notebookAdvice(half, [], current).reply, /先不挥拍/)
  assert.doesNotMatch(notebookAdvice('在家，半截击怎么练？', [], current).reply, /请搭档/)
  assert.equal(notebookAdvice('网前放短太深', [], current).reference.id, 'vo-06')
  const restored = permit([...current.entries, { id: correction.id, deleted: true }])
  assert.match(notebookAdvice(half, [], restored).reply, /之前帮到过你/)
})

test('local SSE suppresses a wrong-side heading and keeps a complete public cue free of extra diagnosis', async (t) => {
  const machine = { provider: 'local', base: localBase, model: localModel, key: crypto.randomUUID(), enabled: true }
  const history = [{ role: 'user', text: '反手放小球拍面不稳' }, { role: 'assistant', text: '反手：旧提示' }]
  const q = '那正手呢？'
  const [card] = find(q, history)
  assert.equal(card.id, 'dr-02')
  assert.match(card.instruction, /^正手/)
  const cases = [['反手', '：串侧。'], [card.instruction, '你一定是没转肩。']]
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const { messages } = JSON.parse(init.body)
    assert.deepEqual(messages.map((m) => m.role), ['system', 'user'])
    assert.match(messages[1].content, /正手.*放小球.*拍面/)
    assert.doesNotMatch(messages[1].content, /放小球.*放小球/)
    const [first, extra] = cases.shift()
    const reply = JSON.stringify({ text: first + extra, cardId: card.id })
    const split = reply.indexOf(extra)
    const frame = (content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n'
    return new Response(frame(reply.slice(0, split)) + frame(reply.slice(split)) + 'data: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } })
  })
  const seen = []
  const ask = () => askModel(machine, history, q, undefined, [card], (text) => seen.push(text))
  await assert.rejects(ask(), /侧别/)
  assert.deepEqual(seen, [])
  const answer = await ask()
  assert.equal(answer.text, card.instruction)
  assert.ok(seen.length && seen.every((text) => text === card.instruction))
})
