import { assetRoot, mediaRoot } from '../ui/design'
import { demos, nativeAssets, motions } from './homeAssets'
import { lessons } from '@afterswing/core/coaching/homeLessons.ts'
import { pictures, type Picture } from '../technique/teaching'
import type { Topic } from './home'

function image(file: string, root = mediaRoot) {
  return nativeAssets ? nativeAssets[file] : { uri: root + file }
}

export function illustration(topic: Topic | 'court') {
  return image('home/' + topic + '.png', assetRoot)
}

export function homeMedia(topic: Topic, dark: boolean) {
  const { id, steps, motionSeconds } = motions[topic]
  return { ...media(id, lessons[topic].phases, dark), steps, motionSeconds }
}

export function coachMedia(key: Picture, dark: boolean) {
  const picture = pictures[key]
  return media(demos[key], 'stills' in picture ? picture.stills : picture.phases, dark)
}

function media(id: string, phases: readonly string[], dark: boolean) {
  const theme = dark ? 'dark' : 'light'
  const base = 'flat/' + id + '-'
  const file = base + theme + '.mp4'
  return {
    frames: phases.map((phase) => image(base + phase + '-' + theme + '.png')),
    video: nativeAssets ? nativeAssets[file] : mediaRoot + file,
  }
}
