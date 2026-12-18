import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Ray, Triangle, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { clothingProbe, gripProbe } from './motion-metrics.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`, import.meta.url)))
const style = read('media/figure/flat/style')
function player(id) {
  const anim = read('motion/anim3d/' + id), rig = new Rig(anim), motion = new Motion(anim)
  const figure = new Figure(rig, style, gripOf(anim, id), { color: 0, opacity: 1 })
  function pose(t) {
    rig.pose(motion.at(t))
    figure.update()
  }
  return { figure, motion, pose, ms: anim.duration_ms }
}

test('the wide stance has a curved opening, not a horizontal shelf across the back', () => {
  const { figure, motion, pose } = player('sv.kick')
  pose(motion.phases.find(p => p.name === 'trophy').t)
  const cloth = figure.garments.filter(g => g.key === 'shorts')
  assert.equal(cloth.length, 1)
  const { index, attributes } = cloth[0].geo, tri = new Triangle(), hit = new Vector3()
  // From behind, in pelvis coordinates. At 13.5 cm below the hips the
  // opening should be visible in the middle but not through either leg.
  function covered(y, z) {
    const ray = new Ray(new Vector3(-60, y, z), new Vector3(1, 0, 0))
    for (let i = 0; i < index.count; i += 3) {
      tri.setFromAttributeAndIndices(attributes.position, index.getX(i), index.getX(i + 1), index.getX(i + 2))
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, true, hit)) return true
    }
    return false
  }
  assert.ok(covered(-10, 0))
  assert.ok(!covered(-13.5, 0) && covered(-13.5, -6) && covered(-13.5, 6))
})

test('the shorts follow the stride and seek back without carrying deformation across poses', () => {
  for (const { id } of read('motion/anim3d/index')) {
    const { figure, motion, pose } = player(id)
    const { position, normal } = figure.shorts.geo.attributes
    pose(0)
    const initial = position.array.slice()
    let moved = false
    for (const { t } of motion.phases) {
      pose(t)
      assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite), id)
      moved ||= position.array.some((x, i) => Math.abs(x - initial[i]) > .1)
    }
    assert.ok(moved, id)
    pose(0)
    assert.deepEqual(position.array, initial, id)
  }
})

test('the supporting wrist clears the lower thumb as well as the handle', () => {
  for (const [id, at] of [['bh.two_handed', 1840], ['bh.passing', 990], ['bh.defensive', 1405], ['rt.block', 0]]) {
    const { figure, pose, ms } = player(id)
    const link = figure.holds.handle.link, wrist = link.children[0], hand = figure.gripHand.children[0]
    const inside = clothingProbe({ opening: [wrist], gripHand: link, garments: [{ node: hand, geo: hand.geometry, key: 'hand' }] })
    const grip = gripProbe(figure)
    for (let t = Math.max(0, at - 25); t <= at + 25; t += 5) {
      pose(t / ms)
      assert.ok(link.visible && figure.holdWeight === 1, id)
      assert.ok(inside().depth < 1e-5 && grip(wrist) < 1e-5, `${id} at ${t} ms`)
    }
  }
})
