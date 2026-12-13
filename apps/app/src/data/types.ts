import type { Training } from '@afterswing/core'

export type Turn = {
  type: 'coach'
  id: string
  date: string
  text: string
  topic?: string
  reply: string
  previous?: string
  lesson?: { id: string; cue: string; guess: string; how: string; check: string; card: string }
  result?: string
  rejected?: boolean
  question?: string
}
export type Profile = { type: 'profile'; id: 'profile'; goal: string; condition: string }
export type Entry = Training | Turn | Profile
