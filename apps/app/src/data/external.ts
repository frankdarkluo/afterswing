import {
  planExternalTrainingImport,
  type ExternalTrainingFact,
  type ExternalTrainingInput,
} from '@afterswing/core'
import { randomUUID } from 'expo-crypto'
import { database } from './store'
import { edit, guest, visible } from './replica'
import type { Entry } from './types'

function isExternalTrainingFact(entry: Entry): entry is ExternalTrainingFact {
  return 'type' in entry && entry.type === 'external-training'
}

function isTraining(entry: Entry) {
  return 'blocks' in entry
}

async function list() {
  return visible(await (await database).rows(guest))
}

async function write(id: string, data: Entry | null) {
  const db = await database
  await db.update(guest, id, (old) => edit(guest, id, data, randomUUID(), Date.now(), old))
}

export async function importExternalTrainingFacts(
  inputs: ExternalTrainingInput[],
  importedAt = new Date().toISOString(),
) {
  const entries = await list()
  const existing = entries.filter(isExternalTrainingFact)
  const trainings = entries
    .filter(isTraining)
    .map((training) => ({
      id: training.id,
      startedAt: training.date,
    }))

  const plan = planExternalTrainingImport(inputs, existing, trainings, importedAt)

  for (const fact of plan.writes) {
    await write(fact.id, fact)
  }

  return {
    imported: plan.writes.length,
    unchanged: plan.unchanged.length,
    facts: [...plan.unchanged, ...plan.writes],
  }
}

export async function disconnectExternalTrainingSource(id: string) {
  const entries = await list()
  const entry = entries.find((candidate) => candidate.id === id)
  if (!entry || !isExternalTrainingFact(entry)) throw Error('找不到导入的训练数据')

  await write(id, {
    ...entry,
    linkedTrainingId: undefined,
    linkStatus: 'unlinked',
  })
}

export async function deleteExternalTrainingFact(id: string) {
  const entries = await list()
  const entry = entries.find((candidate) => candidate.id === id)
  if (!entry || !isExternalTrainingFact(entry)) throw Error('找不到导入的训练数据')

  // External facts are separate entries. Deleting one creates the normal
  // local-first tombstone for that fact only and never touches its Training.
  await write(id, null)
}
