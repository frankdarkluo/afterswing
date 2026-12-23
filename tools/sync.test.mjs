import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { PGlite } from '@electric-sql/pglite'
import { schema, statements } from '@afterswing/core'
import { edit, guest, resolve, synchronize, visible } from '../frontend/src/training/data/replica.ts'
import { indexedStore } from '../frontend/src/training/data/indexed.ts'
import { sqliteStore } from '../frontend/src/training/data/sqlite.ts'
import { advise } from '../core/coaching/notebook.mjs'

const a = randomUUID(),
  b = randomUUID()
const note = (id, text) => ({ id, date: '2026-12-14', text, rawText: '最初原话', kind: '自练', blocks: [] })
const put = (db, id, text, owner = a) =>
  db.update(owner, id, (old) => edit(owner, id, text === null ? null : note(id, text), randomUUID(), 7, old))
const web = (name = randomUUID()) => indexedStore(randomUUID, name)
const local = (db) => {
  const queries = {
    async runAsync(q, ...params) {
      db.prepare(q).run(...params)
    },
    async getAllAsync(q, ...params) {
      return db.prepare(q).all(...params)
    },
  }
  return sqliteStore(
    queries,
    async (work) => {
      db.exec('BEGIN')
      try {
        await work(queries)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    randomUUID,
  )
}

test('IndexedDB v1 upgrade, anonymous offline write and restart do not send any records', async () => {
  const name = randomUUID()
  const v1 = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('entries').createIndex('updated', 'updated')
    },
  })
  await v1.put('entries', { data: note('1', '原话'), updated: 5 }, '1')
  v1.close()
  let db = await web(name)
  await put(db, '2', '新笔记', guest)
  await synchronize(db, guest, { push: assert.fail, pull: assert.fail })
  db.close()
  db = await web(name)
  assert.deepEqual(
    visible(await db.rows(guest)).map((r) => r.text),
    ['原话', '新笔记'],
  )
  assert.ok((await db.rows(guest)).every((r) => r.pending))
  assert.deepEqual(await db.rows(a), [])
  db.close()
})

test('SQLite migrates a legacy backlog and preserves deletes atomically across reopen', async () => {
  const sql = new DatabaseSync(':memory:')
  sql.exec(schema)
  for (const [id, data] of [
    ['1', note('1', '原文')],
    ['2', null],
  ])
    for (const [q, ...args] of statements({ id, data, changeId: randomUUID() })) sql.prepare(q).run(...args)
  let db = await local(sql)
  assert.equal((await db.rows(guest)).length, 2)
  assert.equal(visible(await db.rows(guest))[0].text, '原文')
  await put(db, '1', 'offline')
  sql.exec("CREATE TRIGGER stop_write BEFORE INSERT ON replicas BEGIN SELECT raise(ABORT,'full'); END")
  await assert.rejects(put(db, '1', 'lost'))
  sql.exec('DROP TRIGGER stop_write')
  db = await local(sql)
  const [r] = await db.rows(a)
  assert.equal(r.data.text, 'offline')
  assert.ok(r.pending.changeId)
  await put(db, '1', null)
  assert.equal(JSON.stringify(await db.rows(a)).includes('offline'), false)
  assert.equal((await db.rows(a))[0].data, null)
  sql.close()
})

test('DNS, expired token, partial push, backoff, wrong ACK and edit in flight', async () => {
  const name = randomUUID()
  let db = await web(name)
  await put(db, '1', 'A')
  await put(db, '2', 'B')
  const send = {
    pull: async () => [],
    push: async (row) => {
      if (row.id === '2') throw Error('DNS')
      return { ack: row.pending.changeId, revision: 1 }
    },
  }
  await assert.rejects(synchronize(db, a, send, 100))
  db.close()
  db = await web(name)
  const [done, queued] = await db.rows(a)
  assert.ok(!done.pending)
  assert.equal(queued.pending.nextAttemptAt, 2100)
  await synchronize(db, a, { ...send, push: assert.fail }, 2000)
  await assert.rejects(
    synchronize(
      db,
      a,
      {
        ...send,
        push: async () => {
          throw Error('token expired')
        },
      },
      2100,
    ),
  )
  await assert.rejects(
    synchronize(db, a, { ...send, push: async () => ({ ack: randomUUID(), revision: 2 }) }, 6100),
  )
  assert.equal((await db.rows(a))[1].pending.changeId, queued.pending.changeId)
  await synchronize(
    db,
    a,
    {
      ...send,
      push: async (row) => {
        await put(db, '2', 'later')
        return { ack: row.pending.changeId, revision: 2 }
      },
    },
    14100,
  )
  const later = (await db.rows(a))[1]
  assert.equal(later.data.text, 'later')
  assert.equal(later.revision, 2)
  assert.ok(later.pending)
  db.close()
})

test('reconnecting or checking manually retries a failed change, without re-sending an active attempt', async () => {
  const db = await web()
  await put(db, '1', '球场断网')
  const failed = { push: async () => { throw Error('offline') }, pull: async () => [] }
  await assert.rejects(synchronize(db, a, failed, 100), /offline/)
  const change = (await db.rows(a))[0].pending.changeId
  const idle = { ...failed, push: assert.fail }
  await synchronize(db, a, idle, 101) // Background polling respects the saved delay.
  let attempts = 0
  await synchronize(db, a, {
    ...failed,
    async push(row) {
      attempts++
      assert.equal(row.pending.changeId, change)
      await synchronize(db, a, idle, 103, true) // A second tab also came online.
      return { ack: change, revision: 1 }
    },
  }, 102, true)
  assert.equal(attempts, 1)
  assert.equal((await db.rows(a))[0].pending, undefined)
  db.close()
})

test('migrated PostgreSQL with authenticated roles: isolation, replay, two devices, conflicts, tombstones', async (t) => {
  const pg = await PGlite.create()
  t.after(() => pg.close())
  await pg.exec(`create role anon; create role authenticated;
   create schema auth; create table auth.users(id uuid primary key);
   insert into auth.users values ('${a}'),('${b}');
   create function auth.uid() returns uuid language sql stable as
   $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
   grant usage on schema auth to authenticated;`)
  await pg.exec(
    readFileSync(new URL('../backend/database/supabase/migrations/20261214000100_notebook.sql', import.meta.url), 'utf8'),
  )
  const login = async (id) => pg.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id}'`)
  const cloud = {
    async push(r) {
      const params = [
        r.owner,
        r.pending.changeId,
        r.id,
        r.kind,
        r.revision,
        r.created,
        r.data === null ? null : JSON.stringify(r.data),
      ]
      return (await pg.query('select public.apply_notebook_change($1,$2,$3,$4,$5,$6,$7) as reply', params))
        .rows[0].reply
    },
    async pull(owner, cursor) {
      return (
        await pg.query(
          'select * from public.notebook_entries where user_id=$1 and revision>$2 order by revision limit 1',
          [owner, cursor],
        )
      ).rows
    },
  }
  const one = await web(),
    two = await web()
  const noteId = randomUUID(),
    another = randomUUID()
  await login(a)
  await put(one, noteId, 'initial')
  const [original] = await one.rows(a)
  const ack = await cloud.push(original)
  assert.deepEqual(await cloud.push(original), ack)
  await synchronize(one, a, cloud)
  await synchronize(two, a, cloud)
  assert.equal(visible(await two.rows(a))[0].text, 'initial')
  await login(b)
  assert.deepEqual(await cloud.pull(a, 0), [])
  await assert.rejects(cloud.push(original), /Account mismatch/)
  for (const q of [
    'update public.notebook_entries set payload=null',
    'delete from public.notebook_entries',
    'insert into public.notebook_entries default values',
    'select * from public.notebook_receipts',
  ])
    await assert.rejects(pg.exec(q), /permission denied/)
  await pg.exec('reset role;set role anon')
  await assert.rejects(cloud.push(original), /permission denied/)
  await login(a)
  await put(one, noteId, 'device one')
  await put(one, another, 'next page')
  await synchronize(one, a, cloud)
  assert.deepEqual(await cloud.push(original), ack)
  await put(two, noteId, 'device two')
  await synchronize(two, a, cloud)
  let conflict = (await two.rows(a)).find((r) => r.id === noteId)
  assert.equal(conflict.conflict.payload.text, 'device one')
  assert.equal(conflict.data.text, 'device two')
  assert.equal((await two.rows(a)).length, 2)
  await two.update(a, noteId, (r) => resolve(r, true, randomUUID(), 9))
  await synchronize(two, a, cloud)
  await synchronize(one, a, cloud)
  assert.equal((await one.rows(a)).find((r) => r.id === noteId).data.text, 'device two')
  await put(one, noteId, null)
  await put(one, another, null)
  await synchronize(one, a, cloud)
  await put(two, noteId, 'offline')
  await synchronize(two, a, cloud)
  assert.deepEqual(visible(await two.rows(a)), [])
  conflict = (await two.rows(a)).find((r) => r.id === noteId)
  assert.equal(conflict.data.text, 'offline')
  assert.equal(conflict.conflict.deleted, true)
  assert.throws(() => resolve(conflict, true, randomUUID(), 10))
  const stale = { ...conflict, revision: conflict.conflict.revision }
  assert.equal((await cloud.push(stale)).conflict.deleted, true)
  assert.ok((await cloud.pull(a, 0))[0].deleted)
  const feedback = { ...advise('正手老下网', []), id: randomUUID(), date: '2026-12-14', result: '没帮助' }
  const profile = { id: 'profile', type: 'profile', goal: '练习正手' }
  for (const data of [profile, feedback])
    await one.update(a, data.id, () => edit(a, data.id, data, randomUUID(), 120))
  await synchronize(one, a, cloud)
  const nativeDb = new DatabaseSync(':memory:')
  const native = await local(nativeDb)
  await synchronize(native, a, cloud)
  const restored = visible(await native.rows(a))
  assert.equal(restored.find((e) => e.type === 'profile').goal, profile.goal)
  assert.notEqual(advise('正手老下网', restored).lesson.id, feedback.lesson.id)
  assert.equal(visible(await native.rows(b)).length, 0)
  nativeDb.close()
  one.close()
  two.close()
})
test('coach requirements take priority and do not overwrite training facts', () => {
  const instruction = { hasCoach: true, coachNote: '发球先练抛球' }
  const raw = note('a', '发球双误')
  assert.match(advise('明天练什么？', [raw], instruction).reply, /发球先练抛球/)
  assert.equal(raw.rawText, '最初原话')
  assert.ok(advise('正手总下网', [raw], instruction).lesson)
  assert.equal(advise('发球手腕疼', [raw], instruction).lesson, undefined)
})
test('remote account mismatch or invalid data cannot advance a cursor or damage offline notes', async () => {
  const db = await web()
  const id = randomUUID()
  await put(db, id, '留在本机')
  const row = {
    entity_id: id,
    user_id: a,
    entity_type: 'training',
    change_id: randomUUID(),
    created_ms: 1,
    revision: 5,
    deleted: false,
    payload: note(id, '远端'),
  }
  for (const bad of [
    { ...row, user_id: b },
    { ...row, payload: { id, blocks: [{}] } },
  ]) {
    await assert.rejects(
      synchronize(db, a, {
        push: async (r) => ({ ack: r.pending.changeId, revision: 1 }),
        pull: async () => [bad],
      }),
    )
    assert.equal(await db.cursor(a), 0)
    assert.equal(visible(await db.rows(a))[0].text, '留在本机')
  }
  db.close()
})

test('external fact survives pull and reload, then unlink and tombstone remove only its evidence', async () => {
  const { personalModel, normalizeExternalTrainingFact } = await import('@afterswing/core')
  const name = randomUUID()
  let db = await web(name)
  const training = note(randomUUID(), '今天练球')
  const date = training.date
  const fact = {
    ...normalizeExternalTrainingFact(
      { source: 'other', externalId: 'activity', startedAt: date, activityType: 'tennis' },
      date,
    ),
    linkedTrainingId: training.id,
    linkStatus: 'linked',
  }
  const turn = {
    id: randomUUID(),
    type: 'coach',
    topic: '正手',
    date,
    text: '正手下网',
    reply: '',
    evidence: training.id,
    lesson: { id: 'height', cue: '过网', guess: '球路偏低', how: '练习', check: '观察', card: 'fh' },
    assessments: [
      { source: 'external-training', observationId: fact.id, kind: 'support', reviewedBy: 'coach' },
    ],
  }
  const changes = []
  async function pull(payload, entity_type = 'external-training') {
    changes.push({
      user_id: a,
      entity_type,
      entity_id: payload?.id ?? fact.id,
      payload,
      deleted: !payload,
      change_id: randomUUID(),
      revision: changes.length + 1,
      created_ms: 7,
    })
    await synchronize(db, a, { push: assert.fail, pull: async (_, after) => changes.slice(after) })
  }
  const rebuild = async () => personalModel(visible(await db.rows(a)), date)
  await pull(training, 'training')
  await pull(turn, 'coach')
  await pull(fact)
  const before = await rebuild()
  assert.deepEqual(before, personalModel([training, turn, fact], date))
  assert.equal(before.hypotheses[0].score, 60)
  db.close()
  db = await web(name)
  assert.deepEqual(await rebuild(), before)
  await pull({ ...fact, linkStatus: 'unlinked', linkedTrainingId: undefined })
  assert.equal((await rebuild()).hypotheses[0].score, 40)
  await pull(null)
  assert.deepEqual(await rebuild(), personalModel([turn, training], date))
  db.close()
})
