import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { openAccess } from '../backend/coach/access.mjs'

const day = 86_400_000
const limits = { perMinute: 1, perDay: 2, totalPerDay: 3 }
const activate = (db) => db.redeem(db.issue().code).token

function temporaryDb(t) {
  const dir = mkdtempSync(join(tmpdir(), 'afterswing-access-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'access.sqlite')
}

if (!isMainThread) {
  const db = openAccess(workerData.file, () => 0)
  parentPort.postMessage('ready')
  await once(parentPort, 'message')
  const redeemed = !!db.redeem(workerData.code)
  const result = db.reserve(workerData.token, { ...limits, totalPerDay: 1 })
  db.close()
  parentPort.postMessage({ redeemed, result })
} else {
  test('invite is one-use for seven days; the independent 30-day session starts at redemption', (t) => {
    let now = Date.UTC(2026, 11, 1)
    const db = openAccess(':memory:', () => now)
    t.after(() => db.close())
    const { code, expiresAt } = db.issue()
    const unused = db.issue()
    assert.match(code, /^AS(?:-[A-HJ-NP-Z2-9]{4}){5}$/)
    assert.equal(expiresAt, now + 7 * day)
    for (const bad of [null, 1, {}, '', code + '!', code.repeat(3)]) assert.equal(db.redeem(bad), null)
    now = expiresAt - 1
    const session = db.redeem('\n' + code.toLowerCase().replaceAll('-', ' ') + '\t')
    assert.match(session.token, /^[A-Za-z0-9_-]{43}$/)
    assert.equal(session.expiresAt, now + 30 * day)
    assert.equal(db.redeem(code), null)
    now++
    assert.equal(db.redeem(unused.code), null)
    now = session.expiresAt - 1
    assert.equal(db.reserve(session.token, limits), 'ok')
    now++
    assert.equal(db.reserve(session.token, limits), 'unauthorized')
    assert.equal(db.logout(session.token), false)
  })

  test('revocation applies to either stage; logout does not reactivate an invitation', (t) => {
    const db = openAccess(':memory:')
    t.after(() => db.close())
    const first = db.issue(), second = db.issue(), third = db.issue()
    assert.ok(db.revoke(first.id))
    assert.equal(db.redeem(first.code), null)
    assert.equal(db.revoke(first.id), false)
    const { token } = db.redeem(second.code)
    assert.ok(db.revoke(second.id))
    const active = db.redeem(third.code).token
    for (const bad of [undefined, 7, {}, third.code, active + ' ', token]) {
      assert.equal(db.reserve(bad, limits), 'unauthorized')
      assert.equal(db.logout(bad), false)
    }
    assert.equal(db.reserve(active, limits), 'ok')
    assert.ok(db.logout(active))
    assert.equal(db.logout(active), false)
    assert.equal(db.reserve(active, limits), 'unauthorized')
    assert.equal(db.redeem(third.code), null)
  })

  test('UTC minute and day quotas survive restart; refusals are free and logout cannot refund global usage', (t) => {
    const path = temporaryDb(t)
    let now = Date.UTC(2026, 11, 1, 23, 58, 59, 999)
    let db = openAccess(path, () => now)
    const a = activate(db), b = activate(db)
    assert.throws(() => db.reserve(a, { ...limits, totalPerDay: NaN }))
    assert.equal(db.reserve(a, limits), 'ok')
    db.close()
    db = openAccess(path, () => now)
    assert.equal(db.reserve(a, limits), 'rate')
    now++
    assert.equal(db.reserve(a, limits), 'ok')
    assert.equal(db.reserve(a, limits), 'quota')
    assert.ok(db.logout(a))
    assert.equal(db.reserve(b, limits), 'ok')
    assert.equal(db.reserve(b, limits), 'quota')
    now += 60_000
    assert.equal(db.reserve(b, limits), 'ok')
    now += 60_000
    assert.equal(db.reserve(b, limits), 'ok')
    db.close()
  })

  test('two SQLite writers cannot redeem the same invitation or both take the final slot', async (t) => {
    const file = temporaryDb(t)
    const db = openAccess(file, () => 0)
    const { code } = db.issue()
    const tokens = [activate(db), activate(db)]
    db.close()
    const workers = tokens.map((token) => new Worker(new URL(import.meta.url), { workerData: { file, code, token } }))
    try {
      await Promise.all(workers.map((worker) => once(worker, 'message')))
      const results = Promise.all(workers.map((worker) => once(worker, 'message')))
      for (const worker of workers) worker.postMessage('start')
      const rows = (await results).flat()
      assert.equal(rows.filter((row) => row.redeemed).length, 1)
      assert.deepEqual(rows.map((row) => row.result).sort(), ['ok', 'quota'])
    } finally {
      await Promise.all(workers.map((worker) => worker.terminate()))
    }
  })

  test('local CLI requires a private path, stores no original codes or tokens, and revokes by public ID', (t) => {
    const path = temporaryDb(t)
    const admin = join(import.meta.dirname, '../backend/coach/admin.mjs')
    const run = (args, env = { COACH_DB: path }) => {
      const result = spawnSync(process.execPath, [admin, ...args], { env, encoding: 'utf8' })
      assert.ifError(result.error)
      return result
    }
    assert.throws(() => openAccess('relative.sqlite'), /COACH_DB/)
    assert.throws(() => openAccess(join(import.meta.dirname, 'access.sqlite')), /目录之外/)
    assert.equal(run(['issue'], {}).status, 1)
    assert.equal(run(['issue', 'extra']).status, 1)
    const issued = run(['issue'])
    assert.equal(issued.status, 0)
    const { code, id } = JSON.parse(issued.stdout)
    assert.equal(statSync(path).mode & 0o077, 0)
    for (const text of [code, code.replaceAll('-', '')]) assert.ok(!readFileSync(path).includes(text))
    const db = openAccess(path)
    const { token } = db.redeem(code)
    assert.ok(!readFileSync(path).includes(token))
    assert.equal(run(['revoke', id]).status, 0)
    assert.equal(db.reserve(token, limits), 'unauthorized')
    db.close()
    assert.equal(run(['revoke', id]).status, 1)
    chmodSync(path, 0o644)
    assert.throws(() => openAccess(path), /COACH_DB/)
  })
}
