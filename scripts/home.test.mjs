import assert from 'node:assert/strict'
import test from 'node:test'
import { nextSection, openHome } from '../apps/app/src/home.ts'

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

test('manual switching visits all three and leaves the startup pin intact', () => {
  const saved = { section: 'motion', pinned: 'focus', focus: 'recover' }
  const current = openHome(JSON.stringify(saved))
  assert.equal(current.section, 'focus')
  assert.equal(nextSection('focus'), 'drill')
  assert.equal(nextSection('drill'), 'motion')
  assert.equal(nextSection('motion'), 'focus')
  assert.equal(openHome(JSON.stringify({ ...current, section: 'drill' })).section, 'focus')
})
