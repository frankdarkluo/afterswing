import type { ExternalTrainingFact, Training } from '@afterswing/core'

export type Turn = {
  type: 'coach'
  id: string
  date: string
  text: string
  topic?: string
  reply: string
  previous?: string
  lesson?: { id: string; cue: string; guess: string; how: string; check: string; card: string }
  result?: '有帮助' | '没帮助' | '还不确定' | '没做'
  reflection?: string
  evidence?: string
  feedback?: { result?: string; rejected?: boolean }
  rejected?: boolean
  question?: string
}
export type Profile = {
  type: 'profile'
  id: 'profile'
  goal: string
  ntrp?: string
  years?: string
  hand?: '左手' | '右手'
  backhand?: '单反' | '双反'
  hasCoach?: boolean
  coachNote?: string
  // Legacy-only input retained so existing local profiles and coach regression behavior keep working.
  condition?: string
}
export type Entry = Training | Turn | Profile | ExternalTrainingFact
