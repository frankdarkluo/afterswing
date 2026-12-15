import { designRoot } from './design'
import { nativeAssets, motions } from './homeAssets'
import { lessons } from './homeLessons'
import type { Topic } from './home'

function image(file: string) {
  return nativeAssets ? nativeAssets[file] : { uri: designRoot + file }
}

export function illustration(topic: Topic | 'court') {
  return image('home/' + topic + '.png')
}

export function homeMedia(topic: Topic, dark: boolean) {
  const motion = motions[topic]
  const theme = dark ? 'dark' : 'light'
  const base = 'flat/' + motion.id + '-'
  const file = base + theme + '.mp4'
  return {
    frames: lessons[topic].phases.map((phase) => image(base + phase + '-' + theme + '.png')),
    video: nativeAssets ? nativeAssets[file] : designRoot + file,
    steps: motion.steps,
  }
}
