import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Motion, Rig } from '../docs/design/v3/viewer3d/rig.js'
import { Stage } from '../docs/design/v3/viewer3d/stage.js'
import { impactGuides, lessonStops, pointLabel } from '../docs/design/v3/viewer3d/study.js'
import { guideQuery, guides } from '../frontend/src/technique/guides.ts'
import { BALL_R } from './anim3d-ball.mjs'

const read = id => JSON.parse(readFileSync(new URL(`../content/motion/anim3d/${id}.json`, import.meta.url)))
const index = read('index')
const animated = guides.filter(g => g.motion)

test('each published take has its own lesson; text-only lessons never borrow a neighbouring motion', () => {
  assert.equal(index.length, 42)
  assert.equal(guides.length, 52)
  assert.equal(new Set(guides.map(g => g.id)).size, guides.length)
  assert.deepEqual(new Map(animated.map(g => [g.id, g.label])), new Map(index.map(g => [g.id, g.label])))
  for (const guide of guides) {
    const right = guideQuery(guide, false), left = guideQuery(guide, true)
    if (!guide.motion) {
      assert.equal(right, undefined, guide.id)
      assert.equal(left, undefined, guide.id)
      continue
    }
    assert.equal(right.get('stroke'), guide.id)
    assert.equal(right.get('phase'), guide.motion.phase)
    assert.equal(right.get('view'), guide.motion.view)
    assert.ok(['side', 'back', 'front'].includes(right.get('view')), guide.id)
    assert.equal(right.get('speed'), guide.id.startsWith('sv.') ? '0.25' : '0.5')
    assert.equal(right.has('mirror'), false)
    assert.equal(left.get('mirror'), '1')
    left.delete('mirror')
    assert.deepEqual(new Map(left), new Map(right), guide.id)
  }
})

test('three inline stops retain full-timeline indices and include the requested teaching moment', () => {
  for (const guide of animated) {
    const id = guide.id, motion = new Motion(read(id))
    const focus = guideQuery(guide, false).get('phase')
    const stops = lessonStops(id, motion.phases, focus)
    assert.equal(stops.length, 3, id)
    assert.ok(stops.some(p => p.name === focus), `${id}: missing ${focus}`)
    for (const [i, p] of stops.entries()) {
      // The viewer matches by object identity, then passes the original index to hold().
      assert.equal(motion.phases.indexOf(p), motion.phaseAt(p.t), `${id}: ${p.name}`)
      assert.ok(pointLabel(id, p) && !p.fade_ms && p.frame !== 'flight', id)
      assert.ok(!i || stops[i - 1].t < p.t, id)
    }
  }
})

test('passing starts at the shoulder turn; the retreating overhead runs through contact to landing', () => {
  for (const [id, expected, between] of [
    ['fh.passing', ['unit_turn', 'contact', 'follow'], 'forward'],
    ['oh.retreat', ['retreat', 'jump', 'land'], 'contact'],
  ]) {
    const phases = new Motion(read(id)).phases
    const focus = animated.find(g => g.id === id).motion.phase
    const stops = lessonStops(id, phases, focus)
    assert.equal(focus, expected[1])
    assert.deepEqual(stops.map(p => p.name), expected)
    const moment = phases.find(p => p.name === between)
    assert.ok(stops[0].t < moment.t && moment.t < stops[2].t, id)
  }
})

test('boundary focuses skip setup, flight-only events and replay fades', () => {
  const serve = read('sv.pinpoint'), lob = read('lb.forehand')
  const first = lessonStops(serve.id, serve.phases, 'slide')
  assert.equal(first.length, 3)
  assert.equal(first[0].name, 'slide')
  assert.ok(first.every(p => p.t > serve.phases.find(k => k.name === 'ready').t))
  const last = lessonStops(lob.id, lob.phases, 'guard')
  assert.equal(last.length, 3)
  assert.equal(last.at(-1).name, 'guard')
  assert.ok(last.every(p => p.frame !== 'flight' && !p.fade_ms))
})

test('impact rings mark the ball; arrows follow the incoming racket head over the last 5 ms', () => {
  for (const { id } of index) {
    const take = read(id), motion = new Motion(take), rig = new Rig(take)
    const samples = Stage.trackSamples(motion, rig)
    const marks = impactGuides(motion, samples)
    if (id.startsWith('fw.')) {
      if (id === 'fw.adjust') assert.ok(samples.some(s => s.ball), 'the feed is visible but never struck')
      assert.deepEqual(marks, [], id)
      continue
    }
    const hits = take.ball_spec.hits
    assert.equal(marks.length, hits.length, id)
    if (id === 'sv.serve_volley' || id === 'sl.approach') assert.equal(marks.length, 2, id)
    for (const [i, { phase }] of hits.entries()) {
      const { t, point, from, to } = marks[i], label = `${id}: ${phase}`
      const hit = take.phases.find(p => p.name === phase)
      assert.equal(t, hit.t, label)
      assert.deepEqual(point.toArray(), hit.ball, label)
      rig.pose(motion.at(t - 5 / take.duration_ms))
      assert.ok(from.distanceTo(rig.at('racket', 0, -rig.bones.racket, 0)) < 1e-6, label)
      rig.pose(motion.at(t))
      assert.ok(to.distanceTo(rig.at('racket', 0, -rig.bones.racket, 0)) < 1e-6, label)
      assert.ok(Math.abs(point.distanceTo(to) - BALL_R) < 0.1, label)
      // World axes in the authored takes: +x toward the net, +y up, +z to the right.
      const delta = to.clone().sub(from)
      assert.ok(delta.x > 0, label)
      if (id === 'fh.topspin' || id === 'sv.kick') assert.ok(delta.y > Math.abs(delta.z), label)
      if (id === 'sv.slice') assert.ok(delta.z > Math.abs(delta.y), label)
      if (id === 'sl.forehand' || id === 'sl.backhand') assert.ok(delta.y < 0, label)
    }
  }
})

test('an incomplete hit cannot borrow a nearby trail sample or suppress a later volley', () => {
  const take = read('sv.serve_volley'), motion = new Motion(take)
  const samples = Stage.trackSamples(motion, new Rig(take))
  const [serve, volley] = motion.hits
  for (const missing of [serve.t - 5 / motion.ms, serve.t]) {
    const rest = samples.filter(s => Math.abs(s.t - missing) > 1e-9)
    assert.deepEqual(impactGuides(motion, rest).map(m => m.t), [volley.t])
  }
  const absent = { ms: motion.ms, hits: [{ ...serve, point: null }] }
  assert.deepEqual(impactGuides(absent, samples), [])
})
