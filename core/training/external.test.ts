import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dedupeExternalTrainingFacts,
  externalTrainingKey,
  matchExternalTrainingFact,
  normalizeExternalTrainingFact,
  linkExternalTrainingFact,
  disconnectExternalTrainingFact,
  prepareExternalTrainingImport,
  planExternalTrainingImport,
  type ExternalTrainingFact,
} from './external.ts'

const fact: ExternalTrainingFact = {
  type: 'external-training',
  id: 'external-1',
  source: 'apple-health',
  externalId: 'workout-42',
  startedAt: '2026-12-14T08:00:00.000Z',
  endedAt: '2026-12-14T09:00:00.000Z',
  durationSeconds: 3600,
  activityType: 'tennis',
  heartRateAvg: 132,
  importedAt: '2026-12-14T10:00:00.000Z',
}

test('external facts have a stable source + external id key', () => {
  assert.equal(externalTrainingKey(fact), 'apple-health:workout-42')
})

test('normalizes provider input into a stable local-first entry', () => {
  const result = normalizeExternalTrainingFact(
    {
      source: 'health-connect',
      externalId: ' workout-7 ',
      startedAt: '2026-12-14T08:00:00.000Z',
      endedAt: '2026-12-14T09:00:00.000Z',
      durationSeconds: 3600,
      activityType: ' tennis ',
      heartRateAvg: 132,
      heartRateMax: 171,
    },
    '2026-12-14T10:00:00.000Z',
  )
  assert.equal(result.id, 'external:health-connect:workout-7')
  assert.equal(result.externalId, 'workout-7')
  assert.equal(result.activityType, 'tennis')
  assert.equal(result.linkStatus, 'unlinked')
})

test('rejects malformed provider facts before they enter the local-first store', () => {
  assert.throws(
    () =>
      normalizeExternalTrainingFact(
        {
          source: 'apple-health',
          externalId: '',
          startedAt: fact.startedAt,
          activityType: 'tennis',
        },
        fact.importedAt,
      ),
    /稳定 ID/,
  )
  assert.throws(
    () =>
      normalizeExternalTrainingFact(
        {
          source: 'apple-health',
          externalId: 'bad-heart-rate',
          startedAt: fact.startedAt,
          activityType: 'tennis',
          heartRateAvg: 180,
          heartRateMax: 160,
        },
        fact.importedAt,
      ),
    /平均心率/,
  )
})

test('repeat imports dedupe without touching the user training record', () => {
  const newer = {
    ...fact,
    id: 'external-2',
    heartRateAvg: 135,
    importedAt: '2026-12-14T10:01:00.000Z',
  }
  const result = dedupeExternalTrainingFacts([fact, newer])
  assert.equal(result.length, 1)
  assert.equal(result[0].id, 'external-2')
  assert.equal(result[0].heartRateAvg, 135)
})

test('a single nearby training can be linked', () => {
  assert.deepEqual(
    matchExternalTrainingFact(fact, [
      { id: 'training-1', startedAt: '2026-12-14T08:05:00.000Z' },
    ]),
    { trainingId: 'training-1', status: 'linked' },
  )
})

test('ambiguous nearby trainings remain a candidate instead of becoming fact', () => {
  assert.deepEqual(
    matchExternalTrainingFact(fact, [
      { id: 'training-1', startedAt: '2026-12-14T07:55:00.000Z' },
      { id: 'training-2', startedAt: '2026-12-14T08:04:00.000Z' },
    ]),
    { status: 'candidate' },
  )
})

test('distant or invalid timestamps remain unlinked', () => {
  assert.deepEqual(
    matchExternalTrainingFact(fact, [
      { id: 'training-1', startedAt: '2026-12-14T11:00:00.000Z' },
    ]),
    { status: 'unlinked' },
  )
  assert.deepEqual(
    matchExternalTrainingFact({ ...fact, startedAt: 'bad-date' }, []),
    { status: 'unlinked' },
  )
})

test('import planning writes only changed provider facts and leaves repeated import unchanged', () => {
  const existing = {
    ...fact,
    heartRateAvg: 132,
    linkedTrainingId: 'training-1',
    linkStatus: 'linked' as const,
  }
  const input = {
    source: existing.source,
    externalId: existing.externalId,
    startedAt: existing.startedAt,
    endedAt: existing.endedAt,
    durationSeconds: existing.durationSeconds,
    activityType: existing.activityType,
    heartRateAvg: existing.heartRateAvg,
  }
  const training = {
    id: 'training-1',
    startedAt: existing.startedAt,
    durationSeconds: existing.durationSeconds,
  }

  const unchanged = planExternalTrainingImport(
    [input],
    [existing],
    [training],
    existing.importedAt,
  )
  assert.equal(unchanged.writes.length, 0)
  assert.equal(unchanged.unchanged.length, 1)

  const changed = planExternalTrainingImport(
    [{ ...input, heartRateAvg: 140 }],
    [existing],
    [training],
    existing.importedAt,
  )
  assert.equal(changed.writes.length, 1)
  assert.equal(changed.writes[0].id, existing.id)
  assert.equal(changed.writes[0].heartRateAvg, 140)
  assert.equal(changed.writes[0].linkedTrainingId, 'training-1')

  const repeatedLater = planExternalTrainingImport(
    [input],
    [existing],
    [training],
    '2026-12-15T10:00:00.000Z',
  )
  assert.equal(repeatedLater.writes.length, 0)
  assert.equal(repeatedLater.unchanged.length, 1)
  assert.equal(repeatedLater.unchanged[0].id, existing.id)
})

test('provider refresh preserves an existing association and a manual disconnect stays disconnected', () => {
  const training = {
    id: 'training-sticky',
    startedAt: fact.startedAt,
    durationSeconds: fact.durationSeconds,
  }
  const linked = {
    ...fact,
    linkedTrainingId: training.id,
    linkStatus: 'linked' as const,
  }
  const input = {
    source: linked.source,
    externalId: linked.externalId,
    startedAt: linked.startedAt,
    endedAt: linked.endedAt,
    durationSeconds: linked.durationSeconds,
    activityType: linked.activityType,
    heartRateAvg: 145,
  }

  const refreshed = prepareExternalTrainingImport(
    [input],
    [linked],
    [training],
    '2026-12-15T10:00:00.000Z',
  ).find((item) => item.externalId === linked.externalId)
  assert.equal(refreshed?.linkedTrainingId, training.id)
  assert.equal(refreshed?.linkStatus, 'linked')
  assert.equal(refreshed?.heartRateAvg, 145)

  const disconnected = disconnectExternalTrainingFact(linked)
  const afterRefresh = prepareExternalTrainingImport(
    [input],
    [disconnected],
    [training],
    '2026-12-15T11:00:00.000Z',
  ).find((item) => item.externalId === linked.externalId)
  assert.equal(afterRefresh?.linkedTrainingId, undefined)
  assert.equal(afterRefresh?.linkStatus, 'unlinked')
  assert.equal(afterRefresh?.heartRateAvg, 145)
})

test('deleting or disconnecting an external fact never mutates the user training candidate', () => {
  const training = { id: 'training-original', startedAt: fact.startedAt }
  const before = JSON.stringify(training)
  const linked = linkExternalTrainingFact(fact, [training])

  assert.equal(linked.linkedTrainingId, training.id)

  const disconnected = disconnectExternalTrainingFact(linked)
  assert.equal(disconnected.linkedTrainingId, undefined)
  assert.equal(disconnected.linkStatus, 'unlinked')
  assert.equal(JSON.stringify(training), before)
})

test('linking stores only a confident training association and can be disconnected', () => {
  const linked = linkExternalTrainingFact(fact, [
    { id: 'training-1', startedAt: '2026-12-14T08:05:00.000Z' },
  ])
  assert.equal(linked.linkStatus, 'linked')
  assert.equal(linked.linkedTrainingId, 'training-1')

  const disconnected = disconnectExternalTrainingFact(linked)
  assert.equal(disconnected.linkStatus, 'unlinked')
  assert.equal(disconnected.linkedTrainingId, undefined)
})

test('ambiguous association stays candidate and never stores a guessed training id', () => {
  const candidate = linkExternalTrainingFact(fact, [
    { id: 'training-1', startedAt: '2026-12-14T07:55:00.000Z' },
    { id: 'training-2', startedAt: '2026-12-14T08:04:00.000Z' },
  ])
  assert.equal(candidate.linkStatus, 'candidate')
  assert.equal(candidate.linkedTrainingId, undefined)
})

test('batch import normalizes, links and idempotently refreshes provider facts', () => {
  const existing = [{ ...fact, heartRateAvg: 120 }]
  const imported = prepareExternalTrainingImport(
    [
      {
        source: 'apple-health',
        externalId: 'workout-42',
        startedAt: '2026-12-14T08:00:00.000Z',
        endedAt: '2026-12-14T09:00:00.000Z',
        durationSeconds: 3600,
        activityType: 'tennis',
        heartRateAvg: 139,
      },
      {
        source: 'health-connect',
        externalId: 'workout-99',
        startedAt: '2026-12-14T12:00:00.000Z',
        activityType: 'tennis',
      },
    ],
    existing,
    [{ id: 'training-1', startedAt: '2026-12-14T08:05:00.000Z' }],
    '2026-12-14T12:30:00.000Z',
  )

  assert.equal(imported.length, 2)
  const refreshed = imported.find((item) => item.externalId === 'workout-42')
  assert.equal(refreshed?.heartRateAvg, 139)
  assert.equal(refreshed?.linkedTrainingId, 'training-1')
  assert.equal(refreshed?.linkStatus, 'linked')

  const unlinked = imported.find((item) => item.externalId === 'workout-99')
  assert.equal(unlinked?.linkStatus, 'unlinked')
  assert.equal(unlinked?.linkedTrainingId, undefined)
})
