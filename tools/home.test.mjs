import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { lessons } from '../core/coaching/homeLessons.ts'
import { batchSize, changeQuestions, changeVisit, homeRotation, openHome, toggleHomeFocus, topics } from '../frontend/src/today/home.ts'
import { starters } from '../core/coaching/starters.ts'
import { shortlist } from '../core/coaching/library.ts'
import { personalModel } from '../core/memory/personal.ts'
import wiki from '../content/wiki/wiki.json' with { type: 'json' }

test('the wordmark and home tab use the app’s tennis ball without a square tile', () => {
  const icon = name => readFileSync(new URL(`../frontend/assets/icons/${name}.svg`, import.meta.url), 'utf8')
  const app = icon('app-icon-light')
  const ball = app.slice(app.indexOf('<clipPath id="ball"'))
  assert.match(ball, /stroke="#FFFFFF"/)
  for (const theme of ['light', 'dark']) {
    const mark = icon('app-mark-' + theme)
    assert.doesNotMatch(mark, /<rect\b/)
    assert.ok(mark.endsWith(ball), theme)
  }
})

test('first visit and invalid preferences start with next practice', () => {
  for (const raw of [null, '{', 'null', '{"section":"other"}']) {
    assert.deepEqual(openHome(raw), { section: 'focus' })
  }
})

test('opening random content avoids immediate repeats and keeps the chosen topic', () => {
  const saved = JSON.stringify({ section: 'focus', focus: 'serve' })
  const a = openHome(saved, () => 0)
  assert.equal(a.section, 'drill')
  assert.equal(a.focus, 'serve')
  assert.equal(openHome(saved, () => 0.99).section, 'motion')
  assert.equal(openHome('{"section":"focus","focus":"bad"}').focus, undefined)
})

test('a visit is optional, tied to an explicit exercise and limited to one day and one impression', () => {
  const load = (visit, focus = 'serve', alternate) =>
    openHome(JSON.stringify({ section: 'drill', focus, alternate, visit })).visit
  const valid = { day: '2028-02-29', result: '没做' }
  for (const invalid of [undefined, null, '昨天', [], {}, { result: '已完成' }, { day: 1 },
    { day: '2026-02-29' }, { day: '2026-12-24T00:00:00Z' }]) assert.equal(load(invalid), undefined)
  assert.equal(load(valid, 'unknown'), undefined)
  assert.equal(load(valid, 'serve', 'true'), undefined)
  assert.equal(openHome(JSON.stringify({ section: 'focus', visit: valid })).visit, undefined)
  assert.deepEqual(load({ ...valid, notes: 'ignored', history: [valid] }), valid)
  assert.deepEqual(load({ ...valid, day: '2028-02-31' }), { result: '没做' })
  assert.deepEqual(load({ ...valid, result: 'reject' }), { day: valid.day })
})

test('rescheduling, revising and clearing feedback remain independent, including across reloads', () => {
  const pick = { topic: 'backhand', alternate: true }
  let state = toggleHomeFocus(openHome(null), pick.topic, pick.alternate)
  assert.equal(state.visit, undefined)
  for (const result of ['有帮助', '没帮助', '还不确定', '没做']) {
    state = changeVisit(state, pick, { ...state.visit, result })
    assert.deepEqual(state.visit, { result })
    state = changeVisit(state, pick, { ...state.visit, day: '2027-01-03' })
    state = openHome(JSON.stringify(changeQuestions(state)))
    assert.deepEqual(state.visit, { day: '2027-01-03', result })
    state = changeVisit(state, pick, { ...state.visit, day: undefined })
    assert.deepEqual(state.visit, { result })
  }
  state = changeVisit(state, pick, { ...state.visit, day: '2027-01-04' })
  state = changeVisit(state, pick, { day: state.visit.day })
  assert.deepEqual(state.visit, { day: '2027-01-04' })
  assert.equal(changeVisit(state, pick, {}).visit, undefined)
})

test('a different focus, its alternate or cancellation cannot inherit an earlier visit or a late update', () => {
  const pick = { topic: 'serve', alternate: false }
  const visit = { day: '2027-01-01', result: '没帮助' }
  const state = changeVisit(toggleHomeFocus(openHome(null), pick.topic), pick, visit)
  for (const [topic, alternate, expected] of [['serve', false, undefined], ['serve', true, 'serve'], ['rally', false, 'rally']]) {
    const next = toggleHomeFocus(state, topic, alternate)
    assert.equal(next.focus, expected)
    assert.equal(next.visit, undefined)
    assert.equal(changeVisit(next, pick, visit), next)
    assert.equal(openHome(JSON.stringify(next)).visit, undefined)
  }
  assert.deepEqual(state.visit, visit)
})

test('an unhelpful visit pauses automatic suggestions, not the editable pin or the full library', () => {
  const pick = { topic: 'rally', alternate: true }
  const focused = toggleHomeFocus(openHome(null), pick.topic, pick.alternate)
  let state = changeVisit(focused, pick, { result: '没帮助' })
  for (let i = 0; i < topics.length / batchSize; i++) {
    const { skip, questions, first } = homeRotation(state)
    assert.equal(skip, pick.topic)
    assert.ok(questions.length && !questions.includes(pick.topic))
    assert.equal(first.topic, questions[0])
    assert.equal(first.alternate, false)
    assert.equal(state.focus, pick.topic)
    state = openHome(JSON.stringify(changeQuestions(state, () => 0.5)))
  }
  assert.ok(topics.includes(pick.topic))
  for (const result of [undefined, '没做', '还不确定', '有帮助']) {
    assert.deepEqual(homeRotation(changeVisit(state, pick, { result })).first, pick)
  }
})

test('an explicit coach pin follows its source, without fabricating a visit or revoking a separate choice', () => {
  const id = '12262026-1219-4901-8100-000000000001'
  const reply = { id, lesson: { card: 'bh-02' } }
  const pick = { topic: 'backhand', alternate: false }
  const pin = toggleHomeFocus(openHome(null), pick.topic, false, id)
  const visit = { day: '2026-12-20', result: '还不确定' }
  const state = openHome(JSON.stringify(changeVisit(pin, pick, visit)))
  assert.equal(state.sourceTurn, id)
  for (const turns of [[], [{ ...reply, rejected: true }], [{ ...reply, result: '没帮助' }],
    [{ ...reply, lesson: { card: 'sv-10' } }]]) {
    const { first, skip, suspended } = homeRotation(state, turns)
    assert.ok(suspended)
    assert.equal(skip, pick.topic)
    assert.notEqual(first.topic, pick.topic)
    assert.deepEqual(state.visit, visit)
  }
  assert.equal(homeRotation(state, [reply], new Set([id])).suspended, true)
  assert.deepEqual(homeRotation(state, [reply, { ...reply, id: 'other', rejected: true }]).first, pick)
  for (const next of [toggleHomeFocus(state, 'backhand'), toggleHomeFocus(state, 'backhand', true),
    toggleHomeFocus(state, 'rally'), toggleHomeFocus(openHome(null), 'backhand')]) {
    assert.equal(next.sourceTurn, undefined)
    assert.equal(homeRotation(next, [{ ...reply, rejected: true }]).suspended, false)
  }
  assert.equal(openHome(JSON.stringify({ ...state, sourceTurn: 'not an id' })).sourceTurn, undefined)
})

test('switching questions and reloading preserves the pin and one chosen focus', () => {
  let state = { section: 'focus', pinned: 'focus', focus: 'recover' }
  for (let i = 0; i < 3; i++) {
    const seen = new Set()
    for (let n = 0; n < topics.length; n += batchSize) {
      const group = (state.remaining ?? topics).slice(0, batchSize)
      for (const id of group) seen.add(id)
      const next = changeQuestions(state, () => (i + 1) * 0.25)
      assert.ok(next.remaining.slice(0, batchSize).every((t) => !group.includes(t)))
      state = openHome(JSON.stringify({ ...next, section: 'motion' }))
      assert.deepEqual(state, next)
      assert.equal(state.focus, 'recover')
    }
    assert.deepEqual(seen, new Set(topics))
  }
})

test('stale question orders fall back to the opening trio without dropping valid preferences', () => {
  for (const remaining of [['bad', 'rally', 'serve'], ['grip', 'grip', 'recover'], {}, ['rally']]) {
    const state = openHome(JSON.stringify({ section: 'focus', pinned: 'focus', focus: 'lob', remaining }))
    assert.equal(state.remaining, undefined)
    assert.equal(state.focus, 'lob')
  }
})

test('pinned spacing and lob lessons keep their IDs and use phases from the current teaching motion', () => {
  for (const [topic, id, stroke, phases] of [
    ['around', 'fh-19', 'fw.adjust', ['step2', 'adjust1', 'set']],
    ['lob', 'lb-01', 'lb.forehand', ['forward', 'contact', 'follow']],
  ]) {
    const saved = JSON.stringify({ section: 'motion', pinned: 'motion', focus: topic })
    assert.equal(openHome(saved).focus, topic)
    assert.equal(lessons[topic].card, id)
    assert.deepEqual(lessons[topic].phases, phases)
    const card = wiki.categories[id.slice(0, 2)].find((p) => p.id === id)
    assert.equal(card.anim.id, stroke)
    assert.ok(phases.every((p) => card.closeup.phases.includes(p)))
  }
})

test('coach starters distinguish lobs, high incoming balls, drop shots and spacing on either side', () => {
  const cards = Object.values(wiki.categories).flat()
  for (const [goal, topic, id] of [
    ['正手挑高', 'lob', 'lb-01'],
    ['单反挑高球', 'lob', 'lb-02'],
    ['反手高球', 'high', lessons.high.card],
    ['反手放小球', 'drop', 'dr-02'],
    ['截击放小球', 'volley', 'vo-06'],
    ['上网接半截击', 'volley', 'vo-07'],
    ['反手截击', 'volley', 'vo-08'],
    ['正手让位', 'around', 'fh-19'],
  ]) {
    const [first] = starters(personalModel([{ id: 'profile', type: 'profile', goal }]))
    assert.equal(first.topic, topic, goal)
    assert.equal(shortlist(cards, [], first.question)[0]?.id, id, goal)
  }
})

test('24 distinct lessons, icons, linked cards and synchronized V3 glyphs and media', () => {
  assert.equal(topics.length, 24)
  assert.equal(new Set(topics.map((k) => lessons[k].question)).size, topics.length)
  assert.equal(new Set(topics.map((k) => lessons[k].card)).size, topics.length)
  assert.equal(
    new Set(
      topics.map((k) =>
        readFileSync(new URL('../frontend/assets/home/' + k + '.png', import.meta.url), 'base64'),
      ),
    ).size,
    topics.length,
  )
  execFileSync(process.execPath, [new URL('home-assets.mjs', import.meta.url).pathname, '--check'])
})
