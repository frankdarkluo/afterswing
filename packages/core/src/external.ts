export type ExternalTrainingSource =
  | 'apple-health'
  | 'health-connect'
  | 'huawei-health'
  | 'xiaomi-health'
  | 'other'

export type ExternalTrainingFact = {
  type: 'external-training'
  id: string
  source: ExternalTrainingSource
  externalId: string
  startedAt: string
  endedAt?: string
  durationSeconds?: number
  activityType: string
  heartRateAvg?: number
  heartRateMax?: number
  calories?: number
  distanceMeters?: number
  rawMetadataDigest?: string
  linkedTrainingId?: string
  linkStatus?: 'linked' | 'candidate' | 'unlinked'
  importedAt: string
}

export type ExternalTrainingInput = Omit<
  ExternalTrainingFact,
  'type' | 'id' | 'importedAt' | 'linkedTrainingId' | 'linkStatus'
>

function finiteNonNegative(value?: number) {
  return value === undefined || (Number.isFinite(value) && value >= 0)
}

export function normalizeExternalTrainingFact(
  input: ExternalTrainingInput,
  importedAt: string,
): ExternalTrainingFact {
  const started = Date.parse(input.startedAt)
  const ended = input.endedAt ? Date.parse(input.endedAt) : undefined
  if (!input.externalId.trim()) throw Error('外部训练缺少稳定 ID')
  if (!input.activityType.trim()) throw Error('外部训练缺少活动类型')
  if (!Number.isFinite(started)) throw Error('外部训练开始时间无效')
  if (ended !== undefined && (!Number.isFinite(ended) || ended < started)) {
    throw Error('外部训练结束时间无效')
  }
  for (const value of [
    input.durationSeconds,
    input.heartRateAvg,
    input.heartRateMax,
    input.calories,
    input.distanceMeters,
  ]) {
    if (!finiteNonNegative(value)) throw Error('外部训练数值无效')
  }
  if (
    input.heartRateAvg !== undefined
    && input.heartRateMax !== undefined
    && input.heartRateAvg > input.heartRateMax
  ) {
    throw Error('平均心率不能高于最高心率')
  }

  const key = `${input.source}:${input.externalId.trim()}`
  return {
    type: 'external-training',
    ...input,
    externalId: input.externalId.trim(),
    activityType: input.activityType.trim(),
    id: `external:${key}`,
    importedAt,
    linkStatus: 'unlinked',
  }
}

export function externalTrainingKey(
  fact: Pick<ExternalTrainingFact, 'source' | 'externalId'>,
) {
  return `${fact.source}:${fact.externalId}`
}

export function dedupeExternalTrainingFacts(
  facts: ExternalTrainingFact[],
): ExternalTrainingFact[] {
  const byKey = new Map<string, ExternalTrainingFact>()
  for (const fact of facts) {
    const key = externalTrainingKey(fact)
    const previous = byKey.get(key)
    // Facts are ordered oldest-to-newest by the caller. On an equal importedAt,
    // prefer the later item so a provider refresh in the same import instant can
    // replace stale values. planExternalTrainingImport still compares the final
    // fact against the previous persisted fact and suppresses a truly unchanged
    // re-import, so this does not create redundant writes.
    if (!previous || fact.importedAt >= previous.importedAt) byKey.set(key, fact)
  }
  return [...byKey.values()]
}

export type TrainingTimeCandidate = {
  id: string
  startedAt: string
  durationSeconds?: number
}

export function matchExternalTrainingFact(
  fact: ExternalTrainingFact,
  trainings: TrainingTimeCandidate[],
  toleranceSeconds = 30 * 60,
): { trainingId?: string; status: 'linked' | 'candidate' | 'unlinked' } {
  const externalStart = Date.parse(fact.startedAt)
  if (!Number.isFinite(externalStart)) return { status: 'unlinked' }

  const nearby = trainings
    .map((training) => ({
      training,
      delta: Math.abs(Date.parse(training.startedAt) - externalStart) / 1000,
    }))
    .filter(({ delta }) => Number.isFinite(delta) && delta <= toleranceSeconds)
    .sort((a, b) => a.delta - b.delta)

  if (!nearby.length) return { status: 'unlinked' }
  if (
    nearby.length > 1
    && Math.abs(nearby[0].delta - nearby[1].delta) < 5 * 60
  ) {
    return { status: 'candidate' }
  }

  return { trainingId: nearby[0].training.id, status: 'linked' }
}

export function linkExternalTrainingFact(
  fact: ExternalTrainingFact,
  trainings: TrainingTimeCandidate[],
  toleranceSeconds = 30 * 60,
): ExternalTrainingFact {
  const match = matchExternalTrainingFact(fact, trainings, toleranceSeconds)
  return {
    ...fact,
    linkedTrainingId: match.status === 'linked' ? match.trainingId : undefined,
    linkStatus: match.status,
  }
}

export function disconnectExternalTrainingFact(
  fact: ExternalTrainingFact,
): ExternalTrainingFact {
  return {
    ...fact,
    linkedTrainingId: undefined,
    linkStatus: 'unlinked',
  }
}

export function prepareExternalTrainingImport(
  inputs: ExternalTrainingInput[],
  existing: ExternalTrainingFact[],
  trainings: TrainingTimeCandidate[],
  importedAt: string,
): ExternalTrainingFact[] {
  const existingByKey = new Map(
    existing.map((fact) => [externalTrainingKey(fact), fact]),
  )
  const normalized = inputs.map((input) => {
    const fresh = normalizeExternalTrainingFact(input, importedAt)
    const previous = existingByKey.get(externalTrainingKey(fresh))
    // A provider refresh updates the already-persisted external fact rather
    // than changing its local record identity. This also keeps compatibility
    // with facts imported before stable generated IDs were introduced.
    const stable = previous ? { ...fresh, id: previous.id } : fresh

    // Association state is user-owned once it exists. Provider refreshes may
    // update provider facts, but must not silently reinterpret that choice.
    if (
      previous?.linkedTrainingId &&
      trainings.some((candidate) => candidate.id === previous.linkedTrainingId)
    ) {
      return {
        ...stable,
        linkedTrainingId: previous.linkedTrainingId,
        linkStatus: previous.linkStatus ?? 'linked',
      } satisfies ExternalTrainingFact
    }

    // A manual disconnect is also sticky. Do not recreate the association on
    // the next provider refresh just because the timestamps still match.
    if (previous?.linkStatus === 'unlinked') {
      return { ...stable, linkStatus: 'unlinked' } satisfies ExternalTrainingFact
    }

    return linkExternalTrainingFact(stable, trainings)
  })
  return dedupeExternalTrainingFacts([...existing, ...normalized])
}

export type ExternalTrainingImportPlan = {
  writes: ExternalTrainingFact[]
  unchanged: ExternalTrainingFact[]
}

function sameExternalTrainingFact(
  previous: ExternalTrainingFact,
  next: ExternalTrainingFact,
) {
  // importedAt records when the provider was observed, not a provider-data
  // change. Re-importing identical content later must therefore stay a no-op.
  const { importedAt: _previousImportedAt, ...previousContent } = previous
  const { importedAt: _nextImportedAt, ...nextContent } = next
  return JSON.stringify(previousContent) === JSON.stringify(nextContent)
}

export function planExternalTrainingImport(
  inputs: ExternalTrainingInput[],
  existing: ExternalTrainingFact[],
  trainings: TrainingTimeCandidate[],
  importedAt: string,
): ExternalTrainingImportPlan {
  const prepared = prepareExternalTrainingImport(inputs, existing, trainings, importedAt)
  const before = new Map(existing.map((fact) => [externalTrainingKey(fact), fact]))
  const importedKeys = new Set(inputs.map((input) => `${input.source}:${input.externalId.trim()}`))

  const writes: ExternalTrainingFact[] = []
  const unchanged: ExternalTrainingFact[] = []

  for (const fact of prepared) {
    if (!importedKeys.has(externalTrainingKey(fact))) continue
    const previous = before.get(externalTrainingKey(fact))
    if (previous && sameExternalTrainingFact(previous, fact)) unchanged.push(previous)
    else writes.push(fact)
  }

  return { writes, unchanged }
}
