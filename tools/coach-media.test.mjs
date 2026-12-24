import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { clips, publicCards } from '../core/coaching/library.ts'
import { publicFiles } from '../deploy/public-files.mjs'
import { cardEntry, checkEntry, tacticBoard, takeFor, viewerQuery } from '../frontend/src/technique/demo.ts'
import { viewerHref } from '../frontend/src/ui/design.ts'

const card = id => publicCards.find(c => c.id === id)
const entry = (id, tags = [], backhandDemo, web = true, has = () => true) =>
  checkEntry(card(id), { id: 'PRIVATE-check', tags, backhandDemo }, web, has)

test('native opens the same public 3D lesson as the relative web link', () => {
  const serve = card('sv-20')
  const query = viewerQuery(serve, takeFor(serve), true)
  const path = `docs/design/v3/viewer3d/?entry=notebook&${query}`
  assert.equal(viewerHref(query, true), `./${path}`)
  assert.equal(viewerHref(query, false), `https://www.frankgqluo.xyz/afterswing/${path}`)
})

test('the selected side owns the clip, clock, poster and 3D range; mirroring never changes stroke', () => {
  for (const id of ['dr-01', 'dr-02', 'dr-03', 'vo-01', 'vo-02', 'vo-03', 'vo-04']) {
    const target = entry(id, ['比赛', '反手'])
    assert.equal(target.check.view, 'film')
    const take = takeFor(card(id), target.backhandDemo)
    const alternate = clips[id].alternate
    assert.equal(take.film, alternate.id)
    assert.equal(take.start, alternate.seconds[0])
    assert.equal(take.poster, alternate.phases[0])
    assert.equal(take.caption, alternate.cue)
    const query = viewerQuery(card(id), take, true)
    assert.equal(query.get('stroke'), alternate.id)
    assert.equal(query.get('from'), id)
    assert.equal(query.get('mirror'), '1')
    assert.equal(query.get('phase'), alternate.phases[0])
    assert.equal(query.get('until'), alternate.phases.at(-1))
    assert.doesNotMatch(query.toString(), /PRIVATE/)
    query.delete('mirror')
    assert.deepEqual(query, viewerQuery(card(id), take, false))
    assert.equal(entry(id, [], true).backhandDemo, true)
    assert.equal(entry(id, ['正手'], true).backhandDemo, false)
    assert.equal(entry(id, ['反手'], true, false, film => film !== alternate.id).check.view, 'text')
  }
})

test('single-sided takes stay readable without offering the wrong side or inventing a missing source', () => {
  for (const [id, side] of [['dr-04', '正手'], ['vo-05', '正手'], ['vo-06', '反手'], ['vo-07', '正手'],
    ['vo-08', '反手'], ['fh-05', '正手'], ['bh-02', '反手'], ['sv-23', '正手']]) {
    assert.equal(entry(id, [side]).check.view, 'film', id)
    const wrong = side === '反手' ? '正手' : '反手'
    assert.equal(entry(id, [wrong]).check.view, 'text', id)
    assert.equal(cardEntry(card(id), [wrong]).missingSide, wrong, id)
    assert.equal(cardEntry(card(id), [side]).missingSide, undefined, id)
    assert.equal(entry(id, [], undefined, false, () => false).check.view, 'text', id)
  }
  const drop = takeFor(card('dr-04'))
  assert.equal(drop.film, 'dr-04')
  assert.equal(drop.wide, true)
  assert.deepEqual(Object.fromEntries(viewerQuery(card('dr-04'), drop, false)), {
    stroke: 'dr.forehand', from: 'dr-04', flat: 'dr-04', phase: 'contact', until: 'first_bounce',
    view: 'side', speed: '0.5', parts: 'torso,racket,ball',
  })
})

test('a serve comparison is not a backhand; starts are from the actual serve or footwork chapter', () => {
  for (const [id, film, phase] of [['sv-01', 'sv.flat', 'catch'], ['sv-20', 'sv.kick', 'drop'],
    ['sv-21', 'sv.flat', 'ready'], ['fw-04', 'fw.adjust', 'step2']]) {
    const link = entry(id, ['反手'], true, false, asset => asset === film)
    assert.equal(link.check.view, 'film', id)
    const take = takeFor(card(id), link.backhandDemo)
    assert.equal(take.film, film)
    assert.equal(take.phases[0], phase)
    assert.equal(take.start, card(id).closeup.seconds[0])
  }
})

test('only published tactic sequences open as diagrams; native retains the text card', () => {
  for (const id of ['tc-01', 'tc-02', 'tc-03', 'tc-04', 'tc-05', 'dr-05']) {
    assert.equal(entry(id).check.view, 'board')
    assert.equal(entry(id, [], false, false).check.view, 'text')
    assert.equal(takeFor(card(id)).film, undefined)
    const steps = tacticBoard(id, true)
    assert.equal(steps.length, 3)
    for (const { asset } of steps) for (const theme of ['light', 'dark']) {
      const path = `content/media/figure/${asset}-${theme}.svg`
      assert.ok(publicFiles.has(path) && existsSync(new URL(`../${path}`, import.meta.url)), path)
    }
  }
  assert.equal(tacticBoard('mt-01', true), undefined)
  assert.equal(tacticBoard('dr-04', true), undefined)
})
