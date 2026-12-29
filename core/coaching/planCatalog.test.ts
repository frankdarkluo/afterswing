import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alternateFor, drillFor, focuses, focusByName, focusFor, isServe, tagFor } from './planCatalog.ts'
import { strokes } from '../training/training.ts'
import { exercise } from './planExchange.ts'

test('墙练只数可见的墙面和回弹目标，不把墙面命中当作过网、落点或转速', () => {
  const spin = drillFor('fh-17', '对墙'), depth = drillFor('fh-03', '对墙'), lob = drillFor('lb-01', '对墙')
  for (const { instruction, check } of [spin, depth, lob]) {
    assert.match(instruction, /墙/)
    assert.doesNotMatch(instruction + check, /过网|落在界内|发球线|底线|对拉/)
  }
  assert.match(spin.check, /命中.*不估旋转/)
  assert.match(depth.check, /弹回.*第一跳.*不代表场上深度/)
  assert.match(lob.check, /墙面高区/)
})

test('发球机和自练不用搭档，逐项可执行，组数和每组计量仍由原卡提供', () => {
  for (const f of focuses) for (const mode of f.settings) {
    const { instruction, check } = drillFor(f.id, mode)
    const plan = { focus: f.label, instruction, sets: 1, reps: f.reps,
      ...(isServe(f.label) && { successCriteria: '发入对应发球区' }) }
    assert.ok(exercise.safeParse(plan).success, `${f.id} ${mode}`)
    assert.doesNotMatch(instruction + check, /undefined/)
    if (mode === '发球机') assert.match(instruction, /发球机/)
    if (mode === '发球机' || mode === '自练' || mode === '对墙')
      assert.doesNotMatch(instruction + check, /同伴|球友|搭档|对拉/, f.id)
  }
  assert.match(drillFor('fw-02', '自练').check, /第一步.*标记/)
  assert.match(drillFor('sv-18', '自练').instruction, /空挥.*上旋.*二发/)
  assert.match(drillFor('vo-05', '发球机').check, /两球为一轮/)
  assert.match(drillFor('fh-05', '发球机').instruction, /落地.*架好拍/)
})

test('技术名一一对应；只有实际发球按球统计进界，不从多用途技术卡猜打法', () => {
  for (const f of focuses) {
    assert.equal(focusByName(f.label).id, f.id)
    const tag = tagFor(f.label)
    if (tag) assert.ok(Object.hasOwn(strokes[f.id.split('-')[0]].tags, tag), tag)
    assert.equal(isServe(f.label), f.category === '发球' && f.unit === '球')
  }
  assert.equal(tagFor('正手准备'), undefined)
  assert.equal(tagFor('网前截击'), undefined)
  assert.throws(() => focusByName('fh-17'))
  assert.equal(focusByName('正手上旋').reps, 10)
})

test('移动喂球不要求站定等球；切回对拉保留原卡，不接受不存在的组合', () => {
  const { instruction, check } = focusFor('fh-17')
  for (const id of ['fh-17', 'fh-03', 'fh-05']) {
    const moving = drillFor(id, '移动喂球')
    assert.match(moving.instruction, /移动/)
    assert.doesNotMatch(moving.instruction, /固定|对拉/)
  }
  assert.deepEqual(drillFor('fh-17', '对拉'), { instruction, check })
  assert.throws(() => drillFor('sv-18', '对墙'))
  assert.throws(() => drillFor('missing', '自练'))
})

test('同重点替代不只是改数量，能在原情境执行，不给普通练习添加达标条件', () => {
  for (const f of focuses) for (const mode of f.settings) {
    const instruction = alternateFor(f.id, mode)
    assert.ok(instruction && instruction !== drillFor(f.id, mode).instruction)
    assert.doesNotMatch(instruction, /undefined|没帮助|达标率/)
    if (mode === '对墙') {
      assert.match(instruction, /墙/)
      assert.doesNotMatch(instruction, /过网|发球线|界内/)
    }
    if (mode === '发球机') assert.match(instruction, /发球机/)
    if (mode === '移动喂球') assert.match(instruction, /移动/)
    if (['对墙', '自练', '发球机'].includes(mode)) assert.doesNotMatch(instruction, /同伴|搭档|球友|对拉/)
    assert.ok(exercise.safeParse({ focus: f.label, instruction, sets: 1, reps: f.reps,
      ...(isServe(f.label) && { successCriteria: '发入对应发球区' }) }).success, f.label)
  }
  assert.throws(() => alternateFor('sv-18', '对墙'))
})
