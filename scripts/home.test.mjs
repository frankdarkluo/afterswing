import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { lessons } from '../apps/app/src/homeLessons.ts'
import { batchSize, changeQuestions, openHome, topics } from '../apps/app/src/home.ts'
import { starters } from '../apps/app/src/coach/starters.ts'
import { shortlist } from '../apps/app/src/coach/library.ts'
import { personalModel } from '../packages/core/src/personal.ts'
import wiki from '../content/wiki.json' with { type: 'json' }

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
    ['截击放小球', 'volley', lessons.volley.card],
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
        readFileSync(new URL('../docs/design/v3/home/' + k + '.png', import.meta.url), 'base64'),
      ),
    ).size,
    topics.length,
  )
  execFileSync(process.execPath, [new URL('home-assets.mjs', import.meta.url).pathname, '--check'])
})
