import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import 'fake-indexeddb/auto'
import { savePlan } from '../core/coaching/planExchange.ts'
import { runRevision, runTraining } from '../core/training/planRuns.ts'
import { ExchangeChanged, readExchange, saveExchange } from '../frontend/src/training/data/exchangeJournal.ts'
import { sqliteExchange } from '../frontend/src/training/data/exchangeStore.ts'
import { indexedExchange, temporaryExchange } from '../frontend/src/training/data/exchangeStore.web.ts'

const board = () => ({
  plans: [],
  pending: {
    requestId: randomUUID(), day: '2026-12-27', cardId: 'fh-17', situation: '对拉', minutes: 20,
    profile: false, practice: false, visual: false, fingerprint: 'a'.repeat(64),
  },
})

function web(t) {
  const name = randomUUID()
  return {
    async open() {
      const db = await indexedExchange(name)
      t.after(() => db.close())
      return db
    },
    fail() {
      const put = IDBObjectStore.prototype.put
      t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
        const request = put.apply(this, args)
        this.transaction.abort()
        return request
      }, { times: 1 })
    },
  }
}

function native(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  return {
    open: () => sqliteExchange({
      async runAsync(q, ...args) { return sql.prepare(q).run(...args) },
      async getFirstAsync(q, ...args) { return sql.prepare(q).get(...args) ?? null },
    }),
    fail() {
      sql.exec("CREATE TRIGGER stop_write BEFORE UPDATE ON exchange BEGIN SELECT raise(ABORT,'full'); END")
    },
  }
}

for (const [name, fixture] of Object.entries({ IndexedDB: web, SQLite: native })) {
  test(`${name}: plan exchanges are owner-local and stale edits cannot undo a newer save or deletion`, async t => {
    const { open } = fixture(t)
    const first = await open(), second = await open(), owner = randomUUID()
    const before = await readExchange(first, owner)
    const other = await readExchange(second, owner)
    assert.deepEqual(before.state, { plans: [] })
    const writes = await Promise.allSettled([saveExchange(first, before, board()), saveExchange(second, other, board())])
    const won = writes.findIndex(w => w.status === 'fulfilled')
    assert.ok(won !== -1 && writes[1 - won].reason instanceof ExchangeChanged)
    const saved = writes[won].value
    assert.deepEqual(await readExchange(await open(), owner), saved)
    assert.deepEqual((await readExchange(first, 'local')).state, { plans: [] })
    const guest = await saveExchange(first, await readExchange(first, 'local'), board())
    const ticket = saved.state.pending
    const accepted = savePlan(saved.state, ticket, ticket.day, randomUUID(), [
      { focus: '正手上旋', situation: '对拉', instruction: '和同伴慢速对拉。', sets: 2, reps: 5 },
      { focus: '上旋发球', situation: '自练', instruction: '瞄准中路。', sets: 1, reps: 20, successCriteria: '发入对应发球区' },
    ], { requestId: ticket.requestId })
    const plan = await saveExchange(first, saved, accepted)
    assert.doesNotMatch(plan.raw, /pending|fingerprint|profile|practice|visual/)
    const items = [{ focus: '正手上旋', status: '练过', note: '还不确定' }, { focus: '上旋发球', status: '跳过' }]
    const session = runTraining(randomUUID(), ticket.day, items, '这是球记，不是练习反馈。')
    const run = { trainingId: session.id, date: session.date, revision: runRevision(session), items }
    const feedback = await saveExchange(second, plan, { plans: [{ ...accepted.plans[0], runs: [run] }] })
    assert.doesNotMatch(feedback.raw, /这是球记/)
    assert.deepEqual(await readExchange(await open(), owner), feedback)
    await assert.rejects(saveExchange(first, plan, { plans: [] }), ExchangeChanged)
    await saveExchange(second, feedback, { plans: [] })
    await assert.rejects(saveExchange(first, feedback, accepted), ExchangeChanged)
    assert.deepEqual((await readExchange(first, owner)).state, { plans: [] })
    assert.deepEqual(await readExchange(second, 'local'), guest)
  })

  test(`${name}: old local plans remain readable; only a confirmed edit converts them, never an unknown state`, async t => {
    const { open } = fixture(t)
    const db = await open()
    const plan = {
      instruction: '和同伴慢速对拉，注意风向。', cue: '让球过网。', sets: 2, reps: 5,
      successCriteria: '落在界内。', verificationMethod: '数一组落在界内的球。',
    }
    const old = {
      id: randomUUID(), date: '2026-12-26', source: 'external', cardId: 'fh-17', situation: '对拉', minutes: 20,
      plan, outcome: { date: '2026-12-27', attempts: 10, successfulAttempts: 8, userFeedback: '还不确定' },
      nextCheck: '过网留出弧线了吗？',
    }
    const raw = JSON.stringify({ ...board(), plans: [old] })
    await db.replace('local', undefined, raw)
    const snapshot = await readExchange(db, 'local')
    assert.equal(await db.read('local'), raw)
    const [migrated] = snapshot.state.plans
    assert.equal(migrated.items[0].focus, '正手上旋')
    assert.deepEqual(migrated.legacy, { plan, nextCheck: old.nextCheck, outcome: old.outcome })
    const next = await saveExchange(db, snapshot, { plans: [migrated] })
    assert.deepEqual(await readExchange(await open(), 'local'), next)
    await assert.rejects(saveExchange(db, snapshot, { plans: [] }), ExchangeChanged)
    const future = JSON.stringify({ plans: [{ ...old, status: 'unknown' }] })
    await db.replace('other', undefined, future)
    await assert.rejects(readExchange(db, 'other'), /无法识别/)
    assert.equal(await db.read('other'), future)
  })

  test(`${name}: a corrupt row, invalid edit or failed commit does not silently replace a plan`, async t => {
    const { open, fail } = fixture(t)
    const db = await open()
    const secret = '仅用于检验错误文案的私有内容'
    await db.replace('broken', undefined, `{${secret}`)
    await assert.rejects(readExchange(db, 'broken'), error => !error.message.includes(secret))
    assert.equal(await db.read('broken'), `{${secret}`)
    const saved = await saveExchange(db, await readExchange(db, 'local'), board())
    await assert.rejects(saveExchange(db, saved, { plans: [secret] }), error => !error.message.includes(secret))
    fail()
    await assert.rejects(saveExchange(db, saved, { plans: [] }))
    assert.deepEqual(await readExchange(db, 'local'), saved)
  })
}

test('temporary plan exchanges are lost on reload and never open IndexedDB', async () => {
  const before = await indexedDB.databases()
  const demo = temporaryExchange()
  const saved = await saveExchange(demo, await readExchange(demo, 'local'), board())
  assert.deepEqual(await readExchange(demo, 'local'), saved)
  assert.deepEqual((await readExchange(temporaryExchange(), 'local')).state, { plans: [] })
  assert.deepEqual(await indexedDB.databases(), before)
})
