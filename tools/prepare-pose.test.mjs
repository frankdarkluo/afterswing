import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { packageBeta } from '../deploy/prepare-beta.mjs'
import { packagePose, poseFiles, preparePose } from '../deploy/prepare-pose.mjs'

// This is only a download/packaging fixture. Tests neither fetch the model nor run inference.
const data = Buffer.from('synthetic model bytes')
const expected = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') }
const response = body => new Response(body, { headers: { 'content-length': String(body.length) } })
const dir = 'frontend/assets/pose'
const task = `${dir}/pose_landmarker_full.task`

function fixture(t) {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), 'afterswing-pose-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  return { web: join(tmp, 'export'), out: join(tmp, 'site') }
}

test('Expo and Pages use the same seven project-relative local assets; recheck cached bytes without a second download', async t => {
  const { web, out } = fixture(t)
  const request = t.mock.fn((url, options) => {
    assert.equal(url, 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    assert.ok(options.signal instanceof AbortSignal)
    return new Response(data)
  })
  assert.equal(await preparePose(web, request, expected), true)
  assert.equal(await preparePose(web, request, expected), true)
  assert.equal(request.mock.callCount(), 1)
  assert.equal(poseFiles.length, 7)
  assert.deepEqual(poseFiles.slice().sort(), ['poseWorker.js', 'vision_bundle.js', 'pose_landmarker_full.task',
    'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'LICENSE', 'NOTICE'].map(f => `${dir}/${f}`).sort())
  assert.deepEqual(readFileSync(join(web, dir, 'poseWorker.js')), readFileSync(new URL('../frontend/src/training/poseWorker.js', import.meta.url)))
  assert.throws(() => packagePose(web, out), /姿态模型/) // The real pinned digest must refuse a fixture.
  writeFileSync(join(web, 'private.csv'), 'not for release')
  assert.equal(packagePose(web, out, expected), true)
  for (const file of poseFiles) assert.deepEqual(readFileSync(join(web, file)), readFileSync(join(out, file)))
  assert.equal(existsSync(join(out, 'private.csv')), false)
  writeFileSync(join(web, dir, 'poseWorker.js'), 'modified worker')
  assert.throws(() => packagePose(web, out, expected), /资源已变化/)
  assert.notEqual(readFileSync(join(out, dir, 'poseWorker.js'), 'utf8'), 'modified worker')
})

test('a bad cache, hash mismatch, HTTP failure or offline first start leaves ordinary notes usable without stale files', async t => {
  const { web, out } = fixture(t)
  const warn = t.mock.method(console, 'warn', () => {})
  const bad = Buffer.alloc(data.length)
  await preparePose(web, () => response(data), expected)
  writeFileSync(join(web, task), bad)
  const failures = [() => response(bad), () => response(data.subarray(1)), () => response(Buffer.concat([data, bad])),
    () => new Response(null, { status: 503 }), () => { throw Error('offline') }]
  for (const request of failures) {
    assert.equal(await preparePose(web, request, expected), false)
    assert.ok(poseFiles.every(file => !existsSync(join(web, file))))
    assert.equal(packagePose(web, out, expected), false)
  }
  assert.equal(warn.mock.callCount(), failures.length)
  assert.match(warn.mock.calls[0].arguments[0], /手动标记/)
})

test('unexpected files and linked destinations cannot enter Expo public/ or overwrite local files', async t => {
  const { web, out } = fixture(t)
  mkdirSync(join(web, dir), { recursive: true })
  writeFileSync(join(web, 'private.txt'), 'private')
  const request = t.mock.fn(() => response(data))
  await assert.rejects(preparePose(web, request, expected), /清单/)
  assert.ok(readdirSync(web).includes('private.txt'))
  rmSync(join(web, 'private.txt'))
  writeFileSync(out, 'preserve')
  for (const link of [symlinkSync, linkSync]) {
    link(out, join(web, task))
    await assert.rejects(preparePose(web, request, expected), /链接/)
    rmSync(join(web, task))
  }
  assert.equal(request.mock.callCount(), 0)
  assert.equal(readFileSync(out, 'utf8'), 'preserve')
})

test('standalone exports cannot smuggle arbitrary files alongside optional pose assets', t => {
  const { web, out } = fixture(t)
  mkdirSync(join(web, dir), { recursive: true })
  mkdirSync(join(web, '_expo/static/js/web'), { recursive: true })
  writeFileSync(join(web, 'index.html'), '<div id="root"></div><script src="/_expo/static/js/web/index-abc.js"></script>')
  writeFileSync(join(web, '_expo/static/js/web/index-abc.js'), 'local')
  writeFileSync(join(web, dir, 'private.csv'), 'not for release')
  assert.throws(() => packageBeta(web, { out, env: {} }), /清单/)
  assert.equal(existsSync(join(out, dir, 'private.csv')), false)
})
