import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Figure, gripOf } from '../docs/design/v3/viewer3d/figure.js'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Quaternion, Vector3 } from '../docs/design/v3/viewer3d/vendor/three.module.min.js'

const read = path => JSON.parse(readFileSync(new URL(`../content/${path}.json`, import.meta.url)))
const style = read('media/figure/flat/style')

// Bounds describe these illustrated takes in cm and ms, not targets for players.
function volley(id) {
  const a = read(`motion/anim3d/${id}`), motion = new Motion(a), rig = new Rig(a)
  const figure = new Figure(rig, style, gripOf(a, id), { color: 0, opacity: 1 })
  const time = name => motion.phases.find(p => p.name === name).t * a.duration_ms
  function at(ms) {
    rig.pose(motion.at(ms / a.duration_ms))
    figure.update()
    const head = rig.at('racket', 0, -rig.bones.racket, 0)
    return { head, ahead: head.x - rig.j.pelvis.position.x, wrist: rig.at('hand_r', 0, 0, 0) }
  }
  return { rig, motion, figure, time, at }
}

test('volley sets stay compact and the handle does not slip or fold at the wrist', () => {
  for (const id of ['vo.forehand', 'vo.first_recovery', 'vo.backhand', 'vo.drop_volley', 'vo.half_volley']) {
    const { rig, motion, figure, time, at } = volley(id)
    const hit = time('contact'), half = id === 'vo.half_volley'
    const mount = motion.rackets[0].v
    for (const key of motion.rackets) assert.ok(mount.angleTo(key.v) < 1e-5, `${id}: loose grip`)
    for (let ms = time('unit_turn'); ms < hit; ms += 5) {
      assert.ok(at(ms).ahead > (half ? -22 : -5), `${id}: long takeback at ${ms}`)
    }
    const wrists = []
    for (let dt = -200; dt <= 100; dt += 5) {
      at(hit + dt)
      const fore = figure.foreSkin.getWorldQuaternion(new Quaternion())
      const racket = rig.racket.getWorldQuaternion(new Quaternion())
      const bridge = new Vector3(0, -1, 0).applyQuaternion(figure.hands.r.link.quaternion).applyQuaternion(racket)
      assert.ok(bridge.angleTo(new Vector3(0, -1, 0).applyQuaternion(fore)) < Math.PI / 3, `${id}: wrist kink at ${dt}`)
      const wrist = fore.invert().multiply(racket)
      if (wrists.length === 20) assert.ok(wrists.shift().angleTo(wrist) < Math.PI / 12, `${id}: wrist snap at ${dt}`)
      wrists.push(wrist)
    }
  }
})

test('both deep volleys set high and the free hand separates before contact', () => {
  for (const id of ['vo.forehand', 'vo.backhand']) {
    const { at, rig, time } = volley(id)
    const turn = at(time('unit_turn'))
    assert.ok(turn.head.y > turn.wrist.y + 24, id)
    const step = at(time('step'))
    assert.ok(step.wrist.distanceTo(rig.at('hand_l', 0, 0, 0)) > 35, id)
    const finish = at(time('follow'))
    assert.ok(finish.head.y > finish.wrist.y + 18, id)
  }
})

test('the drop volley gives at the elbow, avoids a second punch and catches the throat', () => {
  const { rig, motion, figure, time, at } = volley('vo.drop_volley')
  const hit = time('contact'), start = at(hit)
  for (let ms = hit; ms <= hit + 400; ms += 5) {
    const { ahead, head, wrist } = at(ms)
    assert.ok(ahead < start.ahead + 12 && head.y > rig.at('racket', 0, 0, 0).y, `second swing at ${ms}`)
    const elbow = rig.at('forearm_r', 0, 0, 0)
    const angle = rig.at('upper_arm_r', 0, 0, 0).sub(elbow).angleTo(wrist.sub(elbow))
    assert.ok(angle < 172 * Math.PI / 180, `locked elbow at ${ms}`)
  }
  at(motion.ms)
  assert.equal(rig.support.mode, 'throat')
  assert.equal(figure.holdWeight, 1)
})
