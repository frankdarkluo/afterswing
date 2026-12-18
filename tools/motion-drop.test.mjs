import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Quaternion, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'
import { detailView, flatView } from './flat-take.js'
import { soleProbe } from './motion-metrics.mjs'

const read = name => JSON.parse(readFileSync(new URL(`../content/${name}.json`, import.meta.url)))
const style = read('media/figure/flat/style')

// Geometry bounds on these two teaching takes, not targets for a player's body.
for (const [id, side, steps] of [['dr.forehand', 1, ['r', 'l']], ['dr.backhand', -1, ['l', 'r']]]) {
  const anim = read('motion/anim3d/' + id), rig = new Rig(anim), motion = new Motion(anim)
  const figure = new Figure(rig, style, gripOf(anim, id), { color: 0, opacity: 1 })
  const sole = soleProbe(figure)
  const phase = name => motion.phases.find(p => p.name === name).t * anim.duration_ms
  const contact = phase('contact')
  const point = name => rig.at(name, 0, 0, 0)
  function at(ms) {
    rig.pose(motion.at(ms / anim.duration_ms))
    figure.update()
    return rig.at('racket', 0, -rig.bones.racket, 0)
  }

  test(`${id}: the support hand opens smoothly and the hitting face stays readable through the push`, () => {
    const full = flatView(anim), inset = detailView(id, 'contact'), wrists = []
    assert.deepEqual(detailView(id, 'follow'), inset)
    at(phase('backswing'))
    assert.equal(figure.holdWeight, side === -1 ? 1 : 0)
    if (side === 1) {
      const hands = point('hand_l').sub(point('hand_r'))
      assert.ok(hands.projectOnPlane(full).length() > 12, 'free hand looks attached to the grip')
    }
    at(phase('forward'))
    assert.equal(figure.holdWeight, 0)
    let previous
    for (let ms = Math.ceil(phase('unit_turn')); ms <= contact + 200; ms += 5) {
      at(ms)
      const face = new Vector3(side, 0, 0).transformDirection(rig.racket.matrixWorld)
      assert.ok(face.dot(full) > .3 && face.dot(inset) > .3, `edge-on at ${ms} ms`)
      const palm = figure.opening[0].getWorldQuaternion(new Quaternion())
      if (previous) assert.ok(previous.angleTo(palm) < Math.PI / 30, `palm flip at ${ms} ms`)
      previous = palm
      const wrist = figure.foreSkin.getWorldQuaternion(new Quaternion()).invert()
        .multiply(rig.racket.getWorldQuaternion(new Quaternion()))
      if (wrists.length === 20) assert.ok(wrists.shift().angleTo(wrist) < 40 * Math.PI / 180, `wrist roll at ${ms} ms`)
      wrists.push(wrist)
    }
  })

  test(`${id}: one short downward push, then two supported steps back to a ready racket`, () => {
    const hit = at(contact), follow = at(phase('follow'))
    assert.ok(follow.x > hit.x + 25 && follow.x < hit.x + 55 && follow.y < hit.y - 10)
    const lifted = []
    let previous
    for (let ms = contact; ms < anim.duration_ms; ms += 5) {
      const head = at(ms)
      assert.ok(head.y > point('pelvis').y && head.y > point('hand_r').y - 10, `second chop at ${ms} ms`)
      const l = sole('l'), r = sole('r')
      assert.ok(Math.abs(Math.min(l, r)) < .25, `missing support at ${ms} ms`)
      const raised = l > 2 ? 'l' : r > 2 ? 'r' : null
      if (raised && raised !== previous) lifted.push(raised)
      previous = raised
    }
    assert.deepEqual(lifted, steps)
    const ready = at(anim.duration_ms), wrist = point('hand_r')
    assert.ok(ready.y > wrist.y + 15 && wrist.distanceTo(point('hand_l')) < 35)
    assert.ok(Math.abs(sole('l')) < .25 && Math.abs(sole('r')) < .25)
  })
}
