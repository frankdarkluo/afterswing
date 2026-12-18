import test from 'node:test'
import assert from 'node:assert/strict'
import { drain, retryDelay, statements, type Change, type Queue } from './local.ts'

test('coalescing replaces the previous pending change for the same record', () => {
  const sql = statements({
    changeId: 'change-2',
    id: 'record-1',
    data: { value: 2 },
    baseVersion: 7,
  })

  assert.equal(sql[1][0], 'DELETE FROM pending WHERE id=? AND change_id<>?')
  assert.deepEqual(sql[1].slice(1), ['record-1', 'change-2'])
  assert.match(sql[2][0], /base_version/)
  assert.equal(sql[2].at(-1), '7')
})

test('delete preserves the base version in a tombstone change', () => {
  const sql = statements({
    changeId: 'delete-1',
    id: 'record-1',
    data: null,
    baseVersion: 9,
  })

  assert.equal(sql[0][0], 'DELETE FROM entries WHERE id=?')
  assert.equal(sql[2].at(-1), '9')
})

test('retry delay backs off and caps at one minute', () => {
  assert.equal(retryDelay(0), 1_000)
  assert.equal(retryDelay(1), 2_000)
  assert.equal(retryDelay(2), 4_000)
  assert.equal(retryDelay(20), 60_000)
})

test('drain acknowledges only a matching receipt', async () => {
  const change: Change<{ value: number }> = {
    changeId: 'change-1',
    id: 'record-1',
    data: { value: 1 },
  }
  let current: Change<{ value: number }> | undefined = change
  let acknowledged = ''

  const queue: Queue<{ value: number }> = {
    async first() {
      return current
    },
    async acknowledge(changeId) {
      acknowledged = changeId
      current = undefined
    },
  }

  await drain(queue, async (item) => ({ changeId: item.changeId }))
  assert.equal(acknowledged, 'change-1')
})

test('drain persists retry state after a failed send', async () => {
  const change: Change<{ value: number }> = {
    changeId: 'change-1',
    id: 'record-1',
    data: { value: 1 },
    attempts: 2,
  }
  let retried: { attempts: number; retryAt: number } | undefined

  const queue: Queue<{ value: number }> = {
    async first() {
      return change
    },
    async acknowledge() {
      assert.fail('failed changes must not be acknowledged')
    },
    async retry(_changeId, attempts, retryAt) {
      retried = { attempts, retryAt }
    },
  }

  await drain(
    queue,
    async () => {
      throw Error('offline')
    },
    10_000,
  )

  assert.deepEqual(retried, { attempts: 3, retryAt: 18_000 })
})
